# Test Results

Date: 2026-12-24. Windows 11, Node.js 24.13.0, MongoDB 8.3.4, Chrome. The first final run used a clean copy of the project with fresh `npm ci` installs; the current figures are from the working copy after the second round of fixes.

## Summary

| Check | As found | Now |
| :--- | :--- | :--- |
| `npm run check:server` | Script missing | Pass |
| `npm run lint` | Script missing; ESLint run directly was clean | Pass |
| `npm run build` | Pass, using packages already on this computer | Pass |
| `npm test` | 9 of 10 passed | 41 of 41 passed |
| `npm run test:e2e` | Did not exist | 17 of 17 passed |
| `npm audit`, server | 2 critical, 1 high, 2 moderate | 0 |
| `npm audit`, client and root | 0 | 0 |

The first server audit wrongly showed 0, because the old workspace setup made npm audit the root lockfile instead. The figures above come from the server's own lockfile.

The one original failure was the worker lock on a new database, a real defect.

## What kind of evidence each test gives

| Kind | What ran |
| :--- | :--- |
| Unit, with a simulated DNS resolver | DNS rebinding, mixed public and private answers, a resolver that never replies |
| Local integration: real API, real local MongoDB, controlled local web servers | Status mapping, incidents, recovery, analytics, isolation, authentication, limits, deletion |
| Live external sites | `example.com` (healthy, 404) and `expired.badssl.com` (certificate failure), in the browser test, the worker test and one API test |
| Browser, production build | Every screen in one user journey, including a 375-pixel phone width. Any console error fails it |
| Real worker processes (manual) | Two at once: four projects, one check each, no errors, clean exit |
| Database outage (manual) | MongoDB stopped and restarted: API stayed up, readiness went 503 then 200, monitoring resumed |
| Live Atlas (manual, read-only) | Connects; server 8.0.40; expected collections; no conflict with the new incident index |

Nothing here is a mocked hosting-provider test.

## Security tests

- **SSRF, all blocked:** localhost, 127.0.0.1, private IPv4, private and link-local IPv6, cloud metadata, redirect to a private address, DNS rebinding, non-HTTPS.
- **Accounts:** wrong password, missing, altered and expired tokens return 401. Signing out invalidates every token of that user.
- **Isolation:** reading or changing another user's project, incident, notification or status page returns 404.
- **CORS:** the configured origin is allowed; another origin is not.

## Live site

Results from the deployed site are in [DEPLOYMENT_READINESS.md](DEPLOYMENT_READINESS.md).

## Not tested

- Email delivery
- A real `SIGTERM` signal: Windows cannot send one, so the handler was triggered from inside the process
- Load, long-running stability, and browsers other than Chrome
- Screen readers

The browser test depends on `expired.badssl.com`, which sometimes resets connections. The test accepts any kind of outage from it.
