const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const parseRetryAfterMs = (headers) => {
  const retryAfter = headers?.['retry-after'] || headers?.['x-ratelimit-reset'];
  if (!retryAfter) return null;

  const seconds = Number(retryAfter);
  if (!Number.isNaN(seconds)) {
    // Handle Unix epoch seconds vs delta seconds
    if (seconds > 1e9) {
      return Math.max(0, seconds * 1000 - Date.now());
    }
    return Math.max(0, seconds * 1000);
  }

  const dateMs = Date.parse(retryAfter);
  return Number.isNaN(dateMs) ? null : Math.max(0, dateMs - Date.now());
};

/**
 * Executes an async HTTP request function with bounded retries,
 * exponential backoff with jitter, and Retry-After support for 429/5xx.
 */
export const withRetry = async (fn, { maxRetries = 3, baseDelayMs = 500, maxDelayMs = 8000 } = {}) => {
  let attempt = 0;

  while (true) {
    try {
      return await fn();
    } catch (error) {
      const status = error.response?.status;
      const isRetryable =
        status === 429 ||
        (status >= 500 && status < 600) ||
        error.code === 'ECONNABORTED' ||
        error.code === 'ETIMEDOUT' ||
        error.code === 'ECONNRESET';

      if (!isRetryable || attempt >= maxRetries) {
        throw error;
      }

      const retryAfterMs = parseRetryAfterMs(error.response?.headers);
      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      const jitter = Math.floor(Math.random() * 250);
      const delayMs = retryAfterMs !== null ? Math.min(maxDelayMs, retryAfterMs) : expDelay + jitter;

      attempt += 1;
      await sleep(delayMs);
    }
  }
};
