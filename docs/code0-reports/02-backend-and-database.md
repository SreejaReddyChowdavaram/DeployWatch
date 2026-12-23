# Journal 2: Backend Development and Database Integration

## MongoDB Atlas

- The address comes only from `MONGODB_URI`. The server refuses to start without it (`validateEnv` in [env.js](../../server/src/config/env.js)).
- Mongoose manages the connection pool with its default settings. One API process shares one pool.
- Indexes are built before the scheduler starts. On a new database, the worker lock could otherwise be taken twice before its unique index existed.
- Some networks fail to answer the SRV lookup that `mongodb+srv://` needs. [db.js](../../server/src/config/db.js) then resolves it over HTTPS and rejects any host outside the cluster's own domain.
- `/api/health/ready` returns 200 only while the database is connected, and 503 otherwise. `/api/health/live` only says that the process is running.

## Request path

```mermaid
flowchart LR
  A[Request] --> B[Helmet, CORS]
  B --> C[Request log with ID]
  C --> D[Rate limit]
  D --> E[JWT check]
  E --> F[Zod validation]
  F --> G[Controller, scoped to user]
  G --> H[(MongoDB)]
```

Errors pass through one handler, so clients get a short code and message and never a stack trace.

## Authentication

- Passwords are hashed with bcrypt, cost 12. The hash is excluded from queries by default.
- A wrong email and a wrong password give the same answer.
- Sign-in and registration allow 30 attempts per 15 minutes per address.
- Production refuses a `JWT_SECRET` shorter than 32 characters.

**Signing out.** At first, signing out only removed the token from the browser, so a copied token kept working for up to seven days. Each user now has a `tokenVersion`, and each token carries the version it was issued with. Signing out raises the number, which ends every session of that user:

```js
if ((decoded.tokenVersion ?? 0) !== user.tokenVersion) {
  throw new AppError('Invalid or expired authentication token.', 401, 'TOKEN_INVALID');
}
```

The middleware already loaded the user on each request, so this adds no query. The trade-off is that signing out on one device signs out all of them.

## API

| Group | Purpose |
| :--- | :--- |
| `/api/auth` | Register, sign in, sign out, profile and preferences |
| `/api/monitored-projects` | Projects, manual checks, history |
| `/api/monitoring` | Summary, history, CSV and PDF export |
| `/api/incidents` | Incidents and their stages |
| `/api/notifications` | In-app alerts |
| `/api/status-pages`, `/api/public/status/:slug` | Managing and viewing status pages |

## Multi-user isolation

Every query includes the signed-in user's ID:

```js
const project = await Project.findOne({ _id: id, userId: req.user.id });
```

Someone else's record gives 404, the same as one that does not exist, so IDs cannot be probed. The isolation tests use two accounts and try to read, change and delete each other's projects, incidents, notifications and status pages.

## Security measures

| Threat | Measure |
| :--- | :--- |
| Query injection | Zod accepts only expected types; IDs are checked; search text is escaped |
| Reaching internal systems through a monitored URL | See [Journal 4](04-monitoring-engine-and-incidents.md) |
| Leaking data through status pages | The response is built field by field, without IDs, emails, URLs or error text |
| Spreadsheet formulas in CSV exports | Cells that start like a formula are neutralised |
| Secrets in logs | The logger redacts passwords, tokens and connection strings |
| One account filling the check queue | 50 projects per user, 15 manual checks per minute |

## Problems found and fixed

- `package.json` listed 4 of the 13 server packages in use, so a fresh copy could not start.
- The server's dependencies had 2 critical and 1 high advisory. Updated to Mongoose 9, Zod 4 and node-cron 4; `npm audit` now reports 0.
- `npm test` connected to the database in `server/.env`, which was the live one. Tests now replace that setting before anything else loads.
- Malformed IDs and filters returned 500 instead of 400.

## Still open

The token is kept in `localStorage`, which an injected script could read. An HttpOnly cookie would be stronger, but the website and API are on different domains, so it would need cross-site cookies and CSRF protection.
