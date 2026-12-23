import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { incidentService } from '../services/incidentService';
import { useToast } from '../hooks/useToast';
import EmptyState from '../components/common/EmptyState';
import { TableSkeleton } from '../components/common/LoadingSkeleton';
import { formatDateTime } from '../utils/formatDate';
import { formatDuration } from '../utils/formatDuration';

const STAGES = ['DETECTED', 'INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED'];

export default function IncidentsPage() {
  const { addToast } = useToast();
  const [incidents, setIncidents] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter !== 'ALL') params.status = statusFilter;
      const data = await incidentService.list(params);
      setIncidents(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  const handleStageChange = async (incidentId, lifecycleStatus) => {
    setUpdatingId(incidentId);
    try {
      await incidentService.updateStage(incidentId, { lifecycleStatus });
      addToast(`Incident updated to ${lifecycleStatus}.`, 'success');
      await loadIncidents();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Incident Management</h1>
          <p className="text-xs text-slate-400">
            Track active outages, update lifecycle stages, and review resolved downtime durations.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {['ALL', 'OPEN', 'RESOLVED'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                statusFilter === st
                  ? 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                  : 'border-slate-800 bg-[#0f172a] text-slate-400 hover:text-slate-200'
              }`}
            >
              {st === 'ALL' ? 'All' : st === 'OPEN' ? 'Active' : 'Resolved'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={5} />
      ) : incidents.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No incidents found"
          description="When a monitored application fails consecutive health checks, an incident is automatically opened and tracked here."
        />
      ) : (
        <div className="space-y-4">
          {incidents.map((inc) => (
            <div
              key={inc._id}
              className="rounded-lg border border-slate-800 bg-[#0f172a] p-5"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                        inc.status === 'OPEN'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {inc.status}
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                      {inc.severity || 'HIGH'}
                    </span>
                    <span className="rounded border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 font-mono text-[10px] text-teal-300">
                      {inc.lifecycleStatus || 'DETECTED'}
                    </span>
                    <Link
                      to={`/projects/${inc.projectId?._id}`}
                      className="text-sm font-semibold text-slate-100 hover:text-teal-400"
                    >
                      {inc.projectId?.name || 'Project'}
                    </Link>
                  </div>
                  <p className="mt-2 text-xs text-slate-300">
                    {inc.failureReason || inc.triggerStatus}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> Started: {formatDateTime(inc.startedAt)}
                    </span>
                    {inc.resolvedAt && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Resolved: {formatDateTime(inc.resolvedAt)} (Downtime:{' '}
                        {formatDuration(inc.downtimeDurationMs)})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor={`stage-${inc._id}`} className="sr-only">
                    Incident stage
                  </label>
                  <select
                    id={`stage-${inc._id}`}
                    disabled={updatingId === inc._id || inc.status === 'RESOLVED'}
                    value={inc.lifecycleStatus || 'DETECTED'}
                    onChange={(e) => handleStageChange(inc._id, e.target.value)}
                    className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-teal-500 focus:outline-none"
                  >
                    {STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {inc.timeline?.length > 0 && (
                <ol className="mt-4 space-y-2 border-l border-slate-800 pl-4 text-xs">
                  {inc.timeline.map((entry, idx) => (
                    <li key={idx} className="relative">
                      <span className="absolute top-1.5 -left-[21px] h-2 w-2 rounded-full bg-teal-400" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-200">
                          {entry.stage}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {formatDateTime(entry.timestamp)}
                        </span>
                      </div>
                      <p className="text-slate-400">{entry.message}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
