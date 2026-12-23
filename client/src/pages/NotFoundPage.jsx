import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0a101d] px-4 text-center">
      <p className="font-mono text-xs font-semibold text-teal-400">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-100">Page not found</h1>
      <p className="mt-2 text-sm text-slate-400">
        The route you requested does not exist in DeployWatch.
      </p>
      <Link
        to="/dashboard"
        className="mt-6 rounded-md bg-teal-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-400"
      >
        Back to Dashboard
      </Link>
    </div>
  );
}
