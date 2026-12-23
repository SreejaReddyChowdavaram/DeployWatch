import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Eye,
  EyeOff,
  FolderSearch,
  KeyRound,
  Plug,
  RefreshCw,
  Search,
  Shield,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { integrationService } from '../services/integrationService';
import { useToast } from '../context/ToastContext';
import { getIntegrationStatusMeta } from '../utils/statusHelpers';
import { formatDateTime } from '../utils/formatDate';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { CardSkeleton } from '../components/common/LoadingSkeleton';
import EmptyState from '../components/common/EmptyState';

const PROVIDERS = [
  {
    key: 'RENDER',
    name: 'Render',
    badge: 'RN',
    description:
      'Connect your Render account using a read-only API Key to discover services and monitor deployment histories.',
  },
  {
    key: 'VERCEL',
    name: 'Vercel',
    badge: 'VC',
    description:
      'Connect your Vercel personal or team account using an Access Token to track frontend and edge deployments.',
  },
];

export default function IntegrationsPage() {
  const { addToast } = useToast();
  const [integrations, setIntegrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Connect modal state
  const [connectProvider, setConnectProvider] = useState(null);
  const [accountName, setAccountName] = useState('');
  const [token, setToken] = useState('');
  const [teamId, setTeamId] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [connectError, setConnectError] = useState('');

  // Disconnect confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Project discovery & import state
  const [discoveryState, setDiscoveryState] = useState(null);
  const [discoveringId, setDiscoveringId] = useState(null);
  const [discoverySearch, setDiscoverySearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [importing, setImporting] = useState(false);
  const [syncingId, setSyncingId] = useState(null);

  const loadIntegrations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await integrationService.list();
      setIntegrations(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIntegrations();
  }, [loadIntegrations]);

  const resetModal = () => {
    setConnectProvider(null);
    setAccountName('');
    setToken('');
    setTeamId('');
    setShowToken(false);
    setConnectError('');
  };

  const handleConnectSubmit = async (e) => {
    e.preventDefault();
    if (!connectProvider) return;

    setSaving(true);
    setConnectError('');
    try {
      const payload = {
        provider: connectProvider,
        token: token.trim(),
      };
      if (accountName.trim()) payload.accountName = accountName.trim();
      if (connectProvider === 'VERCEL' && teamId.trim()) {
        payload.teamId = teamId.trim();
      }

      const created = await integrationService.create(payload);
      resetModal();
      addToast(`${created.provider} account verified and connected.`, 'success');
      await loadIntegrations();
      // Immediately discover available projects for the newly connected account
      handleDiscover(created.id);
    } catch (err) {
      setConnectError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscover = async (integrationId) => {
    setDiscoveringId(integrationId);
    setDiscoverySearch('');
    setSelectedIds(new Set());
    try {
      const data = await integrationService.discoverProjects(integrationId);
      setDiscoveryState(data);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setDiscoveringId(null);
    }
  };

  const handleSyncIntegration = async (integrationId) => {
    setSyncingId(integrationId);
    try {
      const res = await integrationService.syncIntegration(integrationId);
      addToast(
        `Sync complete: ${res.created || 0} created, ${res.updated || 0} updated across ${res.projectsSynced || 0} project(s).`,
        'success'
      );
      loadIntegrations();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await integrationService.remove(deleteTarget.id);
      addToast(`${deleteTarget.provider} integration disconnected.`, 'success');
      if (discoveryState?.integrationId === deleteTarget.id) {
        setDiscoveryState(null);
      }
      setDeleteTarget(null);
      loadIntegrations();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const filteredDiscovered = useMemo(() => {
    if (!discoveryState?.projects) return [];
    const q = discoverySearch.trim().toLowerCase();
    if (!q) return discoveryState.projects;
    return discoveryState.projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.repositoryUrl || '').toLowerCase().includes(q) ||
        (p.serviceType || '').toLowerCase().includes(q)
    );
  }, [discoveryState, discoverySearch]);

  const toggleProjectSelection = (extId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(extId)) next.delete(extId);
      else next.add(extId);
      return next;
    });
  };

  const handleImportSelected = async () => {
    if (!discoveryState || selectedIds.size === 0) return;
    const toImport = discoveryState.projects.filter(
      (p) => selectedIds.has(p.externalProjectId) && !p.alreadyImported
    );
    if (toImport.length === 0) return;

    setImporting(true);
    try {
      const res = await integrationService.importProjects(
        discoveryState.integrationId,
        toImport
      );
      addToast(
        `Imported ${res.importedCount} project(s)${res.skippedCount ? `, ${res.skippedCount} skipped` : ''}.`,
        'success'
      );
      setSelectedIds(new Set());
      // Refresh discovery list to reflect imported status
      await handleDiscover(discoveryState.integrationId);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-100">Integrations</h1>
        <p className="text-xs text-slate-400">
          Connect your Render and Vercel accounts using read-only tokens to discover projects and
          sync real deployment histories.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <CardSkeleton count={2} />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {PROVIDERS.map((prov) => {
            const existing = integrations.find((i) => i.provider === prov.key);
            const statusMeta = getIntegrationStatusMeta(
              existing?.connectionStatus || 'DISCONNECTED'
            );

            return (
              <div
                key={prov.key}
                className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#0f172a] p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-700 bg-slate-900 font-mono text-xs font-bold text-teal-400">
                        {prov.badge}
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-slate-100">{prov.name}</h2>
                        <span
                          className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                          {statusMeta.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="mt-4 text-xs leading-relaxed text-slate-400">{prov.description}</p>

                  {existing && (
                    <div className="mt-4 space-y-1.5 rounded-md border border-slate-800 bg-slate-950/60 p-3 text-xs">
                      <div className="flex items-center justify-between text-slate-300">
                        <span>Account: {existing.accountName}</span>
                        <span className="font-mono text-slate-500">••••{existing.tokenLast4}</span>
                      </div>
                      {existing.teamId && (
                        <p className="font-mono text-[11px] text-slate-400">
                          Team: {existing.teamId}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Last synced: {existing.lastSyncedAt ? formatDateTime(existing.lastSyncedAt) : 'Not synced yet'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-4">
                  {existing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={discoveringId === existing.id}
                        onClick={() => handleDiscover(existing.id)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
                      >
                        <FolderSearch className="h-3.5 w-3.5" />
                        {discoveringId === existing.id ? 'Discovering...' : 'Discover Projects'}
                      </button>
                      <button
                        type="button"
                        disabled={syncingId === existing.id}
                        onClick={() => handleSyncIntegration(existing.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${syncingId === existing.id ? 'animate-spin' : ''}`}
                        />
                        Sync
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(existing)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Disconnect
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConnectProvider(prov.key)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      Connect {prov.name}
                    </button>
                  )}
                  <span className="flex items-center gap-1 text-[11px] text-slate-500">
                    <Shield className="h-3 w-3" /> AES-256-GCM
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Discovered Projects Selection Panel */}
      {discoveryState && (
        <section className="rounded-lg border border-slate-800 bg-[#0f172a] p-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Discovered {discoveryState.provider === 'RENDER' ? 'Render Services' : 'Vercel Projects'} (
                {discoveryState.totalDiscovered})
              </h2>
              <p className="text-xs text-slate-400">
                Select the projects you want DeployWatch to import and monitor.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedIds.size === 0 || importing}
                onClick={handleImportSelected}
                className="rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-40"
              >
                {importing
                  ? 'Importing...'
                  : `Import Selected (${selectedIds.size})`}
              </button>
              <button
                type="button"
                onClick={() => setDiscoveryState(null)}
                className="rounded-md border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={discoverySearch}
              onChange={(e) => setDiscoverySearch(e.target.value)}
              placeholder="Filter discovered projects by name, type, or repository..."
              className="w-full rounded-md border border-slate-800 bg-slate-950 py-2 pr-3 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-teal-500/50 focus:outline-none"
            />
          </div>

          {filteredDiscovered.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={FolderSearch}
                title="No matching projects found"
                description="No projects were returned for your current search filter or provider account."
              />
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-800/70 rounded-md border border-slate-800">
              {filteredDiscovered.map((proj) => {
                const isSelected = selectedIds.has(proj.externalProjectId);
                return (
                  <div
                    key={proj.externalProjectId}
                    className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-800/30"
                  >
                    <button
                      type="button"
                      disabled={proj.alreadyImported}
                      onClick={() => toggleProjectSelection(proj.externalProjectId)}
                      className="flex flex-1 items-start gap-3 text-left disabled:cursor-default"
                    >
                      {proj.alreadyImported ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      ) : isSelected ? (
                        <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-teal-400" />
                      ) : (
                        <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-100">{proj.name}</span>
                          {proj.serviceType && (
                            <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                              {proj.serviceType}
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-slate-500">
                            {proj.branch || 'main'}
                          </span>
                        </div>
                        {proj.repositoryUrl && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">
                            {proj.repositoryUrl}
                          </p>
                        )}
                      </div>
                    </button>

                    {proj.alreadyImported && (
                      <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Imported
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Connect Modal */}
      {connectProvider && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-800 bg-[#0f172a] p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-teal-400" />
                <h2 className="text-sm font-semibold text-slate-100">
                  Connect {connectProvider === 'RENDER' ? 'Render' : 'Vercel'}
                </h2>
              </div>
              <button
                type="button"
                onClick={resetModal}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {connectError && (
              <div
                role="alert"
                className="mt-4 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
              >
                {connectError}
              </div>
            )}

            <form onSubmit={handleConnectSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Account Label (optional)
                </label>
                <input
                  type="text"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder={`Personal ${connectProvider === 'RENDER' ? 'Render' : 'Vercel'}`}
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  {connectProvider === 'RENDER' ? 'Render API Key' : 'Vercel Access Token'}
                </label>
                <div className="relative mt-1">
                  <input
                    type={showToken ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="off"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Paste read-only token"
                    className="w-full rounded-md border border-slate-700 bg-slate-950 py-2 pr-9 pl-3 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((prev) => !prev)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                  >
                    {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Verified live against {connectProvider === 'RENDER' ? 'Render' : 'Vercel'} API
                  and encrypted with AES-256-GCM before storage.
                </p>
              </div>

              {connectProvider === 'VERCEL' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Vercel Team ID (optional)
                  </label>
                  <input
                    type="text"
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                    placeholder="team_xxxxxxxxxxxxxxxx"
                    className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetModal}
                  className="rounded-md border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
                >
                  {saving ? 'Verifying...' : 'Connect'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Disconnect Integration"
        message={`Disconnect "${deleteTarget?.accountName}" (${deleteTarget?.provider})? Encrypted credentials will be permanently deleted.`}
        confirmLabel="Disconnect"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
