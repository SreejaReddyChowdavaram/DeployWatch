import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { projectService } from '../services/projectService';
import { useToast } from '../hooks/useToast';
import StatusBadge from '../components/common/StatusBadge';
import ProviderBadge from '../components/common/ProviderBadge';
import { CardSkeleton, TableSkeleton } from '../components/common/LoadingSkeleton';
import { formatDateTime } from '../utils/formatDate';
import { formatDuration } from '../utils/formatDuration';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export default function ProjectDetailsPage() {
  const { id } = useParams();
  const { addToast } = useToast();
  const [details, setDetails] = useState(null);
  const [history, setHistory] = useState({ items: [], pagination: { page: 1, totalPages: 1 } });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [detRes, histRes] = await Promise.all([
        projectService.getById(id),
        projectService.getHistory(id, { page, limit: 15 }),
      ]);
      setDetails(detRes);
      setHistory(histRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCheckNow = async () => {
    setChecking(true);
    try {
      const res = await projectService.triggerCheck(id);
      addToast(
        `Check complete: ${res.project.currentStatus} (${res.healthCheck.responseTimeMs ?? '—'} ms)`,
        res.healthCheck.isSuccessful ? 'success' : 'error'
      );
      await loadData();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setChecking(false);
    }
  };

  if (loading && !details) {
    return (
      <div className="space-y-6">
        <CardSkeleton count={4} />
        <TableSkeleton rows={6} />
      </div>
    );
  }

  if (error || !details?.project) {
    return (
      <div className="space-y-4">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-teal-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to My Projects
        </Link>
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error || 'Monitored project not found.'}
        </div>
      </div>
    );
  }

  const { project, metrics, incidents = [] } = details;
  const chartData = [...(history.items || [])]
    .reverse()
    .map((item) => ({
      time: new Date(item.checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      responseTimeMs: item.responseTimeMs || 0,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            to="/projects"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-teal-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to My Projects
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-lg font-semibold text-slate-100">{project.name}</h1>
            <ProviderBadge provider={project.provider} />
            <StatusBadge status={project.currentStatus} live paused={!project.isActive} />
            <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] capitalize text-slate-300">
              {project.environment}
            </span>
          </div>
          <a
            href={project.healthCheckUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-teal-400 hover:text-teal-300"
          >
            {project.healthCheckUrl} <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <button
          type="button"
          disabled={checking}
          onClick={handleCheckNow}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Checking...' : 'Check Now'}
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Activity className="h-3.5 w-3.5 text-teal-400" /> Uptime Percentage
          </div>
          <p className="mt-2 text-xl font-semibold text-slate-100">
            {metrics?.uptimePercentage !== null && metrics?.uptimePercentage !== undefined
              ? `${metrics.uptimePercentage}%`
              : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {metrics?.successfulChecks || 0} / {metrics?.totalChecks || 0} checks succeeded
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="h-3.5 w-3.5 text-cyan-400" /> Current Response Time
          </div>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-100">
            {project.lastResponseTime !== null && project.lastResponseTime !== undefined
              ? `${project.lastResponseTime} ms`
              : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {project.isActive
              ? `Interval: every ${project.monitoringInterval} min`
              : 'Scheduled checks are paused'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="text-xs text-slate-400">Last Checked</div>
          <p className="mt-2 text-xs font-medium text-slate-100">
            {formatDateTime(project.lastCheckedAt)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Consecutive failures: {project.consecutiveFailures || 0}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="text-xs text-slate-400">Recent Incidents</div>
          <p className="mt-2 text-xl font-semibold text-slate-100">{incidents.length}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            {incidents.filter((i) => i.status === 'OPEN').length} currently open
          </p>
        </div>
      </div>

      {/* Response-Time Chart */}
      <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
        <h2 className="text-sm font-medium text-slate-100">Recent Response-Time Trend</h2>
        <p className="mb-4 text-xs text-slate-400">Latency across latest checks (ms)</p>
        {chartData.length === 0 ? (
          <p className="text-xs text-slate-500">No check history yet.</p>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} unit="ms" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#1e293b',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="responseTimeMs"
                  name="Response (ms)"
                  stroke="#2dd4bf"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Recent Incidents */}
      {incidents.length > 0 && (
        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-100">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Recent Incidents
          </div>
          <div className="divide-y divide-slate-800/70 text-xs">
            {incidents.map((inc) => (
              <div key={inc._id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <span
                    className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      inc.status === 'OPEN'
                        ? 'bg-rose-500/15 text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {inc.status}
                  </span>
                  <span className="text-slate-200">{inc.failureReason || inc.triggerStatus}</span>
                </div>
                <div className="text-slate-400">
                  Started: {formatDateTime(inc.startedAt)}
                  {inc.resolvedAt ? ` • Downtime: ${formatDuration(inc.downtimeDurationMs)}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Monitoring History Table */}
      <div className="rounded-lg border border-slate-800 bg-[#0f172a]">
        <div className="border-b border-slate-800 px-5 py-4">
          <h2 className="text-sm font-medium text-slate-100">Monitoring History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">HTTP Status</th>
                <th className="px-4 py-3 font-medium">Response Time</th>
                <th className="px-4 py-3 font-medium">Result</th>
                <th className="px-4 py-3 font-medium">Error Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {history.items.map((chk) => (
                <tr key={chk._id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3 text-slate-300">{formatDateTime(chk.checkedAt)}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">{chk.httpStatus || '—'}</td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {chk.responseTimeMs !== null ? `${chk.responseTimeMs} ms` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={chk.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-400">{chk.errorMessage || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
          <span>
            Page {history.pagination.page} of {history.pagination.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={history.pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={history.pagination.page >= history.pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
