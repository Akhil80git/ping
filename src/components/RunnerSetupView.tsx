import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Globe, Server } from 'lucide-react';
import type { RunnerInfo } from '../types';
import { formatTimestamp, formatUptime } from '../utils/format';

interface RunnerSetupViewProps {
  mode: 'server' | 'browser';
  backendUrl: string;
  runnerInfo: RunnerInfo | null;
  activeMonitorCount: number;
  onConnectBackend: (url: string) => Promise<{ ok: boolean; error?: string }>;
}

export function RunnerSetupView({
  mode,
  backendUrl,
  runnerInfo,
  activeMonitorCount,
  onConnectBackend,
}: RunnerSetupViewProps) {
  const [copied, setCopied] = useState(false);
  const [remoteInput, setRemoteInput] = useState(backendUrl);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectSuccess, setConnectSuccess] = useState<string | null>(null);

  useEffect(() => {
    setRemoteInput(backendUrl);
  }, [backendUrl]);

  const effectiveOrigin = backendUrl || runnerInfo?.appUrl || window.location.origin;
  const healthUrl = `${effectiveOrigin.replace(/\/+$/, '')}/api/health`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(healthUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleConnect = async (e: FormEvent) => {
    e.preventDefault();
    setConnectError(null);
    setConnectSuccess(null);
    setConnecting(true);
    const res = await onConnectBackend(remoteInput.trim());
    setConnecting(false);
    if (!res.ok) {
      setConnectError(res.error || 'Could not reach /api/health at that URL.');
      return;
    }
    setConnectSuccess(
      remoteInput.trim()
        ? 'Connected to 24/7 backend server.'
        : 'Switched back to local origin / browser mode.',
    );
  };

  const handleDisconnect = async () => {
    setConnectError(null);
    setConnectSuccess(null);
    setRemoteInput('');
    await onConnectBackend('');
    setConnectSuccess('Cleared remote backend URL.');
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-slate-100 text-slate-700 shrink-0">
            {mode === 'server' ? (
              <Server className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Globe className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {mode === 'server'
                ? '24/7 Server Backend Connected'
                : 'Browser Runner Mode Active (Static Host Detected)'}
            </h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              {mode === 'server'
                ? `Your monitor schedules and PNG screenshots are running on the Node.js backend every ${runnerInfo?.tickIntervalSeconds ?? 10}s, even after you close this browser tab.`
                : 'This frontend is hosted on a static CDN (like Netlify) without a Node backend at this domain. Pings and screenshots work cleanly while this browser tab stays open. To keep monitors running 24/7 even after closing your browser, deploy the Node backend (e.g. on Render) and connect its URL below.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/50">
          <div className="p-4">
            <p className="text-xs text-slate-500">Execution Mode</p>
            <p className="text-base font-semibold text-slate-900 mt-1">
              {mode === 'server' ? '24/7 Node Server' : 'Browser Tab'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              {mode === 'server' && runnerInfo
                ? `Uptime ${formatUptime(runnerInfo.uptimeSeconds)}`
                : 'Active while tab open'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-500">Screenshot Engine</p>
            <p className="text-base font-semibold text-slate-900 mt-1">
              {mode === 'server'
                ? runnerInfo?.browserAvailable
                  ? 'Headless Chromium'
                  : 'Unavailable'
                : 'Cloud Snapshot API'}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate font-mono">
              {mode === 'server'
                ? runnerInfo?.startedAt
                  ? `Booted ${formatTimestamp(runnerInfo.startedAt)}`
                  : 'Server PNG capture'
                : '1280×800 live PNG'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-500">Scheduled Monitors</p>
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {activeMonitorCount} active
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'server' ? 'Persisted to server disk' : 'Saved in browser storage'}
            </p>
          </div>
        </div>
      </div>

      {/* Connect Remote Backend URL (for Netlify -> Render setup) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Connect Remote 24/7 Backend Server (Optional)
          </h3>
          <p className="text-sm text-slate-600 mt-1">
            If you host this frontend on Netlify and deploy the Node backend (<code className="font-mono text-xs">server.ts</code>) on Render, Railway, or a VPS, paste your backend URL here so Netlify controls your 24/7 server.
          </p>
        </div>

        <form onSubmit={handleConnect} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="url"
            value={remoteInput}
            onChange={(e) => setRemoteInput(e.target.value)}
            placeholder="https://your-renderpulse-backend.onrender.com"
            className="flex-1 px-3.5 py-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
          <button
            type="submit"
            disabled={connecting}
            className="px-4 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {connecting ? 'Checking...' : 'Test & Connect'}
          </button>
          {backendUrl && (
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Disconnect
            </button>
          )}
        </form>

        {connectError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {connectError}
          </p>
        )}
        {connectSuccess && (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {connectSuccess}
          </p>
        )}
      </div>

      {/* Deploy & Keep-Alive Guide */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">
          Deploying as a 24/7 Web Service &amp; Keeping It Awake
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          To run the scheduler after closing your browser, deploy this project as a <strong>Node Web Service</strong> (not a static site) using build command{' '}
          <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">npm install && npm run build</code>{' '}
          and start command{' '}
          <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">npm start</code>. If the host sleeps on zero incoming traffic, ping this health endpoint every 5 minutes from a free cron job:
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
