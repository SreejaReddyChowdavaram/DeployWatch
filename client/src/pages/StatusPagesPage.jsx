import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Globe, Plus, Trash2, X } from 'lucide-react';
import { statusPageService } from '../services/statusPageService';
import { projectService } from '../services/projectService';
import { useToast } from '../hooks/useToast';
import EmptyState from '../components/common/EmptyState';
import ConfirmDialog from '../components/common/ConfirmDialog';
import { CardSkeleton } from '../components/common/LoadingSkeleton';

export default function StatusPagesPage() {
  const { addToast } = useToast();
  const [pages, setPages] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    title: '',
    slug: '',
    description: '',
    projectIds: [],
    isEnabled: true,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pagesRes, projRes] = await Promise.all([
        statusPageService.list(),
        projectService.list(),
      ]);
      setPages(pagesRes);
      setProjects(projRes);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleProject = (id) => {
    setForm((prev) => {
      const exists = prev.projectIds.includes(id);
      return {
        ...prev,
        projectIds: exists
          ? prev.projectIds.filter((p) => p !== id)
          : [...prev.projectIds, id],
      };
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await statusPageService.create(form);
      addToast('Public status page created.', 'success');
      setModalOpen(false);
      setForm({ title: '', slug: '', description: '', projectIds: [], isEnabled: true });
      await loadData();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (page) => {
    try {
      await statusPageService.update(page._id, { isEnabled: !page.isEnabled });
      addToast(`Status page ${!page.isEnabled ? 'enabled' : 'disabled'}.`, 'success');
      await loadData();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await statusPageService.remove(deleteTarget._id);
      addToast('Status page deleted.', 'success');
      setDeleteTarget(null);
      await loadData();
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
          <h1 className="text-lg font-semibold text-slate-100">Public Status Pages</h1>
          <p className="text-xs text-slate-400">
            Publish read-only uptime status pages for selected monitored applications.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
        >
          <Plus className="h-3.5 w-3.5" />
          New Status Page
        </button>
      </div>

      {loading ? (
        <CardSkeleton count={2} />
      ) : pages.length === 0 ? (
        <EmptyState
          icon={Globe}
          title="No public status pages yet"
          description="Create a public status page to share live application availability and incident updates with your users."
          action={
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
            >
              Create Status Page
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {pages.map((page) => (
            <div key={page._id} className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">{page.title}</h2>
                  <p className="mt-1 font-mono text-xs text-teal-400">/status/{page.slug}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleEnabled(page)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    page.isEnabled
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-700 bg-slate-800 text-slate-400'
                  }`}
                >
                  {page.isEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              {page.description && (
                <p className="mt-2 text-xs text-slate-400">{page.description}</p>
              )}

              <p className="mt-3 text-xs text-slate-400">
                Public projects: {page.projectIds?.length || 0}
              </p>

              <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
                <Link
                  to={`/status/${page.slug}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300"
                >
                  Open Public Page <ExternalLink className="h-3 w-3" />
                </Link>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(page)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                  aria-label="Delete status page"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-800 bg-[#0f172a] p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">Create Public Status Page</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Page Title</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Acme Cloud Status"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Unique Slug</label>
                <input
                  type="text"
                  required
                  pattern="[a-z0-9\-]+"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
                  placeholder="acme-status"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Live availability for Acme production services"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300">
                  Select Public Projects
                </span>
                <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded border border-slate-800 bg-slate-950/60 p-2.5">
                  {projects.length === 0 ? (
                    <p className="text-[11px] text-slate-500">No monitored projects available.</p>
                  ) : (
                    projects.map((p) => (
                      <label
                        key={p._id}
                        className="flex cursor-pointer items-center gap-2 text-xs text-slate-200"
                      >
                        <input
                          type="checkbox"
                          checked={form.projectIds.includes(p._id)}
                          onChange={() => toggleProject(p._id)}
                          className="accent-teal-500"
                        />
                        <span>{p.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
                >
                  {saving ? 'Creating...' : 'Create Page'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Status Page"
        message={`Delete public status page "${deleteTarget?.title}" (/status/${deleteTarget?.slug})?`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
