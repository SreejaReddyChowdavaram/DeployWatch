import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Download } from 'lucide-react';
import { monitoringService } from '../services/monitoringService';
import { useToast } from '../hooks/useToast';
import {
  AvailabilityHistoryChart,
  ResponseTimeChart,
} from '../components/charts/MonitoringTrendsChart';
import StatusDistributionChart from '../components/charts/StatusDistributionChart';
import ProviderBadge from '../components/common/ProviderBadge';
import StatusBadge from '../components/common/StatusBadge';
import EmptyState from '../components/common/EmptyState';
import { CardSkeleton } from '../components/common/LoadingSkeleton';
import { formatDuration } from '../utils/formatDuration';

const RANGES = [
  { label: '7 Days', value: 7 },
  { label: '14 Days', value: 14 },
  { label: '30 Days', value: 30 },
  { label: '90 Days', value: 90 },
];

export default function AnalyticsPage() {
  const { addToast } = useToast();
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadAnalytics = async () => {
      setLoading(true);
      setError('');
      try {
        const [sumRes, histRes] = await Promise.all([
          monitoringService.getSummary(days),
          monitoringService.getHistory({ days, limit: 15 }),
        ]);
        if (active) {
          setSummary(sumRes);
          setHistory(histRes);
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadAnalytics();
    return () => {
      active = false;
    };
  }, [days]);

  const handleExport = async (format) => {
    setExporting(format);
    try {
      await monitoringService.exportReport(format, days);
      addToast(`Exported ${format.toUpperCase()} report (${days}d).`, 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setExporting('');
    }
  };

  const trends = history?.trends || [];
  const hasChecks = (summary?.totalChecks || 0) > 0;
  const comparisons = summary?.projectComparisons || [];
  const windows = summary?.windows || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Performance &amp; Uptime Analytics</h1>
          <p className="text-xs text-slate-400">
            Availability = (Successful eligible checks / Total eligible checks) × 100. Missing
            checks are never counted as successful.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {RANGES.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setDays(r.value)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                  days === r.value
                    ? 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                    : 'border-slate-800 bg-[#0f172a] text-slate-400 hover:text-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === 'csv' ? 'Exporting...' : 'CSV'}
          </button>

          <button
            type="button"
            disabled={Boolean(exporting)}
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === 'pdf' ? 'Exporting...' : 'PDF'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <CardSkeleton count={6} />
      ) : !hasChecks ? (
        <EmptyState
          icon={BarChart3}
          title="Insufficient health-check data for analytics"
          description="Add a monitored URL and run health checks to view 24h/7d/30d availability, median/avg/max latency, and project comparisons."
        />
      ) : (
        <>
          {/* Windowed Availability & Latency */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
              <span className="text-xs text-slate-400">24h / 7d / 30d Availability</span>
              <p className="mt-2 font-mono text-lg font-semibold text-emerald-400">
                {windows.availability24h ?? '—'}% / {windows.availability7d ?? '—'}% /{' '}
                {windows.availability30d ?? '—'}%
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
              <span className="text-xs text-slate-400">Avg / Median / Max Latency</span>
              <p className="mt-2 font-mono text-lg font-semibold text-teal-400">
                {summary.avgResponseTimeMs ?? '—'} / {summary.medianResponseTimeMs ?? '—'} /{' '}
                {summary.maxResponseTimeMs ?? '—'} ms
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
              <span className="text-xs text-slate-400">Successful / Failed Checks</span>
              <p className="mt-2 font-mono text-lg font-semibold text-slate-100">
                {summary.successfulChecks} /{' '}
                <span className="text-rose-400">{summary.failedChecks}</span>
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-4">
              <span className="text-xs text-slate-400">Total Downtime ({days}d)</span>
              <p className="mt-2 font-mono text-lg font-semibold text-amber-400">
                {formatDuration(summary.totalDowntimeMs)}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
              <h2 className="text-sm font-medium text-slate-100">Availability Trends (%)</h2>
              <p className="mb-4 text-xs text-slate-400">Daily successful check percentage</p>
              <AvailabilityHistoryChart data={trends} />
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
              <h2 className="text-sm font-medium text-slate-100">Average Response Time (ms)</h2>
              <p className="mb-4 text-xs text-slate-400">Daily HTTP GET latency</p>
              <ResponseTimeChart data={trends} />
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
              <h2 className="text-sm font-medium text-slate-100">Status Distribution</h2>
              <p className="mb-4 text-xs text-slate-400">Current health across monitored apps</p>
              <StatusDistributionChart data={summary?.statusDistribution || []} />
            </div>
          </div>

          {/* Project Comparisons Table */}
          <div className="rounded-lg border border-slate-800 bg-[#0f172a]">
            <div className="border-b border-slate-800 px-5 py-4">
              <h2 className="text-sm font-medium text-slate-100">Project Comparison ({days}d)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="px-4 py-3 font-medium">Project</th>
                    <th className="px-4 py-3 font-medium">Provider</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Availability</th>
                    <th className="px-4 py-3 font-medium">Avg Latency</th>
                    <th className="px-4 py-3 font-medium">Failed Checks</th>
                    <th className="px-4 py-3 font-medium">Incidents</th>
                    <th className="px-4 py-3 font-medium">Downtime</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {comparisons.map((row) => (
                    <tr key={row.projectId} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-medium text-slate-200">
                        <Link to={`/projects/${row.projectId}`} className="hover:text-teal-400">
                          {row.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <ProviderBadge provider={row.provider} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.currentStatus} />
                      </td>
                      <td className="px-4 py-3 font-mono text-emerald-300">
                        {row.availabilityPercentage !== null ? `${row.availabilityPercentage}%` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {row.avgResponseTimeMs !== null ? `${row.avgResponseTimeMs} ms` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-rose-300">{row.failedChecks}</td>
                      <td className="px-4 py-3 font-mono text-slate-300">{row.incidentCount}</td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {formatDuration(row.totalDowntimeMs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
