# Final Project Audit

Date: 2026-12-23. Covers the source as committed with this document. Test evidence is in [TEST_RESULTS.md](TEST_RESULTS.md).

## Verdict

The core product works: accounts, projects, monitoring, incidents, analytics, notifications and status pages all passed automated tests against a real MongoDB and in a real browser. As found, though, the project could not be installed from a fresh copy, its worker had no start command, and several monitoring results were wrong. Those problems are fixed. The project was deployed after this audit; see [DEPLOYMENT_READINESS.md](DEPLOYMENT_READINESS.md).

## Features

| Module | Status | Evidence and gaps |
| :--- | :--- | :--- |
| Landing page | IMPLEMENTED_AND_TESTED | Browser. Its sample figures are labelled as illustrative |
| Registration, login, logout | IMPLEMENTED_AND_TESTED | API and browser |
| Dashboard | IMPLEMENTED_AND_TESTED | Browser |
| Projects: add, edit, delete, details, search, filters | IMPLEMENTED_AND_TESTED | API and browser |
| Pause and resume a project | IMPLEMENTED_AND_TESTED | API and browser |
| Scheduled monitoring | IMPLEMENTED_AND_TESTED | Two real worker processes, short intervals. No multi-day run |
| Check now | IMPLEMENTED_AND_TESTED | API and browser |
| Monitoring history | IMPLEMENTED_AND_TESTED | API and browser |
| Incidents | IMPLEMENTED_AND_TESTED | API and browser |
| Analytics and CSV/PDF export | IMPLEMENTED_AND_TESTED | API and browser. PDF layout not reviewed |
| Public status pages | IMPLEMENTED_AND_TESTED | API and browser: create, edit, view, disable, delete |
| In-app notifications | IMPLEMENTED_AND_TESTED | API and browser |
| Email notifications | IMPLEMENTED_NOT_TESTED | Needs SMTP credentials |
| Settings | IMPLEMENTED_AND_TESTED | Browser: profile, alert preferences, compact tables |
| Password reset, email verification, account deletion | NOT_IMPLEMENTED | |
| Live page updates | NOT_IMPLEMENTED | Pages refresh on navigation or by button |
| Render/Vercel API integration, deployment tracking | NOT_IMPLEMENTED | 30 source files remain, but no route or page loads them |

## Issues found and fixed

P0 to P2 issues were reproduced before they were changed, except where marked "by inspection". Most P3 and P4 issues were found by reading the code or using the interface. Most fixes have a regression test.

### P0: security

| Issue | Fix |
| :--- | :--- |
| The server's real dependency tree had 5 advisories: 2 critical (`mongodb`, `mongoose`), 1 high (`zod`), 2 moderate. The critical SRV advisory applies to `mongodb+srv://` users | Mongoose 9, Zod 4, node-cron 4. `npm audit` now reports 0 |
| The DNS-over-HTTPS fallback accepted a database host outside the cluster's domain (by inspection) | Hosts are validated |
| The SSRF guard allowed IPv6 forms that can reach internal addresses (NAT64, 6to4, IPv4-compatible, site-local) | Only public IPv6 is allowed |
| `npm test` wrote to the database in `server/.env`, which is the live Atlas database (by inspection) | Tests use a temporary local database |

### P1: core function

| Issue | Fix |
| :--- | :--- |
| `package.json` files listed 4 of the 13 server packages in use and none of the frontend's, so a fresh copy could not run | Restored to match the lockfiles; checked with a clean install |
| Healthy pages over 256 KB were reported `DOWN` | The body is no longer downloaded |
| A server sending its page slowly ignored the time limit, which would stop monitoring for every user | One limit covers the whole check |
| Overlapping workers checked the same project twice | Each check is claimed atomically |
| Concurrent failures opened duplicate incidents | Unique index on open incidents |
| Five-minute checks slipped to six | 30-second tolerance |
| An incident stayed open after a slow but successful recovery | Any successful check resolves it |
| Median response time was wrong above 5,000 checks, about 17 days of one project | Computed over all checks |
| An ongoing outage counted as zero downtime | Counted up to now |
| The project filter did not affect the trend charts or incident list | It does now |
| On a new database, the worker lock could be taken twice before its index existed | Startup waits for indexes |

### P2: deployment

| Issue | Fix |
| :--- | :--- |
| `render.yaml` ran `npm run worker`, which did not exist | Added |
| Hosting health probes were rate limited: 429 after 300 requests in 15 minutes | Probes are exempt |
| Shutdown disconnected the database during checks (by inspection) | In-flight checks finish first |
| "Check now" and first checks ignored the configured time limits (by inspection) | Same settings everywhere |

### P3 and P4: usability

- A public status page said "All Monitored Services Operational" when services were degraded.
- The slug field's validation pattern was invalid in current Chrome, so it did nothing.
- Any network error at startup signed the user out.
- Search sent two requests per keystroke, and the top search bar did nothing on the Projects page.
- Resolved incidents could be moved back to an active stage while staying resolved.
- Deleting a project left its notifications and status-page references.
- Changing a project's URL kept the old site's status.
- Malformed filters and IDs returned 500.
- CSV cells could be read as spreadsheet formulas.
- "Sign Out" was pushed below the screen on long pages.

### Second pass

| Issue | Fix |
| :--- | :--- |
| A copied login token worked for up to 7 days after signing out | Signing out now ends every session of that user |
| Open registration had no limit on projects per user | 50 per account |
| Pausing a project and editing a status page had no controls in the interface | Added |
| The compact-table setting did nothing | It now applies |
| The screen went blank when a page could not be downloaded | Retries once, then offers a reload |
| Public pages, dashboard and reports showed a paused project as up | They report it as paused |

## Remaining risks

| Severity | Risk | Recommendation |
| :--- | :--- | :--- |
| High | The Atlas user in `server/.env` has the `atlasAdmin` role | Create a `readWrite` user for this database and rotate the password |
| Medium | Tokens are kept in `localStorage`, readable by any injected script | Move to an HttpOnly cookie if the threat model needs it |
| Low | Open registration with no email verification, so one person can hold several accounts | Add email verification |
| Low | Rate limits are per process and per IP; people behind one address share 300 requests per 15 minutes | Shared store, keyed by user |
| Low | Registration reveals whether an email has an account | Accept, or add email verification |
| Low | A blocked address is echoed in the project owner's error message | Shorten the message |

## Architecture and performance

- **A separate worker is right.** Inside the API, monitoring stops whenever the web service sleeps or restarts. Production turns the embedded mode off by default.
- **Several workers are safe.** If one crashes mid-check, that check is skipped until the next interval.
- **Database loss:** the process stays up, readiness reports 503, and monitoring resumes when the database returns.
- **Capacity:** 5 checks at a time. If every site times out, one worker handles about 37 a minute. Raise the concurrency before that matters.
- **Storage:** history is never deleted. One project at five minutes adds about 105,000 documents a year. A TTL index is a one-line change, but it deletes data, so it is left to the owner.
- **Unbounded lists:** projects and status pages are returned without paging.
- **Frontend:** pages load on demand. The two largest files are 155 KB and 111 KB compressed.
