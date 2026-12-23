import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, LogOut, Palette, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { formatDateTime } from '../utils/formatDate';

export default function SettingsPage() {
  const { user, updateProfile, logout } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [prefs, setPrefs] = useState({
    inAppNotifications: user?.preferences?.inAppNotifications ?? true,
    emailNotifications: user?.preferences?.emailNotifications ?? false,
    notifyOnDown: user?.preferences?.notifyOnDown ?? true,
    notifyOnRecovery: user?.preferences?.notifyOnRecovery ?? true,
    notifyOnSlowResponse: user?.preferences?.notifyOnSlowResponse ?? true,
    compactMode: user?.preferences?.compactMode ?? false,
  });
  const [saving, setSaving] = useState(false);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({ name: name.trim(), preferences: prefs });
      addToast('Settings saved.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <form onSubmit={handleSaveSettings} className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Settings</h1>
          <p className="text-xs text-slate-400">
            Manage your profile, notification preferences, appearance, and session.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>

      {/* Profile */}
      <section className="rounded-lg border border-slate-800 bg-[#0f172a] p-6">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-100">
          <User className="h-4 w-4 text-teal-400" />
          Profile
        </div>
        <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2">
          <div>
            <label htmlFor="settings-name" className="block text-slate-400">
              Full Name
            </label>
            <input
              id="settings-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <span className="block text-slate-400">Email Address</span>
            <p className="mt-2 font-medium text-slate-200">{user?.email || '—'}</p>
          </div>
        </div>
      </section>

      {/* Account */}
      <section className="rounded-lg border border-slate-800 bg-[#0f172a] p-6">
        <h2 className="text-sm font-medium text-slate-100">Account</h2>
        <dl className="mt-4 grid gap-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-slate-400">Role</dt>
            <dd className="mt-1 font-mono text-slate-200 uppercase">{user?.role || 'user'}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Member Since</dt>
            <dd className="mt-1 text-slate-200">{formatDateTime(user?.createdAt)}</dd>
          </div>
        </dl>
      </section>

      {/* Notifications */}
      <section className="rounded-lg border border-slate-800 bg-[#0f172a] p-6">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-100">
          <Bell className="h-4 w-4 text-teal-400" />
          Notifications
        </div>
        <div className="mt-4 space-y-3 text-xs">
          {[
            ['inAppNotifications', 'Enable in-app notifications'],
            ['emailNotifications', 'Enable email notifications (requires server SMTP configuration)'],
            ['notifyOnDown', 'Alert when an application goes DOWN'],
            ['notifyOnRecovery', 'Alert when an application recovers (UP)'],
            ['notifyOnSlowResponse', 'Alert on slow-response degradation'],
          ].map(([key, label]) => (
            <label key={key} className="flex cursor-pointer items-center gap-2.5 text-slate-300">
              <input
                type="checkbox"
                checked={prefs[key]}
                onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })}
                className="accent-teal-500"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Appearance */}
      <section className="rounded-lg border border-slate-800 bg-[#0f172a] p-6">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-100">
          <Palette className="h-4 w-4 text-teal-400" />
          Appearance
        </div>
        <div className="mt-4 space-y-2 text-xs">
          <label className="flex cursor-pointer items-center gap-2.5 text-slate-300">
            <input
              type="checkbox"
              checked={prefs.compactMode}
              onChange={(e) => setPrefs({ ...prefs, compactMode: e.target.checked })}
              className="accent-teal-500"
            />
            <span>Compact tables</span>
          </label>
          <p className="text-[11px] text-slate-500">
            Dark Navy theme is active by default. Light theme switching is not yet available.
          </p>
        </div>
      </section>

      {/* Security & Logout */}
      <section className="rounded-lg border border-slate-800 bg-[#0f172a] p-6">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-100">
          <ShieldCheck className="h-4 w-4 text-teal-400" />
          Security &amp; Session
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          Signing out ends your session on every device. Monitored URLs are private to your
          account, and internal network addresses are always blocked.
        </p>
        <div className="mt-5">
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out of DeployWatch
          </button>
        </div>
      </section>
    </form>
  );
}
