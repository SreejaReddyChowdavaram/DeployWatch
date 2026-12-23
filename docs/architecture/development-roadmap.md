# DeployWatch — Development Roadmap

> **Superseded.** The original plan, kept as a record. The finished product monitors public URLs instead; see the [README](../../README.md) and [Journal 1](../code0-reports/01-project-initialization-and-architecture.md#the-design-changed).

Each phase ends with: passing tests, a working manual demo against real data where applicable, updated docs, and a short report in `docs/code0-reports/`.

Legend: ✅ done · 🔜 next · ⏳ planned

| Phase | Name | Status | Depends on |
|-------|------|--------|-----------|
| 1 | Initialization & architecture | ✅ | — |
| 2 | Authentication & database | 🔜 | 1 |
| 3 | Provider integration & account connection | ⏳ | 2 |
| 4 | Project discovery & selection | ⏳ | 3 |
| 5 | Deployment synchronization & history | ⏳ | 4 |
| 6 | Dashboard, details & analytics | ⏳ | 5 |
| 7 | Optional AI analysis | ⏳ | 5 (6 for UI) |
| 8 | Testing, security review, deployment & docs | ⏳ | 1–7 (7 optional) |
| — | Webhooks (optional extension) | ⏳ | 5 |

---

## Phase 1 — Initialization & Architecture ✅

**Deliverables**
- Architecture docs (this folder).
- npm workspaces root; `client` (React + Vite + Tailwind v4 + React Router + Axios) and `server` (Express 5 + Mongoose + helmet + cors).
- Server skeleton: env validation, DB connector, health route, 404 + error middleware, redacting logger, node:test health test.
- Client skeleton: dark app shell, routing, API health indicator, honest "planned" placeholders (no mock data).
- `.gitignore`, `.env.example`, README.

**Acceptance criteria**
- `npm install` at root succeeds.
- `npm run build` builds the client without errors.
- `npm test` passes the server health test without a database.
- No secrets committed; `.env` ignored.

## Phase 2 — Authentication & Database 🔜

**Adds dependencies:** `jsonwebtoken`, `bcryptjs`, `cookie-parser`, `zod`, `express-rate-limit`.

**Deliverables**
- `User` model; `/api/auth` endpoints (register, login, logout, me, update profile, change password, delete account).
- `requireAuth` middleware, `validate(schema)` middleware, auth rate limiter, CSRF guard for cookie-authenticated mutations.
- Client: `AuthContext`, login/register pages, protected routes, profile/settings page.
- Tests: registration/login happy paths, wrong password, duplicate email, protected route without cookie, token after password change rejected. Uses an in-memory or dedicated test database (decision in phase: `mongodb-memory-server` vs Atlas test cluster).

**Acceptance criteria**
- Passwords stored only as bcrypt hashes; `passwordHash` never returned.
- JWT only in httpOnly cookie; JS cannot read it.
- Login errors are generic; brute force throttled.
- All auth endpoints validated and covered by tests.

## Phase 3 — Provider Integration & Account Connection ⏳

**Adds dependencies:** `axios` (server).

**Pre-work (mandatory):** verify every Render and Vercel endpoint, auth scheme, pagination style, status enum, rate-limit header and plan restriction in the official documentation; update `technical-architecture.md §4.3–4.4` with confirmed facts and links. Anything unverifiable is marked unsupported rather than assumed.

**Deliverables**
- Token crypto service (AES-256-GCM, key versioning) with unit tests.
- `ProviderHttpClient` (timeout, retry w/ jittered backoff, rate-limit handling, pagination helper, safe logging).
- Render and Vercel adapters: `validateCredentials`, `normalizeStatus` first.
- `Integration` model and `/api/integrations` endpoints (connect, list, test, rotate token, disconnect).
- Client: Integrations page with connect form, connection health, provider-error and disconnected states.

**Acceptance criteria**
- Connecting with a real Render API key and a real Vercel token succeeds; an invalid token fails with `422` and nothing is stored.
- Token never appears in API responses, logs, or client bundle; DB shows only ciphertext.
- Adapter unit tests run against recorded fixtures derived from real (redacted) responses — never invented payloads.

## Phase 4 — Project Discovery & Selection ⏳

**Deliverables**
- Adapters: `listProjects` with pagination.
- `Project` model; available-projects (live) and tracked-projects endpoints.
- Client: project picker per integration, tracked projects list, untrack/delete flows.

**Acceptance criteria**
- All real projects/services from the test accounts are listed, including beyond the first page.
- Only selected projects are stored; ownership enforced on every endpoint.

## Phase 5 — Deployment Synchronization & History ⏳

**Adds dependencies:** `node-cron`.

**Deliverables**
- Adapters: `listDeployments`, `getDeployment`, `getDeploymentLogs`.
- `Deployment` and `DeploymentEvent` models with indexes from the database design.
- `SyncService` with claim/lock, adaptive intervals, backoff, transition guard, idempotent upserts.
- Scheduler job; manual sync endpoint; deployments list/detail/events/logs/refresh endpoints.
- Client: deployment history table with filters and pagination; stale and provider-error banners.

**Acceptance criteria**
- Triggering a real deploy on each provider shows it moving through statuses within the polling window, ending in the correct terminal state.
- Running two syncs concurrently produces no duplicate deployments or events (test).
- Out-of-order status inputs never regress a terminal deployment (unit test of the guard).
- 429/5xx from providers cause backoff, not crash; 401 marks integration `invalid_credentials`.

## Phase 6 — Dashboard, Details & Analytics ⏳

**Adds dependencies:** `recharts` (client).

**Deliverables**
- Dashboard overview: in-flight deployments, recent failures, integration health.
- Deployment detail page: timeline, raw vs normalized status, commit, duration, live provider logs.
- Analytics endpoints (aggregation pipelines) and pages: outcome counts, success rate, duration trends, per-project table.

**Acceptance criteria**
- Analytics numbers reconcile with raw deployment records for a sampled range (test with known inserted records in the test DB).
- Every chart has empty, loading, stale and error states; no placeholder data.
- Responsive from 360 px to desktop; keyboard navigable; status colours meet WCAG AA contrast and are paired with text labels.

## Phase 7 — Optional AI Analysis ⏳

**Adds dependencies:** `openai` (server).

**Deliverables**
- AI service behind `AI_ANALYSIS_ENABLED` + `OPENAI_API_KEY` + per-user opt-in.
- Analysis endpoint for failed deployments using provider-supplied error text only, redacted and size-capped.
- Client: "Explain failure" action with AI disclaimer.

**Acceptance criteria**
- With AI disabled, the app is fully functional and the feature is hidden.
- Prompt and output tests confirm the model is given only provider text and that "insufficient information" is returned when no error text exists.
- No secrets in prompts (redaction tests).

## Phase 8 — Testing, Security Review, Deployment & Documentation ⏳

**Deliverables**
- Coverage of critical paths (auth, ownership, crypto, sync guard, adapters).
- Security review against `security-and-testing.md` checklist; `npm audit` triage.
- Lint/format tooling (ESLint flat config + Prettier) and CI workflow (install, lint, test, build).
- Production deployment of DeployWatch itself; production env documented.
- README screenshots in `screenshots/`; final docs pass.

**Acceptance criteria**
- CI green on main.
- Checklist items all addressed or explicitly accepted as risks.
- Deployed instance tracks real Render and Vercel deployments end-to-end.

## Optional Extension — Webhooks ⏳

- Per-integration webhook secret, signature verification, delivery idempotency, targeted re-fetch.
- **Acceptance:** a real provider webhook triggers an update faster than polling; forged/replayed requests are rejected or ignored; disabling webhooks leaves polling intact.

---

## Cross-cutting Definition of Done

- Ownership filter on every query touching user data.
- Input validation on every endpoint.
- No `console.log` of request bodies, headers or tokens; logger redaction tests pass.
- Docs updated to separate *planned* from *implemented*.
