# DeployWatch: Production Deployment

| Part | Host | Root directory | Build | Start / output |
| :--- | :--- | :--- | :--- | :--- |
| Frontend | Vercel | `client` | `npm run build` | `dist` |
| API | Render web service | `server` | `npm ci` | `npm start` |
| Worker | Render background worker | `server` | `npm ci` | `npm run worker` |
| Database | MongoDB Atlas | | | |

The API and the frontend each need the other's URL, so set `CLIENT_ORIGIN` last.

## 1. MongoDB Atlas

1. Create a database user with `readWrite` on the `deploywatch` database only. Do not reuse an admin user.
2. Under Network Access, allow Render's outbound IP addresses (shown in the service's Connect menu). `0.0.0.0/0` also works but leaves the password as the only protection.
3. Copy the connection string and add `/deploywatch` before the `?`.

Indexes are created when the API or worker first starts.

## 2. Render

1. Create a Blueprint from this repository. `render.yaml` defines both services.
2. Enter the secrets when asked:

| Variable | API | Worker |
| :--- | :--- | :--- |
| `MONGODB_URI` | yes | yes |
| `JWT_SECRET` (new, at least 32 characters, the same in both) | yes | yes |
| `CLIENT_ORIGIN` | yes | no |

3. Check that `https://<api>.onrender.com/api/health/ready` returns 200.

Render's free plan does not cover background workers, and free web services sleep when idle. Monitoring that must not stop needs a paid worker. For a free demonstration, deploy only the API with `RUN_EMBEDDED_WORKER=true` and accept that checks stop while it sleeps.

## 3. Vercel

1. Import the repository with **Root Directory** `client`.
2. Set `VITE_API_BASE_URL` to `https://<api>.onrender.com/api`. It is read at build time, so redeploy after changing it.
3. `client/vercel.json` already sends every path to the React app.

## 4. Connect and verify

1. Set `CLIENT_ORIGIN` on the API to the Vercel URL, without a trailing slash. Separate several with commas.
2. Register, add a project, and confirm that its history grows after five minutes without opening the site.
3. Reload `/dashboard` directly to confirm routing.
