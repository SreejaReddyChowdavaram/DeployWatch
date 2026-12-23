import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ExternalLink,
  FolderGit2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { projectService } from '../services/projectService';
import { monitoringService } from '../services/monitoringService';
import { useToast } from '../hooks/useToast';
import ProviderBadge from '../components/common/ProviderBadge';
import StatusBadge from '../components/common/StatusBadge';
import EmptyState from '../components/common/EmptyState';
import ConfirmDialog from '../components/common/ConfirmDialog';
import ProjectFormModal from '../components/projects/ProjectFormModal';
import { TableSkeleton } from '../components/common/LoadingSkeleton';
import { formatDateTime } from '../utils/formatDate';

export default function ProjectsPage() {
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState([]);
  const [availabilityMap, setAvailabilityMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const search = searchParams.get('search') || '';
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [providerFilter, setProviderFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [envFilter, setEnvFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');

  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [checkingId, setCheckingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Each load costs two API calls against a rate-limited API, so wait for typing to pause
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (providerFilter !== 'ALL') params.provider = providerFilter;
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
      const [data, summary] = await Promise.all([
        projectService.list(params),
        monitoringService.getSummary(30).catch(() => null),
      ]);
      setProjects(data);
      if (summary?.projectComparisons) {
        const map = {};
        for (const item of summary.projectComparisons) {
          map[item.projectId] = item.availabilityPercentage;
        }
        setAvailabilityMap(map);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [providerFilter, statusFilter, debouncedSearch]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const displayedProjects = useMemo(() => {
    let list = [...projects];
    if (envFilter !== 'ALL') {
      list = list.filter((p) => p.environment === envFilter);
    }
    if (sortBy === 'response_asc') {
      list.sort((a, b) => (a.lastResponseTime ?? 999999) - (b.lastResponseTime ?? 999999));
    } else if (sortBy === 'response_desc') {
      list.sort((a, b) => (b.lastResponseTime ?? -1) - (a.lastResponseTime ?? -1));
    } else if (sortBy === 'availability_desc') {
      list.sort((a, b) => (availabilityMap[b._id] ?? -1) - (availabilityMap[a._id] ?? -1));
    }
    return list;
  }, [projects, envFilter, sortBy, availabilityMap]);

  const hasFilters =
    Boolean(search) || providerFilter !== 'ALL' || statusFilter !== 'ALL' || envFilter !== 'ALL';

  const handleSearchChange = (value) => {
    setSearchParams(value ? { search: value } : {}, { replace: true });
  };

  const handleFormSubmit = async (payload) => {
    setSubmitting(true);
    try {
      if (editTarget) {
        await projectService.update(editTarget._id, payload);
        addToast(`Updated "${payload.name}".`, 'success');
      } else {
        const res = await projectService.create(payload);
        addToast(
          `Added "${res.project.name}" — Initial check: ${res.project.currentStatus}`,
          'success'
        );
      }
      setModalOpen(false);
      setEditTarget(null);
      await loadProjects();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckNow = async (project) => {
    setCheckingId(project._id);
    try {
      const res = await projectService.triggerCheck(project._id);
      addToast(
        `${project.name}: ${res.project.currentStatus} (${res.healthCheck.responseTimeMs ?? '—'} ms)`,
        res.healthCheck.isSuccessful ? 'success' : 'error'
      );
      await loadProjects();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setCheckingId(null);
    }
  };

  const handleToggleActive = async (project) => {
    setTogglingId(project._id);
    try {
      await projectService.update(project._id, { isActive: !project.isActive });
      addToast(`${project.isActive ? 'Paused' : 'Resumed'} monitoring for "${project.name}".`, 'success');
      await loadProjects();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await projectService.remove(deleteTarget._id);
      addToast(`Deleted "${deleteTarget.name}" and its monitoring history.`, 'success');
      setDeleteTarget(null);
      await loadProjects();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">My Projects</h1>
          <p className="text-xs text-slate-400">
            Register and monitor your Render, Vercel, and custom HTTPS deployment URLs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditTarget(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
        >
          <Plus className="h-3.5 w-3.5" />
          Add New Project
        </button>
      </div>

      {/* Filters & Sorting */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search by project name or URL..."
            aria-label="Search projects"
            className="w-full rounded-md border border-slate-800 bg-[#0f172a] py-2 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-teal-500/50 focus:outline-none"
          />
        </div>

        <select
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          aria-label="Filter by provider"
          className="rounded-md border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
        >
          <option value="ALL">All Providers</option>
          <option value="RENDER">Render</option>
          <option value="VERCEL">Vercel</option>
          <option value="OTHER">Other</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="rounded-md border border-slate-800 bg-[#0f172a] px-3 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="UP">UP</option>
          <option value="DEGRADED">DEGRADED</option>
          <option value="DOWN">DOWN</option>
          <option value="TIMEOUT">TIMEOUT</option>
          <option value="UNKNOWN">UNKNOWN</option>
        </select>

        <div className="flex gap-2">
          <select
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value)}
            aria-label="Filter by environment"
            className="w-1/2 rounded-md border border-slate-800 bg-[#0f172a] px-2.5 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
          >
            <option value="ALL">All Envs</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort projects"
            className="w-1/2 rounded-md border border-slate-800 bg-[#0f172a] px-2.5 py-2 text-xs text-slate-200 focus:border-teal-500/50 focus:outline-none"
          >
            <option value="newest">Newest</option>
            <option value="response_asc">Fastest</option>
            <option value="response_desc">Slowest</option>
            <option value="availability_desc">Top Uptime</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : displayedProjects.length === 0 ? (
        <EmptyState
          icon={FolderGit2}
          title={hasFilters ? 'No projects match these filters.' : 'No projects are being monitored yet.'}
          description={
            hasFilters
              ? 'Clear the search or change the filters to see your other projects.'
              : 'Add a Render, Vercel, or custom HTTPS URL to start automated health checks every 5, 10, or 15 minutes.'
          }
          action={hasFilters ? null : (
            <button
              type="button"
              onClick={() => {
                setEditTarget(null);
                setModalOpen(true);
              }}
              className="rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
            >
              Add Your First Project
            </button>
          )}
        />
      ) : (
        <div className="rounded-lg border border-slate-800 bg-[#0f172a]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Provider</th>
                  <th className="px-4 py-3 font-medium">URL</th>
                  <th className="px-4 py-3 font-medium">Environment</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Response Time</th>
                  <th className="px-4 py-3 font-medium">Availability (30d)</th>
                  <th className="px-4 py-3 font-medium">Last Checked</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {displayedProjects.map((proj) => {
                  const avail = availabilityMap[proj._id];
                  return (
                    <tr key={proj._id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-medium text-slate-100">
                        <Link to={`/projects/${proj._id}`} className="hover:text-teal-400">
                          {proj.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <ProviderBadge provider={proj.provider} />
                      </td>
                      <td className="px-4 py-3">
                        <a
                          href={proj.deploymentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-[200px] items-center gap-1 truncate font-mono text-teal-400 hover:text-teal-300"
                        >
                          <span className="truncate">{proj.deploymentUrl}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-300">{proj.environment}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={proj.currentStatus} live paused={!proj.isActive} />
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {proj.lastResponseTime !== null && proj.lastResponseTime !== undefined
                          ? `${proj.lastResponseTime} ms`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-200">
                        {avail !== null && avail !== undefined ? `${avail}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {formatDateTime(proj.lastCheckedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            to={`/projects/${proj._id}`}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
                            title="View Details"
                            aria-label={`View details for ${proj.name}`}
                          >
                            <Activity className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            disabled={checkingId === proj._id}
                            onClick={() => handleCheckNow(proj)}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] font-medium text-teal-300 hover:bg-slate-800 disabled:opacity-40"
                            title="Check Now"
                            aria-label={`Check ${proj.name} now`}
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${checkingId === proj._id ? 'animate-spin' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === proj._id}
                            onClick={() => handleToggleActive(proj)}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                            title={proj.isActive ? 'Pause monitoring' : 'Resume monitoring'}
                            aria-label={`${proj.isActive ? 'Pause' : 'Resume'} ${proj.name}`}
                          >
                            {proj.isActive ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditTarget(proj);
                              setModalOpen(true);
                            }}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                            title="Edit"
                            aria-label={`Edit ${proj.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(proj)}
                            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                            title="Delete"
                            aria-label={`Delete ${proj.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ProjectFormModal
        open={modalOpen}
        initialProject={editTarget}
        submitting={submitting}
        onClose={() => {
          setModalOpen(false);
          setEditTarget(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Monitored Project"
        message={`Delete "${deleteTarget?.name}" (${deleteTarget?.deploymentUrl})? All health-check history and incident records for this project will also be deleted.`}
        confirmLabel="Delete Project"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
