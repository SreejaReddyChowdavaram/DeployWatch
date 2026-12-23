# Journal 4: Monitoring Engine and Incident Detection

## One check

[urlMonitoringService.js](../../server/src/services/urlMonitoringService.js) sends one GET request. A single 8-second limit covers everything: DNS, connection, headers and up to three redirects. Response time is measured to the response headers. The body is not downloaded, so a large or slow page cannot stall the worker.

| Result | Status of the check |
| :--- | :--- |
| 2xx or 3xx | `UP`, or `DEGRADED` above 3 seconds |
| 4xx | `DEGRADED`, counted as a failure |
| 5xx, DNS, TLS or connection error | `DOWN` |
| No answer in time | `TIMEOUT` |

## Safe requests

Users choose the address and the server makes the request. Without protection, that would let anyone make the server call its own internal network (SSRF). [ssrfGuard.js](../../server/src/utils/ssrfGuard.js) handles it in layers:

```mermaid
flowchart TD
  A[URL] --> B{HTTPS, no credentials, public hostname?}
  B -- no --> X[Refused]
  B -- yes --> C[Resolve every address]
  C --> D{All addresses public?}
  D -- no --> X
  D -- yes --> E[Connect to that exact address]
  E --> F{Redirect?}
  F -- yes, up to 3 --> B
  F -- no --> G[Record result]
```

- **Every address is checked**, not only the first. A name with one public and one private address is refused.
- **DNS rebinding:** the request connects to the address that was validated and does not look the name up again, so the answer cannot change in between.
- **Redirects** are followed by hand and go through the same checks.
- **IPv6** is limited to public ranges. A NAT64 address is judged by the IPv4 address inside it.

The last rule corrected an earlier fix that blocked all NAT64 addresses. That was safe, but it also blocked ordinary sites on networks that use NAT64.

## Scheduling

The scheduler ([urlMonitoringJob.js](../../server/src/jobs/urlMonitoringJob.js)) runs every minute:

1. Take a 55-second lease in MongoDB, so normally one worker runs at a time.
2. Find active projects whose 5, 10 or 15 minutes have passed.
3. Claim each one before checking it, five at a time.

The claim prevents duplicate checks even when a cycle outlasts its lease:

```js
Project.findOneAndUpdate(
  { _id: project._id, isActive: true, lastCheckedAt: project.lastCheckedAt },
  { $set: { lastCheckedAt: new Date() } },
  { returnDocument: 'after' }
);
```

If another worker got there first, `lastCheckedAt` has changed and nothing matches. Paused projects never match.

A 30-second tolerance absorbs small timing differences. Without it, five-minute checks slipped to six.

## Incident lifecycle

```mermaid
stateDiagram-v2
  [*] --> DETECTED: second failure in a row
  DETECTED --> INVESTIGATING: set by the user
  INVESTIGATING --> IDENTIFIED
  IDENTIFIED --> MONITORING
  MONITORING --> RESOLVED
  DETECTED --> RESOLVED: next successful check
  RESOLVED --> [*]
```

- One failure marks a project `DEGRADED`. The second in a row marks it `DOWN` or `TIMEOUT` and opens an incident.
- 4xx answers never open an incident, because the server is responding.
- Further failures are counted on the open incident. A unique index stops two workers opening it twice.
- Any successful check resolves it from any stage, even a slow one, and records the downtime.

## Verified on the live site, 2026-12-23

A temporary project was pointed at `example.com`, then at `expired.badssl.com`, then back:

| Time | Event | Result |
| :--- | :--- | :--- |
| 12:26 | First check | `UP`, 110 ms |
| 12:26 | First failure | `DEGRADED` |
| 12:26 | Second failure | `TIMEOUT`, incident and alert created |
| 12:28 | Healthy again | `UP`, incident resolved, downtime 1m 5s |
| 12:33 | Scheduled check, no one involved | `UP`, 27 ms |

## Problems found and fixed

- Healthy pages over 256 KB were reported `DOWN`.
- A server sending its page very slowly ignored the time limit and would have stopped monitoring for everyone.
- Two workers could check the same project twice or open two incidents.
- An incident stayed open after a slow but successful recovery.
- Shutdown closed the database while checks were still running.

## Still open

- Checks come from one location, so a network problem there looks like an outage.
- Downtime starts at the second failure, so it can miss up to one interval.
- An incident left open on a paused project stays open, and its downtime keeps counting until the next successful check.
- History is kept forever: about 105,000 checks a year for one project at five minutes.
