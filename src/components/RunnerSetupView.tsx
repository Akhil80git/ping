import { useState } from 'react';
import { Check, Copy, Server } from 'lucide-react';
import type { RunnerInfo } from '../types';
import { formatTimestamp, formatUptime } from '../utils/format';

interface RunnerSetupViewProps {
  runnerInfo: RunnerInfo | null;
  activeMonitorCount: number;
}

export function RunnerSetupView({ runnerInfo, activeMonitorCount }: RunnerSetupViewProps) {
  const [copied, setCopied] = useState(false);

  const healthUrl = `${runnerInfo?.appUrl || window.location.origin}/api/health`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(healthUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700 shrink-0">
            <Server className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              How 24/7 Background Execution Works
            </h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Your monitor schedules and PNG screenshots live on the Node.js backend, not inside your browser tab.
              Once you add a Render URL and set its ping &amp; screenshot intervals, the server ticks every{' '}
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {runnerInfo?.tickIntervalSeconds ?? 10}s
              </span>{' '}
              and runs jobs even after you close the browser or shut down your computer.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/50">
          <div className="p-4">
            <p className="text-xs text-slate-500">Backend Uptime</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {runnerInfo ? formatUptime(runnerInfo.uptimeSeconds) : '—'}
            </p>
            {runnerInfo && (
              <p className="text-xs text-slate-500 mt-0.5 font-mono">
                Started {formatTimestamp(runnerInfo.startedAt)}
              </p>
            )}
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-500">Headless Chromium Engine</p>
            <p className="text-base font-semibold text-slate-900 mt-1">
              {runnerInfo?.browserAvailable ? 'Ready' : 'Unavailable'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate font-mono">
              {runnerInfo?.browserAvailable ? '1280×800 PNG capture active' : 'Ping-only fallback mode'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-500">Scheduled Monitors</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {activeMonitorCount} active
            </p>
            <p className="text-xs text-slate-500 mt-0.5">Persisted to server disk</p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">
          Keeping This Monitor Host Awake 24/7
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          If you deploy this application on an always-on VPS or VM, the scheduler runs non-stop on its own. If you
          host it on a serverless or free-tier container (such as Render Free or Cloud Run scale-to-zero) that sleeps
          when there is zero incoming traffic, point an external uptime cron (like cron-job.org or GitHub Actions) at
          the health endpoint below every 5 minutes so the runner container never hibernates:
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <code className="flex-1 px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 overflow-x-auto whitespace-nowrap">
            {healthUrl}
          </code>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied URL
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy Health URL
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
