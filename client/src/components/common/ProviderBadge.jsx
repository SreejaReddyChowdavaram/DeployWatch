export default function ProviderBadge({ provider }) {
  const normalized = (provider || '').toUpperCase();
  const meta =
    normalized === 'RENDER'
      ? { short: 'RN', label: 'Render', cls: 'border-teal-500/30 bg-teal-500/10 text-teal-300' }
      : normalized === 'VERCEL'
        ? { short: 'VC', label: 'Vercel', cls: 'border-slate-600 bg-slate-800 text-slate-200' }
        : { short: 'OT', label: 'Other', cls: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300' };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium ${meta.cls}`}
    >
      <span className="font-mono text-[10px] font-semibold">{meta.short}</span>
      {meta.label}
    </span>
  );
}
