# Deployment Readiness

Date: 2026-12-23. **Nothing is deployed.** No Render, Vercel or production URL has been tested. Steps are in [production-deployment.md](production-deployment.md).

| Part | Ready | Still needed |
| :--- | :--- | :--- |
| Frontend on Vercel | Build passes, `client/vercel.json` handles routing, API address is configurable | A Vercel project and `VITE_API_BASE_URL` |
| API on Render | Uses `PORT`, binds `0.0.0.0`, health probes, startup validation, graceful shutdown, JSON logs, hidden error details | A Render service and its secrets |
| Worker on Render | Own start command, tested as a separate process and with two copies | A Render worker, which needs a paid plan |
| MongoDB Atlas | Connection works and the code is compatible | A least-privilege user and network access for Render |

## Commands

| | Root directory | Build | Start / output |
| :--- | :--- | :--- | :--- |
| Vercel | `client` | `npm run build` | `dist` |
| Render API | `server` | `npm ci` | `npm start` |
| Render worker | `server` | `npm ci` | `npm run worker` |

## Before going live

1. Replace the `atlasAdmin` database user with a `readWrite` user, and rotate the password.
2. Generate a new `JWT_SECRET` for production.
3. Decide on hosting for the worker. Free Render web services sleep after 15 minutes without traffic, and monitoring inside them stops too.
4. Set `CLIENT_ORIGIN` to the exact Vercel address, without a trailing slash.
5. Expect a new unique index on `incidents` at first start. The live database has no conflicting records.

`render.yaml` has not been validated by Render itself. It sets no plan, so both services use Render's paid default; add `plan: free` to the API for a free demonstration.
