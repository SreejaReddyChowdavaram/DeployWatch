# Final Report

Date: 2026-12-23. Status: **deployed; core features verified on the live site.**

## 1. Overview

DeployWatch checks public HTTPS addresses on a schedule, records response times, opens an incident when a site goes down, closes it on recovery and publishes status pages. Many users can share one installation, and each sees only their own data.

## 2. Technology

React 19, Vite 6, Tailwind CSS 4, Recharts, Motion · Node.js, Express 4, Mongoose 9, Zod 4, node-cron · MongoDB Atlas · Vercel, Render · `node:test`, Playwright

## 3. Architecture

Website on Vercel, API and monitoring on Render, data in Atlas. Diagrams: [Journal 1](code0-reports/01-project-initialization-and-architecture.md).

## 4 and 5. Modules

| Module | Result | Evidence |
| :--- | :--- | :--- |
| Frontend architecture | Verified | Build, browser tests, live |
| Backend architecture | Verified | Server tests, live |
| MongoDB Atlas connection | Verified | Live |
| Authentication and authorization | Verified | Server and browser tests; sign-in live |
| Registration and login | Verified | Browser tests; registration not tried live |
| Multi-user isolation | Verified | Server tests with two accounts; not tried live |
| Project management | Verified | Tests, live |
| URL monitoring | Verified | Tests, live |
| Health-check engine | Verified | Tests, live |
| Incident detection | Verified | Tests, live |
| Incident resolution | Verified | Tests, live |
| Scheduler | Verified | Tests, live |
| Analytics and dashboard | Verified | Tests, live |
| Notifications | **Needs testing** | In-app verified; email never sent, because no email service is configured |
| API endpoints | Verified | Tests, live |
| Error handling | Verified | Tests |
| Security middleware | Verified | Tests; headers, CORS and protected routes live |
| Responsive design | Verified | Browser test at 375 pixels |
| Animations | Verified | Browser, with reduced-motion support |
| Deployment configuration | **Needs testing** | Live site works; the `render.yaml` setup with a separate worker has never been used |

## 6. Missing features

- Password reset, email verification and account deletion
- Live page updates
- History clean-up
- Continuous integration
- Checks from more than one location

## 7 and 8. Bugs found and fixed

About 30, listed by severity in [FINAL_PROJECT_AUDIT.md](FINAL_PROJECT_AUDIT.md#issues-found-and-fixed). The most serious were critical dependency advisories, tests that wrote to the live database, healthy pages reported as down, and duplicate checks and incidents.

## 9. Security

| Area | Result |
| :--- | :--- |
| Passwords, tokens, sign-out | bcrypt cost 12; signed tokens; signing out ends every session |
| Internal addresses, DNS rebinding, redirects | Blocked and tested |
| Query injection, validation, ownership | Typed input; every query limited to the user |
| Rate limits, CORS, security headers | Active |
| Secrets in the repository | None found |
| Token encryption | Only in the unused provider integration |

Open: the database login has admin rights (high), and tokens are in `localStorage` (medium). Details: [remaining risks](FINAL_PROJECT_AUDIT.md#remaining-risks).

## 10. Tests

Server 40 of 40, browser 17 of 17; lint, build and server check pass; 0 dependency advisories. See [TEST_RESULTS.md](TEST_RESULTS.md).

## 11. MongoDB Atlas

Connected from the live API. Still to do: a user limited to `readWrite` on `deploywatch`.

## 12. Environment variables

See [ENVIRONMENT_AUDIT.md](ENVIRONMENT_AUDIT.md). None is missing for the current features; email needs the `SMTP_*` settings.

## 13 to 16. Published addresses

| | |
| :--- | :--- |
| Repository | https://github.com/SreejaReddyChowdavaram/DeployWatch (public) |
| Website | https://deploy-watch-vert.vercel.app |
| API | https://deploywatch-api-wenr.onrender.com/api |
| Deployment | Live on free plans |

## 17. Development journals

[docs/code0-reports](code0-reports/README.md)

## 18. Remaining manual actions

1. Replace the database login on Render with a restricted one.
2. Register two accounts on the live site and confirm that neither sees the other's projects.
3. Check the Code0 submission rules and adapt the journals if needed.
4. Choose a paid Render plan if monitoring must never pause.

## Completion

- **Modules:** 18 of 20 fully verified, **90%**.
- **Live checks requested after deployment:** 12 of 15 done, **80%**. Open: registration, two-user isolation, and signed-in pages at phone width. All three pass in the local tests.

The missing features in section 6 were not part of the requested modules and are not counted.
