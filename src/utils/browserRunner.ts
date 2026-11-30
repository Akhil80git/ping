import type {
  ActivityLog,
  CreateMonitorPayload,
  Monitor,
  ScreenshotRecord,
  UpdateMonitorPayload,
} from '../types';

const STORAGE_KEY = 'renderpulse_browser_store_v1';
const MAX_LOGS = 200;

interface BrowserStore {
  monitors: Monitor[];
  logs: ActivityLog[];
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 10)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  return `${prefix}_${rand}`;
}

function addMinutesIso(fromMs: number, minutes: number): string {
  return new Date(fromMs + minutes * 60_000).toISOString();
}

export function validateBrowserTargetUrl(rawInput: string): { ok: true; url: string; hostname: string } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'URL cannot be empty.' };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: 'Invalid URL format. Example: https://my-app.onrender.com' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// URLs are supported.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs with embedded credentials are not allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, error: 'Local or internal hostnames cannot be monitored.' };
  }
  return { ok: true, url: parsed.toString(), hostname: host };
}

export function loadBrowserStore(): BrowserStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { monitors: [], logs: [] };
    const parsed = JSON.parse(raw) as Partial<BrowserStore>;
    return {
      monitors: Array.isArray(parsed.monitors)
        ? parsed.monitors.map((m) => ({
            ...m,
            isRunningPing: false,
            isRunningScreenshot: false,
            recentPings: Array.isArray(m.recentPings) ? m.recentPings : [],
            screenshots: Array.isArray(m.screenshots) ? m.screenshots : [],
          }))
        : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return { monitors: [], logs: [] };
  }
}

export function saveBrowserStore(store: BrowserStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

function pushBrowserLog(store: BrowserStore, entry: Omit<ActivityLog, 'id' | 'timestamp'>): void {
  store.logs.unshift({
    ...entry,
    id: makeId('log'),
    timestamp: new Date().toISOString(),
  });
  if (store.logs.length > MAX_LOGS) {
    store.logs = store.logs.slice(0, MAX_LOGS);
  }
}

export function createBrowserMonitor(
  store: BrowserStore,
  payload: CreateMonitorPayload,
): { ok: true; store: BrowserStore; monitor: Monitor } | { ok: false; error: string } {
  const check = validateBrowserTargetUrl(payload.url);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  const pingMinutes = Math.max(0, Math.min(1440, Math.round(Number(payload.pingIntervalMinutes) || 0)));
  const shotMinutes = Math.max(0, Math.min(1440, Math.round(Number(payload.screenshotIntervalMinutes) || 0)));
  if (pingMinutes === 0 && shotMinutes === 0) {
    return { ok: false, error: 'Set at least a ping interval or a screenshot interval (1–1440 minutes).' };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const monitor: Monitor = {
    id: makeId('mon'),
    name: (payload.name || '').trim().slice(0, 60) || check.hostname,
    url: check.url,
    enabled: true,
    status: 'pending',
    pingIntervalMinutes: pingMinutes,
    screenshotIntervalMinutes: shotMinutes,
    waitAfterLoadMs: Math.max(0, Math.min(10_000, Number(payload.waitAfterLoadMs ?? 2000))),
    fullPage: Boolean(payload.fullPage),
    maxScreenshots: Math.max(5, Math.min(100, Number(payload.maxScreenshots ?? 30))),
    createdAt: nowIso,
    updatedAt: nowIso,
    lastPingAt: null,
    nextPingAt: pingMinutes > 0 ? addMinutesIso(nowMs, pingMinutes) : null,
    lastScreenshotAt: null,
    nextScreenshotAt: shotMinutes > 0 ? addMinutesIso(nowMs, shotMinutes) : null,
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

  const next: BrowserStore = {
    monitors: [monitor, ...store.monitors],
    logs: [...store.logs],
  };

  pushBrowserLog(next, {
    monitorId: monitor.id,
    monitorName: monitor.name,
    monitorUrl: monitor.url,
    type: 'system',
    ok: true,
    httpStatus: null,
    durationMs: 0,
    message: `Monitor added in Browser Mode (Ping: ${pingMinutes ? `${pingMinutes}m` : 'Off'}, Screenshot: ${shotMinutes ? `${shotMinutes}m` : 'Off'}).`,
  });

  saveBrowserStore(next);
  return { ok: true, store: next, monitor };
}

export function updateBrowserMonitor(
  store: BrowserStore,
  id: string,
  payload: UpdateMonitorPayload,
): BrowserStore {
  const nowMs = Date.now();
  const monitors = store.monitors.map((m) => {
    if (m.id !== id) return m;
    const updated = { ...m };
    if (typeof payload.name === 'string' && payload.name.trim()) {
      updated.name = payload.name.trim().slice(0, 60);
    }
    if (typeof payload.pingIntervalMinutes === 'number') {
      const mins = Math.max(0, Math.min(1440, Math.round(payload.pingIntervalMinutes)));
      updated.pingIntervalMinutes = mins;
      updated.nextPingAt = updated.enabled && mins > 0 ? addMinutesIso(nowMs, mins) : null;
    }
    if (typeof payload.screenshotIntervalMinutes === 'number') {
      const mins = Math.max(0, Math.min(1440, Math.round(payload.screenshotIntervalMinutes)));
      updated.screenshotIntervalMinutes = mins;
      updated.nextScreenshotAt = updated.enabled && mins > 0 ? addMinutesIso(nowMs, mins) : null;
    }
    if (typeof payload.fullPage === 'boolean') {
      updated.fullPage = payload.fullPage;
    }
    if (typeof payload.enabled === 'boolean') {
      updated.enabled = payload.enabled;
      if (!updated.enabled) {
        updated.status = 'paused';
        updated.nextPingAt = null;
        updated.nextScreenshotAt = null;
      } else {
        updated.status = updated.lastError ? 'error' : updated.lastPingAt || updated.lastScreenshotAt ? 'active' : 'pending';
        updated.nextPingAt = updated.pingIntervalMinutes > 0 ? addMinutesIso(nowMs, updated.pingIntervalMinutes) : null;
        updated.nextScreenshotAt =
          updated.screenshotIntervalMinutes > 0 ? addMinutesIso(nowMs, updated.screenshotIntervalMinutes) : null;
      }
    }
    updated.updatedAt = new Date(nowMs).toISOString();
    return updated;
  });

  const next = { monitors, logs: store.logs };
  saveBrowserStore(next);
  return next;
}

export function deleteBrowserMonitor(store: BrowserStore, id: string): BrowserStore {
  const next = {
    monitors: store.monitors.filter((m) => m.id !== id),
    logs: store.logs.filter((l) => l.monitorId !== id),
  };
  saveBrowserStore(next);
  return next;
}

export function deleteBrowserScreenshot(store: BrowserStore, monitorId: string, shotId: string): BrowserStore {
  const next = {
    monitors: store.monitors.map((m) =>
      m.id === monitorId ? { ...m, screenshots: m.screenshots.filter((s) => s.id !== shotId) } : m,
    ),
    logs: store.logs,
  };
  saveBrowserStore(next);
  return next;
}

export async function runBrowserPing(targetUrl: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 40_000);
  try {
    // no-cors sends a real HTTP GET to wake Render/backend servers from the browser without CORS blocks
    await fetch(targetUrl, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    return { ok: true, latencyMs: Date.now() - started };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Ping request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runBrowserScreenshot(monitor: Monitor): Promise<{
  ok: boolean;
  shot?: ScreenshotRecord;
  latencyMs: number;
  error?: string;
}> {
  const started = Date.now();
  // First wake the target URL directly
  await runBrowserPing(monitor.url);

  const shotId = makeId('shot');
  const captureUrl = monitor.fullPage
    ? `https://image.thum.io/get/width/1280/fullpage/noanimate/maxAge/1/${monitor.url}`
    : `https://image.thum.io/get/width/1280/crop/800/noanimate/maxAge/1/${monitor.url}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35_000);
    let fileSizeBytes = 0;
    try {
      const res = await fetch(captureUrl, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Screenshot service HTTP ${res.status}`);
      }
      const blob = await res.blob();
      fileSizeBytes = blob.size;
    } finally {
      clearTimeout(timer);
    }

    const latencyMs = Date.now() - started;
    const shot: ScreenshotRecord = {
      id: shotId,
      monitorId: monitor.id,
      filename: `${shotId}.png`,
      urlPath: captureUrl,
      capturedAt: new Date().toISOString(),
      httpStatus: 200,
      pageTitle: monitor.name,
      loadTimeMs: latencyMs,
      width: 1280,
      height: 800,
      fullPage: monitor.fullPage,
      fileSizeBytes,
    };
    return { ok: true, shot, latencyMs };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Screenshot capture failed',
    };
  }
}

export function applyPingOutcome(
  store: BrowserStore,
  monitorId: string,
  outcome: { ok: boolean; latencyMs: number; error?: string },
): BrowserStore {
  const nowIso = new Date().toISOString();
  const nextLogs = [...store.logs];

  const monitors = store.monitors.map((m) => {
    if (m.id !== monitorId) return m;
    const updated: Monitor = {
      ...m,
      isRunningPing: false,
      lastPingAt: nowIso,
      lastHttpStatus: outcome.ok ? 200 : null,
      lastLatencyMs: outcome.latencyMs,
      totalPings: m.totalPings + 1,
      successfulPings: outcome.ok ? m.successfulPings + 1 : m.successfulPings,
      lastError: outcome.ok ? null : outcome.error || 'Ping failed',
      status: !m.enabled ? 'paused' : outcome.ok ? 'active' : 'error',
      nextPingAt: m.enabled && m.pingIntervalMinutes > 0 ? addMinutesIso(Date.now(), m.pingIntervalMinutes) : null,
      recentPings: [
        {
          timestamp: nowIso,
          httpStatus: outcome.ok ? 200 : null,
          latencyMs: outcome.latencyMs,
          ok: outcome.ok,
          coldStart: outcome.latencyMs >= 4000,
          error: outcome.error,
        },
        ...m.recentPings,
      ].slice(0, 30),
      updatedAt: nowIso,
    };

    nextLogs.unshift({
      id: makeId('log'),
      monitorId: m.id,
      monitorName: m.name,
      monitorUrl: m.url,
      type: 'ping',
      ok: outcome.ok,
      httpStatus: outcome.ok ? 200 : null,
      durationMs: outcome.latencyMs,
      message: outcome.ok
        ? `Browser keep-alive ping completed in ${outcome.latencyMs} ms`
        : `Browser ping failed: ${outcome.error}`,
      timestamp: nowIso,
    });

    return updated;
  });

  const next = { monitors, logs: nextLogs.slice(0, MAX_LOGS) };
  saveBrowserStore(next);
  return next;
}

export function applyScreenshotOutcome(
  store: BrowserStore,
  monitorId: string,
  outcome: { ok: boolean; shot?: ScreenshotRecord; latencyMs: number; error?: string },
): BrowserStore {
  const nowIso = new Date().toISOString();
  const nextLogs = [...store.logs];

  const monitors = store.monitors.map((m) => {
    if (m.id !== monitorId) return m;
    const shots = outcome.shot ? [outcome.shot, ...m.screenshots].slice(0, m.maxScreenshots) : m.screenshots;
    const updated: Monitor = {
      ...m,
      isRunningScreenshot: false,
      lastScreenshotAt: nowIso,
      lastHttpStatus: outcome.ok ? 200 : m.lastHttpStatus,
      lastLatencyMs: outcome.latencyMs,
      totalScreenshots: outcome.shot ? m.totalScreenshots + 1 : m.totalScreenshots,
      screenshots: shots,
      lastError: outcome.ok ? null : outcome.error || 'Screenshot failed',
      status: !m.enabled ? 'paused' : outcome.ok ? 'active' : 'error',
      nextScreenshotAt:
        m.enabled && m.screenshotIntervalMinutes > 0
          ? addMinutesIso(Date.now(), m.screenshotIntervalMinutes)
          : null,
      updatedAt: nowIso,
    };

    nextLogs.unshift({
      id: makeId('log'),
      monitorId: m.id,
      monitorName: m.name,
      monitorUrl: m.url,
      type: 'screenshot',
      ok: outcome.ok,
      httpStatus: outcome.ok ? 200 : null,
      durationMs: outcome.latencyMs,
      message: outcome.ok
        ? `Page screenshot captured in ${outcome.latencyMs} ms`
        : `Screenshot capture failed: ${outcome.error}`,
      timestamp: nowIso,
      screenshotUrl: outcome.shot?.urlPath,
    });

    return updated;
  });

  const next = { monitors, logs: nextLogs.slice(0, MAX_LOGS) };
  saveBrowserStore(next);
  return next;
}
