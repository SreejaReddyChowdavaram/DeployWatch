# Journal 5: Testing, Deployment and Final Validation

## Strategy

| Level | What runs | What it proves |
| :--- | :--- | :--- |
| Unit | Address rules, a simulated DNS resolver | Internal addresses and DNS rebinding are blocked |
| Integration | The real API and a real local MongoDB, with local web servers that fail on purpose | Statuses, incidents, isolation, limits |
| Browser | One user journey in Chrome against the production build | Every screen works together, without console errors |
| Live | The deployed site, by hand | The real services work together |

Tests never touch the live database: `server/tests/setup.js` replaces the address before any other code loads.

## Results, 2026-12-24

| Command | Result |
| :--- | :--- |
| `npm run check:server` | Pass |
| `npm run lint` | Pass |
| `npm run build` | Pass |
| `npm test` | 41 of 41 |
| `npm run test:e2e` | 17 of 17 |
| `npm audit` (root, server, client) | 0 advisories |

## Four defects worth remembering

**The tests could write to the live database.** `npm test` read `server/.env`, which pointed at Atlas. Nothing failed, which is why it was easy to miss. Tests now always use a temporary local database.

**A security fix that was too strict.** Blocking every IPv6 form that can hide an internal address also blocked NAT64, which some networks use to reach ordinary sites. A browser test failed on such a network. The failure first looked like a slow external site, and the test was changed to allow for that. That was the wrong diagnosis, so the change was reverted and the guard corrected: a NAT64 address is now judged by the IPv4 address inside it.

**A blank page after a dropped connection.** Pages load on demand. While the live site was being tested, the connection dropped as the dashboard was downloading, and the screen went blank. The same would happen to anyone with the site open during a deployment, because the old page files disappear. The app now retries once, then shows a message with a reload button and keeps the menu visible.

**A paused project shown as up.** The live test paused a project, and its public status page still said "All Monitored Services Operational", although nobody was checking it. The dashboard and reports had the same flaw. Paused projects are now reported as paused everywhere, through one rule on the project model.

## Deployment

```mermaid
flowchart LR
  Git["GitHub main"] --> V["Vercel: website"]
  Git --> R["Render: API and monitoring"]
  V -->|VITE_API_BASE_URL| R
  R -->|MONGODB_URI| M[("MongoDB Atlas")]
```

| Part | Address |
| :--- | :--- |
| Website | https://deploy-watch-vert.vercel.app |
| API | https://deploywatch-api-wenr.onrender.com/api |

Both redeploy on each push to `main`. The website and API each need the other's address, so the API's `CLIENT_ORIGIN` was set last.

Monitoring runs inside the API because Render has no free background worker. The free API sleeps after 15 minutes without visitors, and checks stop while it sleeps.

## Live validation

An outage was run from start to finish on the live site with a temporary project; the timeline is in [Journal 4](04-monitoring-engine-and-incidents.md). The full list of live checks, and what was not checked, is in [DEPLOYMENT_READINESS.md](../DEPLOYMENT_READINESS.md).

## GitHub

Before each push, the files were compared with the local secret values, with no match. `.env` files, `node_modules` and build output are ignored.

## Still open

- No continuous integration: tests run by hand before each push.
- No load test or multi-day run.
- `render.yaml` describes a separate worker but has not been used for a deployment.
