# IssueFlow Database Design

IssueFlow uses **MongoDB** with **Mongoose 9** (`strictQuery` defaults) and requires a **replica set** for multi-document ACID transactions (`snapshot` read concern, `majority` write concern).

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    User ||--o{ RefreshToken : "owns"
    User ||--o{ Project : "manages (manager)"
    User ||--o{ Project : "creates (createdBy)"
    User }o--o{ Project : "joins (members)"
    Project ||--o{ Task : "contains"
    Project ||--o{ Bug : "contains"
    Project ||--o{ ActivityLog : "records"
    User ||--o{ Task : "assigned / creates"
    User ||--o{ Bug : "reports / assigned / resolves"
    User ||--o{ ActivityLog : "acts"
```

*(Note: `ActivityLog.project` retains its historical ObjectId permanently even if the referenced `Project` document is deleted.)*

---

## 2. Collections & Declared Indexes

### `users` (`User`)
- **Fields:** `name` (`2..80`), `email` (unique, lowercase, regex-validated, max `254`), `passwordHash` (`select: false`), `role` (`admin` | `project_manager` | `developer`, default `developer`), `jobTitle`, `isActive` (default `true`), `lastLoginAt`, `createdAt`, `updatedAt`.
- **Indexes:**
  - `{ email: 1 }` (**unique**) — login lookup & duplicate email enforcement.
  - `{ role: 1, isActive: 1, createdAt: -1 }` — role/status filtering sorted newest-first.
  - `{ createdAt: -1 }` — default Admin listing sort.
  - `{ name: 1 }` — name sort support.

### `refreshtokens` (`RefreshToken`)
- **Fields:** `user` (`ref: 'User'`), `tokenHash` (SHA-256 hex, unique), `expiresAt`, `revokedAt`, `replacedByTokenHash`, `createdAt`, `updatedAt`.
- **Indexes:**
  - `{ tokenHash: 1 }` (**unique**) — refresh lookup.
  - `{ expiresAt: 1 }` (**TTL `expireAfterSeconds: 0`**) — automatic expiration cleanup.
  - `{ user: 1, revokedAt: 1 }` — session revocation & active token queries.

### `projects` (`Project`)
- **Fields:** `name` (`2..120`), `description` (max `2000`), `manager` (`ref: 'User'`), `members` (`[ObjectId]` deduplicated by setter), `startDate`, `deadline` (schema validator: `>= startDate`), `status` (`Planning` | `Active` | `On Hold` | `Completed` | `Archived`, default `Active`), `createdBy` (`ref: 'User'`), timestamps.
- **Indexes:**
  - `{ manager: 1, status: 1 }` — PM scoped status queries & dashboard aggregation.
  - `{ members: 1, status: 1 }` — Developer scoped status queries & dashboard aggregation.
  - `{ manager: 1, createdAt: -1 }` — PM default newest-first listing.
  - `{ members: 1, createdAt: -1 }` — Developer default newest-first listing.
  - `{ deadline: 1 }` — deadline sorting.
  - `{ status: 1, createdAt: -1 }` — status-filtered default listing.
  - `{ createdAt: -1 }` — Admin default newest-first listing.
  - `{ name: 1 }` — name sorting.

### `tasks` (`Task`)
- **Fields:** `project` (`ref: 'Project'`), `title` (`2..160`), `description` (max `4000`), `status` (`Todo` | `In Progress` | `In Review` | `Completed`, default `Todo`), `priority` (`Low` | `Medium` | `High` | `Critical`, default `Medium`), `assignee` (`ref: 'User'`, nullable), `createdBy` (`ref: 'User'`), `deadline` (nullable), `completedAt` (nullable), `position` (finite number `>= 0`, default `0`), timestamps.
- **Indexes:**
  - `{ project: 1, status: 1, position: 1 }` — Kanban board column fetch & contiguous reordering.
  - `{ assignee: 1, status: 1, deadline: 1 }` — Developer assigned work & overdue queries.
  - `{ project: 1, priority: 1 }` — project priority filtering.
  - `{ project: 1, createdAt: -1 }` — project-scoped default listing sort.
  - `{ deadline: 1, status: 1 }` — overdue task lookups.
  - `{ createdAt: -1 }` — global default listing sort.

### `bugs` (`Bug`)
- **Fields:** `project` (`ref: 'Project'`), `title` (`2..160`), `description` (`2..3000`), `reproductionSteps` (`2..4000`), `expectedResult` (`1..1500`), `actualResult` (`1..1500`), `severity` (`Low` | `Medium` | `High` | `Critical`, default `Medium`), `status` (`Open` | `In Progress` | `In Review` | `Resolved` | `Closed`, default `Open`), `reportedBy` (`ref: 'User'`), `assignee` (`ref: 'User'`, nullable), `resolvedBy` (`ref: 'User'`, nullable), `resolvedAt` (nullable), timestamps.
- **Indexes:**
  - `{ project: 1, status: 1, severity: 1 }` — project triage filtering.
  - `{ project: 1, createdAt: -1 }` — project-scoped default listing sort.
  - `{ assignee: 1, status: 1 }` — Developer assigned bugs & open-bug checks.
  - `{ reportedBy: 1 }` — reporter permission & filter queries.
  - `{ status: 1, createdAt: -1 }` — global status listing sort.

### `activitylogs` (`ActivityLog`)
- **Fields (all `immutable: true`):** `project`, `entityType` (`project` | `task` | `bug`), `entityId`, `actor`, `action` (`CREATED` | `UPDATED` | `STATUS_CHANGED` | `ASSIGNED` | `MEMBER_ADDED` | `MEMBER_REMOVED` | `ARCHIVED` | `UNARCHIVED` | `DELETED`), `summary` (`1..300`), `changes` (`[{ field, from, to }]`), `createdAt` (no `updatedAt`).
- **Indexes:**
  - `{ project: 1, createdAt: -1 }` — project activity feed.
  - `{ entityType: 1, entityId: 1, createdAt: -1 }` — task/bug detail activity history.
  - `{ actor: 1, createdAt: -1 }` — actor history queries.

### `system_sentinels` (Internal Coordination Collection)
- Single document `{ _id: 'last-admin-guard', version, updatedAt }` used strictly to serialize concurrent Admin deactivation/demotion transactions via WiredTiger write-conflict detection.

---

## 3. Multi-Document ACID Transactions

Implemented in `backend/src/utils/adminTransaction.js` using `runInTransaction` and `withAdminGuardTransaction`:
- **Read/Write Guarantees:** `readConcern: 'snapshot'`, `writeConcern: 'majority'`, `readPreference: 'primary'`, up to `5` retries with jittered backoff on `TransientTransactionError` / `WriteConflict` (`112`).
- **Transactional Operations:**
  1. **Admin deactivation / role demotion:** Touches `last-admin-guard` sentinel → counts active Admins with `{ session }` → aborts `409 LAST_ADMIN_PROTECTED` if `<= 1` → updates user & revokes refresh sessions atomically.
  2. **Permanent project deletion:** Deletes project Tasks → deletes project Bugs → appends final `DELETED` `ActivityLog` → deletes Project → preserves all prior `ActivityLog` history.
  3. **Task status & Kanban moves:** Validates transition → re-compacts source & target column `position` indices → saves task → appends `STATUS_CHANGED` `ActivityLog`.
  4. **Task & Bug deletion:** Appends `DELETED` `ActivityLog` → deletes document atomically.
  5. **Bug status transitions:** Validates transition → updates `status`, `resolvedBy`, `resolvedAt` → appends `STATUS_CHANGED` `ActivityLog`.

---

## 4. Replica-Set Setup

- **Production:** MongoDB Atlas clusters provide replica sets by default.
- **Local Development:** Run `mongod --replSet rs0`, execute `rs.initiate()` once in `mongosh`, and set `MONGODB_URI=mongodb://127.0.0.1:27017/issueflow?replicaSet=rs0`.
- **Automated Tests:** `backend/tests/helpers/testDb.js` starts an isolated single-node WiredTiger replica set via `mongodb-memory-server` (`MongoMemoryReplSet`).
