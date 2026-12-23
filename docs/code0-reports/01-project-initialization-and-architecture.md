# Journal 1: Project Initialization and System Architecture

## Problem statement

A small product is often spread over several hosts: a frontend on Vercel, an API on Render, perhaps something elsewhere. Each host shows only its own part, and none of them says that the product as a whole has stopped responding. The person who finds out first is usually a user.

## Objectives

1. Check any public HTTPS address on a schedule and record the result.
2. Separate a real outage from a single failed request.
3. Open an incident on an outage and close it on recovery, with the downtime measured.
4. Show availability and response time over time, from recorded checks only.
5. Serve many users from one installation without any of them seeing another's data.
6. Never let the monitoring feature be used to reach internal systems.

## The design changed

The first design ([system overview](../architecture/system-overview.md), [roadmap](../architecture/development-roadmap.md)) was a different product: connect Render and Vercel accounts with API tokens, then read deployments from the provider APIs.

The finished product checks public URLs instead:

| | First design | What was built |
| :--- | :--- | :--- |
| Data source | Render and Vercel APIs | HTTPS requests to the site itself |
| Needs provider tokens | Yes, stored encrypted | No |
| Works with other hosts | Only with a new adapter | Yes, any public HTTPS URL |
| Answers | "Did the deployment succeed?" | "Is the site responding now?" |

The provider-integration code is still in the repository, but no route or page loads it. The design documents are kept as a record and marked as superseded.

## Technology stack

| Layer | Choice | Why it fits |
| :--- | :--- | :--- |
| Frontend | React 19, Vite 6, Tailwind CSS 4, React Router 7 | Component UI with fast builds; pages load on demand |
| Charts and motion | Recharts, Motion | Declarative, and motion respects the reduced-motion setting |
| Backend | Node.js 22+, Express 4 | Checks are network-bound, which suits an event loop |
| Validation | Zod 4 | One schema per request body, unknown fields removed |
| Database | MongoDB Atlas with Mongoose 9 | Atomic single-document updates are used for scheduling and locks |
| Scheduling | node-cron | One-minute tick; the database decides what is due |

## System architecture

```mermaid
flowchart LR
  Browser["React app"] -->|REST + JWT| API["Express API"]
  Visitor["Status page visitor"] -->|public, read-only| API
  API --> DB[("MongoDB Atlas")]
  Worker["Monitoring worker"] --> DB
  Worker -->|HTTPS GET| Sites["Monitored sites"]
  API -->|first check, Check now| Sites
```

The API (`server/src/server.js`) and worker (`server/src/worker.js`) are separate entry points that share only the database. The worker can also run inside the API with `RUN_EMBEDDED_WORKER=true`. Development does this for convenience, and the live site does it because its hosting plan has no free background worker.

## Database design

```mermaid
erDiagram
  USER ||--o{ PROJECT : owns
  USER ||--o{ STATUSPAGE : owns
  USER ||--o{ NOTIFICATION : receives
  PROJECT ||--o{ HEALTHCHECK : "has history"
  PROJECT ||--o{ INCIDENT : "has outages"
  STATUSPAGE }o--o{ PROJECT : shows
```

Rules that matter are enforced by the database, not only by code:

| Rule | Index |
| :--- | :--- |
| One account per email | unique `email` |
| A user monitors a URL once | unique `userId + deploymentUrl` |
| One open incident per project | unique `projectId`, only where `status` is `OPEN` |
| One status page per address | unique `slug` |
| One worker lease | unique `lockKey`, removed after expiry |

## Project structure

```text
client/src/pages/        one file per screen
client/src/services/     API client
server/src/routes/       request validation and routing
server/src/controllers/  request handling, always scoped to the signed-in user
server/src/services/     health checks and notifications
server/src/jobs/         scheduler
server/src/models/       schemas and indexes
server/src/utils/        SSRF guard, logger, responses
server/tests/  e2e/      server and browser tests
```

## Outcome

The structure held up: monitoring moved between its own process and the API without changes to the checking code. The main cost of the design change is the unused integration code, which should be removed.
