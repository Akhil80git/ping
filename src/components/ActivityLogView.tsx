import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, Camera, CheckCircle2 } from 'lucide-react';
import type { ActivityLog } from '../types';
import { formatDurationMs, formatTimestamp } from '../utils/format';

interface ActivityLogViewProps {
  logs: ActivityLog[];
}

type LogFilter = 'all' | 'screenshot' | 'ping' | 'errors';

export function ActivityLogView({ logs }: ActivityLogViewProps) {
  const [filter, setFilter] = useState<LogFilter>('all');

  const filteredLogs = useMemo(() => {
    return logs.filter((entry) => {
      if (filter === 'screenshot') return entry.type === 'screenshot';
      if (filter === 'ping') return entry.type === 'ping';
      if (filter === 'errors') return !entry.ok;
      return true;
    });
  }, [logs, filter]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Server-Side Execution Log</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Recorded automatically by the background scheduler even when your browser tab is closed.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { id: 'all', label: 'All Events' },
              { id: 'screenshot', label: 'Screenshots' },
              { id: 'ping', label: 'Pings' },
              { id: 'errors', label: 'Errors' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="p-12 text-center">
          <Activity className="w-7 h-7 text-slate-400 mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-700">No execution events match this filter</p>
          <p className="text-xs text-slate-500 mt-1">
            Scheduled pings and headless browser captures will appear here in real time.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4 whitespace-nowrap">Timestamp</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Service</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Job Type</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Outcome</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Duration</th>
                <th className="py-2.5 px-4">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {formatTimestamp(log.timestamp)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 max-w-[180px] truncate">
                    {log.monitorName}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      {log.type === 'screenshot' ? (
                        <Camera className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      ) : (
                        <Activity className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      )}
                      {log.type === 'screenshot' ? 'Page Screenshot' : log.type === 'ping' ? 'Keep-Alive Ping' : 'System'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {log.ok ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {log.httpStatus ? `HTTP ${log.httpStatus}` : 'OK'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        Failed
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                    {log.durationMs > 0 ? formatDurationMs(log.durationMs) : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 max-w-md truncate">{log.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
