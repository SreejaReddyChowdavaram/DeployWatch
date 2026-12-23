# DeployWatch: Testing Guide

Run from the repository root.

| Command | Needs |
| :--- | :--- |
| `npm run check:server` | Nothing |
| `npm run lint` | Nothing |
| `npm run build` | Nothing |
| `npm test` | Local MongoDB (`mongodb://127.0.0.1:27017`, or set `TEST_MONGODB_URI`) and internet access |
| `npm run test:e2e` | The same, plus Chrome and free ports 5000 and 4173 |

`server/tests/setup.js` replaces the database settings before anything else loads, so tests cannot reach the database in `server/.env`. Import it first in every new test that uses the database.

## Suites

- `ssrfGuard.test.js`: blocked URLs and addresses, redirect to a private address.
- `healthCheckTransport.test.js`: large pages, trickled bodies, time limits, redirect limits, TLS failure, DNS rebinding, IPv6 forms, SRV validation.
- `urlMonitoring.test.js`: status mapping, the two-failure rule, incident open and recovery, intervals.
- `reliability.test.js`: overlapping workers, concurrent incidents, shutdown, analytics accuracy, authentication, isolation, malformed input, deletion, rate limits.
- `monitoredProjectsApi.test.js`: project CRUD, duplicates, isolation. Uses the live `example.com`.
- `productionUpgrade.test.js`: job lock, status pages, incident stages, notifications, exports.
- `e2e/app.spec.js`: one user journey through every screen in Chrome against the production build. Any console error fails it. Uses the live `example.com` and `expired.badssl.com`.

To refresh the README screenshots, set `SCREENSHOTS=1` and run `npx playwright test`.
