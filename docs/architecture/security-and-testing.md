# DeployWatch — Security & Testing

> **Superseded.** The original design, kept as a record. The finished product monitors public URLs instead; see the [README](../../README.md) and [Journal 1](../code0-reports/01-project-initialization-and-architecture.md#the-design-changed).

> Status: Phase 1 design. Items marked **[Implemented]** exist today.

## 1. Threat Model (summary)

| Asset | Threat | Primary control |
|-------|--------|-----------------|
| Provider API tokens | DB leak, log leak, XSS exfiltration, insider access | AES-256-GCM at rest, `select: false`, redacting logger, never sent to client |
| User accounts | Credential stuffing, brute force, session theft | bcrypt, rate limits, httpOnly cookie, short JWT lifetime |
| User data | Cross-tenant access (IDOR) | Mandatory `user` filter on every query; 404 on foreign ids |
| Server | Injection, oversized payloads, DoS | zod validation, body size limit, Mongo operator sanitization, rate limits |
| Provider accounts | Excessive calls → rate limit / ban | Adaptive polling, backoff, page caps, `Retry-After` |
| AI provider | Leaking secrets or private code | Opt-in, redaction, excerpt cap, provider text only |

## 2. Provider Token Security

1. **Input:** tokens accepted only over HTTPS via `POST /api/integrations` / `PUT …/token`; validated live before storing.
2. **At rest:** AES-256-GCM with random 12-byte IV, auth tag verified on decrypt. Stored as `{ ciphertext, iv, authTag, keyVersion }`.
3. **Key management:** `TOKEN_ENCRYPTION_KEY` (32 bytes, base64) from environment only; app refuses to start in production if missing or wrong length. Keys never committed; rotation via `keyVersion` + re-encryption script.
4. **Access:** `encryptedToken` is `select: false`; only the sync and integration services explicitly select it. Decrypted values live in local variables for one provider call.
5. **Output:** never returned by any endpoint; DTOs expose only `tokenLast4`. Serialization transforms strip encrypted fields as defence in depth.
6. **Logs:** **[Implemented]** logger redacts keys matching `token|secret|password|authorization|cookie|api[-_]?key` and Bearer-token patterns in strings. Axios errors are converted to a safe shape (`method, host, path, status`) before logging.
7. **Disconnect:** deleting or disabling an integration removes the ciphertext.

## 3. Authentication & Session

- Passwords: bcrypt cost 12; minimum length 10; max length 128 (bcrypt input bound).
- JWT: HS256 signed with `JWT_SECRET` (≥ 32 random bytes), `expiresIn` from `JWT_EXPIRES_IN` (default `1d`), claims `{ sub, iat }`. Tokens issued before `passwordChangedAt` are rejected.
- Cookie: `dw_token`, `httpOnly`, `Secure` in production, `SameSite=Lax` (same-site deployment) or `SameSite=None` (cross-site; requires CSRF control below), `Path=/api`.
- CSRF: state-changing requests must send `Content-Type: application/json` and an `X-Requested-With: DeployWatch` header (not settable cross-origin without a CORS preflight, which the strict origin allowlist rejects). Origin header checked against `CLIENT_ORIGIN`.
- Login responses do not reveal whether an email exists.

## 4. Authorization

- `requireAuth` attaches `req.user = { id }`.
- Services take `userId` as an explicit argument; repository queries always include `{ user: userId }`. Code review checklist item: *no `findById` on user-owned collections without a user filter*.
- Webhook routes authenticate by HMAC signature instead of cookie and only affect the integration in the path.

## 5. Input Validation

- zod schemas for `body`, `params`, `query` per route; ObjectId format checked; enums enforced; strings trimmed and length-bounded.
- `express.json({ limit: '100kb' })` **[Implemented]**.
- Reject keys starting with `$` or containing `.` in user input (Mongo operator injection) — Mongoose `sanitizeFilter` enabled.
- Provider responses are also treated as untrusted: mapped field-by-field, strings length-capped, URLs validated before rendering as links (`http/https` only).

## 6. Rate Limiting

| Scope | Limit (initial) |
|-------|-----------------|
| Global per IP | 300 req / 15 min |
| `POST /auth/login`, `/auth/register` | 10 / 15 min per IP + per email |
| Integration connect / test / token rotate | 10 / hour per user |
| Manual sync / deployment refresh | 1 / min per integration or deployment |
| Logs fetch | 30 / hour per user |
| AI analysis | 10 / day per user |

Outbound provider limits: honour `Retry-After` / rate-limit headers, adaptive polling, max pages per sync run, per-integration backoff on 429.

`app.set('trust proxy', 1)` is required behind a hosting proxy so IP-based limits see the client IP (configured in Phase 2 with the rate limiter).

## 7. Error Handling

- **[Implemented]** Central error middleware: operational errors (`AppError` with `status` + `code`) return their message; unknown errors return `500 INTERNAL_ERROR` with a generic message. Stack traces are logged server-side (redacted) and never returned.
- **[Implemented]** Unknown routes → `404 NOT_FOUND` JSON.
- Provider errors are mapped to `PROVIDER_ERROR` / `PROVIDER_REJECTED_TOKEN` with a sanitized provider message and stored on the integration for UI display.
- Process-level: `unhandledRejection` / `uncaughtException` logged then process exits for the host to restart; graceful shutdown closes HTTP server, stops cron and disconnects Mongo **[Implemented for HTTP + Mongo]**.

## 8. HTTP Hardening

- **[Implemented]** `helmet()` defaults, `x-powered-by` disabled, CORS restricted to `CLIENT_ORIGIN` with credentials.
- HTTPS enforced by hosting platform in production; HSTS via helmet.
- Client: React escapes output by default; no `dangerouslySetInnerHTML` for provider logs or AI output (rendered as text).

## 9. Dependency & Secret Hygiene

- `.env` git-ignored; `.env.example` contains names and safe placeholders only **[Implemented]**.
- Dependencies added only when used; `npm audit` reviewed every phase; lockfile committed.
- No real tokens in test fixtures; fixtures derived from real responses are redacted.

## 10. Testing Strategy

| Level | Tooling | Scope |
|-------|---------|-------|
| Unit | `node:test` + `node:assert` | crypto, status normalization, transition guard, logger redaction, pagination/backoff helpers |
| Integration (API) | `node:test` + app on ephemeral port + Node `fetch` (supertest only if it earns its place) + test MongoDB | auth flows, ownership (IDOR) tests, validation errors, integration/project/deployment endpoints |
| Adapter contract | `node:test` with recorded, redacted provider fixtures; HTTP stubbed at the Axios adapter layer | Each adapter returns the same DTO shape; unknown statuses map to `unknown` |
| Live smoke (manual / opt-in) | Script gated by `RUN_LIVE_PROVIDER_TESTS=true` and real tokens in local env | Verifies real Render/Vercel calls; never runs in CI by default |
| Client | Vite build in CI; Vitest + Testing Library added in Phase 8 for hooks and state rendering | Explicit loading/empty/stale/error states |
| Security | Checklist review + `npm audit` + targeted tests (token never in responses, foreign ids → 404) | Phase 8 |

**[Implemented]** `server/test/health.test.js` boots the app on an ephemeral port without a database and asserts the health response and JSON 404.

### Test data policy
- Tests create their own records in an isolated database and clean up.
- No fabricated "production-like" data in any user-visible environment.

## 11. Security Review Checklist (Phase 8)

- [ ] No endpoint returns `encryptedToken`, `passwordHash` or webhook secrets.
- [ ] Every user-owned query includes the user filter.
- [ ] All routes have validation schemas.
- [ ] Rate limits applied as per table.
- [ ] Logger redaction tests pass; grep logs from a full sync for token fragments.
- [ ] Production refuses to start without required secrets.
- [ ] CORS origin and cookie flags correct for the production topology.
- [ ] `npm audit` high/critical issues resolved or documented.
- [ ] AI disabled path verified; AI prompts contain no secrets.
