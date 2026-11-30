import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import type {
  ActivityLog,
  CreateMonitorPayload,
  DashboardState,
  Monitor,
  RunnerInfo,
  ScreenshotRecord,
  UpdateMonitorPayload,
} from '../src/types.ts';
import {
  deleteMonitorScreenshotsDir,
  deleteScreenshotFile,
  getMonitorScreenshotDir,
  loadStore,
  resolveSafeScreenshotPath,
  saveStore,
} from './storage.ts';
import { isSafeBrowserSubrequestUrl, validatePublicTargetUrl } from './urlGuard.ts';

const TICK_INTERVAL_MS = 10_000;
const MAX_MONITORS = 25;
const MAX_ACTIVITY_LOGS = 300;
const MAX_RECENT_PINGS = 30;
const REQUEST_TIMEOUT_MS = 45_000;

function discoverChromiumPath(): string | null {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  // Fallback scan inside /ms-playwright if a newer revision exists
  const msRoot = '/ms-playwright';
  if (fs.existsSync(msRoot)) {
    try {
      const entries = fs.readdirSync(msRoot);
      for (const entry of entries) {
        const sub1 = path.join(msRoot, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
        if (fs.existsSync(sub1)) return sub1;
        const sub2 = path.join(msRoot, entry, 'chrome-linux', 'chrome');
        if (fs.existsSync(sub2)) return sub2;
      }
    } catch {
      // Ignore scan errors
    }
  }

  return null;
}

function addMinutesIso(fromMs: number, minutes: number): string {
  return new Date(fromMs + minutes * 60_000).toISOString();
}

function deriveDefaultName(normalizedUrl: string): string {
  try {
    const u = new URL(normalizedUrl);
    return u.hostname;
  } catch {
    return 'Monitored Service';
  }
}

export class MonitorRunner {
  private store = loadStore();
  private startedAt = new Date().toISOString();
  private startedMs = Date.now();
  private browserPath = discoverChromiumPath();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private browserQueue: Promise<void> = Promise.resolve();

  constructor() {
    const now = Date.now();
    // Repair any stale nextPingAt/nextScreenshotAt after restart
    let changed = false;
    for (const m of this.store.monitors) {
      if (m.enabled) {
        if (!m.nextPingAt && m.pingIntervalMinutes > 0) {
          m.nextPingAt = addMinutesIso(now, m.pingIntervalMinutes);
          changed = true;
        }
        if (!m.nextScreenshotAt && m.screenshotIntervalMinutes > 0) {
          m.nextScreenshotAt = addMinutesIso(now, m.screenshotIntervalMinutes);
          changed = true;
        }
      }
      if (m.status === 'waking') {
        m.status = m.enabled ? 'active' : 'paused';
        changed = true;
      }
    }
    if (changed) {
      this.persist();
    }
  }

  start(): void {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => {
      void this.tick();
    }, TICK_INTERVAL_MS);
    // Run an initial tick shortly after boot to catch any overdue jobs
    setTimeout(() => {
      void this.tick();
    }, 2_000);
  }

  stop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private persist(): void {
    saveStore(this.store);
  }

  private pushLog(entry: Omit<ActivityLog, 'id' | 'timestamp'>): void {
    const log: ActivityLog = {
      ...entry,
      id: `log_${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
    };
    this.store.logs.unshift(log);
    if (this.store.logs.length > MAX_ACTIVITY_LOGS) {
      this.store.logs = this.store.logs.slice(0, MAX_ACTIVITY_LOGS);
    }
  }

  getRunnerInfo(appUrlFallback: string): RunnerInfo {
    return {
      startedAt: this.startedAt,
      uptimeSeconds: Math.floor((Date.now() - this.startedMs) / 1000),
      browserAvailable: Boolean(this.browserPath),
      browserPath: this.browserPath,
      tickIntervalSeconds: TICK_INTERVAL_MS / 1000,
      appUrl: process.env.APP_URL || appUrlFallback,
    };
  }

  getState(appUrlFallback: string): DashboardState {
    return {
      monitors: this.store.monitors,
      logs: this.store.logs,
      runnerInfo: this.getRunnerInfo(appUrlFallback),
    };
  }

  async createMonitor(payload: CreateMonitorPayload): Promise<{ ok: true; monitor: Monitor } | { ok: false; error: string }> {
    if (this.store.monitors.length >= MAX_MONITORS) {
      return { ok: false, error: `Maximum limit of ${MAX_MONITORS} monitors reached.` };
    }

    const validation = await validatePublicTargetUrl(payload.url);
    if (!validation.ok) {
      return { ok: false, error: validation.reason };
    }

    const pingMinutes = Math.max(0, Math.min(1440, Math.round(Number(payload.pingIntervalMinutes) || 0)));
    const screenshotMinutes = Math.max(0, Math.min(1440, Math.round(Number(payload.screenshotIntervalMinutes) || 0)));
    if (pingMinutes === 0 && screenshotMinutes === 0) {
      return { ok: false, error: 'Set at least a ping interval or a screenshot interval (1–1440 minutes).' };
    }

    const waitAfterLoadMs = Math.max(0, Math.min(10_000, Math.round(Number(payload.waitAfterLoadMs ?? 2000))));
    const maxScreenshots = Math.max(5, Math.min(100, Math.round(Number(payload.maxScreenshots ?? 30))));
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const monitor: Monitor = {
      id: `mon_${crypto.randomUUID().slice(0, 10)}`,
      name: (payload.name || '').trim().slice(0, 60) || deriveDefaultName(validation.normalizedUrl),
      url: validation.normalizedUrl,
      enabled: true,
      status: 'pending',
      pingIntervalMinutes: pingMinutes,
      screenshotIntervalMinutes: screenshotMinutes,
      waitAfterLoadMs,
      fullPage: Boolean(payload.fullPage),
      maxScreenshots,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastPingAt: null,
      nextPingAt: pingMinutes > 0 ? addMinutesIso(nowMs, pingMinutes) : null,
      lastScreenshotAt: null,
      nextScreenshotAt: screenshotMinutes > 0 ? addMinutesIso(nowMs, screenshotMinutes) : null,
      lastHttpStatus: null,
      lastLatencyMs: null,
      lastError: null,
      totalPings: 0,
      successfulPings: 0,
      totalScreenshots: 0,
      isRunningPing: false,
      isRunningScreenshot: false,
      recentPings: [],
      screenshots: [],
    };

    this.store.monitors.unshift(monitor);
    this.pushLog({
      monitorId: monitor.id,
      monitorName: monitor.name,
      monitorUrl: monitor.url,
      type: 'system',
      ok: true,
      httpStatus: null,
      durationMs: 0,
      message: `Monitor created (Ping: ${pingMinutes ? `${pingMinutes}m` : 'Off'}, Screenshot: ${screenshotMinutes ? `${screenshotMinutes}m` : 'Off'}).`,
    });
    this.persist();

    if (payload.runImmediately !== false) {
      if (screenshotMinutes > 0 && this.browserPath) {
        void this.captureScreenshot(monitor.id);
      } else if (pingMinutes > 0) {
        void this.pingMonitor(monitor.id);
      }
    }

    return { ok: true, monitor };
  }

  updateMonitor(id: string, payload: UpdateMonitorPayload): Monitor | null {
    const monitor = this.store.monitors.find((m) => m.id === id);
    if (!monitor) return null;

    const nowMs = Date.now();
    if (typeof payload.name === 'string') {
      const cleanName = payload.name.trim().slice(0, 60);
      if (cleanName) monitor.name = cleanName;
    }

    if (typeof payload.pingIntervalMinutes === 'number' && !Number.isNaN(payload.pingIntervalMinutes)) {
      const mins = Math.max(0, Math.min(1440, Math.round(payload.pingIntervalMinutes)));
      monitor.pingIntervalMinutes = mins;
      monitor.nextPingAt = monitor.enabled && mins > 0 ? addMinutesIso(nowMs, mins) : null;
    }

    if (typeof payload.screenshotIntervalMinutes === 'number' && !Number.isNaN(payload.screenshotIntervalMinutes)) {
      const mins = Math.max(0, Math.min(1440, Math.round(payload.screenshotIntervalMinutes)));
      monitor.screenshotIntervalMinutes = mins;
      monitor.nextScreenshotAt = monitor.enabled && mins > 0 ? addMinutesIso(nowMs, mins) : null;
    }

    if (typeof payload.waitAfterLoadMs === 'number' && !Number.isNaN(payload.waitAfterLoadMs)) {
      monitor.waitAfterLoadMs = Math.max(0, Math.min(10_000, Math.round(payload.waitAfterLoadMs)));
    }

    if (typeof payload.fullPage === 'boolean') {
      monitor.fullPage = payload.fullPage;
    }

    if (typeof payload.maxScreenshots === 'number' && !Number.isNaN(payload.maxScreenshots)) {
      monitor.maxScreenshots = Math.max(5, Math.min(100, Math.round(payload.maxScreenshots)));
      this.pruneScreenshots(monitor);
    }

    if (typeof payload.enabled === 'boolean') {
      monitor.enabled = payload.enabled;
      if (!monitor.enabled) {
        monitor.status = 'paused';
        monitor.nextPingAt = null;
        monitor.nextScreenshotAt = null;
      } else {
        monitor.status = monitor.lastError ? 'error' : monitor.lastPingAt || monitor.lastScreenshotAt ? 'active' : 'pending';
        monitor.nextPingAt = monitor.pingIntervalMinutes > 0 ? addMinutesIso(nowMs, monitor.pingIntervalMinutes) : null;
        monitor.nextScreenshotAt =
          monitor.screenshotIntervalMinutes > 0 ? addMinutesIso(nowMs, monitor.screenshotIntervalMinutes) : null;
      }
    }

    monitor.updatedAt = new Date(nowMs).toISOString();
    this.persist();
    return monitor;
  }

  deleteMonitor(id: string): boolean {
    const idx = this.store.monitors.findIndex((m) => m.id === id);
    if (idx === -1) return false;
    const [removed] = this.store.monitors.splice(idx, 1);
    deleteMonitorScreenshotsDir(removed.id);
    this.store.logs = this.store.logs.filter((l) => l.monitorId !== removed.id);
    this.persist();
    return true;
  }

  deleteScreenshot(monitorId: string, shotId: string): boolean {
    const monitor = this.store.monitors.find((m) => m.id === monitorId);
    if (!monitor) return false;
    const idx = monitor.screenshots.findIndex((s) => s.id === shotId);
    if (idx === -1) return false;
    const [removed] = monitor.screenshots.splice(idx, 1);
    deleteScreenshotFile(monitorId, removed.filename);
    this.persist();
    return true;
  }

  private pruneScreenshots(monitor: Monitor): void {
    while (monitor.screenshots.length > monitor.maxScreenshots) {
      const oldest = monitor.screenshots.pop();
      if (oldest) {
        deleteScreenshotFile(monitor.id, oldest.filename);
      }
    }
  }

  private async tick(): Promise<void> {
    const now = Date.now();
    let scheduleAdvanced = false;

    for (const monitor of this.store.monitors) {
      if (!monitor.enabled) continue;

      const dueScreenshot =
        monitor.screenshotIntervalMinutes > 0 &&
        monitor.nextScreenshotAt &&
        now >= Date.parse(monitor.nextScreenshotAt) &&
        !monitor.isRunningScreenshot;

      if (dueScreenshot) {
        monitor.nextScreenshotAt = addMinutesIso(now, monitor.screenshotIntervalMinutes);
        // Also advance ping timer slightly if ping was due at the same moment, since opening the page wakes the backend too
        if (monitor.pingIntervalMinutes > 0 && monitor.nextPingAt && now >= Date.parse(monitor.nextPingAt)) {
          monitor.nextPingAt = addMinutesIso(now, monitor.pingIntervalMinutes);
        }
        scheduleAdvanced = true;
        void this.captureScreenshot(monitor.id);
        continue;
      }

      const duePing =
        monitor.pingIntervalMinutes > 0 &&
        monitor.nextPingAt &&
        now >= Date.parse(monitor.nextPingAt) &&
        !monitor.isRunningPing;

      if (duePing) {
        monitor.nextPingAt = addMinutesIso(now, monitor.pingIntervalMinutes);
        scheduleAdvanced = true;
        void this.pingMonitor(monitor.id);
      }
    }

    if (scheduleAdvanced) {
      this.persist();
    }
  }

  async pingMonitor(monitorId: string): Promise<Monitor | null> {
    const monitor = this.store.monitors.find((m) => m.id === monitorId);
    if (!monitor || monitor.isRunningPing) return monitor ?? null;

    monitor.isRunningPing = true;
    if (monitor.enabled && monitor.status === 'pending') {
      monitor.status = 'waking';
    }
    this.persist();

    const started = Date.now();
    let httpStatus: number | null = null;
    let ok = false;
    let errorMsg: string | undefined;

    try {
      const check = await validatePublicTargetUrl(monitor.url);
      if (!check.ok) {
        throw new Error(check.reason);
      }

      let currentUrl = check.normalizedUrl;
      let response: Response | null = null;

      for (let hop = 0; hop < 5; hop++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
          response = await fetch(currentUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent': 'RenderPulse-KeepAlive/1.0',
              Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
            },
          });
        } finally {
          clearTimeout(timer);
        }

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          await response.body?.cancel();
          if (!location) break;
          const nextResolved = new URL(location, currentUrl).toString();
          const nextCheck = await validatePublicTargetUrl(nextResolved);
          if (!nextCheck.ok) {
            throw new Error(`Blocked unsafe redirect: ${nextCheck.reason}`);
          }
          currentUrl = nextCheck.normalizedUrl;
          continue;
        }
        break;
      }

      if (response) {
        httpStatus = response.status;
        await response.body?.cancel();
        ok = httpStatus >= 200 && httpStatus < 500;
        if (!ok) {
          errorMsg = `HTTP ${httpStatus}`;
        }
      }
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Request failed';
      ok = false;
    }

    const durationMs = Date.now() - started;
    const coldStart = durationMs >= 4000;
    const nowIso = new Date().toISOString();

    monitor.isRunningPing = false;
    monitor.lastPingAt = nowIso;
    monitor.lastHttpStatus = httpStatus;
    monitor.lastLatencyMs = durationMs;
    monitor.totalPings += 1;
    if (ok) {
      monitor.successfulPings += 1;
      monitor.lastError = null;
      monitor.status = monitor.enabled ? 'active' : 'paused';
    } else {
      monitor.lastError = errorMsg || 'Ping failed';
      monitor.status = monitor.enabled ? 'error' : 'paused';
    }

    monitor.recentPings.unshift({
      timestamp: nowIso,
      httpStatus,
      latencyMs: durationMs,
      ok,
      coldStart,
      error: errorMsg,
    });
    if (monitor.recentPings.length > MAX_RECENT_PINGS) {
      monitor.recentPings = monitor.recentPings.slice(0, MAX_RECENT_PINGS);
    }

    if (monitor.enabled && monitor.pingIntervalMinutes > 0) {
      monitor.nextPingAt = addMinutesIso(Date.now(), monitor.pingIntervalMinutes);
    }

    this.pushLog({
      monitorId: monitor.id,
      monitorName: monitor.name,
      monitorUrl: monitor.url,
      type: 'ping',
      ok,
      httpStatus,
      durationMs,
      message: ok
        ? `Keep-alive ping succeeded (${httpStatus}) in ${durationMs} ms${coldStart ? ' · Cold start wake-up' : ''}`
        : `Keep-alive ping failed: ${errorMsg}`,
    });

    monitor.updatedAt = nowIso;
    this.persist();
    return monitor;
  }

  private enqueueBrowserTask<T>(task: () => Promise<T>): Promise<T> {
    const run = this.browserQueue.then(task, task);
    this.browserQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async captureScreenshot(monitorId: string): Promise<Monitor | null> {
    const monitor = this.store.monitors.find((m) => m.id === monitorId);
    if (!monitor || monitor.isRunningScreenshot) return monitor ?? null;

    monitor.isRunningScreenshot = true;
    if (monitor.enabled && monitor.status === 'pending') {
      monitor.status = 'waking';
    }
    this.persist();

    return this.enqueueBrowserTask(async () => {
      const started = Date.now();
      let httpStatus: number | null = null;
      let pageTitle = '';
      let errorMsg: string | undefined;
      let screenshotRecord: ScreenshotRecord | null = null;

      try {
        const check = await validatePublicTargetUrl(monitor.url);
        if (!check.ok) {
          throw new Error(check.reason);
        }

        if (!this.browserPath || !fs.existsSync(this.browserPath)) {
          this.browserPath = discoverChromiumPath();
        }
        if (!this.browserPath) {
          throw new Error('Headless Chromium binary is not available on this host.');
        }

        const dir = getMonitorScreenshotDir(monitor.id);
        if (!dir) {
          throw new Error('Invalid monitor directory.');
        }

        const browser = await chromium.launch({
          headless: true,
          executablePath: this.browserPath,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
          ],
        });

        try {
          const context = await browser.newContext({
            viewport: { width: 1280, height: 800 },
            userAgent:
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 RenderPulse/1.0',
            ignoreHTTPSErrors: false,
          });

          await context.route('**/*', async (route) => {
            const reqUrl = route.request().url();
            const safe = await isSafeBrowserSubrequestUrl(reqUrl);
            if (!safe) {
              await route.abort('blockedbyclient');
              return;
            }
            await route.continue();
          });

          const page = await context.newPage();
          const response = await page.goto(check.normalizedUrl, {
            waitUntil: 'domcontentloaded',
            timeout: REQUEST_TIMEOUT_MS,
          });

          httpStatus = response ? response.status() : null;

          // Wait briefly for network to settle, but never fail if long-polling/WebSockets stay open
          try {
            await page.waitForLoadState('networkidle', { timeout: 4_500 });
          } catch {
            // Proceed after partial settle
          }

          if (monitor.waitAfterLoadMs > 0) {
            await page.waitForTimeout(monitor.waitAfterLoadMs);
          }

          pageTitle = (await page.title().catch(() => '')) || monitor.name;

          const shotId = `shot_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
          const filename = `${shotId}.png`;
          const outPath = resolveSafeScreenshotPath(monitor.id, filename);
          if (!outPath) {
            throw new Error('Invalid screenshot output path.');
          }

          const buffer = await page.screenshot({
            type: 'png',
            fullPage: monitor.fullPage,
          });
          fs.writeFileSync(outPath, buffer);

          const loadTimeMs = Date.now() - started;
          screenshotRecord = {
            id: shotId,
            monitorId: monitor.id,
            filename,
            urlPath: `/api/screenshots/${monitor.id}/${filename}`,
            capturedAt: new Date().toISOString(),
            httpStatus,
            pageTitle: pageTitle.slice(0, 120),
            loadTimeMs,
            width: 1280,
            height: 800,
            fullPage: monitor.fullPage,
            fileSizeBytes: buffer.byteLength,
          };

          await context.close();
        } finally {
          await browser.close();
        }
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Screenshot capture failed';
      }

      const durationMs = Date.now() - started;
      const nowIso = new Date().toISOString();

      monitor.isRunningScreenshot = false;
      monitor.lastScreenshotAt = nowIso;
      if (httpStatus !== null) {
        monitor.lastHttpStatus = httpStatus;
      }
      monitor.lastLatencyMs = durationMs;

      if (screenshotRecord) {
        monitor.screenshots.unshift(screenshotRecord);
        monitor.totalScreenshots += 1;
        this.pruneScreenshots(monitor);
        monitor.lastError = null;
        monitor.status = monitor.enabled ? 'active' : 'paused';
      } else {
        monitor.lastError = errorMsg || 'Screenshot failed';
        monitor.status = monitor.enabled ? 'error' : 'paused';
      }

      if (monitor.enabled && monitor.screenshotIntervalMinutes > 0) {
        monitor.nextScreenshotAt = addMinutesIso(Date.now(), monitor.screenshotIntervalMinutes);
      }

      this.pushLog({
        monitorId: monitor.id,
        monitorName: monitor.name,
        monitorUrl: monitor.url,
        type: 'screenshot',
        ok: Boolean(screenshotRecord),
        httpStatus,
        durationMs,
        message: screenshotRecord
          ? `Page opened & screenshot saved (${httpStatus ?? 'OK'}) in ${durationMs} ms`
          : `Screenshot capture failed: ${errorMsg}`,
        screenshotUrl: screenshotRecord?.urlPath,
      });

      monitor.updatedAt = nowIso;
      this.persist();
      return monitor;
    });
  }
}
