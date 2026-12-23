export const MONITOR_STATUS_META = {
  UP: {
    label: 'UP',
    badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    dotClass: 'bg-emerald-400',
  },
  DEGRADED: {
    label: 'DEGRADED',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    dotClass: 'bg-amber-400',
  },
  DOWN: {
    label: 'DOWN',
    badgeClass: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    dotClass: 'bg-rose-400',
  },
  TIMEOUT: {
    label: 'TIMEOUT',
    badgeClass: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    dotClass: 'bg-rose-400',
  },
  PAUSED: {
    label: 'PAUSED',
    badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    dotClass: 'bg-sky-400',
  },
  UNKNOWN: {
    label: 'UNKNOWN',
    badgeClass: 'border-slate-700 bg-slate-800/80 text-slate-400',
    dotClass: 'bg-slate-500',
  },
};

export const getStatusMeta = (status) =>
  MONITOR_STATUS_META[(status || '').toUpperCase()] || MONITOR_STATUS_META.UNKNOWN;
