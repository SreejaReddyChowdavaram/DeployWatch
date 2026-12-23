# DeployWatch — Monitoring Architecture

## 1. Worker & Distributed Locking
- **Standalone Worker:** `server/src/worker.js` runs independently of the Express API (`server/src/server.js`).
- **Distributed Lease Lock:** `JobLock` (`server/src/models/JobLock.js`) uses atomic `findOneAndUpdate` with a 55-second TTL (`lockedUntil`) so normally one worker runs a cycle at a time.
- **Per-Project Claim:** A cycle can outlast the lease, so each due check is also claimed atomically by advancing `lastCheckedAt`. This, not the lease, guarantees that a due check runs once.
- **Graceful Shutdown:** On `SIGTERM` the worker starts no new checks, waits for those in flight, releases the lease, then disconnects.
- **Interval Scheduling:** `node-cron` ticks every minute (`* * * * *`), querying active projects whose `monitoringInterval` (5, 10, or 15 minutes) has elapsed since `lastCheckedAt`. A 30-second tolerance absorbs tick jitter; without it, 5-minute checks drift to 6 minutes.
- **Bounded Concurrency:** Up to 5 projects are checked concurrently; a failure on one URL never terminates the worker or blocks other projects.

## 2. Health Status & 2-Consecutive-Failure Policy
- `200–399` within threshold -> `UP` (`isSuccessful: true`)
- `200–399` exceeding `SLOW_RESPONSE_THRESHOLD_MS` (3000ms) -> `DEGRADED` (`isSuccessful: true`)
- `400–499` -> `DEGRADED` (`isSuccessful: false`)
- `500–599`, DNS failure, SSL error, connection refused -> check status `DOWN`; project transitions to `DEGRADED` on 1st failure and `DOWN` after **2 consecutive failures**.
- Timeout -> check status `TIMEOUT`; project transitions to `TIMEOUT` after **2 consecutive failures**.

## 3. Incident Lifecycle & Availability Formula
- **Lifecycle Stages:** `DETECTED` -> `INVESTIGATING` -> `IDENTIFIED` -> `MONITORING` -> `RESOLVED`.
- **Deduplication:** Repeated failures during an active outage increment `checkCount` on the existing `OPEN` incident instead of creating duplicates. A unique partial index allows one open incident per project.
- **Auto-Recovery:** When any check succeeds, including a slow (`DEGRADED`) one, an `OPEN` incident is automatically marked `RESOLVED` with `downtimeDurationMs`.
- **Availability:** `Availability = (Successful eligible checks / Total eligible checks) * 100` over 24h, 7d, and 30d windows. Missing checks are never counted as successful.
- **Downtime:** Measured from the failure that opened the incident (the second in a row) to the first successful check. Reports count an ongoing incident up to the present.
- **Response time:** Time to response headers, including DNS and redirects. The body is not downloaded.
- **Time limit:** `URL_CHECK_TIMEOUT_MS` covers the whole check: DNS, connection, headers and all redirects.
