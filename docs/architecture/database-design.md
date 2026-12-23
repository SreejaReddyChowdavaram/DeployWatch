# DeployWatch — Database Design

> **Superseded.** The original design, kept as a record. The finished product monitors public URLs instead; see the [README](../../README.md) and [Journal 1](../code0-reports/01-project-initialization-and-architecture.md#the-design-changed).

> Status: Phase 1 design. Models are created in Phase 2 (User) and Phases 3–5 (others).

MongoDB Atlas via Mongoose. All collections use `timestamps: true` (`createdAt`, `updatedAt`). Every non-User document carries a `user` reference and **every query is filtered by the authenticated user's id**.

## 1. Entity Relationships

```mermaid
erDiagram
    USER ||--o{ INTEGRATION : owns
    USER ||--o{ PROJECT : owns
    USER ||--o{ DEPLOYMENT : owns
    INTEGRATION ||--o{ PROJECT : "discovers"
    PROJECT ||--o{ DEPLOYMENT : has
    DEPLOYMENT ||--o{ DEPLOYMENTEVENT : records

    USER {
        ObjectId _id
        string email UK
        string passwordHash
        string name
    }
    INTEGRATION {
        ObjectId _id
        ObjectId user FK
        string provider
        string providerAccountId
        object encryptedToken
        string status
    }
    PROJECT {
        ObjectId _id
        ObjectId user FK
        ObjectId integration FK
        string provider
        string providerProjectId
        bool tracked
    }
    DEPLOYMENT {
        ObjectId _id
        ObjectId user FK
        ObjectId project FK
        string provider
        string providerDeploymentId
        string status
        string rawStatus
    }
    DEPLOYMENTEVENT {
        ObjectId _id
        ObjectId user FK
        ObjectId deployment FK
        string status
        string eventKey
        date occurredAt
    }
```

`user` is denormalized onto Project, Deployment and DeploymentEvent so that ownership checks and analytics are single-collection queries.

## 2. Schemas

### 2.1 User

| Field | Type | Rules |
|-------|------|-------|
| `email` | String | required, lowercase, trimmed, unique, valid email |
| `passwordHash` | String | required, bcrypt (cost 12), `select: false` |
| `name` | String | required, 1–80 chars |
| `preferences.aiAnalysisOptIn` | Boolean | default `false` — user consents to sending error excerpts to the AI provider |
| `lastLoginAt` | Date | |
| `passwordChangedAt` | Date | JWTs issued before this are rejected |

Indexes: `{ email: 1 }` unique.

`toJSON` transform removes `passwordHash`, `__v`.

### 2.2 Integration

One user's connection to one provider account/scope.

| Field | Type | Rules |
|-------|------|-------|
| `user` | ObjectId → User | required |
| `provider` | String | enum `render`, `vercel` |
| `label` | String | optional user label, ≤ 60 chars |
| `providerAccountId` | String | owner/user/team id returned by validation call |
| `providerAccountName` | String | display name from provider |
| `teamId` | String | Vercel team scope (optional) |
| `encryptedToken` | Object | `{ ciphertext, iv, authTag, keyVersion }`, all base64 strings; **`select: false`** |
| `tokenLast4` | String | last 4 chars for display only |
| `status` | String | enum `active`, `invalid_credentials`, `error`, `disabled`; default `active` |
| `lastSyncedAt` | Date | last fully successful sync |
| `lastError` | Object | `{ code, message, httpStatus, at }` — message is sanitized provider text |
| `consecutiveFailures` | Number | drives backoff |
| `nextSyncAt` | Date | when the scheduler should next pick it |
| `syncLockedUntil` | Date | lease-style lock |
| `webhook` | Object | `{ enabled, encryptedSecret, lastReceivedAt }` — optional extension |

Indexes:
- `{ user: 1, provider: 1, providerAccountId: 1, teamId: 1 }` **unique** — one integration per account scope per user.
- `{ status: 1, nextSyncAt: 1 }` — scheduler claim query.

`toJSON` removes `encryptedToken`, `webhook.encryptedSecret`.

### 2.3 Project

A provider project (Vercel) or service (Render). Discovered projects are stored only when the user selects them for tracking (keeps the collection small and avoids storing unwanted data).

| Field | Type | Rules |
|-------|------|-------|
| `user` | ObjectId → User | required |
| `integration` | ObjectId → Integration | required |
| `provider` | String | enum `render`, `vercel` |
| `providerProjectId` | String | required |
| `name` | String | from provider |
| `framework` / `serviceType` | String | provider metadata (optional) |
| `repoUrl` | String | if provided by provider |
| `productionUrl` | String | if provided by provider |
| `tracked` | Boolean | default `true` |
| `lastDeploymentAt` | Date | denormalized for sorting |
| `lastSyncedAt` | Date | |

Indexes:
- `{ user: 1, provider: 1, providerProjectId: 1 }` **unique**.
- `{ integration: 1, tracked: 1 }` — sync loop.
- `{ user: 1, lastDeploymentAt: -1 }` — project list.

### 2.4 Deployment

| Field | Type | Rules |
|-------|------|-------|
| `user` | ObjectId → User | required |
| `integration` | ObjectId → Integration | required |
| `project` | ObjectId → Project | required |
| `provider` | String | enum `render`, `vercel` |
| `providerDeploymentId` | String | required |
| `status` | String | enum `queued`, `building`, `deploying`, `succeeded`, `failed`, `canceled`, `unknown` |
| `statusRank` | Number | 0–4, used by the transition guard |
| `rawStatus` | String | exact provider status |
| `isSuperseded` | Boolean | Render `deactivated` etc. |
| `environment` | String | e.g. `production`, `preview` (when provided) |
| `url` | String | deployment URL (when provided) |
| `commit` | Object | `{ sha, message, author, branch }` (when provided) |
| `trigger` | String | provider trigger/cause (when provided) |
| `providerCreatedAt` | Date | |
| `startedAt` | Date | build start, when provided |
| `finishedAt` | Date | terminal time, when provided |
| `durationMs` | Number | `finishedAt − (startedAt ?? providerCreatedAt)`; null until terminal |
| `providerUpdatedAt` | Date | latest provider timestamp observed |
| `lastSeenAt` | Date | last time sync observed this deployment |
| `errorSummary` | String | provider-supplied error message only, sanitized, ≤ 2 KB |
| `aiAnalysis` | Object | `{ summary, model, inputHash, createdAt }` — optional, Phase 7 |

Indexes:
- `{ user: 1, provider: 1, providerDeploymentId: 1 }` **unique** — duplicate prevention.
- `{ user: 1, providerCreatedAt: -1 }` — global history list.
- `{ project: 1, providerCreatedAt: -1 }` — per-project history.
- `{ user: 1, status: 1, providerCreatedAt: -1 }` — status filters + analytics.
- `{ integration: 1, statusRank: 1 }` — "has in-flight deployments?" check for adaptive polling.

Full provider payloads are **not** stored (avoid bloat and accidental secret capture); only mapped fields.

### 2.5 DeploymentEvent

Append-only lifecycle record.

| Field | Type | Rules |
|-------|------|-------|
| `user` | ObjectId → User | required |
| `deployment` | ObjectId → Deployment | required |
| `status` | String | normalized status |
| `rawStatus` | String | provider status |
| `source` | String | enum `poll`, `webhook`, `manual`, `correction` |
| `occurredAt` | Date | provider timestamp when available, else observation time |
| `observedAt` | Date | when DeployWatch saw it |
| `eventKey` | String | `<status>:<rawStatus>` (+ `:correction:<n>` for corrections) |

Indexes:
- `{ deployment: 1, eventKey: 1 }` **unique** — idempotent event insertion.
- `{ deployment: 1, occurredAt: 1 }` — timeline.

### 2.6 WebhookDelivery (optional extension)

| Field | Type | Rules |
|-------|------|-------|
| `provider` | String | |
| `deliveryId` | String | provider delivery/event id |
| `receivedAt` | Date | TTL 7 days |

Indexes: `{ provider: 1, deliveryId: 1 }` unique; `{ receivedAt: 1 }` TTL.

## 3. Write Patterns

**Deployment upsert with transition guard** (sketch — implemented in Phase 5):

```js
// 1) Insert if new (no-op if exists)
await Deployment.updateOne(
  { user, provider, providerDeploymentId },
  { $setOnInsert: { ...identity, status, statusRank, rawStatus, providerCreatedAt } },
  { upsert: true }
);
// 2) Advance status only forward
const res = await Deployment.updateOne(
  { user, provider, providerDeploymentId, statusRank: { $lt: incomingRank } },
  { $set: { status, statusRank, rawStatus, finishedAt, durationMs, providerUpdatedAt, lastSeenAt } }
);
// 3) Refresh non-status metadata unconditionally (lastSeenAt, url, commit …)
// 4) If res.modifiedCount === 1 → insert DeploymentEvent (duplicate key error ignored)
```

Concurrent syncs are safe: the unique index makes the insert idempotent, and the `$lt` predicate makes the status advance atomic.

## 4. Retention

- Deployments and events are retained indefinitely in the MVP; a per-user retention setting (e.g. 180 days) is a post-MVP candidate.
- Disconnecting an integration: user chooses to **keep history** (integration marked `disabled`, token deleted) or **delete everything** for that integration (cascade delete of projects, deployments, events).
- Deleting the account cascades all user-owned documents.

## 5. Token Storage

- Algorithm: AES-256-GCM, 12-byte random IV per encryption, 16-byte auth tag.
- Key: `TOKEN_ENCRYPTION_KEY` env var (32 random bytes, base64). `keyVersion` supports rotation: on rotation, the new key is primary and the previous key is kept read-only until all tokens are re-encrypted by a migration script.
- Plaintext tokens exist only in memory for the duration of a provider call.
