# Deployment

Deployed 2026-12-23 on free plans. Steps to reproduce it are in [production-deployment.md](production-deployment.md).

| Part | Where | Notes |
| :--- | :--- | :--- |
| Website | https://deploy-watch-vert.vercel.app | Vercel, root directory `client`, deploys on push to `main` |
| API and monitoring | https://deploywatch-api-wenr.onrender.com/api | Render free web service in Singapore, root directory `server`, `RUN_EMBEDDED_WORKER=true` |
| Database | MongoDB Atlas, Mumbai | |

## Checked on the live site

| Check | Result |
| :--- | :--- |
| Landing, sign-in, registration and not-found pages | Load |
| Opening `/dashboard` signed out | Redirects to sign-in |
| API readiness and database connection | OK |
| API calls from the website's own address | Accepted; other origins are not |
| Empty registration and sign-in requests | Rejected with a validation error |
| Protected route without a valid token | 401 |
| Scheduled monitoring cycle | Runs every minute while the API is awake |

Not yet checked live: registration with a real account and the signed-in pages. These pass in the automated browser tests, which run locally.

## Limits of this setup

- The API sleeps after 15 minutes without traffic. The next visit takes about a minute, and scheduled checks stop while it sleeps. Round-the-clock monitoring needs a paid Render plan.
- Monitoring runs inside the API, not as the separate worker in `render.yaml`, because Render has no free background worker.
- Email alerts are off: no SMTP settings are configured.
- `render.yaml` was not used for this deployment and has not been validated by Render.

## Commands

| | Root directory | Build | Start / output |
| :--- | :--- | :--- | :--- |
| Vercel | `client` | `npm run build` | `dist` |
| Render API | `server` | `npm ci` | `npm start` |
| Render worker | `server` | `npm ci` | `npm run worker` |

## Recommended next

1. Give the application a database user with `readWrite` on `deploywatch` only.
2. Move monitoring to a paid worker if checks must never pause, and set `RUN_EMBEDDED_WORKER=false` on the API.
