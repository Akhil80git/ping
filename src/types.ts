export type MonitorStatus = 'pending' | 'active' | 'waking' | 'error' | 'paused';

export interface ScreenshotRecord {
  id: string;
  monitorId: string;
  filename: string;
  urlPath: string;
  capturedAt: string;
  httpStatus: number | null;
  pageTitle: string;
  loadTimeMs: number;
  width: number;
  height: number;
  fullPage: boolean;
  fileSizeBytes: number;
  error?: string;
}

export interface PingPoint {
  timestamp: string;
  httpStatus: number | null;
  latencyMs: number;
  ok: boolean;
  coldStart: boolean;
  error?: string;
}

export interface Monitor {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  status: MonitorStatus;
  pingIntervalMinutes: number;
  screenshotIntervalMinutes: number;
  waitAfterLoadMs: number;
  fullPage: boolean;
  maxScreenshots: number;
  createdAt: string;
  updatedAt: string;
  lastPingAt: string | null;
  nextPingAt: string | null;
  lastScreenshotAt: string | null;
  nextScreenshotAt: string | null;
  lastHttpStatus: number | null;
  lastLatencyMs: number | null;
  lastError: string | null;
  totalPings: number;
  successfulPings: number;
  totalScreenshots: number;
  isRunningPing: boolean;
  isRunningScreenshot: boolean;
  recentPings: PingPoint[];
  screenshots: ScreenshotRecord[];
}

export interface ActivityLog {
  id: string;
  monitorId: string;
  monitorName: string;
  monitorUrl: string;
  type: 'ping' | 'screenshot' | 'system';
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  message: string;
  timestamp: string;
  screenshotUrl?: string;
}

export interface RunnerInfo {
  startedAt: string;
  uptimeSeconds: number;
  browserAvailable: boolean;
  browserPath: string | null;
  tickIntervalSeconds: number;
  appUrl: string;
}

export interface DashboardState {
  monitors: Monitor[];
  logs: ActivityLog[];
  runnerInfo: RunnerInfo;
}

export interface CreateMonitorPayload {
  url: string;
  name?: string;
  pingIntervalMinutes: number;
  screenshotIntervalMinutes: number;
  waitAfterLoadMs?: number;
  fullPage?: boolean;
  maxScreenshots?: number;
  runImmediately?: boolean;
}

export interface UpdateMonitorPayload {
  name?: string;
  enabled?: boolean;
  pingIntervalMinutes?: number;
  screenshotIntervalMinutes?: number;
  waitAfterLoadMs?: number;
  fullPage?: boolean;
  maxScreenshots?: number;
}
