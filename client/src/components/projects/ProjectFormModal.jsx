import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

const INITIAL_FORM = {
  name: '',
  provider: 'RENDER',
  deploymentUrl: '',
  healthCheckPath: '/',
  environment: 'production',
  monitoringInterval: 5,
};

export default function ProjectFormModal({
  open,
  initialProject = null,
  submitting = false,
  onClose,
  onSubmit,
}) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialProject) {
      setForm({
        name: initialProject.name || '',
        provider: initialProject.provider || 'RENDER',
        deploymentUrl: initialProject.deploymentUrl || '',
        healthCheckPath: initialProject.healthCheckPath || '/',
        environment: initialProject.environment || 'production',
        monitoringInterval: initialProject.monitoringInterval || 5,
      });
    } else {
      setForm(INITIAL_FORM);
    }
    setError('');
  }, [initialProject, open]);

  const isEdit = Boolean(initialProject);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedUrl = form.deploymentUrl.trim();
    if (!trimmedUrl.startsWith('https://')) {
      setError('Deployment URL must be a publicly accessible HTTPS URL (https://...).');
      return;
    }

    try {
      await onSubmit({
        name: form.name.trim(),
        provider: form.provider,
        deploymentUrl: trimmedUrl,
        healthCheckPath: form.healthCheckPath.trim() || '/',
        environment: form.environment,
        monitoringInterval: Number(form.monitoringInterval),
      });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-lg rounded-lg border border-slate-800 bg-[#0f172a] p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  {isEdit ? 'Edit Monitored Project' : 'Add New Project'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Monitor a public Render, Vercel, or custom HTTPS deployment URL.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-slate-200"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="proj-name" className="block text-xs font-medium text-slate-300">
                  Project Name <span className="text-rose-400">*</span>
                </label>
                <input
                  id="proj-name"
                  type="text"
                  required
                  minLength={2}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="My Portfolio API"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="proj-provider" className="block text-xs font-medium text-slate-300">
                    Hosting Provider
                  </label>
                  <select
                    id="proj-provider"
                    value={form.provider}
                    onChange={(e) => setForm({ ...form, provider: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="RENDER">Render</option>
                    <option value="VERCEL">Vercel</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="proj-env" className="block text-xs font-medium text-slate-300">
                    Environment
                  </label>
                  <select
                    id="proj-env"
                    value={form.environment}
                    onChange={(e) => setForm({ ...form, environment: e.target.value })}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="production">Production</option>
                    <option value="staging">Staging</option>
                    <option value="development">Development</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="proj-url" className="block text-xs font-medium text-slate-300">
                  Deployment URL <span className="text-rose-400">*</span>
                </label>
                <input
                  id="proj-url"
                  type="url"
                  required
                  value={form.deploymentUrl}
                  onChange={(e) => setForm({ ...form, deploymentUrl: e.target.value })}
                  placeholder="https://myapp.onrender.com"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="proj-path" className="block text-xs font-medium text-slate-300">
                    Health Check Path (optional)
                  </label>
                  <input
                    id="proj-path"
                    type="text"
                    value={form.healthCheckPath}
                    onChange={(e) => setForm({ ...form, healthCheckPath: e.target.value })}
                    placeholder="/health"
                    className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="proj-interval" className="block text-xs font-medium text-slate-300">
                    Monitoring Interval
                  </label>
                  <select
                    id="proj-interval"
                    value={form.monitoringInterval}
                    onChange={(e) =>
                      setForm({ ...form, monitoringInterval: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="rounded-md border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
                >
                  {submitting
                    ? isEdit
                      ? 'Saving...'
                      : 'Adding & Checking...'
                    : isEdit
                      ? 'Save Changes'
                      : 'Add Project'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
