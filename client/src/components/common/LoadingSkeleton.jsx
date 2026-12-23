export function CardSkeleton({ count = 4 }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-28 animate-pulse rounded-lg border border-slate-800 bg-[#0f172a] p-5"
        >
          <div className="h-3 w-24 rounded bg-slate-800" />
          <div className="mt-4 h-7 w-16 rounded bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0f172a] p-4">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-10 animate-pulse rounded bg-slate-800/60" />
      ))}
    </div>
  );
}
