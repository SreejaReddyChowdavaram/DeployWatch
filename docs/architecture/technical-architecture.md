# DeployWatch — Technical Architecture

> **Superseded.** The original design, kept as a record. The finished product monitors public URLs instead; see the [README](../../README.md) and [Journal 1](../code0-reports/01-project-initialization-and-architecture.md#the-design-changed).

> Status: Phase 1 design. Items marked **[Implemented]** exist in the repository today; everything else is planned.

## 1. Stack

| Layer | Choice | Notes |
|-------|--------|-------|
| Client | React + Vite (JavaScript), Tailwind CSS v4, React Router, Axios | Recharts added in Phase 6 |
| Server | Node.js (≥ 22.12, ESM), Express 5 | Native `--env-file` and `--watch`; no dotenv/nodemon needed |
| Database | MongoDB Atlas via Mongoose | |
| Auth | JWT (`jsonwebtoken`) in an httpOnly cookie, `bcryptjs` password hashing | Phase 2 |
| Validation | `zod` request schemas | Phase 2 |
| Provider HTTP | Axios instances per adapter with timeout, retry/backoff, pagination helpers | Phase 3 |
| Scheduling | `node-cron` single tick + DB-level due/lock fields | Phase 5 |
| AI (optional) | OpenAI API behind a feature flag | Phase 7 |
| Tests | Node built-in test runner (`node --test`) on the server; Vitest considered for client in Phase 8 | |

Dependencies are added **in the phase that first uses them** to keep the tree minimal.

## 2. Repository Layout

```
DeployWatch/
├── client/                 React SPA
│   └── src/
│       ├── components/     Reusable UI (status badges, empty/error states, tables)
│       ├── pages/          Route-level screens
│       ├── layouts/        App shell (sidebar, header)
│       ├── services/       Axios API client, one module per API group
│       ├── hooks/          Data hooks (useDeployments, useIntegrations …)
│       ├── context/        AuthContext
│       └── utils/          Formatting (durations, relative time), status maps
├── server/
│   ├── src/
│   │   ├── config/         env loading/validation, DB connection
│   │   ├── models/         Mongoose schemas
│   │   ├── controllers/    HTTP handlers (thin)
│   │   ├── routes/         Express routers per API group
│   │   ├── middleware/     auth, validation, error handling, rate limits
│   │   ├── services/       Business logic (sync, analytics, crypto, AI)
│   │   ├── integrations/   Provider adapters (render/, vercel/) + registry
│   │   ├── jobs/           Scheduler and job runners
│   │   └── utils/          logger (redacting), errors, http helpers
│   └── test/               node:test suites
├── docs/architecture/      This documentation
├── docs/code0-reports/     Phase/progress reports
└── screenshots/            UI captures for docs/README
```

**Layering rule:** routes → controllers → services → (models | integrations). Controllers never call providers directly; integrations never touch Express objects; only services orchestrate both.

## 3. System Architecture

```mermaid
flowchart LR
    subgraph Browser
        SPA[React SPA<br/>Vite + Tailwind]
    end

    subgraph Server[Express API - Node.js]
        MW[Middleware<br/>helmet · cors · rate-limit · auth · validation]
        RT[Routes / Controllers]
        SV[Services<br/>auth · integration · project · sync · analytics · ai]
        INT[Provider Adapters<br/>render · vercel]
        JOB[Scheduler<br/>node-cron tick]
        CRY[Token Crypto<br/>AES-256-GCM]
        LOG[Redacting Logger]
    end

    DB[(MongoDB Atlas)]
    RENDER[Render API]
    VERCEL[Vercel API]
    OPENAI[OpenAI API<br/>optional]

    SPA -- HTTPS JSON, httpOnly cookie --> MW --> RT --> SV
    SV --> DB
    SV --> INT
    SV --> CRY
    JOB --> SV
    INT -- Bearer token --> RENDER
    INT -- Bearer token --> VERCEL
    SV -. failed deploy excerpt .-> OPENAI
    RENDER -. webhook (optional) .-> MW
    VERCEL -. webhook (optional) .-> MW
```

Key properties:
- The browser only ever talks to the DeployWatch API. Provider tokens never leave the server.
- The scheduler runs inside the API process for the MVP (single instance). DB-level locks make it safe if the process is later scaled horizontally or split into a worker.

## 4. Provider Integration Design

### 4.1 Adapter contract

Each provider implements the same plain-object contract. Services depend only on this contract and resolve adapters from a registry keyed by provider name.

```mermaid
classDiagram
    class ProviderAdapter {
        <<contract>>
        +name: "render" | "vercel"
        +validateCredentials(ctx) AccountInfo
        +listProjects(ctx, cursor) Page~ProviderProject~
        +listDeployments(ctx, projectRef, opts) Page~ProviderDeployment~
        +getDeployment(ctx, deploymentId) ProviderDeployment
        +getDeploymentLogs(ctx, deploymentRef) LogLine[]
        +normalizeStatus(rawStatus) NormalizedStatus
        +verifyWebhook(req, secret) boolean
        +parseWebhook(payload) WebhookHint
    }
    class RenderAdapter
    class VercelAdapter
    class AdapterRegistry {
        +get(provider) ProviderAdapter
    }
    class ProviderHttpClient {
        +timeout
        +retryWithBackoff()
        +respectRateLimitHeaders()
        +paginate()
    }
    ProviderAdapter <|.. RenderAdapter
    ProviderAdapter <|.. VercelAdapter
    AdapterRegistry --> ProviderAdapter
    RenderAdapter --> ProviderHttpClient
    VercelAdapter --> ProviderHttpClient
```

- `ctx` = `{ token, teamId?, signal }` — the decrypted token is passed per call and never stored on the adapter instance.
- Adapters return **provider-neutral DTOs** (`ProviderProject`, `ProviderDeployment`) containing both normalized fields and the raw provider status.
- `verifyWebhook` / `parseWebhook` are only implemented when webhook support is built.

### 4.2 Shared HTTP behaviour (`ProviderHttpClient`)

| Concern | Policy |
|---------|--------|
| Timeout | 10 s per request (AbortController) |
| Retries | Up to 3 on network errors, 429 and 5xx; exponential backoff with full jitter (base 500 ms, cap 8 s) |
| Rate limits | Honour `Retry-After` and provider rate-limit headers; on 429 the integration's `nextSyncAt` is pushed back |
| Pagination | Cursor/`until`-based iteration with a hard page cap per sync run to bound work |
| Auth errors | 401/403 → no retry; integration marked `invalid_credentials` and sync stops for it |
| Logging | Request method, host, path, status, duration only — never headers or bodies containing tokens |

### 4.3 Provider API surface (provisional)

The endpoints below are the **expected** surface based on the providers' public REST APIs. They are **not yet verified**; Phase 3 begins by confirming each one (paths, pagination, field names, status enums, rate limits, plan requirements) against the official documentation and a real test account, and this table will be updated.

| Need | Render (expected) | Vercel (expected) |
|------|-------------------|-------------------|
| Base URL | `https://api.render.com/v1` | `https://api.vercel.com` |
| Auth | `Authorization: Bearer <API key>` | `Authorization: Bearer <access token>`, `teamId` query for team scope |
| Validate token | `GET /owners` | `GET /v2/user` |
| List projects | `GET /services` (cursor pagination) | `GET /v9/projects` (`until`/`from` pagination) |
| List deployments | `GET /services/{serviceId}/deploys` | `GET /v6/deployments?projectId=` |
| Deployment detail | `GET /services/{serviceId}/deploys/{deployId}` | `GET /v13/deployments/{idOrUrl}` |
| Logs | Logs API (filtered by resource) | `GET /v3/deployments/{idOrUrl}/events` |
| Webhooks | Workspace webhooks (plan-dependent) | Account/integration webhooks (`deployment.*` events, plan-dependent) |

### 4.4 Status normalization

| Normalized | Render raw (expected) | Vercel raw (expected) |
|------------|-----------------------|-----------------------|
| `queued` | `created` | `QUEUED` |
| `building` | `build_in_progress`, `pre_deploy_in_progress` | `BUILDING`, `INITIALIZING` |
| `deploying` | `update_in_progress` | — |
| `succeeded` | `live`, `deactivated`* | `READY` |
| `failed` | `build_failed`, `update_failed`, `pre_deploy_failed` | `ERROR` |
| `canceled` | `canceled` | `CANCELED` |
| `unknown` | anything unmapped | anything unmapped |

\* `deactivated` means a previously live deploy was superseded; it is stored as `succeeded` with `isSuperseded: true` and the raw status preserved. Unknown statuses are stored as `unknown` and logged once for mapping review — they are never guessed.

## 5. Data Flow — Polling Sync

```mermaid
sequenceDiagram
    autonumber
    participant Cron as node-cron (every 1 min)
    participant Sync as SyncService
    participant DB as MongoDB
    participant Crypto as TokenCrypto
    participant Ad as ProviderAdapter
    participant P as Provider API

    Cron->>Sync: tick()
    Sync->>DB: claim due integrations<br/>(findOneAndUpdate nextSyncAt<=now, lock free)
    loop each claimed integration
        Sync->>Crypto: decrypt(token)
        loop each tracked project
            Sync->>Ad: listDeployments(ctx, project, since)
            Ad->>P: GET deployments (timeout, retry, paginate)
            P-->>Ad: provider payload
            Ad-->>Sync: ProviderDeployment[] (normalized + raw)
            Sync->>DB: upsert Deployment by (user, provider, providerDeploymentId)<br/>apply transition guard
            Sync->>DB: insert DeploymentEvent if status changed (unique eventKey)
        end
        Sync->>DB: set lastSyncedAt / lastError, compute nextSyncAt, release lock
    end
```

Scheduling rules:
- `nextSyncAt` = now + **1 min** if the integration has any non-terminal deployment, else now + `SYNC_INTERVAL_MINUTES` (default 5).
- Errors back off exponentially per integration (capped at 30 min) and are written to `Integration.lastError`.
- A per-integration lock (`syncLockedUntil`) prevents overlapping runs; it expires automatically if a process dies mid-sync.
- Users can request a manual sync (rate-limited) which sets `nextSyncAt = now`.

## 6. Deployment Lifecycle & Transition Safety

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> building
    queued --> canceled
    queued --> failed
    building --> deploying
    building --> succeeded
    building --> failed
    building --> canceled
    deploying --> succeeded
    deploying --> failed
    deploying --> canceled
    succeeded --> [*]
    failed --> [*]
    canceled --> [*]
    unknown --> queued
    unknown --> building
    unknown --> deploying
    unknown --> succeeded
    unknown --> failed
    unknown --> canceled
```

Each normalized status has a rank: `unknown 0 · queued 1 · building 2 · deploying 3 · succeeded|failed|canceled 4`.

**Transition guard** (applied inside a single conditional `updateOne`):
1. Accept the update if the incoming rank is **greater** than the stored rank.
2. If ranks are equal and non-terminal, update only fields (timestamps, metadata), not the status.
3. Never move a terminal status to a non-terminal one (out-of-order or delayed data).
4. A terminal→different-terminal change is accepted **only** from a direct `getDeployment` read (authoritative), and is recorded as a correction event.
5. `rawStatus` and `providerUpdatedAt` are always refreshed when the provider timestamp is newer.

**Duplicate prevention:** unique index on `(user, provider, providerDeploymentId)` + upsert; events are de-duplicated with a unique `(deployment, eventKey)` where `eventKey = <source>:<normalizedStatus>:<rawStatus>`.

## 7. Webhooks (Optional Extension)

Webhooks are treated as **hints**, not as the source of truth:

1. `POST /api/webhooks/:provider/:integrationId` receives the raw body.
2. Signature verified with the per-integration webhook secret (HMAC, constant-time compare). Invalid → 401, nothing stored.
3. Delivery ID recorded for idempotency (TTL collection).
4. The handler enqueues a targeted `getDeployment` call for the referenced deployment; the normal upsert + transition guard path stores the result.

Because the authoritative state is always re-read from the provider API, out-of-order or replayed webhooks cannot corrupt state, and missed webhooks are covered by polling.

## 8. Optional AI Failure Explanation

- Enabled only when `AI_ANALYSIS_ENABLED=true` **and** `OPENAI_API_KEY` is set; the UI hides the feature otherwise.
- User-triggered per failed deployment; never automatic, never blocking sync.
- Input: provider-supplied error lines only (last N log lines / error message), passed through the secret redactor, capped in size.
- Prompt instructs the model to explain only what the supplied text shows and to answer "insufficient information" otherwise.
- Output stored on the deployment with model name, timestamp and an input hash; labelled "AI-generated, may be inaccurate" in the UI.

## 9. Frontend Architecture

- **Routing:** public (`/login`, `/register`) and authenticated routes under `AppLayout` (`/`, `/integrations`, `/projects`, `/deployments`, `/deployments/:id`, `/analytics`, `/settings`).
- **Auth:** `AuthContext` loads `/api/auth/me` on start; the JWT lives in an httpOnly cookie, so JS never reads it.
- **Data:** per-feature hooks wrap the Axios service layer and expose `{ data, status, error, stale }` so every page renders the explicit states from the System Overview.
- **Design system:** dark neutral palette (zinc/slate surfaces), one accent (indigo) plus semantic status colours (emerald success, rose failure, amber in-progress, zinc canceled/unknown). Inter/system UI font, 4-px spacing scale, no decorative gradients or gratuitous animation.

## 10. Environments & Deployment of DeployWatch Itself

| Env | Client | Server | DB |
|-----|--------|--------|----|
| Local | Vite dev server (proxy `/api` → `:5000`) | `node --watch` | Atlas dev cluster or local MongoDB |
| Production (planned, Phase 8) | Static build on any static host | Node web service | Atlas production cluster |

In production the client and API should share a site (same origin or same registrable domain) so the auth cookie can stay `SameSite=Lax`. If they must be cross-site, the cookie becomes `SameSite=None; Secure` and CSRF protections in the security document become mandatory.
