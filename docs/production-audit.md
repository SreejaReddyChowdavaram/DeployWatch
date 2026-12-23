# DeployWatch — Production Codebase Audit

> Historical. Superseded by [FINAL_PROJECT_AUDIT.md](FINAL_PROJECT_AUDIT.md).

**Audit Date:** 2026-12-16  
**Scope:** Full-stack inspection of `DeployWatch/` (`client/`, `server/`, `docs/`, root config).

---

## 1. Existing Bugs & Reliability Gaps

1. **Monitoring Worker Coupled to Express Web Server (`server/src/server.js`, `server/src/jobs/urlMonitoringJob.js`)**
   - `startUrlMonitoringJob()` runs inside the Express web server process.
   - Uses only an in-memory `isCycleRunning` boolean, which fails to prevent duplicate checks across multiple worker instances.
   - **Remediation (High):** Extract a standalone `server/src/worker.js` entrypoint and implement a MongoDB atomic distributed lock (`JobLock`) with lease expiry.

2. **Missing Startup Environment Validation & `0.0.0.0` Binding (`server/src/config/env.js`, `server/src/server.js`)**
   - Server starts even if `JWT_SECRET` is empty, only failing later during login/register.
   - `app.listen(env.port)` omits explicit `'0.0.0.0'` host binding required by PaaS containers like Render.
   - **Remediation (High):** Add fail-fast `validateEnv()` at startup and bind explicitly to `0.0.0.0`.

3. **Unstructured Logging & Single Health Endpoint (`server/src/app.js`)**
   - No request IDs (`x-request-id`), no structured JSON logs, and no separation between liveness and readiness probes.
   - **Remediation (High):** Add structured logger with secret redaction, request-duration middleware, and `/api/health/live`, `/api/health/ready`, and `/api/health` endpoints.

4. **Incomplete Incident & Notification Workflows (`server/src/models/Incident.js`, `client/src/components/layout/AppLayout.jsx`)**
   - `Incident` currently supports only `OPEN` / `RESOLVED` without `DETECTED`, `INVESTIGATING`, `IDENTIFIED`, `MONITORING`, `RESOLVED` lifecycle stages, severity, or timeline events.
   - Notifications are derived ad-hoc from incidents rather than persisted with read/unread states and user preferences.
   - **Remediation (Medium):** Extend `Incident` with lifecycle status, severity, and `timeline[]`; add `Notification` model, preferences on `User`, and optional SMTP email delivery.

5. **Analytics & Report Export Gaps (`server/src/controllers/monitoring.controller.js`)**
   - Lacks 24h/7d/30d windowed availability comparison, median response time calculation, project-by-project comparison, and CSV/PDF report exports.
   - **Remediation (Medium):** Add windowed aggregation queries, median calculation, and user-scoped CSV/PDF export endpoints.

6. **Missing Public Status Pages**
   - Users cannot publish a read-only public status page (`/status/:slug`) for selected projects.
   - **Remediation (Medium):** Add `StatusPage` model, public read-only API (stripping all PII/internal errors), and owner management API/UI.

7. **Frontend Bundle Size & ESLint Fast-Refresh Warnings**
   - `vite build` produces an 836 kB single JS chunk; `AuthContext.jsx` and `ToastContext.jsx` emit `react-refresh/only-export-components` warnings.
   - **Remediation (Low):** Split context objects from provider components and add route-level `React.lazy` code splitting.

---

## 2. Security Audit Summary (Pre-Upgrade)

- **Strengths:** `bcryptjs` (cost 12), JWT auth middleware, Zod request validation, `helmet`, `express-rate-limit`, `ssrfGuard.js` with IPv4/IPv6/metadata blocking, DNS pinning, and 3-redirect cap.
- **Improvements Needed:**
  - Verify `npm audit` across root, server, and client.
  - Ensure structured logger explicitly redacts `authorization`, `password`, `token`, and `MONGODB_URI`.
  - Ensure public status pages (`/api/public/status/:slug`) never leak `userId`, `email`, or internal stack/error details.

---

## 3. Remediation Priority Order

1. **P0:** Distributed worker lock, standalone `worker.js`, fail-fast `env.js`, structured logging, liveness/readiness probes.
2. **P1:** Enhanced `Incident` 5-stage lifecycle, `Notification` system + preferences, `StatusPage` model & public endpoint, windowed analytics + CSV/PDF export.
3. **P2:** Design system primitives, `motion` animations, Landing/Dashboard/Projects/Incidents/Analytics/Settings/StatusPage UI, lazy route splitting.
4. **P3:** `render.yaml`, `vercel.json`, `.env.example`, documentation, `npm audit`, and full automated test suite.
