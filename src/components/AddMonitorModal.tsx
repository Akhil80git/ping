import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CreateMonitorPayload } from '../types';

interface AddMonitorModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: CreateMonitorPayload) => Promise<{ ok: boolean; error?: string }>;
}

const PING_PRESETS = [
  { label: 'Off', value: 0 },
  { label: '1m', value: 1 },
  { label: '5m', value: 5 },
  { label: '10m', value: 10 },
  { label: '14m (Render)', value: 14 },
];

const SCREENSHOT_PRESETS = [
  { label: 'Off', value: 0 },
  { label: '5m', value: 5 },
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '60m', value: 60 },
];

export function AddMonitorModal({ open, onClose, onCreate }: AddMonitorModalProps) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [pingIntervalMinutes, setPingIntervalMinutes] = useState(10);
  const [screenshotIntervalMinutes, setScreenshotIntervalMinutes] = useState(15);
  const [waitAfterLoadMs, setWaitAfterLoadMs] = useState(2000);
  const [fullPage, setFullPage] = useState(false);
  const [maxScreenshots, setMaxScreenshots] = useState(30);
  const [runImmediately, setRunImmediately] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await onCreate({
      url,
      name: name.trim() || undefined,
      pingIntervalMinutes,
      screenshotIntervalMinutes,
      waitAfterLoadMs,
      fullPage,
      maxScreenshots,
      runImmediately,
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Could not create monitor.');
      return;
    }

    setUrl('');
    setName('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-monitor-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="add-monitor-title" className="text-base font-semibold text-slate-900">
              Add Render or Backend URL Monitor
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Schedules server-side keep-alive pings and headless browser screenshots 24/7.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="monitor-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Target URL
              </label>
              <input
                id="monitor-url"
                type="text"
                required
                placeholder="https://my-backend.onrender.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
              />
            </div>

            <div>
              <label htmlFor="monitor-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Label (optional)
              </label>
              <input
                id="monitor-name"
                type="text"
                placeholder="API Server"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Keep-Alive Ping Interval (minutes)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {PING_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setPingIntervalMinutes(preset.value)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      pingIntervalMinutes === preset.value
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={0}
                max={1440}
                value={pingIntervalMinutes}
                onChange={(e) => setPingIntervalMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Screenshot Capture Interval (minutes)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {SCREENSHOT_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setScreenshotIntervalMinutes(preset.value)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      screenshotIntervalMinutes === preset.value
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={0}
                max={1440}
                value={screenshotIntervalMinutes}
                onChange={(e) =>
                  setScreenshotIntervalMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 border-t border-slate-100">
            <div>
              <label htmlFor="wait-after-load" className="block text-xs font-medium text-slate-700 mb-1.5">
                Render Wait Delay
              </label>
              <select
                id="wait-after-load"
                value={waitAfterLoadMs}
                onChange={(e) => setWaitAfterLoadMs(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value={0}>0s (Fastest)</option>
                <option value={2000}>2s (Recommended)</option>
                <option value={5000}>5s (Heavy SPA)</option>
              </select>
            </div>

            <div>
              <label htmlFor="capture-mode" className="block text-xs font-medium text-slate-700 mb-1.5">
                Capture Frame
              </label>
              <select
                id="capture-mode"
                value={fullPage ? 'full' : 'viewport'}
                onChange={(e) => setFullPage(e.target.value === 'full')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="viewport">1280×800 Viewport</option>
                <option value="full">Full Scrollable Page</option>
              </select>
            </div>

            <div>
              <label htmlFor="max-shots" className="block text-xs font-medium text-slate-700 mb-1.5">
                Max Saved Shots
              </label>
              <select
                id="max-shots"
                value={maxScreenshots}
                onChange={(e) => setMaxScreenshots(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value={15}>15 shots</option>
                <option value={30}>30 shots</option>
                <option value={60}>60 shots</option>
                <option value={100}>100 shots</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={runImmediately}
              onChange={(e) => setRunImmediately(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-sky-600"
            />
            Open page, wake backend, and capture first screenshot immediately
          </label>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {submitting ? 'Scheduling...' : 'Start 24/7 Monitor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
