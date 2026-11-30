import { useMemo, useState } from 'react';
import { Camera, Download, Search, Trash2 } from 'lucide-react';
import type { Monitor, ScreenshotRecord } from '../types';
import { formatBytes, formatDurationMs, formatTimestamp } from '../utils/format';

interface ScreenshotsGalleryProps {
  monitors: Monitor[];
  onOpenLightbox: (shots: ScreenshotRecord[], index: number) => void;
  onDeleteScreenshot: (monitorId: string, shotId: string) => Promise<void>;
}

interface FlattenedShot {
  shot: ScreenshotRecord;
  monitorName: string;
  monitorUrl: string;
}

export function ScreenshotsGallery({
  monitors,
  onOpenLightbox,
  onDeleteScreenshot,
}: ScreenshotsGalleryProps) {
  const [selectedMonitorId, setSelectedMonitorId] = useState<string>('all');
  const [query, setQuery] = useState('');

  const items = useMemo<FlattenedShot[]>(() => {
    const q = query.trim().toLowerCase();
    const all: FlattenedShot[] = [];
    for (const m of monitors) {
      if (selectedMonitorId !== 'all' && m.id !== selectedMonitorId) continue;
      for (const shot of m.screenshots) {
        if (
          q &&
          !m.name.toLowerCase().includes(q) &&
          !m.url.toLowerCase().includes(q) &&
          !shot.pageTitle.toLowerCase().includes(q)
        ) {
          continue;
        }
        all.push({ shot, monitorName: m.name, monitorUrl: m.url });
      }
    }
    return all.sort((a, b) => Date.parse(b.shot.capturedAt) - Date.parse(a.shot.capturedAt));
  }, [monitors, selectedMonitorId, query]);

  const flatShots = useMemo(() => items.map((i) => i.shot), [items]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter screenshots by URL, service name, or page title..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="gallery-monitor-filter" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Service
          </label>
          <select
            id="gallery-monitor-filter"
            value={selectedMonitorId}
            onChange={(e) => setSelectedMonitorId(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
          >
            <option value="all">All Monitors ({monitors.length})</option>
            {monitors.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.screenshots.length})
              </option>
            ))}
          </select>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Camera className="w-8 h-8 text-slate-400 mx-auto mb-3" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">No Screenshots Found</h3>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            {monitors.length === 0
              ? 'Add a Render or backend URL monitor first to start automatic scheduled page captures.'
              : 'No captured screenshots match your filter yet. Trigger a capture from the Monitors tab or wait for the next interval.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map(({ shot, monitorName }, idx) => (
            <div key={shot.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <button
                type="button"
                onClick={() => onOpenLightbox(flatShots, idx)}
                className="relative aspect-[16/10] bg-slate-100 border-b border-slate-200 overflow-hidden text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
              >
                <img
                  src={shot.urlPath}
                  alt={`${monitorName} snapshot`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                />
              </button>

              <div className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{monitorName}</p>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{shot.pageTitle || 'Untitled page'}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-1.5">
                    {formatTimestamp(shot.capturedAt)} · HTTP {shot.httpStatus ?? '—'} · {formatDurationMs(shot.loadTimeMs)} ·{' '}
                    {formatBytes(shot.fileSizeBytes)}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={shot.urlPath}
                    download={shot.filename}
                    aria-label="Download screenshot"
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void onDeleteScreenshot(shot.monitorId, shot.id)}
                    aria-label="Delete screenshot"
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
