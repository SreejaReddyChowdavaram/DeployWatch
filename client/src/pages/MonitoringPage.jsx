import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Radio } from 'lucide-react';
import { monitoringService } from '../services/monitoringService';
import { projectService } from '../services/projectService';
import StatusBadge from '../components/common/StatusBadge';
import ProviderBadge from '../components/common/ProviderBadge';
import EmptyState from '../components/common/EmptyState';
import { TableSkeleton } from '../components/common/LoadingSkeleton';
import { formatDateTime } from '../utils/formatDate';
import { formatDuration } from '../utils/formatDuration';

const STATUS_OPTIONS = ['ALL', 'UP', 'DEGRADED', 'DOWN', 'TIMEOUT', 'UNKNOWN'];

export default function MonitoringPage() {
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [data, setData] = useState({ items: [], incidents: [], pagination: { page: 1, totalPages: 1, total: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    projectService.list().then(setProjects).catch(() => {});
  }, []);

  const loadMonitoring = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { days: 30, page, limit: 15 };
      if (projectId) params.projectId = projectId;
      if (status !== 'ALL') params.status = status;
      const res = await monitoringService.getHistory(params);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, projectId, status]);

  useEffect(() => {
    loadMonitoring();
  }, [loadMonitoring]);

  const items = data.items || [];
  const incidents = data.incidents || [];
  const pagination = data.pagination || { page: 1, totalPages: 1, total: 0 };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-100">Monitoring &amp; Incidents</h1>
        <p className="text-xs text-slate-400">
          Real-time HTTP health-check logs and outage/recovery incident history across your projects.
        </p>
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <select
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by project"
          className="rounded-md border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
        >
          <option value="">All Monitored Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by check status"
          className="rounded-md border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
        >
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st === 'ALL' ? 'All Statuses' : st}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Incidents Section */}
      {incidents.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-100">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Incidents &amp; Recoveries
          </div>
          <div className="divide-y divide-slate-800/70 text-xs">
            {incidents.map((inc) => (
              <div key={inc._id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      inc.status === 'OPEN'
                        ? 'bg-rose-500/15 text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {inc.status}
                  </span>
                  <Link
                    to={`/projects/${inc.projectId?._id}`}
                    className="font-medium text-slate-200 hover:text-teal-400"
                  >
                    {inc.projectId?.name || 'Project'}
                  </Link>
                  <span className="text-slate-400">— {inc.failureReason || inc.triggerStatus}</span>
                </div>
                <span className="text-slate-400">
                  {formatDateTime(inc.startedAt)}
                  {inc.resolvedAt ? ` (Downtime: ${formatDuration(inc.downtimeDurationMs)})` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={6} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No health checks recorded yet"
          description="Add a monitored project URL to start collecting scheduled and manual HTTP health checks."
          action={
            <Link
              to="/projects"
              className="rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
            >
              Go to My Projects
            </Link>
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-800 bg-[#0f172a]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Provider</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">HTTP Status</th>
                  <th className="px-4 py-3 font-medium">Response Time</th>
                  <th className="px-4 py-3 font-medium">Error</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {items.map((chk) => (
                  <tr key={chk._id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-medium text-slate-200">
                      <Link
                        to={`/projects/${chk.projectId?._id}`}
                        className="hover:text-teal-400"
                      >
                        {chk.projectId?.name || 'Unknown'}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <ProviderBadge provider={chk.projectId?.provider} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={chk.status} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{chk.httpStatus || '—'}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {chk.responseTimeMs !== null ? `${chk.responseTimeMs} ms` : '—'}
                    </td>
                    <td className="max-w-[260px] truncate px-4 py-3 text-slate-400">
                      {chk.errorMessage || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-400">{formatDateTime(chk.checkedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} checks)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
