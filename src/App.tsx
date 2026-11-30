import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Camera,
  Clock,
  Pause,
  Play,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { ActivityLogView } from './components/ActivityLogView';
import { AddMonitorModal } from './components/AddMonitorModal';
import { MonitorInspector, StatusLabel } from './components/MonitorInspector';
import { RunnerSetupView } from './components/RunnerSetupView';
import { ScreenshotLightbox } from './components/ScreenshotLightbox';
import { ScreenshotsGallery } from './components/ScreenshotsGallery';
import { TopBar, type ActiveTab } from './components/TopBar';
import type {
  ActivityLog,
  CreateMonitorPayload,
  DashboardState,
  Monitor,
  RunnerInfo,
  ScreenshotRecord,
  UpdateMonitorPayload,
} from './types';
import {
  formatDurationMs,
  formatIntervalLabel,
  formatRelativeCountdown,
  formatRelativePast,
} from './utils/format';

export default function App() {
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [runnerInfo, setRunnerInfo] = useState<RunnerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('monitors');
  const [selectedMonitorId, setSelectedMonitorId] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  // Quick-add bar state for fast 1-step entry when landing on the dashboard
  const [quickUrl, setQuickUrl] = useState('');
  const [quickPingMins, setQuickPingMins] = useState(10);
  const [quickShotMins, setQuickShotMins] = useState(15);
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Lightbox state
  const [lightboxShots, setLightboxShots] = useState<ScreenshotRecord[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Live 1s clock for countdown timers
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as DashboardState;
      setMonitors(data.monitors);
      setLogs(data.logs);
      setRunnerInfo(data.runnerInfo);
      setFetchError(null);
      setSelectedMonitorId((prev) => {
        if (prev && data.monitors.some((m) => m.id === prev)) return prev;
        return data.monitors[0]?.id ?? null;
      });
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unable to reach monitor server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchState();
    const poll = setInterval(() => {
      void fetchState();
    }, 3000);
    return () => clearInterval(poll);
  }, [fetchState]);

  useEffect(() => {
    const ticker = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(ticker);
  }, []);

  const handleCreateMonitor = useCallback(
    async (payload: CreateMonitorPayload): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/monitors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { monitor?: Monitor; error?: string };
        if (!res.ok || !data.monitor) {
          return { ok: false, error: data.error || 'Failed to add monitor.' };
        }
        setSelectedMonitorId(data.monitor.id);
        await fetchState();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    [fetchState],
  );

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    setQuickSubmitting(true);
    const res = await handleCreateMonitor({
      url: quickUrl,
      pingIntervalMinutes: quickPingMins,
      screenshotIntervalMinutes: quickShotMins,
      waitAfterLoadMs: 2000,
      fullPage: false,
      maxScreenshots: 30,
      runImmediately: true,
    });
    setQuickSubmitting(false);
    if (!res.ok) {
      setQuickError(res.error || 'Invalid URL or interval.');
      return;
    }
    setQuickUrl('');
  };

  const handleUpdateMonitor = useCallback(
    async (id: string, payload: UpdateMonitorPayload) => {
      await fetch(`/api/monitors/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      await fetchState();
    },
    [fetchState],
  );

  const handleDeleteMonitor = useCallback(
    async (id: string) => {
      await fetch(`/api/monitors/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await fetchState();
    },
    [fetchState],
  );

  const handlePingNow = useCallback(
    async (id: string) => {
      await fetch(`/api/monitors/${encodeURIComponent(id)}/ping`, {
        method: 'POST',
      });
      await fetchState();
    },
    [fetchState],
  );

  const handleCaptureNow = useCallback(
    async (id: string) => {
      await fetch(`/api/monitors/${encodeURIComponent(id)}/screenshot`, {
        method: 'POST',
      });
      await fetchState();
    },
    [fetchState],
  );

  const handleDeleteScreenshot = useCallback(
    async (monitorId: string, shotId: string) => {
      await fetch(`/api/screenshots/${encodeURIComponent(monitorId)}/${encodeURIComponent(shotId)}`, {
        method: 'DELETE',
      });
      await fetchState();
    },
    [fetchState],
  );

  const handleOpenLightbox = useCallback((shots: ScreenshotRecord[], index: number) => {
    setLightboxShots(shots);
    setLightboxIndex(index);
  }, []);

  const selectedMonitor = useMemo(
    () => monitors.find((m) => m.id === selectedMonitorId) ?? monitors[0] ?? null,
    [monitors, selectedMonitorId],
  );

  const summaryStats = useMemo(() => {
    const activeCount = monitors.filter((m) => m.enabled).length;
    const totalPings = monitors.reduce((acc, m) => acc + m.totalPings, 0);
    const totalShots = monitors.reduce((acc, m) => acc + m.totalScreenshots, 0);
    const latencies = monitors.map((m) => m.lastLatencyMs).filter((v): v is number => v !== null);
    const avgLatency = latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : null;
    return { activeCount, totalPings, totalShots, avgLatency };
  }, [monitors]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAddModal={() => setAddModalOpen(true)}
      />

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {fetchError && (
          <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
            Connection warning: {fetchError}
          </div>
        )}

        {/* Quick-Add URL + Interval Bar */}
        {activeTab === 'monitors' && (
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-lg">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 text-balance">
                  Keep Render &amp; Backend URLs Awake 24/7
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Enter any URL and set your ping and screenshot intervals. The server runs your schedule continuously
                  even after you close this page.
                </p>
              </div>

              <form onSubmit={handleQuickAdd} className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 flex-1 lg:max-w-3xl">
                <div className="flex-1 min-w-[200px]">
                  <label htmlFor="quick-url" className="block text-xs font-medium text-slate-600 mb-1">
                    Render or Backend URL
                  </label>
                  <input
                    id="quick-url"
                    type="text"
                    required
                    value={quickUrl}
                    onChange={(e) => setQuickUrl(e.target.value)}
                    placeholder="https://your-service.onrender.com"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                <div className="w-full sm:w-32">
                  <label htmlFor="quick-ping" className="block text-xs font-medium text-slate-600 mb-1">
                    Ping Every
                  </label>
                  <select
                    id="quick-ping"
                    value={quickPingMins}
                    onChange={(e) => setQuickPingMins(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  >
                    <option value={1}>1 min</option>
                    <option value={5}>5 min</option>
                    <option value={10}>10 min</option>
                    <option value={14}>14 min</option>
                    <option value={30}>30 min</option>
                    <option value={0}>Off</option>
                  </select>
                </div>

                <div className="w-full sm:w-36">
                  <label htmlFor="quick-shot" className="block text-xs font-medium text-slate-600 mb-1">
                    Screenshot Every
                  </label>
                  <select
                    id="quick-shot"
                    value={quickShotMins}
                    onChange={(e) => setQuickShotMins(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
                  >
                    <option value={1}>1 min</option>
                    <option value={5}>5 min</option>
                    <option value={15}>15 min</option>
                    <option value={30}>30 min</option>
                    <option value={60}>1 hour</option>
                    <option value={0}>Off</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={quickSubmitting}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 h-[38px]"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  {quickSubmitting ? 'Starting...' : 'Activate 24/7'}
                </button>
              </form>
            </div>

            {quickError && (
              <p className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {quickError}
              </p>
            )}
          </section>
        )}

        {/* 4-Column Summary Strip */}
        <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Active Monitors</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {summaryStats.activeCount}
              <span className="text-sm font-normal text-slate-400"> / {monitors.length}</span>
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Keep-Alive Pings</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {summaryStats.totalPings}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Saved Screenshots</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {summaryStats.totalShots}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Average Load Time</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatDurationMs(summaryStats.avgLatency)}
            </p>
          </div>
        </section>

        {/* Active Tab Viewport */}
        {activeTab === 'monitors' && (
          <>
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Loading server-side monitors...
              </div>
            ) : monitors.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <Camera className="w-9 h-9 text-slate-400 mx-auto mb-3" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">No URL Monitors Running Yet</h2>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  Paste your Render or backend URL above and choose how often you want keep-alive pings and full page
                  screenshots captured.
                </p>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Configure Detailed Monitor
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Monitor List */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Monitored Endpoints</h2>
                    <button
                      type="button"
                      onClick={() => void fetchState()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Refresh
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {monitors.map((m) => {
                      const isSelected = selectedMonitor?.id === m.id;
                      const thumb = m.screenshots[0]?.urlPath;
                      return (
                        <div
                          key={m.id}
                          onClick={() => setSelectedMonitorId(m.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedMonitorId(m.id);
                            }
                          }}
                          className={`p-4 cursor-pointer transition-colors flex items-start gap-3.5 ${
                            isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/60'
                          }`}
                        >
                          <div className="w-20 aspect-[16/10] rounded-md overflow-hidden border border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={`${m.name} preview`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover object-top"
                              />
                            ) : (
                              <Camera className="w-4 h-4 text-slate-400" aria-hidden="true" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-900 truncate">{m.name}</p>
                              <StatusLabel monitor={m} />
                            </div>
                            <p className="text-xs font-mono text-slate-500 truncate mt-0.5">{m.url}</p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 font-mono tabular-nums mt-2">
                              <span>Ping {formatIntervalLabel(m.pingIntervalMinutes)}</span>
                              <span aria-hidden="true">·</span>
                              <span>Shot {formatIntervalLabel(m.screenshotIntervalMinutes)}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Next {formatRelativeCountdown(m.nextScreenshotAt || m.nextPingAt, nowMs, m.enabled)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-2.5" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => void handlePingNow(m.id)}
                                disabled={m.isRunningPing}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded"
                              >
                                <Activity className="w-3 h-3" aria-hidden="true" />
                                Ping
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCaptureNow(m.id)}
                                disabled={m.isRunningScreenshot}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded"
                              >
                                <Camera className="w-3 h-3" aria-hidden="true" />
                                Screenshot
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleUpdateMonitor(m.id, { enabled: !m.enabled })}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded"
                              >
                                {m.enabled ? (
                                  <>
                                    <Pause className="w-3 h-3" aria-hidden="true" />
                                    Pause
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3" aria-hidden="true" />
                                    Resume
                                  </>
                                )}
                              </button>
                              <span className="ml-auto text-[11px] font-mono tabular-nums text-slate-400 flex items-center gap-1">
                                <Clock className="w-3 h-3" aria-hidden="true" />
                                {formatRelativePast(m.lastScreenshotAt || m.lastPingAt, nowMs)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Detail Inspector */}
                <div className="lg:col-span-7">
                  {selectedMonitor && (
                    <MonitorInspector
                      monitor={selectedMonitor}
                      nowMs={nowMs}
                      onPingNow={handlePingNow}
                      onCaptureNow={handleCaptureNow}
                      onUpdate={handleUpdateMonitor}
                      onDelete={handleDeleteMonitor}
                      onOpenLightbox={handleOpenLightbox}
                    />
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'screenshots' && (
          <ScreenshotsGallery
            monitors={monitors}
            onOpenLightbox={handleOpenLightbox}
            onDeleteScreenshot={handleDeleteScreenshot}
          />
        )}

        {activeTab === 'logs' && <ActivityLogView logs={logs} />}

        {activeTab === 'setup' && (
          <RunnerSetupView runnerInfo={runnerInfo} activeMonitorCount={summaryStats.activeCount} />
        )}
      </main>

      <AddMonitorModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreate={handleCreateMonitor}
      />

      <ScreenshotLightbox
        shots={lightboxShots}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onSelectIndex={setLightboxIndex}
      />
    </div>
  );
}
