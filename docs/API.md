# IssueFlow REST API Reference

All application endpoints use the **`/api/v1`** prefix. Only the health check probe remains unversioned at **`/api/health`**.

---

## Response Envelopes

### Success
```json
{
  "success": true,
  "message": "Tasks retrieved successfully",
  "data": { "tasks": [] },
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 35,
    "totalPages": 4,
    "hasNextPage": true,
    "hasPrevPage": false
  }
}
```
*(The `meta` field is included on paginated listing endpoints.)*

### Error
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "details": [{ "field": "title", "message": "Bug title is required" }]
  }
}
```

### Common Error Codes & HTTP Statuses

| HTTP | Error Codes | Cause |
|---|---|---|
| `400` | `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_ID`, `INVALID_STATUS_TRANSITION`, `ASSIGNEE_NOT_PROJECT_MEMBER`, `INVALID_ASSIGNEE`, `INVALID_MANAGER`, `INVALID_MANAGER_ROLE`, `INVALID_MEMBERS`, `STATUS_UPDATE_NOT_ALLOWED`, `COMPLETED_AT_NOT_ALLOWED`, `RESOLUTION_FIELD_NOT_ALLOWED`, `IMMUTABLE_FIELD` | Malformed input, invalid ObjectId, unknown query param, invalid jump, or workflow-bypass attempt |
| `401` | `AUTH_REQUIRED`, `TOKEN_EXPIRED`, `INVALID_TOKEN`, `INVALID_CREDENTIALS`, `REFRESH_TOKEN_MISSING`, `REFRESH_TOKEN_EXPIRED`, `INVALID_REFRESH_TOKEN`, `REFRESH_TOKEN_REUSED` | Missing, invalid, expired, or replayed credentials |
| `403` | `FORBIDDEN`, `ACCOUNT_INACTIVE`, `TRANSITION_NOT_ALLOWED`, `CSRF_HEADER_INVALID`, `CSRF_ORIGIN_INVALID` | Role/ownership denial, deactivated account, disallowed transition, or CSRF failure |
| `404` | `NOT_FOUND`, `USER_NOT_FOUND`, `PROJECT_NOT_FOUND`, `TASK_NOT_FOUND`, `BUG_NOT_FOUND` | Unknown route or resource ID |
| `409` | `EMAIL_EXISTS`, `DUPLICATE_RESOURCE`, `LAST_ADMIN_PROTECTED`, `PROJECT_ARCHIVED`, `MEMBER_HAS_ACTIVE_WORK`, `TRANSACTION_CONTENTION` | Conflict with uniqueness, invariant, or archived state |
| `429` | `RATE_LIMITED`, `AUTH_RATE_LIMITED` | Too many requests within rate-limit window |
| `500` | `INTERNAL_ERROR`, `REPLICA_SET_REQUIRED` | Unexpected server error (stack traces suppressed in production) |
| `503` | `DATABASE_UNAVAILABLE` | MongoDB disconnected |

---

## Global Requirements

- **Authentication:** `HttpOnly` cookie `issueflow_access_token` (15 min) verified on every `/api/v1/*` route except `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, and `POST /api/v1/auth/logout`.
- **CSRF Protection:** All state-changing (`POST`, `PUT`, `PATCH`, `DELETE`) requests on `/api/v1/*` require:
  - Header: `X-Requested-With: IssueFlow`
  - Allowed `Origin` (or `Referer` fallback) matching `FRONTEND_URL` when present.
- **List Query Strictness:** All list endpoints (`users`, `projects`, `tasks`, `bugs`, `projects/:id/activity`) and `dashboard/*` use Zod `.strict()`, rejecting unknown query parameters with `400 VALIDATION_ERROR`.
- **Shared Pagination Query Fields:**
  - `page` (integer `>= 1`, default `1`)
  - `limit` (integer `1..100`, default `10`; `15` default on project activity)
  - `search` (trimmed string, max `100`, escaped regex search in MongoDB)
  - `sortOrder` (`asc` | `desc`, default `desc`)

---

## 1. Health

| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Returns `200` when MongoDB is connected, `503` (`status: "degraded"`) when disconnected. Includes `application`, `database`, `uptimeSeconds`, and `timestamp`. |

---

## 2. Authentication (`/api/v1/auth`)

Auth rate limit: `20` requests per `15` minutes (skipped in `NODE_ENV=test`).

| Method | Route | Access | Body / Cookies | Response |
|---|---|---|---|---|
| `POST` | `/api/v1/auth/login` | Public + CSRF | `{ email, password }` | `200` with `{ user }`; sets `issueflow_access_token` (`/` path) and `issueflow_refresh_token` (`/api/v1/auth` path). Identical `401` for unknown email / wrong password. `403 ACCOUNT_INACTIVE` for deactivated users. |
| `POST` | `/api/v1/auth/refresh` | Refresh cookie + CSRF | `issueflow_refresh_token` cookie | `200` with `{ user }`; rotates refresh token and revokes old hash. Replaying a revoked/rotated token returns `401 REFRESH_TOKEN_REUSED` and revokes all user sessions. |
| `POST` | `/api/v1/auth/logout` | CSRF | `issueflow_refresh_token` cookie (optional) | `200`; revokes refresh token if present and clears both cookies. |
| `GET` | `/api/v1/auth/me` | Authenticated | Access cookie | `200` with `{ user }` (explicit DTO allowlist, never includes `passwordHash`). |

---

## 3. Users (`/api/v1/users`)

| Method | Route | Allowed Roles | Query / Body | Notes |
|---|---|---|---|---|
| `GET` | `/api/v1/users` | `admin`, `project_manager` | Query: `page`, `limit`, `search`, `role`, `isActive` (`true`/`false`), `sortBy` (`createdAt`, `name`, `email`, `role`, `lastLoginAt`), `sortOrder` | PMs automatically receive only active users with minimal projection (`id`, `name`, `email`, `role`, `jobTitle`). |
| `GET` | `/api/v1/users/:id` | `admin` | Params: `id` (ObjectId) | `400` on invalid ID, `404 USER_NOT_FOUND` if missing. |
| `POST` | `/api/v1/users` | `admin` + CSRF | `{ name, email, password (8..128), role?, jobTitle? }` | `201`; hashes password via `bcryptjs`; `409 EMAIL_EXISTS` on duplicate email. |
| `PATCH` | `/api/v1/users/:id` | `admin` + CSRF | `{ name?, jobTitle?, role?, isActive? }` (min 1 field) | Runs inside ACID `last-admin-guard` sentinel transaction when deactivating/demoting an Admin (`409 LAST_ADMIN_PROTECTED`). Role change or deactivation revokes all active refresh sessions. |

---

## 4. Projects (`/api/v1/projects`)

| Method | Route | Allowed Roles | Query / Body | Notes |
|---|---|---|---|---|
| `GET` | `/api/v1/projects` | Authenticated (scoped) | Query: `page`, `limit`, `search`, `status`, `manager` (Admin only), `sortBy` (`createdAt`, `updatedAt`, `name`, `startDate`, `deadline`, `status`), `sortOrder` | Admin sees all; PM sees managed (`manager: user._id`); Developer sees joined (`members: user._id`). Includes live aggregated `stats` (`totalTasks`, `completedTasks`, `openBugs`, `progressPercent`). |
| `POST` | `/api/v1/projects` | `admin`, `project_manager` + CSRF | `{ name, description?, manager?, members?, startDate, deadline, status? }` | `201`; validates `deadline >= startDate`. PM cannot assign another manager (`403`). Cannot create directly as `Archived`. |
| `GET` | `/api/v1/projects/:id` | Project access | Params: `id` | Returns full populated project + live `stats`. |
| `PATCH` | `/api/v1/projects/:id` | Admin / assigned PM + CSRF | `{ name?, description?, manager?, startDate?, deadline?, status? }` | Rejects archived projects (`409 PROJECT_ARCHIVED`). Only Admin can reassign `manager`. |
| `PATCH` | `/api/v1/projects/:id/archive` | Admin / assigned PM + CSRF | `{ archived: boolean }` | Toggles between `Archived` and `Active`. Logs `ARCHIVED` / `UNARCHIVED`. |
| `DELETE` | `/api/v1/projects/:id` | `admin` + CSRF | Params: `id` | Atomic multi-document transaction deleting project Tasks, Bugs, writing one `DELETED` `ActivityLog`, deleting Project, and preserving prior history. |
| `POST` | `/api/v1/projects/:id/members` | Admin / assigned PM + CSRF | `{ userIds: string[] }` (`1..50`) | Validates active users; blocks on archived projects. Logs `MEMBER_ADDED`. |
| `DELETE` | `/api/v1/projects/:id/members/:userId` | Admin / assigned PM + CSRF | Params: `id`, `userId` | Blocks removal (`409 MEMBER_HAS_ACTIVE_WORK`) if member has open tasks or bugs. Logs `MEMBER_REMOVED`. |
| `GET` | `/api/v1/projects/:id/activity` | Project access | Query: `page`, `limit` (default `15`) | Returns paginated immutable `ActivityLog` entries newest-first. |

---

## 5. Tasks (`/api/v1/tasks`)

| Method | Route | Allowed Roles | Query / Body | Notes |
|---|---|---|---|---|
| `GET` | `/api/v1/tasks` | Authenticated (scoped) | Query: `page`, `limit`, `search`, `project`, `status`, `priority`, `assignee`, `overdue` (`true`/`false`), `sortBy` (`createdAt`, `updatedAt`, `deadline`, `priority`, `status`, `title`, `position`), `sortOrder` | Scoped to visible projects. Includes computed `isOverdue`. |
| `POST` | `/api/v1/tasks` | `admin`, `project_manager` + CSRF | `{ project, title, description?, priority?, assignee?, deadline? }` | `201`; assignee must be active project member/manager. Blocks archived projects (`409`). |
| `GET` | `/api/v1/tasks/:id` | Project access | Params: `id` | Returns populated task + latest `50` task `ActivityLog` entries. |
| `PATCH` | `/api/v1/tasks/:id` | `admin`, `project_manager` + CSRF | Strict: `{ title?, description?, priority?, assignee?, deadline?, position? }` | Strictly rejects `status` and `completedAt` (`400`) in both Zod validator and service. |
| `PATCH` | `/api/v1/tasks/:id/status` | Assigned Dev / PM (managed) / Admin + CSRF | `{ status, position? }` | Exclusive transactional workflow endpoint; maintains contiguous Kanban `position` ordering, manages `completedAt`, and logs `STATUS_CHANGED`. |
| `DELETE` | `/api/v1/tasks/:id` | `admin`, `project_manager` + CSRF | Params: `id` | Transactional delete preserving historical `ActivityLog` entries and appending `DELETED`. |

---

## 6. Bugs (`/api/v1/bugs`)

| Method | Route | Allowed Roles | Query / Body | Notes |
|---|---|---|---|---|
| `GET` | `/api/v1/bugs` | Authenticated (scoped) | Query: `page`, `limit`, `search`, `project`, `status`, `severity`, `assignee`, `reportedBy`, `sortBy` (`createdAt`, `updatedAt`, `severity`, `status`, `title`, `resolvedAt`), `sortOrder` | Scoped to visible projects. |
| `POST` | `/api/v1/bugs` | Project member / PM / Admin + CSRF | Strict: `{ project, title, description, reproductionSteps, expectedResult, actualResult, severity?, assignee? }` | `201`; Developers cannot set `assignee` (`403`). Blocks archived projects (`409`). |
| `GET` | `/api/v1/bugs/:id` | Project access | Params: `id` | Returns populated bug + latest `50` bug `ActivityLog` entries. |
| `PATCH` | `/api/v1/bugs/:id` | PM (managed) / Admin, or Reporter Dev while `Open` + CSRF | Strict: `{ title?, description?, reproductionSteps?, expectedResult?, actualResult?, severity?, assignee? }` | Rejects `status`, `resolvedBy`, `resolvedAt`, `reportedBy`, and `project` (`400`) at both validator and service layers. Reporter Devs cannot modify `assignee`. |
| `PATCH` | `/api/v1/bugs/:id/status` | Assigned Dev / PM (managed) / Admin + CSRF | Strict: `{ status }` | Exclusive transactional workflow endpoint; sets `resolvedBy`/`resolvedAt` on `Resolved`, preserves them on `Closed`, clears them on reopen to `Open`. |
| `DELETE` | `/api/v1/bugs/:id` | `admin`, `project_manager` + CSRF | Params: `id` | Transactional delete preserving historical `ActivityLog` entries and appending `DELETED`. |

---

## 7. Dashboard & Analytics (`/api/v1/dashboard`)

Query params (strict Zod validation, integers `1..20`): `activityLimit` (default `8`), `projectLimit` (default `6`), `overdueLimit` (default `5`).

| Method | Route | Allowed Role | Scope |
|---|---|---|---|
| `GET` | `/api/v1/dashboard/admin` | `admin` only (`403` for others) | Organization-wide metrics, distributions, project progress, overdue tasks, split recent activity, and `summary.users` breakdown. |
| `GET` | `/api/v1/dashboard/manager` | `project_manager` only | Managed projects only; omits `summary.users`. |
| `GET` | `/api/v1/dashboard/developer` | `developer` only | Joined projects for project/activity scope; personally assigned tasks/bugs only; omits `summary.users`. |
