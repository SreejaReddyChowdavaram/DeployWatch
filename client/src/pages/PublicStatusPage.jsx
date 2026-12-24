import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { statusPageService } from '../services/statusPageService';
import StatusBadge from '../components/common/StatusBadge';
import ProviderBadge from '../components/common/ProviderBadge';
import { formatDateTime } from '../utils/formatDate';
import { formatDuration } from '../utils/formatDuration';

export default function PublicStatusPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    statusPageService
      .getPublic(slug)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a101d] text-xs text-slate-400">
        Loading status page...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0a101d] px-4 text-center">
        <h1 className="text-lg font-semibold text-slate-100">Status Page Unavailable</h1>
        <p className="mt-2 text-xs text-slate-400">
          {error || 'This status page does not exist or has been disabled.'}
        </p>
        <Link to="/" className="mt-5 text-xs font-medium text-teal-400 hover:underline">
          Back to DeployWatch
        </Link>
      </div>
    );
  }

  const monitored = data.projects.filter((p) => p.currentStatus !== 'PAUSED');
  const allUp = monitored.length > 0 && monitored.every((p) => p.currentStatus === 'UP');

  return (
    <div className="min-h-screen bg-[#0a101d] px-4 py-12 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-col justify-between gap-3 border-b border-slate-800 pb-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs text-teal-400">
              <Activity className="h-4 w-4" />
              <span>DeployWatch Status</span>
            </div>
            <h1 className="mt-2 text-2xl font-semibold text-slate-100">{data.title}</h1>
            {data.description && (
              <p className="mt-1 text-xs text-slate-400">{data.description}</p>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Last updated: {formatDateTime(data.lastUpdatedAt)}
          </p>
        </header>

        {/* Overall Banner */}
        <div
          className={`flex items-center gap-3 rounded-lg border p-4 text-sm font-medium ${
            data.activeIncidents.length > 0
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              : allUp
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-slate-700 bg-slate-900 text-slate-200'
          }`}
        >
          {data.activeIncidents.length > 0 ? (
            <>
              <AlertTriangle className="h-5 w-5 text-rose-400" />
              <span>{data.activeIncidents.length} Active Incident(s)</span>
            </>
          ) : allUp ? (
            <>
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <span>All Monitored Services Operational</span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-5 w-5 text-slate-400" />
              <span>
                {data.projects.length === 0
                  ? 'No Services Configured'
                  : monitored.length === 0
                    ? 'Monitoring Is Paused'
                    : 'Some Services Are Degraded or Not Yet Checked'}
              </span>
            </>
          )}
        </div>

        {/* Projects */}
        <section className="rounded-lg border border-slate-800 bg-[#0f172a] divide-y divide-slate-800">
          {data.projects.length === 0 ? (
            <p className="p-5 text-xs text-slate-400">No public services configured.</p>
          ) : (
            data.projects.map((p, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-100">{p.name}</span>
                    <ProviderBadge provider={p.provider} />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    30d Uptime:{' '}
                    {p.uptimePercentage !== null ? `${p.uptimePercentage}%` : '—'} • Latency:{' '}
                    {p.lastResponseTime !== null ? `${p.lastResponseTime} ms` : '—'}
                  </p>
                </div>
                <StatusBadge
                  status={p.currentStatus}
                  live
                  paused={p.currentStatus === 'PAUSED'}
                />
              </div>
            ))
          )}
        </section>

        {/* Recent Resolved Incidents */}
        {data.recentResolvedIncidents.length > 0 && (
          <section className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
            <h2 className="text-sm font-medium text-slate-100">Recent Resolved Incidents</h2>
            <ul className="mt-3 divide-y divide-slate-800/70 text-xs">
              {data.recentResolvedIncidents.map((inc, idx) => (
                <li key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-slate-200">
                    {inc.projectName} — {inc.lifecycleStatus}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Clock className="h-3 w-3" /> {formatDateTime(inc.resolvedAt)} (Downtime:{' '}
                    {formatDuration(inc.downtimeDurationMs)})
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
