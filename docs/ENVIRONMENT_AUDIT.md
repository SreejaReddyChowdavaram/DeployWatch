# Environment Audit

Date: 2026-12-23. Names and presence only; no values are recorded here.

The frontend variable is `VITE_API_BASE_URL`. `VITE_API_URL` is not used anywhere.

## Variables the code reads

All server variables are read in `server/src/config/env.js`.

| Variable | Used for | Required | In local `.env` | Default | Set in production on |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `MONGODB_URI` | Database | Yes | Yes | None | Render API and worker |
| `JWT_SECRET` | Login tokens | Yes, 32+ characters in production | Yes | None | Render API and worker |
| `CLIENT_ORIGIN` | CORS | In production | Yes | `http://localhost:5173` | Render API |
| `NODE_ENV` | Production behaviour | In production | Yes | `development` | Render, set by `render.yaml` |
| `PORT` | API port | No | Yes | `5000` | Set by Render |
| `RUN_EMBEDDED_WORKER` | Monitor inside the API | No | No | On, off in production | Render API, set by `render.yaml` |
| `MONITORING_INTERVAL` | Scheduler tick | No | No | Every minute | Render worker, set by `render.yaml` |
| `LOG_LEVEL` | Logging | No | No | `info` | Render, set by `render.yaml` |
| `JWT_EXPIRES_IN` | Session length | No | Yes | `7d` | Optional |
| `URL_CHECK_TIMEOUT_MS` | Check time limit | No | No | `8000` | Optional |
| `SLOW_RESPONSE_THRESHOLD_MS` | Slow threshold | No | No | `3000` | Optional |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Email alerts | Only for email | No | Empty | Render API and worker |
| `SMTP_PORT`, `SMTP_FROM` | Email alerts | No | No | `587`, sample address | Render API and worker |
| `TOKEN_ENCRYPTION_KEY` | Only the unused provider integration | No | Yes | Empty | Not needed |
| `VITE_API_BASE_URL` | Frontend API address (`client/src/services/api.js`) | In production | No | `/api` | Vercel, at build time |

**No required local variable is missing.** The worker checks for `JWT_SECRET` at startup although it does not use it.

## Where each value comes from

| Variable | Where to get it | Where to set it |
| :--- | :--- | :--- |
| `MONGODB_URI` | Atlas: **Connect > Drivers**, with a user limited to `readWrite` on `deploywatch`; add `/deploywatch` before the `?` | `server/.env`; Render |
| `JWT_SECRET` | Generate it (command in `.env.example`); use a different one in production | `server/.env`; Render can generate it |
| `CLIENT_ORIGIN` | The website's address, without a trailing slash | Render |
| `VITE_API_BASE_URL` | The API's address plus `/api` | Vercel, then redeploy |
| `NODE_ENV` | `production` | Render |
| `RUN_EMBEDDED_WORKER` | `true` without a separate worker, otherwise `false` | Render |
| `SMTP_*` | Your email provider's SMTP settings | Render |
| `PORT` | Render sets it | Nowhere |

No AI service is used: `OPENAI_API_KEY` is not read by any code. Vite makes every `VITE_` variable public, so never put a secret in one.

## Set on the live services

- **Render:** `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`, `NODE_ENV`, `RUN_EMBEDDED_WORKER`, `LOG_LEVEL`
- **Vercel:** `VITE_API_BASE_URL`

## Findings

- `server/.env` also sets `SYNC_CRON_EXPRESSION`, `PROVIDER_REQUEST_TIMEOUT_MS`, `OPENAI_API_KEY` (empty) and `OPENAI_MODEL`. Nothing reads them, so they can be removed.
- `server/atlas-credentials.env` holds database credentials in plain text and nothing reads it. It is ignored by Git. Delete it once the credentials are stored in a password manager.
- `.env.example` presented an unused key as needed and mixed frontend and server settings. It is corrected, and `client/.env.example` is new.
- Git ignores `.env` and `*.env` files. The published files were compared with every local secret value, with no match.
- Use a new `JWT_SECRET` in production, not the local one.
