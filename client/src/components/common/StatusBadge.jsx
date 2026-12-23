import { getStatusMeta } from '../../utils/statusHelpers';

/**
 * `live` marks a current status, as opposed to a past check: its dot pulses while the project
 * is monitored, and a paused project shows PAUSED instead of its last known status.
 */
export default function StatusBadge({ status, live = false, paused = false }) {
  const meta = getStatusMeta(paused ? 'PAUSED' : status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {live && !paused && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${meta.dotClass}`}
          />
        )}
        <span className={`relative h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      </span>
      {meta.label}
    </span>
  );
}
