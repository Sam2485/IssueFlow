# IssueFlow – Project & Bug Tracking System

**IssueFlow** is a production-quality MERN-stack project management and bug tracking platform built with strict role-based access control (RBAC), ACID MongoDB transactions, an iOS-inspired external CSS design system, and comprehensive automated testing.

---

## 1. Problem Statement

Software teams often coordinate tasks, defects, deadlines, and ownership across disconnected spreadsheets and chat threads. IssueFlow centralizes project execution, task progress (list + Kanban), structured bug triage and resolution, live MongoDB-aggregated dashboards, and an immutable audit trail under backend-enforced permissions.

---

## 2. Main Features

- **Authentication & Security:** Short-lived JWT access tokens (`15m`) + rotating refresh tokens (`7d`) stored as SHA-256 hashes in HttpOnly cookies, replay/reuse detection revoking all active user sessions, CSRF protection (`X-Requested-With: IssueFlow` + Origin/Referer allowlist), `helmet`, restricted CORS, rate limiting, and NoSQL operator sanitization.
- **Role-Based User Management:** Admin account creation, updates, role changes, account activation/deactivation with automatic session revocation, and ACID transaction-based protection preventing removal of the last active Admin.
- **Project Management:** Full CRUD, manager assignment (Admin), team membership management (blocking removal of members with active assigned tasks/bugs), archive/unarchive read-only mode, live progress aggregation, permanent transactional deletion, and paginated activity history.
- **Task Management & Kanban Board:** Task CRUD, project-member assignee validation, overdue detection, strict role-gated workflow transitions, dedicated `PATCH /api/v1/tasks/:id/status` endpoint, drag-and-drop Kanban board with persistent contiguous `position` ordering, accessible `<select>` fallback, optimistic updates, and automatic rollback on API failure.
- **Bug Tracking:** Structured bug reports (description, reproduction steps, expected result, actual result, severity), reporter/assignee permissions, strict role-gated resolution/close/reopen workflow, automatic `resolvedBy`/`resolvedAt` lifecycle management, and immutable activity logging.
- **Role-Specific Dashboards & Analytics:** Live MongoDB aggregation pipelines (`$facet`, `$lookup`, `$group`) for Admin (org-wide + user summary), Project Manager (managed projects only), and Developer (joined projects + personally assigned work only).
- **Search, Filtering, Sorting & Pagination:** Backend-only MongoDB querying with escaped regex search, strict Zod query validation (`.strict()`), allowlisted sort fields, compound `IXSCAN` indexes, debounced search, URL query-param synchronization, and consistent pagination envelopes.
- **Responsive Accessible UI:** Centralized external CSS design system (zero inline styles, zero React `style` props, zero Tailwind), keyboard-navigable `Modal` with focus trapping/restoration and scroll lock, reduced-motion support, and responsive layouts from `1440×900` desktop down to `360×800` mobile.

---

## 3. Technology Stack

| Layer | Technologies |
|---|---|
| **Runtime** | Node.js `26.15.1` LTS (`ES Modules`, `"type": "module"`) |
| **Frontend** | React 18, Vite `6.4.6` (`@rollup/wasm-node` override for Rollup), JavaScript ES6+, React Router DOM 7, Axios, Context API, Lucide React, External CSS |
| **Backend** | Express `4.22.3`, Mongoose `9.x`, MongoDB (Replica Set), `bcryptjs`, `jsonwebtoken`, Zod `4.x`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `dotenv` |
| **Testing & Tooling** | Vitest `5.x`, Supertest, `mongodb-memory-server` `12.x` (`MongoMemoryReplSet`), React Testing Library, ESLint `9.x`, Prettier, Git |

> **Windows Rollup WASM Override:** On Windows environments where Application Control blocks the native Rollup binary, `frontend/package.json` maps `"rollup": "npm:@rollup/wasm-node@4.71.1"` via npm `overrides` using Rollup's official WebAssembly build.

---

## 4. Architecture Overview

**Backend (Layered Architecture):**
```text
Routes → Middleware / Zod Validators → Thin Controllers → Business-Logic Services → Mongoose Models
```

**Frontend (Modular Feature Architecture):**
```text
Pages → Feature & Common Components → Hooks / AuthContext → Axios Service Modules → Backend /api/v1
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the complete architecture document and roadmap.

---

## 5. Folder Structure

```text
issueflow/
├── backend/
│   ├── src/
│   │   ├── config/          # env.js (Zod), db.js (Mongoose), cors.js
│   │   ├── constants/       # Frozen role, project, task, bug, activity enums & transitions
│   │   ├── controllers/     # Thin HTTP handlers
│   │   ├── middleware/      # auth, csrf, role, validate, sanitize, rateLimit, error, notFound
│   │   ├── models/          # User, RefreshToken, Project, Task, Bug, ActivityLog
│   │   ├── routes/          # /api/health + /api/v1/*
│   │   ├── services/        # Business logic & MongoDB aggregations/transactions
│   │   ├── utils/           # adminTransaction, AppError, apiResponse, queryBuilder, seed, token
│   │   ├── validators/      # Strict Zod 4 request/param/query schemas
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   ├── helpers/         # MongoMemoryReplSet test helper
│   │   ├── unit/            # env, authMiddleware, errorMiddleware, shutdown
│   │   └── integration/     # auth, users, adminTransaction, projects, projectDeletion,
│   │                        # tasks, kanban, bugs, dashboard, searchFiltering, edgeCases, models, db, health
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/      # common/, layout/, dashboard/, projects/, tasks/, bugs/, admin/
│   │   ├── context/         # AuthContext.jsx, authContextInstance.js
│   │   ├── hooks/           # useAuth, useClickOutside, useDebounce
│   │   ├── pages/           # auth/, dashboard/, admin/, projects/, tasks/, bugs/, common/, errors/
│   │   ├── routes/          # AppRoutes, ProtectedRoute, PublicOnlyRoute, RoleRoute
│   │   ├── services/        # api.js (withCredentials + single-flight refresh) & feature APIs
│   │   ├── styles/          # 9 centralized external stylesheets imported in main.jsx
│   │   ├── tests/           # unit/component/flow tests
│   │   └── utils/           # constants, errorHandler, formatters, validators
│   ├── .env.example
│   └── package.json
├── docs/
│   └── ARCHITECTURE.md
├── .editorconfig
├── .gitignore
├── .node-version
├── .nvmrc
└── README.md
```

---

## 6. Authentication & Authorization

- **HttpOnly Cookie Session:** No JWT is ever stored in `localStorage` or `sessionStorage`. Access tokens (`15m`) and refresh tokens (`7d`, path-scoped to `/api/v1/auth`) are sent exclusively in `HttpOnly`, `SameSite=Lax` cookies (`Secure=true` in production).
- **Refresh Rotation & Reuse Detection:** Refresh tokens are stored in MongoDB only as SHA-256 hashes (`expiresAt` TTL index). Each refresh rotates the token and revokes the previous hash. Replaying a revoked token triggers reuse detection and revokes all active refresh-token sessions for that user.
- **CSRF Protection:** State-changing cookie-authenticated requests require the custom header `X-Requested-With: IssueFlow` and pass `Origin` / `Referer` allowlist validation.
- **Double-Layer Authorization:** Every protected route applies RBAC middleware (`authorizeRoles`) **and** service-level resource/membership verification (`ensureProjectAccess`, `ensureCanManageProject`, assignee/reporter ownership checks).

---

## 7. Roles & Permissions Summary

| Capability | Admin | Project Manager | Developer |
|---|---|---|---|
| Admin dashboard & user management | Full | Minimal active-user list only | No |
| View projects | All | Managed projects | Joined projects |
| Create / update / archive projects | All (+ delete) | Create; update/archive managed | No |
| Manage project manager / members | Full | Members on managed projects | No |
| Create / edit / assign / delete tasks | All | Managed projects | No |
| Move task `Todo → In Progress → In Review` | Yes | Managed projects | Assigned only |
| Approve `In Review → Completed` / return / reopen | Yes | Managed projects | No |
| Report bugs | Any project | Managed projects | Joined projects |
| Edit bug details & severity | All | Managed projects | Own reported bugs while `Open` |
| Assign / reassign / delete bugs | All | Managed projects | No |
| Move bug `Open → In Progress → In Review → Resolved` | Yes | Managed projects | Assigned only |
| Close (`Resolved → Closed`) or reopen (`→ Open`) bug | Yes | Managed projects | No |
| View Activity Logs | All | Managed projects | Joined projects |

---

## 8. Task & Bug Workflows

Both workflows are enforced exclusively through dedicated transactional endpoints — general `PATCH` update endpoints strictly reject `status`, `completedAt`, `resolvedBy`, `resolvedAt`, `reportedBy`, and `project` at both the Zod validator and service layers.

- **Task Workflow (`PATCH /api/v1/tasks/:id/status`):**
  - Developer (assigned): `Todo → In Progress → In Review`
  - PM / Admin: above plus `In Review → Completed`, `In Review → In Progress`, `In Progress → Todo`, `Completed → In Review`
- **Bug Workflow (`PATCH /api/v1/bugs/:id/status`):**
  - Developer (assigned): `Open → In Progress → In Review → Resolved`
  - PM / Admin: above plus `In Review → In Progress`, `In Progress → Open`, `Resolved → Closed`, `Resolved → Open`, `Closed → Open`

---

## 9. Database Models & Relationships

1. **`User`** (`users`): unique normalized lowercase `email`, `passwordHash` (`select: false`), `role`, `jobTitle`, `isActive`, `lastLoginAt`, timestamps.
2. **`RefreshToken`** (`refreshtokens`): `user` ref, unique SHA-256 `tokenHash`, `expiresAt` (MongoDB TTL `expireAfterSeconds: 0`), `revokedAt`, `replacedByTokenHash`.
3. **`Project`** (`projects`): `manager` ref, `members` `[ObjectId]`, `startDate`, `deadline` (`>= startDate`), `status`, `createdBy` ref.
4. **`Task`** (`tasks`): `project` ref, `assignee` ref, `createdBy` ref, `status`, `priority`, `deadline`, `completedAt`, contiguous Kanban `position`.
5. **`Bug`** (`bugs`): `project` ref, `reportedBy` ref, `assignee` ref, `resolvedBy` ref, `resolvedAt`, `severity`, `status`, reproduction fields.
6. **`ActivityLog`** (`activitylogs`): append-only immutable audit history (`project`, `entityType`, `entityId`, `actor`, `action`, `summary`, `changes`, `createdAt`). Mongoose hooks block updates and deletes; historical entries are preserved permanently even if a parent project, task, or bug is deleted.

**Key ACID Transactions:**
- **Last-active-Admin guard:** Serialized via shared sentinel document (`system_sentinels._id = 'last-admin-guard'`) inside a multi-document transaction (`snapshot` / `majority`), retrying transient `WriteConflict` errors.
- **Permanent project deletion:** Atomically deletes project tasks, bugs, records the final `DELETED` `ActivityLog`, and deletes the project inside one transaction while preserving all prior history.

---

## 10. API Endpoint Overview

All application endpoints use `/api/v1/`. Only `/api/health` is unversioned.

| Prefix | Endpoints |
|---|---|
| `/api/health` | `GET /` (returns `200` when MongoDB connected, `503` degraded otherwise) |
| `/api/v1/auth` | `POST /login`, `POST /refresh`, `POST /logout`, `GET /me` |
| `/api/v1/users` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id` |
| `/api/v1/projects` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/archive`, `DELETE /:id`, `POST /:id/members`, `DELETE /:id/members/:userId`, `GET /:id/activity` |
| `/api/v1/tasks` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/status`, `DELETE /:id` |
| `/api/v1/bugs` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/status`, `DELETE /:id` |
| `/api/v1/dashboard` | `GET /admin`, `GET /manager`, `GET /developer` |

Standard response envelopes:
- Success: `{ "success": true, "message": "...", "data": ..., "meta": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

---

## 11. Environment Variable Setup

Copy the example files (never commit real `.env` files):

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

**Backend (`backend/.env`):**
- `NODE_ENV` (`development` | `test` | `production`)
- `PORT` (default `5000`)
- `MONGODB_URI` (must include `?replicaSet=rs0` locally or use a MongoDB Atlas replica set)
- `MONGODB_SERVER_SELECTION_TIMEOUT_MS` (default `5000`)
- `FRONTEND_URL` (comma-separated allowed origins, e.g. `http://localhost:5173`)
- `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX`
- `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (distinct random strings, minimum 32 characters each)
- `JWT_ACCESS_EXPIRES_IN` (`15m`) / `JWT_REFRESH_EXPIRES_IN` (`7d`)
- `COOKIE_SECURE` (`false` in local HTTP dev; **must be `true`** in production or with `SameSite=none`)
- `COOKIE_SAME_SITE` (`lax`)
- `SEED_ADMIN_NAME` / `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (used by `npm run seed:admin`)

**Frontend (`frontend/.env`):**
- `VITE_API_BASE_URL` (default `/api/v1`, proxied to `http://localhost:5000` by Vite dev server)

---

## 12. MongoDB Replica-Set Requirement

Multi-document ACID transactions (last-active-Admin protection, atomic project deletion, transactional Kanban reordering, and bug/task status updates) require a MongoDB **replica set**:
- **Production:** MongoDB Atlas clusters run as replica sets by default.
- **Local Development:** Start `mongod` with `--replSet rs0`, run `rs.initiate()` once in `mongosh`, and include `?replicaSet=rs0` in `MONGODB_URI`.
- **Automated Tests:** Integration tests spin up an isolated WiredTiger replica set automatically via `mongodb-memory-server` (`MongoMemoryReplSet`).

---

## 13. Installation & Running Locally

**Prerequisites:** Node.js `26.15.1` LTS (see `.nvmrc` / `.node-version`) and a MongoDB replica set.

```powershell
# 1. Install dependencies
cd backend
npm install

cd ../frontend
npm install

# 2. Seed initial Admin account (from backend/)
cd ../backend
npm run seed:admin

# 3. Start backend API (http://localhost:5000)
npm run dev

# 4. In a second terminal, start frontend (http://localhost:5173)
cd frontend
npm run dev
```

*(There is no public self-registration endpoint; new users are provisioned by an Admin.)*

---

## 14. Testing & Code Quality

```powershell
# Backend
cd backend
npm run format:check
npm run lint
npm test

# Frontend
cd frontend
npm run format:check
npm run lint
npm test
npm run build
```

All integration tests run against an ephemeral `MongoMemoryReplSet` with real MongoDB transactions, indexes, and `explain('executionStats')` assertions.

---

## 15. Screenshots

Add captured application screenshots under `docs/screenshots/` before publishing:

- `[ ]` Login page (`docs/screenshots/login.png`)
- `[ ]` Admin Overview Dashboard (`docs/screenshots/overview.png`)
- `[ ]` Projects list & detail (`docs/screenshots/projects.png`)
- `[ ]` Kanban Board (`docs/screenshots/kanban.png`)
- `[ ]` Bug Report Detail & Modal (`docs/screenshots/bugs.png`)
- `[ ]` Mobile responsive view (`docs/screenshots/mobile.png`)

---

## 16. Future Improvements

- Dedicated global `/activity` and `/settings` pages (currently sidebar placeholder routes).
- Full live end-to-end Playwright suite running against a seeded MongoDB replica set in CI.
- Self-service password change and profile editing UI.
- Email notifications for assignments, mentions, and overdue deadlines.
- MongoDB Atlas Search or text indexes for very large datasets exceeding substring `$regex` scale.

---

## 17. License

No license has been selected or added to this repository yet.
