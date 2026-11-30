import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import type { ScreenshotRecord } from '../types';
import { formatBytes, formatDurationMs, formatTimestamp } from '../utils/format';

interface ScreenshotLightboxProps {
  shots: ScreenshotRecord[];
  activeIndex: number | null;
  onClose: () => void;
  onSelectIndex: (idx: number) => void;
}

export function ScreenshotLightbox({ shots, activeIndex, onClose, onSelectIndex }: ScreenshotLightboxProps) {
  if (activeIndex === null || !shots[activeIndex]) return null;

  const shot = shots[activeIndex];
  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < shots.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Screenshot preview"
    >
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 text-white">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold truncate">{shot.pageTitle || shot.filename}</h3>
          <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
            {formatTimestamp(shot.capturedAt)} · HTTP {shot.httpStatus ?? '—'} · {formatDurationMs(shot.loadTimeMs)} ·{' '}
            {formatBytes(shot.fileSizeBytes)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={shot.urlPath}
            download={shot.filename}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download PNG
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close screenshot preview"
            className="p-2 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 flex items-center justify-center p-4 sm:p-8 overflow-auto">
        {hasPrev && (
          <button
            type="button"
            onClick={() => onSelectIndex(activeIndex - 1)}
            aria-label="Previous screenshot"
            className="absolute left-4 top-1/2 -translate-y-1/2 p-2.5 rounded-lg bg-slate-900/90 text-white border border-slate-700 hover:bg-slate-800 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={shot.urlPath}
          alt={shot.pageTitle || 'Captured website screenshot'}
          referrerPolicy="no-referrer"
          className="max-w-full max-h-full object-contain rounded-lg border border-slate-700 bg-white shadow-2xl"
        />

        {hasNext && (
          <button
            type="button"
            onClick={() => onSelectIndex(activeIndex + 1)}
            aria-label="Next screenshot"
            className="absolute right-4 top-1/2 -translate-y-1/2 p-2.5 rounded-lg bg-slate-900/90 text-white border border-slate-700 hover:bg-slate-800 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}
