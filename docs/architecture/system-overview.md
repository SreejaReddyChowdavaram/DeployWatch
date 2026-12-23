# DeployWatch — System Overview

> **Superseded.** The original design, kept as a record. The finished product monitors public URLs instead; see the [README](../../README.md) and [Journal 1](../code0-reports/01-project-initialization-and-architecture.md#the-design-changed).

> Status: **Phase 1 (Initialization & Architecture)**. Everything below describes the *planned* product unless explicitly marked as implemented.

## 1. Problem

Teams that ship web apps often host them across several providers — for example, a frontend on Vercel and an API or worker on Render. Each provider has its own dashboard, its own status vocabulary, and its own history view. Answering simple questions requires tab-hopping:

- "What is deploying right now, across everything I own?"
- "Which deploys failed this week, and why?"
- "How long do our builds usually take, and is that getting worse?"

No single place shows a unified, historical, provider-neutral view of deployment activity.

## 2. Product Statement

DeployWatch is an **independent monitoring and tracking dashboard**. A user connects their Render and Vercel accounts with API tokens; DeployWatch reads projects and deployments through the official provider APIs, normalizes their lifecycle statuses, keeps a durable history, and presents analytics.

DeployWatch **does not deploy applications** and does not replace the hosting providers. In the MVP it is strictly read-only against provider accounts.

## 3. Goals

| # | Goal | Measure |
|---|------|---------|
| G1 | One unified view of deployments across Render and Vercel | Deployments from both providers appear in one list with a common status model |
| G2 | Trustworthy data | Every status, log line and metric shown originates from a provider API; stale/errored data is labelled as such |
| G3 | Durable history | Deployments are retained after providers prune or paginate them away |
| G4 | Useful analytics | Success/failure/running counts and duration trends per project and provider |
| G5 | Secure credential handling | Provider tokens encrypted at rest, never logged, never sent to the browser |
| G6 | Extensible integrations | Adding a third provider requires a new adapter, not changes to core sync logic |

## 4. Non-Goals (MVP)

- Triggering, redeploying, rolling back or cancelling deployments.
- Editing provider settings, environment variables or domains.
- Team/organization accounts within DeployWatch (single-user ownership only; multi-user teams may come later).
- Alerting channels (email/Slack). Noted as a post-MVP candidate.
- Real-time streaming logs. Logs are fetched on demand from providers.

## 5. Users

| Persona | Needs |
|---------|-------|
| **Solo developer / freelancer** | Sees all side projects across Render and Vercel in one place; notices failures quickly. |
| **Small team lead** | Tracks deployment frequency, failure rate and duration trends for a handful of services. |
| **Student / portfolio builder** | Demonstrates operational awareness; keeps a history of deploys for projects. |

All users are authenticated individuals. Every record (integration, project, deployment, event) is owned by exactly one user.

## 6. Scope by Module

| Module | MVP scope | Phase |
|--------|-----------|-------|
| Authentication & profile | Register, login, logout, view/update profile, change password | 2 |
| Provider integrations | Connect Render / Vercel with an API token, validate it, show connection health, disconnect | 3 |
| Project selection | Discover provider projects/services, choose which to track | 4 |
| Deployment sync & history | Periodic polling, de-duplicated storage, lifecycle events, paginated history | 5 |
| Deployment details & timeline | Detail page with normalized + raw provider status, timeline, on-demand provider logs | 5–6 |
| Analytics | Success / failed / running counts, duration stats, trends over time | 6 |
| AI failure explanation | Optional, user-triggered summary of *provider-supplied* error output | 7 |
| Webhooks | Optional faster updates; polling remains the source of reliability | Post-MVP extension (designed in Phase 1, built after Phase 8 or opportunistically) |

## 7. Core Workflows

### W1 — Onboarding
1. User registers and logs in.
2. Dashboard shows a **disconnected** state with a prompt to connect a provider. No sample data is shown.

### W2 — Connect a provider
1. User pastes a Render API key or Vercel access token (optionally a Vercel team ID).
2. Backend validates the token with a lightweight provider call.
3. On success the token is encrypted and stored; the integration is marked `active`. On failure nothing is stored and the provider error is shown.

### W3 — Select projects
1. Backend lists projects/services from the provider (paginated).
2. User selects which ones to track. Only tracked projects are synced.

### W4 — Sync deployments
1. A scheduler wakes up every minute and picks integrations that are due.
2. For each tracked project, the provider adapter fetches recent deployments.
3. Deployments are upserted by `(user, provider, providerDeploymentId)`; status changes create `DeploymentEvent` rows.
4. Projects with in-flight deployments are polled more often than idle ones.
5. Failures are recorded on the integration (`lastError`) and surfaced in the UI.

### W5 — Investigate a deployment
1. User opens a deployment; sees normalized status, raw provider status, commit info, duration and timeline.
2. User may request provider logs (fetched live, not fabricated).
3. If the deployment failed and AI is enabled, the user may request an explanation of the provider error output.

### W6 — Review analytics
1. User chooses a date range and optional provider/project filters.
2. Charts show counts by outcome and duration trends computed from stored deployments.

## 8. Data Honesty Rules

These apply to every phase and every UI surface:

1. **No fabricated data.** No seed deployments, demo charts or placeholder statuses in any environment that a user can see as real.
2. **Explicit states.** Every data view distinguishes: `disconnected`, `loading`, `empty`, `stale` (last successful sync older than threshold), `provider-error`, and `ok`.
3. **Raw status preserved.** The provider's original status string is stored and viewable next to the normalized status.
4. **AI is advisory.** AI output is labelled as AI-generated, references only provider-supplied text, and never overwrites provider data.

## 9. Glossary

| Term | Meaning |
|------|---------|
| Integration | A user's connection to one provider account (and optionally team/workspace), holding an encrypted token |
| Project | A Vercel project or Render service the user has chosen to track |
| Deployment | One provider deploy (Vercel deployment / Render deploy) |
| DeploymentEvent | An observed lifecycle transition of a deployment |
| Normalized status | DeployWatch's provider-neutral status (`queued`, `building`, `deploying`, `succeeded`, `failed`, `canceled`, `unknown`) |
| Stale | Data whose last successful sync is older than the allowed threshold |
