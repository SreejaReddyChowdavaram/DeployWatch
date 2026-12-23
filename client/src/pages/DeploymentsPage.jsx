import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RefreshCw, Rocket, Search } from 'lucide-react';
import { deploymentService } from '../services/deploymentService';
import { projectService } from '../services/projectService';
import { useToast } from '../context/ToastContext';
import StatusBadge from '../components/common/StatusBadge';
import ProviderBadge from '../components/common/ProviderBadge';
import EmptyState from '../components/common/EmptyState';
import { TableSkeleton } from '../components/common/LoadingSkeleton';
import { formatDateTime } from '../utils/formatDate';
import { formatDuration } from '../utils/formatDuration';

const STATUS_OPTIONS = [
  'ALL',
  'QUEUED',
  'BUILDING',
  'DEPLOYING',
  'READY',
  'FAILED',
  'CANCELED',
  'UNKNOWN',
];

export default function DeploymentsPage() {
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [provider, setProvider] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [projectId, setProjectId] = useState('');
  const [page, setPage] = useState(1);

  const [projects, setProjects] = useState([]);
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    projectService.list().then(setProjects).catch(() => {});
  }, []);

  const loadDeployments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (provider !== 'ALL') params.provider = provider;
      if (status !== 'ALL') params.status = status;
      if (projectId) params.projectId = projectId;
      if (search.trim()) params.search = search.trim();

      const data = await deploymentService.list(params);
      setItems(data.items || []);
      setPagination(data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, provider, status, projectId, search]);

  useEffect(() => {
    loadDeployments();
  }, [loadDeployments]);

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const summary = await deploymentService.syncAll();
      addToast(
        `Synchronized ${summary.integrationsProcessed} connected integration(s).`,
        'success'
      );
      await loadDeployments();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
    if (value.trim()) {
      setSearchParams({ search: value.trim() });
    } else {
      setSearchParams({});
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Deployments</h1>
          <p className="text-xs text-slate-400">
            Filterable deployment history across your Render and Vercel projects.
          </p>
        </div>
        <button
          type="button"
          disabled={syncing}
          onClick={handleSyncNow}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Sync Now'}
        </button>
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search SHA, branch, message..."
            className="w-full rounded-md border border-slate-800 bg-[#0f172a] py-2 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-teal-500/50 focus:outline-none"
          />
        </div>

        <select
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by provider"
          className="rounded-md border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
        >
          <option value="ALL">All Providers</option>
          <option value="RENDER">Render</option>
          <option value="VERCEL">Vercel</option>
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
          className="rounded-md border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
        >
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st === 'ALL' ? 'All Statuses' : st}
            </option>
          ))}
        </select>

        <select
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by project"
          className="rounded-md border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={6} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Rocket}
          title="No deployments found"
          description="Connect a Render or Vercel account, import projects, and click Sync Now to retrieve real deployment records."
        />
      ) : (
        <div className="rounded-lg border border-slate-800 bg-[#0f172a]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Provider</th>
                  <th className="px-4 py-3 font-medium">Branch</th>
                  <th className="px-4 py-3 font-medium">Commit</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Started At</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {items.map((dep) => (
                  <tr key={dep._id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-medium text-slate-200">
                      {dep.projectId?.name || 'Unknown'}
                    </td>
                    <td className="px-4 py-3">
                      <ProviderBadge provider={dep.provider} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">{dep.branch || 'main'}</td>
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {dep.commitSha ? dep.commitSha.slice(0, 7) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={dep.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-400">
                      {formatDateTime(dep.startedAt || dep.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {formatDuration(dep.duration)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/deployments/${dep._id}`}
                        className="font-medium text-teal-400 hover:text-teal-300"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
