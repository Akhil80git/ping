import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { Monitor, ScreenshotRecord, UpdateMonitorPayload } from '../types';
import {
  formatBytes,
  formatDurationMs,
  formatRelativeCountdown,
  formatRelativePast,
  formatTimestamp,
  isSafeHttpUrl,
} from '../utils/format';

interface MonitorInspectorProps {
  monitor: Monitor;
  nowMs: number;
  onPingNow: (id: string) => Promise<void>;
  onCaptureNow: (id: string) => Promise<void>;
  onUpdate: (id: string, payload: UpdateMonitorPayload) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpenLightbox: (shots: ScreenshotRecord[], index: number) => void;
}

export function StatusLabel({ monitor }: { monitor: Monitor }) {
  if (monitor.isRunningScreenshot) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
        <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        Capturing Page
      </span>
    );
  }
  if (monitor.isRunningPing) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
        <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        Pinging
      </span>
    );
  }
  if (!monitor.enabled || monitor.status === 'paused') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
        Paused
      </span>
    );
  }
  if (monitor.status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        Error
      </span>
    );
  }
  if (monitor.status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        Active
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
      Scheduled
    </span>
  );
}

export function MonitorInspector({
  monitor,
  nowMs,
  onPingNow,
  onCaptureNow,
  onUpdate,
  onDelete,
  onOpenLightbox,
}: MonitorInspectorProps) {
  const [pingInput, setPingInput] = useState(monitor.pingIntervalMinutes);
  const [shotInput, setShotInput] = useState(monitor.screenshotIntervalMinutes);
  const [fullPageInput, setFullPageInput] = useState(monitor.fullPage);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setPingInput(monitor.pingIntervalMinutes);
    setShotInput(monitor.screenshotIntervalMinutes);
    setFullPageInput(monitor.fullPage);
    setConfirmDelete(false);
  }, [monitor.id, monitor.pingIntervalMinutes, monitor.screenshotIntervalMinutes, monitor.fullPage]);

  const latestShot = monitor.screenshots[0] ?? null;
  const scheduleDirty =
    pingInput !== monitor.pingIntervalMinutes ||
    shotInput !== monitor.screenshotIntervalMinutes ||
    fullPageInput !== monitor.fullPage;

  const handleSaveSchedule = async () => {
    setSavingSchedule(true);
    await onUpdate(monitor.id, {
      pingIntervalMinutes: pingInput,
      screenshotIntervalMinutes: shotInput,
      fullPage: fullPageInput,
    });
    setSavingSchedule(false);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-200 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-slate-900 truncate">{monitor.name}</h2>
              <StatusLabel monitor={monitor} />
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 font-mono">
              {isSafeHttpUrl(monitor.url) ? (
                <a
                  href={monitor.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-sky-700 hover:underline truncate max-w-md"
                >
                  {monitor.url}
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span>{monitor.url}</span>
              )}
              <span aria-hidden="true">·</span>
              <span>HTTP {monitor.lastHttpStatus ?? '—'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatDurationMs(monitor.lastLatencyMs)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onPingNow(monitor.id)}
              disabled={monitor.isRunningPing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              {monitor.isRunningPing ? 'Pinging...' : 'Ping Now'}
            </button>

            <button
              type="button"
              onClick={() => void onCaptureNow(monitor.id)}
              disabled={monitor.isRunningScreenshot}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              {monitor.isRunningScreenshot ? 'Opening Page...' : 'Capture Screenshot'}
            </button>

            <button
              type="button"
              onClick={() => void onUpdate(monitor.id, { enabled: !monitor.enabled })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {monitor.enabled ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Resume
                </>
              )}
            </button>

            {confirmDelete ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void onDelete(monitor.id)}
                  className="px-3 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete monitor"
                className="p-2 text-slate-400 hover:text-red-600 border border-slate-200 hover:border-red-200 rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {monitor.lastError && (
          <div className="px-3.5 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
            Last run error: {monitor.lastError}
          </div>
        )}
      </div>

      {/* Latest Screenshot Frame */}
      <div className="p-6 border-b border-slate-200">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900">Latest Captured Page</h3>
          {latestShot && (
            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
              <span>{formatRelativePast(latestShot.capturedAt, nowMs)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(latestShot.fileSizeBytes)}</span>
              <a
                href={latestShot.urlPath}
                download={latestShot.filename}
                className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-sans font-medium"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                PNG
              </a>
              <button
                type="button"
                onClick={() => onOpenLightbox(monitor.screenshots, 0)}
                className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-sans font-medium"
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                Expand
              </button>
            </div>
          )}
        </div>

        {latestShot ? (
          <button
            type="button"
            onClick={() => onOpenLightbox(monitor.screenshots, 0)}
            className="group relative block w-full aspect-[16/10] bg-slate-100 border border-slate-200 rounded-lg overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
          >
            <img
              src={latestShot.urlPath}
              alt={`${monitor.name} captured at ${formatTimestamp(latestShot.capturedAt)}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.01]"
            />
            <div className="absolute inset-x-0 bottom-0 px-4 py-2.5 bg-gradient-to-t from-slate-950/80 via-slate-950/40 to-transparent text-white flex items-center justify-between gap-4">
              <span className="text-xs font-medium truncate">{latestShot.pageTitle || monitor.url}</span>
              <span className="text-xs font-mono tabular-nums text-slate-200 shrink-0">
                {formatTimestamp(latestShot.capturedAt)}
              </span>
            </div>
          </button>
        ) : (
          <div className="w-full aspect-[16/10] bg-slate-50 border border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center p-6 text-center">
            <Camera className="w-7 h-7 text-slate-400 mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">
              {monitor.isRunningScreenshot ? 'Opening URL in headless browser...' : 'No screenshot captured yet'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              {monitor.isRunningScreenshot
                ? 'Waking up the backend and waiting for the page to render.'
                : 'Click Capture Screenshot above to open this URL and save a live PNG snapshot.'}
            </p>
          </div>
        )}

        {monitor.screenshots.length > 1 && (
          <div className="mt-4">
            <p className="text-xs font-medium text-slate-500 mb-2">
              Recent Snapshots ({monitor.screenshots.length} stored)
            </p>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {monitor.screenshots.slice(0, 6).map((shot, idx) => (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => onOpenLightbox(monitor.screenshots, idx)}
                  className="group relative aspect-[16/10] rounded-md overflow-hidden border border-slate-200 hover:border-slate-400 bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
                >
                  <img
                    src={shot.urlPath}
                    alt={`Snapshot ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                  <span className="sr-only">Open snapshot from {formatTimestamp(shot.capturedAt)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inline Schedule Controls + Latency History */}
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">24/7 Schedule Settings</h3>
            {scheduleDirty && (
              <button
                type="button"
                onClick={() => void handleSaveSchedule()}
                disabled={savingSchedule}
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors"
              >
                {savingSchedule ? 'Saving...' : 'Save Schedule'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-ping-mins" className="block text-xs text-slate-500 mb-1">
                Keep-Alive Ping (min)
              </label>
              <input
                id="edit-ping-mins"
                type="number"
                min={0}
                max={1440}
                value={pingInput}
                onChange={(e) => setPingInput(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md text-slate-900"
              />
              <p className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                Next: {formatRelativeCountdown(monitor.nextPingAt, nowMs, monitor.enabled)}
              </p>
            </div>

            <div>
              <label htmlFor="edit-shot-mins" className="block text-xs text-slate-500 mb-1">
                Screenshot Every (min)
              </label>
              <input
                id="edit-shot-mins"
                type="number"
                min={0}
                max={1440}
                value={shotInput}
                onChange={(e) => setShotInput(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md text-slate-900"
              />
              <p className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                Next: {formatRelativeCountdown(monitor.nextScreenshotAt, nowMs, monitor.enabled)}
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={fullPageInput}
              onChange={(e) => setFullPageInput(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-slate-900"
            />
            Capture full scrollable page instead of 1280×800 viewport
          </label>
        </div>

        <div className="p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Ping Response History</h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {monitor.successfulPings}/{monitor.totalPings} ok
            </span>
          </div>

          {monitor.recentPings.length > 0 ? (
            <>
              <div className="flex items-end gap-1 h-16 pt-2">
                {[...monitor.recentPings]
                  .slice(0, 24)
                  .reverse()
                  .map((p, i) => {
                    const maxMs = Math.max(1000, ...monitor.recentPings.map((r) => r.latencyMs));
                    const heightPct = Math.max(14, Math.min(100, Math.round((p.latencyMs / maxMs) * 100)));
                    const barColor = !p.ok
                      ? 'bg-red-500'
                      : p.coldStart
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';
                    return (
                      <div
                        key={`${p.timestamp}-${i}`}
                        title={`${formatTimestamp(p.timestamp)} · HTTP ${p.httpStatus ?? 'ERR'} · ${formatDurationMs(p.latencyMs)}`}
                        className={`flex-1 rounded-t-sm ${barColor} transition-all`}
                        style={{ height: `${heightPct}%` }}
                      />
                    );
                  })}
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span>Older</span>
                <span>Green &lt;4s · Amber cold-start · Red error</span>
                <span>Latest</span>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500 py-4">No ping history recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
