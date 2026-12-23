import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ChevronDown,
  Clock,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const FEATURES = [
  {
    icon: Globe,
    title: 'Zero-Credential URL Monitoring',
    description:
      'Register individual Render, Vercel, or custom HTTPS URLs without sharing hosting API tokens.',
  },
  {
    icon: Clock,
    title: 'Scheduled Health Checks',
    description:
      'Automated checks every 5, 10, or 15 minutes measure HTTP status, latency, DNS, and SSL.',
  },
  {
    icon: AlertTriangle,
    title: '5-Stage Incident Management',
    description:
      'Automatic outage detection after consecutive failures, deduplication, timeline updates, and recovery tracking.',
  },
  {
    icon: ShieldCheck,
    title: 'SSRF-Hardened & Public Status Pages',
    description:
      'Private IP/DNS-rebinding protection plus shareable public status pages for your users.',
  },
];

const FAQS = [
  {
    q: 'Do I need to connect my Render or Vercel API keys?',
    a: 'No. DeployWatch monitors your publicly accessible HTTPS endpoints directly, so your hosting account credentials stay completely private.',
  },
  {
    q: 'How does DeployWatch avoid false outage alerts?',
    a: 'A single transient failure marks a service DEGRADED. DeployWatch requires two consecutive failed checks before transitioning a service to DOWN and opening an incident.',
  },
  {
    q: 'Can I share uptime with my users?',
    a: 'Yes. You can publish a read-only public status page at /status/your-slug with only the projects you choose to make public.',
  },
  {
    q: 'How is availability calculated?',
    a: 'Availability = (Successful eligible checks / Total eligible checks) × 100 across 24h, 7d, and 30d windows. Missing checks are never counted as successful.',
  },
];

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="min-h-screen bg-[#0a101d] text-slate-100">
      {/* Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0d1424]/90 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-teal-500/30 bg-teal-500/10 text-teal-400">
              <Activity className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-100">
              DeployWatch
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-medium text-slate-400 md:flex">
            <a href="#features" className="hover:text-slate-100">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-slate-100">
              How It Works
            </a>
            <a href="#analytics" className="hover:text-slate-100">
              Analytics
            </a>
            <a href="#faq" className="hover:text-slate-100">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
              >
                Open Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-md border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="hidden items-center gap-1.5 rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400 sm:inline-flex"
                >
                  Start Monitoring
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-22">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="max-w-3xl"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Uptime Intelligence &amp; Incident Management
          </div>

          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-slate-50 sm:text-5xl">
            Know When Your Applications Go Down. Before Your Users Do.
          </h1>

          <p className="mt-5 text-base leading-relaxed text-slate-400 sm:text-lg">
            Monitor uptime, track performance and manage incidents across all your deployed
            applications from one intelligent dashboard.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              to={isAuthenticated ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 rounded-md bg-teal-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-teal-400"
            >
              Start Monitoring
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#features"
              className="rounded-md border border-slate-700 bg-slate-900/60 px-5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
            >
              Explore Features
            </a>
          </div>
        </motion.div>

        {/* Clearly Labeled Illustrative Preview */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08 }}
          className="mt-14 rounded-xl border border-slate-800 bg-[#0f172a] p-5 shadow-2xl"
        >
          <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              <span className="text-xs font-medium text-slate-200">
                Illustrative Workspace Preview
              </span>
            </div>
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400">
              Sample UI Layout — Real metrics populate after sign-in
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: 'Availability (30d)', val: '99.94%', cls: 'text-emerald-400' },
              { label: 'Avg Response', val: '142 ms', cls: 'text-teal-400' },
              { label: 'Checks Passing', val: 'UP', cls: 'text-emerald-400' },
              { label: 'Incident Lifecycle', val: '5 Stages', cls: 'text-cyan-400' },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-md border border-slate-800 bg-slate-950/60 p-4"
              >
                <p className="text-[11px] text-slate-400">{card.label}</p>
                <p className={`mt-1.5 font-mono text-lg font-semibold ${card.cls}`}>{card.val}</p>
              </div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* Feature Overview */}
      <section id="features" className="border-t border-slate-800/80 bg-[#0d1424]/50 py-16">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-xl font-semibold text-slate-100">Monitoring Capabilities</h2>
          <p className="mt-2 text-sm text-slate-400">
            Engineered for real-world reliability across Render, Vercel, and custom HTTPS endpoints.
          </p>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-lg border border-slate-800 bg-[#0f172a] p-5"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-800 bg-slate-900 text-teal-400">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-4 text-sm font-medium text-slate-100">{feat.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{feat.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works & Incident Management */}
      <section id="how-it-works" className="border-t border-slate-800/80 py-16">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 lg:grid-cols-2">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">How It Works</h2>
            <div className="mt-6 space-y-4">
              {[
                ['01', 'Register & Add URLs', 'Submit your public Render, Vercel, or custom HTTPS URLs with an optional /health path.'],
                ['02', 'Distributed Worker Checks', 'Our standalone worker executes SSRF-safe GET checks on your 5, 10, or 15-minute schedule.'],
                ['03', 'Incidents & Public Status', 'Track 5-stage incidents, receive alerts, export CSV/PDF reports, and share /status/:slug.'],
              ].map(([step, title, detail]) => (
                <div key={step} className="rounded-lg border border-slate-800 bg-[#0f172a]/70 p-4">
                  <span className="font-mono text-xs font-semibold text-teal-400">{step}</span>
                  <h3 className="mt-1 text-sm font-medium text-slate-100">{title}</h3>
                  <p className="mt-1 text-xs text-slate-400">{detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div id="analytics" className="space-y-4">
            <h2 className="text-xl font-semibold text-slate-100">
              Incident Management &amp; Performance Analytics
            </h2>
            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                5-Stage Incident Lifecycle
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Incidents progress through <span className="font-mono text-slate-200">DETECTED</span>,{' '}
                <span className="font-mono text-slate-200">INVESTIGATING</span>,{' '}
                <span className="font-mono text-slate-200">IDENTIFIED</span>,{' '}
                <span className="font-mono text-slate-200">MONITORING</span>, and{' '}
                <span className="font-mono text-slate-200">RESOLVED</span> with full audit timelines
                and automatic downtime calculation.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0f172a] p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                <BarChart3 className="h-4 w-4 text-teal-400" />
                Windowed Availability &amp; Exports
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Compare 24-hour, 7-day, and 30-day availability alongside average, median, and
                maximum response times, and export user-scoped CSV or PDF reports anytime.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-slate-800/80 bg-[#0d1424]/50 py-16">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="text-center text-xl font-semibold text-slate-100">
            Frequently Asked Questions
          </h2>
          <div className="mt-8 space-y-3">
            {FAQS.map((item, idx) => (
              <div key={item.q} className="rounded-lg border border-slate-800 bg-[#0f172a]">
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? -1 : idx)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-xs font-medium text-slate-100"
                >
                  {item.q}
                  <ChevronDown
                    className={`h-4 w-4 text-slate-400 transition-transform ${
                      openFaq === idx ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openFaq === idx && (
                  <p className="border-t border-slate-800/80 px-5 py-3 text-xs leading-relaxed text-slate-400">
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-slate-800/80 py-16 text-center">
        <div className="mx-auto max-w-2xl px-6">
          <h2 className="text-2xl font-semibold text-slate-100">
            Ready to monitor your deployed apps?
          </h2>
          <p className="mt-3 text-sm text-slate-400">
            Create an isolated workspace in seconds and start tracking uptime immediately.
          </p>
          <div className="mt-6">
            <Link
              to={isAuthenticated ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 rounded-md bg-teal-500 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-teal-400"
            >
              Start Monitoring
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800/80 bg-[#0d1424] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-xs text-slate-500 sm:flex-row">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-teal-400" />
            <span>DeployWatch — Application Monitoring &amp; Incident Management</span>
          </div>
          <p>Render, Vercel &amp; Custom HTTPS URLs</p>
        </div>
      </footer>
    </div>
  );
}
