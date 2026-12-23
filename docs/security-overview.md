# DeployWatch — Security Overview

## 1. Authentication & Authorization
- **Passwords:** Hashed with `bcryptjs` (cost factor 12); `passwordHash` is marked `select: false`.
- **JWT:** Signed with `JWT_SECRET` (validated >= 32 chars in production); verified in `auth.middleware.js`. Each token carries the user's `tokenVersion`; signing out raises it, which invalidates all of that user's tokens.
- **Tenant Isolation:** Every query for `Project`, `HealthCheck`, `Incident`, `Notification`, and `StatusPage` scopes by `userId: req.user.id`.

## 2. SSRF & Monitoring Target Hardening (`server/src/utils/ssrfGuard.js`)
- Production monitoring accepts **`https://` URLs only**; embedded credentials (`user:pass@`) are rejected.
- Blocks `localhost`, `*.local`, `*.internal`, `*.arpa`, private IPv4 (`10/8`, `172.16/12`, `192.168/16`, `127/8`, `169.254/16`, `100.64/10`, `224/4`), all IPv6 outside global unicast (`2000::/3`), IPv6 forms that embed IPv4 (mapped, 6to4, NAT64, Teredo), and cloud metadata IPs (`169.254.169.254`, `metadata.google.internal`).
- **DNS Rebinding Protection:** Resolves DNS via `dnsPromises.lookup(..., { all: true })`, validates every returned IP, and pins the validated IP on the Axios socket `lookup`.
- **Redirects & Limits:** Manual redirect loop capped at **3 hops** with full SSRF revalidation on every hop; `GET`-only, 8s limit for the whole check, response body discarded unread, environment proxies ignored, no cookies/auth headers forwarded.

## 3. Public Status Pages (`/api/public/status/:slug`)
- Never exposes `userId`, `email`, database IDs, `healthCheckUrl`, or internal error messages.
- Owners can enable/disable pages and choose exactly which projects are public.

## 4. Rate Limiting & Logging
- `authLimiter` (30 req / 15 min per IP), `apiLimiter` (300 req / 15 min per IP; health probes exempt), `manualCheckLimiter` (15 req / min per user). An account can hold at most 50 projects.
- `logger.js` outputs structured JSON and redacts `password`, `token`, `authorization`, `mongodbUri`, `jwtSecret`, and `smtpPass`.

Open risks are listed in [FINAL_PROJECT_AUDIT.md](FINAL_PROJECT_AUDIT.md#remaining-risks).
