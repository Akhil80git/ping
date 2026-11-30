import fs from 'node:fs';
import path from 'node:path';
import type { ActivityLog, Monitor } from '../src/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'monitors.json');
export const SCREENSHOTS_DIR = path.join(DATA_DIR, 'screenshots');

export interface PersistedStore {
  monitors: Monitor[];
  logs: ActivityLog[];
}

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]{4,80}\.png$/;

export function ensureDataDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

export function loadStore(): PersistedStore {
  ensureDataDirectories();
  if (!fs.existsSync(STORE_PATH)) {
    return { monitors: [], logs: [] };
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedStore>;
    const monitors = Array.isArray(parsed.monitors)
      ? parsed.monitors.map((m) => ({
          ...m,
          isRunningPing: false,
          isRunningScreenshot: false,
          recentPings: Array.isArray(m.recentPings) ? m.recentPings : [],
          screenshots: Array.isArray(m.screenshots) ? m.screenshots : [],
        }))
      : [];
    const logs = Array.isArray(parsed.logs) ? parsed.logs : [];
    return { monitors, logs };
  } catch (err) {
    console.error('Failed to read store, starting fresh:', err);
    return { monitors: [], logs: [] };
  }
}

export function saveStore(store: PersistedStore): void {
  ensureDataDirectories();
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function getMonitorScreenshotDir(monitorId: string): string | null {
  if (!SAFE_ID_REGEX.test(monitorId)) {
    return null;
  }
  const dir = path.resolve(SCREENSHOTS_DIR, monitorId);
  if (!dir.startsWith(SCREENSHOTS_DIR + path.sep)) {
    return null;
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function resolveSafeScreenshotPath(monitorId: string, filename: string): string | null {
  if (!SAFE_ID_REGEX.test(monitorId) || !SAFE_FILENAME_REGEX.test(filename)) {
    return null;
  }
  const resolved = path.resolve(SCREENSHOTS_DIR, monitorId, filename);
  if (!resolved.startsWith(SCREENSHOTS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function deleteScreenshotFile(monitorId: string, filename: string): void {
  const safePath = resolveSafeScreenshotPath(monitorId, filename);
  if (safePath && fs.existsSync(safePath)) {
    try {
      fs.unlinkSync(safePath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function deleteMonitorScreenshotsDir(monitorId: string): void {
  if (!SAFE_ID_REGEX.test(monitorId)) return;
  const dir = path.resolve(SCREENSHOTS_DIR, monitorId);
  if (!dir.startsWith(SCREENSHOTS_DIR + path.sep)) return;
  if (fs.existsSync(dir)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
