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
| Protected routes without a valid token | 401 on all six tried |
| Landing page at 375 pixels wide | Fits without sideways scrolling |
| Security headers | Present |
| Scheduled monitoring cycle | Runs every minute while the API is awake |

Checked on 2026-12-23 and 2026-12-24 while signed in to an existing account, using a temporary project and status page that were deleted afterwards:

| Check | Result |
| :--- | :--- |
| Sign-in | Works |
| Add, edit and delete a project | Work; a loopback address is refused |
| Manual checks | UP, then DEGRADED after one failure and TIMEOUT after two |
| Scheduled check | Ran on its own five minutes after the last check |
| Incident | Opened on the second failure, stage updated, resolved on recovery with its downtime |
| Notifications | Created for the outage and marked as read |
| Dashboard, monitoring history, project details, analytics | Show the recorded checks |
| Public status page | Opens without signing in; returns 404 once disabled |
| Settings | Save |
| Signed-in pages at 375 pixels wide | All seven fit without sideways scrolling |
| Compact tables | Apply after saving |
| CSV and PDF export | Both files are produced with the recorded data |
| Pause and resume | Not checked while paused, although overdue; checked within a minute of resuming |
| Public page of a paused project | Says monitoring is paused |
| Editing a status page | New title and description appear on the public page |
| Sign-out | Returns to sign-in; the old token is refused with 401 |

Not checked live: registering a new account and isolation between two accounts. These pass in the automated tests, which run locally.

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
