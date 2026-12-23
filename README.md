# DeployWatch

A multi-user application monitoring and uptime platform. Register the public URL of anything you have deployed, and DeployWatch checks it on a schedule, records response times, opens an incident when it goes down, closes it when it recovers, and can publish a public status page.

![Dashboard](screenshots/02-dashboard.png)

> **Live demo:** https://deploy-watch-vert.vercel.app. It runs on free hosting: the first visit after a quiet spell can take about a minute, and scheduled checks pause while the API sleeps. See [docs/DEPLOYMENT_READINESS.md](docs/DEPLOYMENT_READINESS.md).

## The problem

Side projects and small products are usually spread over several hosts, such as a frontend on Vercel and an API on Render. Each host shows only its own part, and none of them tells you that the whole thing stopped responding. DeployWatch checks what a visitor would see, the public URL, in one place. It needs no hosting-provider credentials.

## Features

- **Monitoring:** HTTPS checks every 5, 10 or 15 minutes per project, plus "Check now".
- **Status:** `UP`, `DEGRADED`, `DOWN`, `TIMEOUT`, `UNKNOWN`. One failure is never enough to declare an outage; two in a row are.
- **Incidents:** opened and resolved automatically, with a five-stage timeline and downtime.
- **Analytics:** 24h/7d/30d availability, average/median/max response time, trends, project comparison, CSV and PDF export.
- **Status pages:** public, read-only, and can be switched off.
- **Notifications:** in-app with read/unread state and per-type preferences. Optional email through SMTP.
- **Multi-user:** every record belongs to one user and every query is scoped to them.

| | |
| :--- | :--- |
| ![Projects](screenshots/03-projects.png) | ![Project details](screenshots/04-project-details.png) |
| ![Incidents](screenshots/05-incidents.png) | ![Analytics](screenshots/06-analytics.png) |
| ![Public status page](screenshots/07-public-status.png) | ![Settings](screenshots/08-settings.png) |

The screenshots come from the end-to-end test run: a test account making real checks against `example.com` and `expired.badssl.com`.

## Technology

| Layer | Stack |
| :--- | :--- |
| Frontend | React 19, Vite 6, Tailwind CSS 4, React Router 7, Recharts, Motion, Axios |
| Backend | Node.js 22+, Express 4, Mongoose 9, Zod 4, JWT, bcryptjs, node-cron, PDFKit, Nodemailer |
| Database | MongoDB (Atlas in production) |
| Tests | `node:test`, Playwright |
| Hosting target | Vercel (frontend), Render (API and worker) |

## Architecture

```mermaid
flowchart LR
  Browser["React app (Vercel)"] -->|REST + JWT| API["Express API (Render web service)"]
  Visitor["Status page visitor"] -->|public, read-only| API
  API --> DB[("MongoDB Atlas")]
  Worker["Monitoring worker (Render background worker)"] --> DB
  Worker -->|HTTPS GET| Targets["Monitored sites"]
  API -->|first check and Check now| Targets
  Worker -.->|optional SMTP| Email["Email alerts"]
```

The API and the worker are separate processes that share only the database. In development the API runs the monitor itself, so one command starts everything.

```text
client/              React app
  src/pages/         One file per screen
  src/services/      API client
server/
  src/server.js      API entry point
  src/worker.js      Monitoring worker entry point
  src/jobs/          Scheduler
  src/services/      Health checks, incidents, notifications
  src/utils/         SSRF guard, logger
  tests/             Unit and integration tests
e2e/                 Playwright user journey
docs/                Audit, deployment and architecture notes
render.yaml          Render blueprint (API + worker)
```

### Database

| Collection | Purpose | Important indexes |
| :--- | :--- | :--- |
| `users` | Account, password hash, preferences | unique `email` |
| `projects` | Monitored URL, interval, current status | unique `userId + deploymentUrl` |
| `healthchecks` | One document per check | `projectId + checkedAt`, `userId + checkedAt` |
| `incidents` | Outage, timeline, downtime | unique open incident per project |
| `notifications` | In-app alerts | `userId + isRead + createdAt` |
| `statuspages` | Public page settings | unique `slug` |
| `joblocks` | Worker lease | unique `lockKey`, TTL |

### Monitoring workflow

1. Every minute the worker takes a lease in MongoDB and lists the active projects.
2. For each project that is due, it claims the check atomically, so overlapping workers never check twice.
3. It resolves the hostname, rejects internal addresses, and connects to exactly the address it validated. Each redirect (at most 3) is validated the same way.
4. It stores the result, then updates the project and any incident.

One 8-second limit covers the whole check. Response time is measured to the response headers.

| Result | Check | Project status |
| :--- | :--- | :--- |
| 2xx/3xx | success | `UP`, or `DEGRADED` when slower than 3 s |
| 4xx | failure | `DEGRADED` |
| 5xx, DNS, TLS, connection error | failure | `DEGRADED` once, then `DOWN` |
| No answer in time | failure | `DEGRADED` once, then `TIMEOUT` |

### Incident lifecycle

```mermaid
stateDiagram-v2
  [*] --> DETECTED: second failure in a row
  DETECTED --> INVESTIGATING
  INVESTIGATING --> IDENTIFIED
  IDENTIFIED --> MONITORING
  MONITORING --> RESOLVED
  DETECTED --> RESOLVED: next successful check
  RESOLVED --> [*]
```

You set the middle stages. The next successful check resolves the incident from any stage. Downtime runs from the failure that opened the incident to that check.

### Security

- Passwords hashed with bcrypt (cost 12); JWT sessions; Helmet; CORS allowlist; rate limits.
- Server-side request forgery (SSRF) protection: HTTPS only, internal IPv4 and IPv6 ranges blocked, DNS answers validated and pinned, redirects re-checked.
- Another user's records return 404. Public pages expose no IDs, emails, URLs or error text.

Details and open risks: [docs/security-overview.md](docs/security-overview.md) and [docs/FINAL_PROJECT_AUDIT.md](docs/FINAL_PROJECT_AUDIT.md).

## API

All routes are under `/api`. Everything except the first two rows needs `Authorization: Bearer <token>`.

| Group | Routes |
| :--- | :--- |
| Health | `GET /health`, `GET /health/live`, `GET /health/ready` |
| Public | `POST /auth/register`, `POST /auth/login`, `GET /public/status/:slug` |
| Account | `GET /auth/me`, `PATCH /auth/me`, `POST /auth/logout` |
| Projects | `GET`, `POST /monitored-projects`; `GET`, `PATCH`, `DELETE /monitored-projects/:id`; `POST /:id/check`; `GET /:id/history` |
| Analytics | `GET /monitoring/summary`, `GET /monitoring/history`, `GET /monitoring/export?format=csv\|pdf` |
| Incidents | `GET /incidents`, `GET /incidents/:id`, `PATCH /incidents/:id/stage` |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |
| Status pages | `GET`, `POST /status-pages`; `PATCH`, `DELETE /status-pages/:id` |

## Run it locally

You need Node.js 22.12+ and a MongoDB database (local or Atlas).

```bash
git clone https://github.com/SreejaReddyChowdavaram/DeployWatch.git
cd DeployWatch
npm run install:all
```

Copy `.env.example` to `server/.env` and set `MONGODB_URI` and `JWT_SECRET`. The other settings have working defaults and are explained in the file. The frontend needs no local settings.

| Command | What it does |
| :--- | :--- |
| `npm run dev` | API on `:5000` and frontend on `:5173`, with the monitor running inside the API |
| `npm run dev:client` | Frontend only |
| `npm run dev:server` | API only |
| `npm run worker` | Monitoring worker on its own; set `RUN_EMBEDDED_WORKER=false` for the API |

## Tests

```bash
npm run check:server   # syntax and imports
npm run lint
npm run build
npm test               # needs a local MongoDB on port 27017
npm run test:e2e       # also needs Chrome, internet access, and ports 5000 and 4173 free
```

Tests never use the database in `server/.env`. They create a temporary local one and drop it afterwards. Set `TEST_MONGODB_URI` if your local MongoDB is elsewhere. Latest results: [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md).

## Deployment

The frontend goes to Vercel with `client` as its root directory. The API and worker go to Render through `render.yaml`. Steps and required variables: [docs/production-deployment.md](docs/production-deployment.md).

## Known limitations

- Monitoring runs from one location, so a network problem there looks like an outage.
- Downtime starts at the second failed check, so it can miss up to one interval of the real outage.
- Pages refresh on navigation or by button, not live.
- Signing out removes the token from the browser, but a copied token stays valid until it expires (7 days by default).
- There is no password reset, email verification, or account deletion.
- Pausing a project and editing a status page exist in the API but not in the interface. The compact-mode setting is saved but has no effect.
- Check history is kept forever.
- An unused Render/Vercel API integration from an earlier design is still in the source; nothing loads it.

## Roadmap

1. Password reset and email verification
2. Pause/resume and status-page editing in the interface
3. History retention, per-user project limits, and live updates
4. Continuous integration
5. Webhook and Slack alerts, and checks from several regions
