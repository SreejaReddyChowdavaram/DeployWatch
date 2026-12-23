export const formatDuration = (durationMs) => {
  if (durationMs === null || durationMs === undefined || Number.isNaN(Number(durationMs))) {
    return '—';
  }
  const totalSeconds = Math.round(Number(durationMs) / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
};
