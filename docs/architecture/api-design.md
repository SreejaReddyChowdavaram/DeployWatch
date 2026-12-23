# DeployWatch — API Design

> **Superseded.** The original design, kept as a record. The finished product monitors public URLs instead; see the [README](../../README.md) and [Journal 1](../code0-reports/01-project-initialization-and-architecture.md#the-design-changed).

> Status: Phase 1 design. Only `GET /api/health` is **[Implemented]**. All other endpoints are planned and listed with the phase that delivers them.

## 1. Conventions

- Base path: `/api`. JSON request and response bodies (`Content-Type: application/json`).
- Auth: JWT in an httpOnly cookie named `dw_token`. "Auth: user" below means the request must carry a valid cookie; the server derives `req.user.id` from it and **every query is scoped to that id**. Resource ids belonging to another user return `404` (not `403`) to avoid leaking existence.
- Validation: request bodies, params and query strings validated with zod; unknown fields are stripped.
- Ids: MongoDB ObjectIds as strings.
- Timestamps: ISO 8601 UTC strings.
- Pagination: `?page=1&limit=20` (limit max 100). Responses include `meta: { page, limit, total }`.

### Response envelope

Success:
```json
{ "data": { }, "meta": { } }
```

Error:
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Human readable message", "details": [ ] } }
```

| HTTP | `code` examples |
|------|-----------------|
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN`, `CSRF_REJECTED` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT` (e.g. email taken, integration already connected) |
| 422 | `PROVIDER_REJECTED_TOKEN` |
| 429 | `RATE_LIMITED` |
| 502 | `PROVIDER_ERROR` (provider unreachable / 5xx) |
| 500 | `INTERNAL_ERROR` (no stack traces or internals in body) |

### Common DTOs

**IntegrationDTO** (token never included):
```json
{
  "id": "…", "provider": "vercel", "label": "Personal",
  "providerAccountName": "alice", "teamId": null, "tokenLast4": "a1b2",
  "status": "active", "lastSyncedAt": "…", "nextSyncAt": "…",
  "lastError": null, "stale": false, "createdAt": "…"
}
```

**DeploymentDTO**:
```json
{
  "id": "…", "provider": "render", "project": { "id": "…", "name": "api" },
  "providerDeploymentId": "dep-…", "status": "failed", "rawStatus": "build_failed",
  "isSuperseded": false, "environment": "production", "url": null,
  "commit": { "sha": "…", "message": "…", "author": "…", "branch": "main" },
  "providerCreatedAt": "…", "startedAt": "…", "finishedAt": "…", "durationMs": 84213,
  "errorSummary": "…", "lastSeenAt": "…"
}
```

## 2. Health — [Implemented]

| Method | Path | Auth | Response |
|--------|------|------|----------|
| GET | `/api/health` | none | `200 { "data": { "status": "ok", "uptimeSeconds": 12, "database": "connected" \| "disconnected" \| "connecting" \| "disconnecting" } }` |

## 3. `/api/auth` — Phase 2

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| POST | `/api/auth/register` | none, rate-limited | `{ name, email, password }` (password ≥ 10 chars) | `201 { data: { user } }` + sets cookie |
| POST | `/api/auth/login` | none, rate-limited | `{ email, password }` | `200 { data: { user } }` + sets cookie; `401 INVALID_CREDENTIALS` (generic) |
| POST | `/api/auth/logout` | user | — | `204`, clears cookie |
| GET | `/api/auth/me` | user | — | `200 { data: { user } }` |
| PATCH | `/api/auth/me` | user | `{ name?, preferences?: { aiAnalysisOptIn? } }` | `200 { data: { user } }` |
| POST | `/api/auth/change-password` | user, rate-limited | `{ currentPassword, newPassword }` | `204`; existing tokens invalidated via `passwordChangedAt` |
| DELETE | `/api/auth/me` | user | `{ password }` | `204`; cascades all user data |

`user` = `{ id, name, email, preferences, createdAt }`.

## 4. `/api/integrations` — Phase 3

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/api/integrations` | user | — | `200 { data: IntegrationDTO[] }` |
| POST | `/api/integrations` | user, rate-limited | `{ provider: "render"\|"vercel", token, teamId?, label? }` | `201 { data: IntegrationDTO }` after live validation; `422 PROVIDER_REJECTED_TOKEN`; `409 CONFLICT` if same account scope already connected |
| GET | `/api/integrations/:id` | user (owner) | — | `200 { data: IntegrationDTO }` |
| PATCH | `/api/integrations/:id` | user (owner) | `{ label? }` | `200 { data: IntegrationDTO }` |
| PUT | `/api/integrations/:id/token` | user (owner), rate-limited | `{ token }` | `200 { data: IntegrationDTO }` (re-validates, rotates stored token) |
| POST | `/api/integrations/:id/test` | user (owner), rate-limited | — | `200 { data: { ok: true, providerAccountName } }` or provider error |
| POST | `/api/integrations/:id/sync` | user (owner), rate-limited (1/min) | — | `202 { data: { nextSyncAt } }` |
| DELETE | `/api/integrations/:id` | user (owner) | `?keepHistory=true\|false` | `204` |

## 5. `/api/projects` — Phase 4

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/api/integrations/:id/available-projects` | user (owner) | `?cursor=` | `200 { data: [{ providerProjectId, name, framework\|serviceType, tracked }], meta: { nextCursor } }` — live from provider, not stored |
| GET | `/api/projects` | user | `?provider=&integrationId=&tracked=` | `200 { data: ProjectDTO[] }` |
| POST | `/api/projects` | user | `{ integrationId, providerProjectIds: string[] }` (≤ 50) | `201 { data: ProjectDTO[] }` — server re-fetches each from provider before storing |
| GET | `/api/projects/:id` | user (owner) | — | `200 { data: ProjectDTO & { stats } }` |
| PATCH | `/api/projects/:id` | user (owner) | `{ tracked }` | `200 { data: ProjectDTO }` |
| DELETE | `/api/projects/:id` | user (owner) | `?keepHistory=true\|false` | `204` |

## 6. `/api/deployments` — Phase 5

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/api/deployments` | user | `?page&limit&provider&projectId&status&environment&from&to` | `200 { data: DeploymentDTO[], meta }` |
| GET | `/api/deployments/:id` | user (owner) | — | `200 { data: DeploymentDTO }` |
| GET | `/api/deployments/:id/events` | user (owner) | — | `200 { data: DeploymentEventDTO[] }` (chronological) |
| GET | `/api/deployments/:id/logs` | user (owner), rate-limited | `?limit=500` | `200 { data: { lines: [{ timestamp, level?, message }], source: "provider", fetchedAt } }` — fetched live, secrets redacted; `502 PROVIDER_ERROR` if unavailable |
| POST | `/api/deployments/:id/refresh` | user (owner), rate-limited | — | `200 { data: DeploymentDTO }` (authoritative `getDeployment` read) |
| POST | `/api/deployments/:id/analysis` | user (owner), rate-limited, AI enabled + user opted in | — | `200 { data: { summary, model, createdAt, disclaimer } }`; `409` if not a failed deployment; `404` if AI disabled — **Phase 7** |

## 7. `/api/analytics` — Phase 6

All analytics are computed from stored deployments of the authenticated user via aggregation pipelines.

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| GET | `/api/analytics/summary` | user | `?from&to&provider&projectId` | `200 { data: { total, succeeded, failed, canceled, running, successRate, avgDurationMs, p50DurationMs, p90DurationMs }, meta: { from, to, lastSyncedAt } }` |
| GET | `/api/analytics/timeseries` | user | `?from&to&interval=day\|week&provider&projectId` | `200 { data: [{ bucket, succeeded, failed, canceled, running }] }` |
| GET | `/api/analytics/durations` | user | `?from&to&interval&provider&projectId` | `200 { data: [{ bucket, avgDurationMs, p90DurationMs, count }] }` |
| GET | `/api/analytics/projects` | user | `?from&to` | `200 { data: [{ project, total, failed, successRate, avgDurationMs }] }` |

Date range default: last 30 days; max 365 days. `running` = non-terminal statuses.

## 8. `/api/webhooks` — Optional Extension

| Method | Path | Auth | Request | Response |
|--------|------|------|---------|----------|
| POST | `/api/webhooks/:provider/:integrationId` | provider signature (HMAC over raw body) — no cookie | Raw provider payload | `202` accepted (processing async); `401` invalid signature; `404` unknown/disabled integration |
| POST | `/api/integrations/:id/webhook` | user (owner) | — | `201 { data: { url, secret } }` — secret shown **once** for the user to paste into provider settings |
| DELETE | `/api/integrations/:id/webhook` | user (owner) | — | `204` |

Webhook routes use `express.raw()` and are mounted before the JSON body parser and outside CSRF checks.
