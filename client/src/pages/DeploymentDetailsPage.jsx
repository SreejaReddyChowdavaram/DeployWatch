import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  ExternalLink,
  GitBranch,
  GitCommit,
  Sparkles,
} from 'lucide-react';
import { deploymentService } from '../services/deploymentService';
import StatusBadge from '../components/common/StatusBadge';
import ProviderBadge from '../components/common/ProviderBadge';
import { CardSkeleton } from '../components/common/LoadingSkeleton';
import { formatDateTime } from '../utils/formatDate';
import { formatDuration } from '../utils/formatDuration';

export default function DeploymentDetailsPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadDetails = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await deploymentService.getById(id);
        if (active) setData(res);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDetails();
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return <CardSkeleton count={3} />;
  }

  if (error || !data?.deployment) {
    return (
      <div className="space-y-4">
        <Link
          to="/deployments"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-teal-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Deployments
        </Link>
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error || 'Deployment record not found.'}
        </div>
      </div>
    );
  }

  const { deployment, events = [] } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            to="/deployments"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-teal-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Deployments
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-lg font-semibold text-slate-100">
              {deployment.projectId?.name || 'Deployment Details'}
            </h1>
            <ProviderBadge provider={deployment.provider} />
            <StatusBadge status={deployment.status} />
          </div>
          <p className="mt-1 font-mono text-xs text-slate-500">
            ID: {deployment.externalDeploymentId}
            {deployment.providerStatus ? ` • Provider Status: ${deployment.providerStatus}` : ''}
          </p>
          {deployment.commitMessage && (
            <p className="mt-1 text-xs text-slate-300">{deployment.commitMessage}</p>
          )}
        </div>

        {deployment.deploymentUrl && (
          <a
            href={deployment.deploymentUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-teal-300 hover:bg-slate-800"
          >
            Open Deployment URL <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {/* Metadata Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <GitBranch className="h-3.5 w-3.5" /> Branch
          </div>
          <p className="mt-2 font-mono text-sm font-medium text-slate-100">
            {deployment.branch || 'main'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <GitCommit className="h-3.5 w-3.5" /> Commit SHA
          </div>
          <p className="mt-2 font-mono text-sm font-medium text-slate-100">
            {deployment.commitSha ? deployment.commitSha.slice(0, 10) : '—'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="h-3.5 w-3.5" /> Started At
          </div>
          <p className="mt-2 text-xs font-medium text-slate-100">
            {formatDateTime(deployment.startedAt || deployment.createdAt)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Completed: {formatDateTime(deployment.completedAt)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="h-3.5 w-3.5" /> Duration
          </div>
          <p className="mt-2 font-mono text-sm font-medium text-slate-100">
            {formatDuration(deployment.duration)}
          </p>
        </div>
      </div>

      {/* Failure Information */}
      {deployment.failureReason && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
            <AlertCircle className="h-4 w-4" />
            Provider Failure Reason
          </div>
          <p className="mt-2 font-mono text-xs leading-relaxed text-rose-200">
            {deployment.failureReason}
          </p>
        </div>
      )}

      {/* Event Timeline */}
      <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
        <h2 className="text-sm font-medium text-slate-100">Lifecycle Event Timeline</h2>
        {events.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No lifecycle transition events recorded for this deployment yet.
          </p>
        ) : (
          <ol className="mt-4 space-y-4 border-l border-slate-800 pl-4">
            {events.map((ev) => (
              <li key={ev._id} className="relative">
                <span className="absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full border border-slate-900 bg-teal-400" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200">
                    {ev.eventType}{' '}
                    {ev.previousStatus ? `(${ev.previousStatus} → ${ev.currentStatus})` : `→ ${ev.currentStatus}`}
                  </span>
                  <span className="text-[11px] text-slate-500">{formatDateTime(ev.timestamp)}</span>
                </div>
                {ev.message && <p className="mt-1 text-xs text-slate-400">{ev.message}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* AI Analysis Future Feature */}
      <div className="rounded-lg border border-slate-800 bg-[#0f172a]/70 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-400" />
            <h2 className="text-sm font-medium text-slate-100">AI Failure Analysis</h2>
          </div>
          <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
            Coming in Phase 7
          </span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          Optional OpenAI-assisted root-cause explanations for failed deployments will be available
          in Phase 7, analyzing only verified provider error messages.
        </p>
      </div>
    </div>
  );
}
