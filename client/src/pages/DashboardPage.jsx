import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderGit2,
  Plus,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { monitoringService } from '../services/monitoringService';
import { projectService } from '../services/projectService';
import { useToast } from '../hooks/useToast';
import { CardSkeleton, TableSkeleton } from '../components/common/LoadingSkeleton';
import EmptyState from '../components/common/EmptyState';
import StatusBadge from '../components/common/StatusBadge';
import ProviderBadge from '../components/common/ProviderBadge';
import ProjectFormModal from '../components/projects/ProjectFormModal';
import {
  AvailabilityHistoryChart,
  ResponseTimeChart,
} from '../components/charts/MonitoringTrendsChart';
import StatusDistributionChart from '../components/charts/StatusDistributionChart';
import { formatDateTime } from '../utils/formatDate';
import { formatDuration } from '../utils/formatDuration';

export default function DashboardPage() {
  const { addToast } = useToast();
  const [days, setDays] = useState(30);
  const [projectFilter, setProjectFilter] = useState('');
  const [projects, setProjects] = useState([]);
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const loadDashboard = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');
      try {
        const [summaryRes, historyRes, projRes] = await Promise.all([
          monitoringService.getSummary(days),
          monitoringService.getHistory({
            days,
            limit: 8,
            ...(projectFilter ? { projectId: projectFilter } : {}),
          }),
          projectService.list(),
        ]);
        setSummary(summaryRes);
        setHistory(historyRes);
        setProjects(projRes);
        setLastUpdatedAt(new Date());
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [days, projectFilter]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const handleCreateProject = async (payload) => {
    setCreating(true);
    try {
      const res = await projectService.create(payload);
      addToast(
        `Added "${res.project.name}" — Initial status: ${res.project.currentStatus}`,
        'success'
      );
      setAddOpen(false);
      await loadDashboard(true);
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Overview</h1>
          <p className="text-xs text-slate-400">Loading real-time monitoring metrics...</p>
        </div>
        <CardSkeleton count={6} />
        <TableSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex items-center gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>Failed to load dashboard data: {error}</span>
      </div>
    );
  }

  const totalProjects = summary?.totalMonitoredProjects ?? 0;

  if (totalProjects === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Dashboard Overview</h1>
          <p className="text-xs text-slate-400">
            Monitor availability and response times for your deployed URLs.
          </p>
        </div>

        <EmptyState
          icon={FolderGit2}
          title="No projects are being monitored yet."
          description="Add a publicly accessible Render, Vercel, or custom HTTPS URL to begin automated health checks and uptime tracking."
          action={
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-2 rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Your First Project
            </button>
          }
        />

        <ProjectFormModal
          open={addOpen}
          submitting={creating}
          onClose={() => setAddOpen(false)}
          onSubmit={handleCreateProject}
        />
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Monitored Applications',
      value: totalProjects,
      icon: FolderGit2,
      accent: 'text-teal-400',
    },
    {
      label: 'Applications UP',
      value: summary?.upCount ?? 0,
      icon: CheckCircle2,
      accent: 'text-emerald-400',
    },
    {
      label: 'Applications DEGRADED',
      value: summary?.degradedCount ?? 0,
      icon: AlertTriangle,
      accent: 'text-amber-400',
    },
    {
      label: 'Applications DOWN',
      value: summary?.downCount ?? 0,
      icon: XCircle,
      accent: 'text-rose-400',
    },
    {
      label: 'Overall Availability',
      value:
        summary?.availabilityPercentage !== null && summary?.availabilityPercentage !== undefined
          ? `${summary.availabilityPercentage}%`
          : '—',
      icon: Activity,
      accent: 'text-teal-400',
    },
    {
      label: 'Average Response Time',
      value:
        summary?.avgResponseTimeMs !== null && summary?.avgResponseTimeMs !== undefined
          ? `${summary.avgResponseTimeMs} ms`
          : '—',
      icon: Clock,
      accent: 'text-cyan-400',
    },
  ];

  const recentChecks = history?.items || [];
  const activeIncidents = summary?.activeIncidents || [];
  const recentRecoveries = (summary?.recentIncidents || []).filter((i) => i.status === 'RESOLVED');

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Dashboard Overview</h1>
          <p className="text-xs text-slate-400">
            Last updated: {lastUpdatedAt ? formatDateTime(lastUpdatedAt) : '—'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Time range"
            className="rounded-md border border-slate-800 bg-[#0f172a] px-2.5 py-1.5 text-xs text-slate-200 focus:border-teal-500 focus:outline-none"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
          </select>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            aria-label="Filter recent checks by project"
            className="rounded-md border border-slate-800 bg-[#0f172a] px-2.5 py-1.5 text-xs text-slate-200 focus:border-teal-500 focus:outline-none"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadDashboard(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Project
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-lg border border-slate-800 bg-[#0f172a] p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{kpi.label}</span>
                <Icon className={`h-4 w-4 ${kpi.accent}`} />
              </div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-100">
                {kpi.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Active Incidents & Recent Recoveries */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-100">Active Incidents</h2>
            <Link to="/incidents" className="text-xs text-teal-400 hover:text-teal-300">
              Manage
            </Link>
          </div>
          {activeIncidents.length === 0 ? (
            <p className="text-xs text-slate-500">No active incidents.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {activeIncidents.map((inc) => (
                <li
                  key={inc._id}
                  className="flex items-center justify-between rounded border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-200"
                >
                  <span>
                    <strong>{inc.projectId?.name || 'Project'}</strong> —{' '}
                    {inc.failureReason || inc.triggerStatus}
                  </span>
                  <span className="text-[11px] text-rose-300/80">
                    {formatDateTime(inc.startedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-100">Recent Recoveries</h2>
            <Link to="/incidents" className="text-xs text-teal-400 hover:text-teal-300">
              History
            </Link>
          </div>
          {recentRecoveries.length === 0 ? (
            <p className="text-xs text-slate-500">No recent recoveries.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {recentRecoveries.slice(0, 4).map((inc) => (
                <li
                  key={inc._id}
                  className="flex items-center justify-between rounded border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-slate-200"
                >
                  <span>
                    <strong>{inc.projectId?.name || 'Project'}</strong> recovered
                  </span>
                  <span className="font-mono text-[11px] text-emerald-300">
                    Downtime: {formatDuration(inc.downtimeDurationMs)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
          <h2 className="text-sm font-medium text-slate-100">Uptime Trend</h2>
          <p className="mb-4 text-xs text-slate-400">Daily percentage of successful checks</p>
          <AvailabilityHistoryChart data={history?.trends || []} />
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
          <h2 className="text-sm font-medium text-slate-100">Response-Time Trend</h2>
          <p className="mb-4 text-xs text-slate-400">Daily average latency (ms)</p>
          <ResponseTimeChart data={history?.trends || []} />
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
          <h2 className="text-sm font-medium text-slate-100">Application Status Distribution</h2>
          <p className="mb-4 text-xs text-slate-400">Current health across monitored URLs</p>
          <StatusDistributionChart data={summary?.statusDistribution || []} />
        </div>
      </div>

      {/* Recent Monitoring Activity */}
      <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-medium text-slate-100">Recent Monitoring Activity</h2>
            <p className="text-xs text-slate-400">Latest HTTP health-check results</p>
          </div>
          <Link to="/monitoring" className="text-xs font-medium text-teal-400 hover:text-teal-300">
            View all checks
          </Link>
        </div>

        {recentChecks.length === 0 ? (
          <p className="text-xs text-slate-500">No health checks recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2.5 font-medium">Project</th>
                  <th className="pb-2.5 font-medium">Provider</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 font-medium">HTTP</th>
                  <th className="pb-2.5 font-medium">Latency</th>
                  <th className="pb-2.5 font-medium">Checked At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {recentChecks.map((chk) => (
                  <tr key={chk._id} className="hover:bg-slate-800/30">
                    <td className="py-3 font-medium text-slate-200">
                      <Link
                        to={`/projects/${chk.projectId?._id}`}
                        className="hover:text-teal-400"
                      >
                        {chk.projectId?.name || 'Unknown'}
                      </Link>
                    </td>
                    <td className="py-3">
                      <ProviderBadge provider={chk.projectId?.provider} />
                    </td>
                    <td className="py-3">
                      <StatusBadge status={chk.status} />
                    </td>
                    <td className="py-3 font-mono text-slate-300">{chk.httpStatus || '—'}</td>
                    <td className="py-3 font-mono text-slate-300">
                      {chk.responseTimeMs !== null ? `${chk.responseTimeMs} ms` : '—'}
                    </td>
                    <td className="py-3 text-slate-400">{formatDateTime(chk.checkedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ProjectFormModal
        open={addOpen}
        submitting={creating}
        onClose={() => setAddOpen(false)}
        onSubmit={handleCreateProject}
      />
    </div>
  );
}
