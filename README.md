# IssueFlow – Project & Bug Tracking System

**Role-based MERN project management, Kanban delivery, structured bug tracking, and live analytics platform.**

![Node.js](https://img.shields.io/badge/Node.js-26.15.1%20LTS-339933)
![React](https://img.shields.io/badge/React-18-61DAFB)
![Express](https://img.shields.io/badge/Express-4.22.3-000000)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248)
![Tests](https://img.shields.io/badge/Tests-178%20Passing-2ea44f)

**Status:** All 16 development phases complete (verified on Node.js `v26.15.1` on 2026-12-20).

---

## 1. Overview

**IssueFlow** is a full-stack SaaS-style project and bug tracking application developed for the Frigga Cloud Labs Software Developer Intern assessment.

- **What problem it solves:** Replaces fragmented spreadsheets and chat threads with clear ownership, validated task and bug lifecycles, live MongoDB-aggregated metrics, and permanent audit history.
- **Who uses it:** Software development teams organized into three roles — **Admin**, **Project Manager**, and **Developer**.
- **Engineering focus:** Clean layered separation, strict backend-enforced authorization, ACID MongoDB transactions for critical invariants, an external CSS design system (zero inline styles, zero Tailwind), and thorough automated tests.

---

## 2. Key Features

- **Authentication & Security:** Short-lived JWT access tokens (`15m`) + rotating refresh tokens (`7d`) in `HttpOnly` `SameSite=Lax` cookies (`Secure` in production), SHA-256 token hashing with TTL cleanup, replay/reuse detection revoking all active sessions, CSRF protection (`X-Requested-With: IssueFlow` + Origin/Referer allowlist), `helmet`, restricted CORS, rate limiting, and NoSQL operator sanitization.
- **User & Role Management:** Admin provisioning, role updates, activation/deactivation with immediate session revocation, minimal active-user directory for Project Managers, and ACID transaction-based protection preventing removal of the last active Admin.
- **Project Management:** Full CRUD, manager reassignment (Admin only), team membership controls (blocking removal of members with active assigned work), archive/unarchive read-only mode, live task/bug progress counts, and atomic permanent deletion.
- **Task Management:** Task CRUD, active project-member assignee validation, deadline overdue detection, role-gated status workflow, dedicated `PATCH /api/v1/tasks/:id/status` endpoint, and task-level activity history.
- **Kanban Board:** Four workflow columns (`Todo`, `In Progress`, `In Review`, `Completed`), HTML5 drag-and-drop plus accessible `<select>` fallback, persistent contiguous `position` ordering inside MongoDB transactions, backend filtering, optimistic updates, and automatic rollback on API failure.
- **Bug Tracking:** Structured bug reports (description, reproduction steps, expected result, actual result, severity), reporter vs. assignee permissions, role-gated resolution/close/reopen workflow, server-managed `resolvedBy` / `resolvedAt` metadata, and bug activity history.
- **Dashboard & Analytics:** Role-isolated live MongoDB aggregations (`$facet`, `$lookup`, `$group`) covering project/task/bug status distributions, bug severity breakdown, completed vs. pending tasks, project progress, overdue tasks, split recent activity feeds, and Admin-only organization user statistics.
- **Search, Filtering, Sorting & Pagination:** Backend-only MongoDB querying with escaped `$regex`, strict Zod `.strict()` query validation, allowlisted sort fields, compound `IXSCAN` indexes, debounced search inputs, URL query-parameter sync (`useSearchParams`), and consistent pagination metadata.
- **Activity History:** Append-only immutable `ActivityLog` entries preserved permanently even when parent projects, tasks, or bugs are deleted.

---

## 3. Technology Stack

### Frontend
- **React 18** & **JavaScript ES6+** (ES Modules)
- **Vite `6.4.6`** (`rollup` overridden to official `@rollup/wasm-node@4.71.1` for Windows Application Control compatibility)
- **React Router DOM 7**
- **Axios** (centralized service modules, `withCredentials: true`, single-flight token refresh)
- **Context API** & built-in React hooks
- **Lucide React** icons
- **External CSS** (9 centralized stylesheets, zero inline styles, zero React `style` props, zero Tailwind)

### Backend
- **Node.js `26.15.1` LTS** (ES Modules)
- **Express `4.22.3`**
- **MongoDB** (Replica Set required for ACID transactions) & **Mongoose 9**
- **JWT** (`jsonwebtoken`, `HS256`) & **`bcryptjs`**
- **Zod 4** (request, parameter, query, and environment validation)
- **`helmet`**, **`cors`**, **`cookie-parser`**, **`express-rate-limit`**, **`dotenv`**

### Testing & Tooling
- **Vitest 5** (shared runner for backend and frontend)
- **Supertest** (HTTP integration testing)
- **`mongodb-memory-server` 12** (`MongoMemoryReplSet` for real ACID transactions & index plans)
- **React Testing Library** & **jsdom**
- **ESLint 9**, **Prettier**, **Git**

---

## 4. Screenshots

| View | Preview |
|---|---|
| **Login** | ![Login](docs/Images/Login.png) |
| **Dashboard (Overview)** | ![Overview](docs/Images/Overview.png) |
| **Projects List** | ![Projects](docs/Images/Projects.png) |
| **Project Details** | ![Project Details](docs/Images/Project-Details.png) |
| **Tasks List** | ![Tasks](docs/Images/Tasks.png) |
| **Kanban Board** | ![Kanban](docs/Images/Kanban.png) |
| **Bug Tracking** | ![Bugs](docs/Images/Bugs.png) |
| **User Management** | ![Users](docs/Images/Users.png) |
| **Mobile – Overview** | ![Mobile Overview](docs/Images/Mobile-view-overview.png) |
| **Mobile – Kanban** | ![Mobile Kanban](docs/Images/Mobile-view-kanban.png) |

---

## 5. Architecture

### High-Level System Architecture

```mermaid
flowchart LR
    Browser["React SPA (Vite / Port 5173)"] -->|"HttpOnly Cookies + X-Requested-With"| API["Express API (/api/v1, Port 5000)"]
    API --> MW["Helmet / CORS / Sanitize / Rate Limit"]
    MW --> Routes["Routes + Auth + RBAC + Zod"]
    Routes --> Controllers["Thin Controllers"]
    Controllers --> Services["Business-Logic Services"]
    Services --> Models["Mongoose 9 Models"]
    Models --> Mongo["MongoDB Replica Set (ACID Transactions)"]
```

### Backend Request Lifecycle

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> Sec["helmet + cors + json(100kb) + cookieParser + sanitize"]
    Sec --> RL["Rate Limiter (/api, stricter on /auth)"]
    RL --> Auth["authenticate (JWT Access Cookie)"]
    Auth --> Role["authorizeRoles (RBAC)"]
    Role --> CSRF["csrfProtection (Header + Origin/Referer)"]
    CSRF --> Val["validate (Zod 4 body/params/query)"]
    Val --> Ctrl["Thin Controller"]
    Ctrl --> Svc["Service (Ownership Guards + Transactions)"]
    Svc --> Resp["sendSuccess / Centralized error.middleware"]
```

### Authentication & Refresh-Token Flow

```mermaid
sequenceDiagram
    participant UI as React App (Axios)
    participant API as Express /api/v1
    participant DB as MongoDB

    UI->>API: POST /auth/login (email, password, CSRF header)
    API->>DB: Verify bcrypt hash & isActive
    DB-->>API: Store SHA-256 hash of RefreshToken
    API-->>UI: Set HttpOnly access (15m) & refresh (7d) cookies

    UI->>API: GET /tasks (expired access cookie)
    API-->>UI: 401 TOKEN_EXPIRED
    UI->>API: Single-flight POST /auth/refresh (CSRF header)
    API->>DB: Atomic findOneAndUpdate (revoke old hash)
    alt Token valid & unused
        DB-->>API: Save rotated SHA-256 hash
        API-->>UI: Set new access & refresh cookies
        UI->>API: Retry original GET /tasks once
        API-->>UI: 200 OK
    else Reused / revoked token
        DB-->>API: Revoke ALL active sessions for user
        API-->>UI: 401 REFRESH_TOKEN_REUSED
        UI-->>UI: Clear AuthContext & redirect to /login
    end
```

### Frontend Architecture

- `src/pages/` — route-level views (`auth`, `dashboard`, `admin`, `projects`, `tasks`, `bugs`, `common`, `errors`)
- `src/components/` — focused reusable UI (`common`, `layout`, `dashboard`, `projects`, `tasks`, `bugs`, `admin`)
- `src/context/` — `AuthContext` managing session restoration, login, logout, and auth errors (no tokens in browser storage)
- `src/services/` — centralized Axios modules (`api.js` + feature API modules)
- `src/routes/` — `ProtectedRoute`, `PublicOnlyRoute`, `RoleRoute`, and `AppRoutes`
- `src/styles/` — 9 centralized external stylesheets imported once in `src/main.jsx`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full architecture record and 16-phase roadmap.

---

## 6. Role & Permission Matrix

| Capability | Admin | Project Manager | Developer |
|---|:---:|:---:|:---:|
| Access Admin Dashboard & User Management | Yes | Minimal active list only | No |
| Create / Update / Deactivate Users | Yes | No | No |
| View Projects | All | Managed projects | Joined projects |
| Create Projects | Yes | Yes (self as manager) | No |
| Update / Archive Projects | All | Managed projects | No |
| Reassign Project Manager / Delete Project | Yes | No | No |
| Manage Project Members | All | Managed projects | No |
| Create / Edit / Assign / Delete Tasks | All | Managed projects | No |
| Move Task `Todo → In Progress → In Review` | Yes | Managed projects | Assigned tasks only |
| Approve Task `In Review → Completed` / Return / Reopen | Yes | Managed projects | No |
| Report Bugs | Any project | Managed projects | Joined projects |
| Edit Bug Metadata & Severity | All | Managed projects | Own reported bugs while `Open` |
| Assign / Reassign / Delete Bugs | All | Managed projects | No |
| Move Bug `Open → In Progress → In Review → Resolved` | Yes | Managed projects | Assigned bugs only |
| Close (`Resolved → Closed`) or Reopen (`→ Open`) Bug | Yes | Managed projects | No |
| View Activity Logs | All | Managed projects | Joined projects |

> All permissions are enforced at **two levels**: RBAC route middleware and service-level ownership/membership guards.

---

## 7. Task & Bug Workflows

Both workflows are enforced exclusively via dedicated transactional status endpoints. General `PATCH` update endpoints strictly reject `status`, `completedAt`, `resolvedBy`, `resolvedAt`, `reportedBy`, and `project`.

### Task Workflow (`PATCH /api/v1/tasks/:id/status`)

```mermaid
stateDiagram-v2
    Todo --> InProgress: "Dev (assigned) / PM / Admin"
    InProgress --> InReview: "Dev (assigned) / PM / Admin"
    InProgress --> Todo: "PM / Admin"
    InReview --> Completed: "PM / Admin (sets completedAt)"
    InReview --> InProgress: "PM / Admin"
    Completed --> InReview: "PM / Admin (clears completedAt)"
```

### Bug Workflow (`PATCH /api/v1/bugs/:id/status`)

```mermaid
stateDiagram-v2
    Open --> InProgress: "Dev (assigned) / PM / Admin"
    InProgress --> InReview: "Dev (assigned) / PM / Admin"
    InProgress --> Open: "PM / Admin"
    InReview --> Resolved: "Dev (assigned) / PM / Admin (sets resolvedBy/At)"
    InReview --> InProgress: "PM / Admin"
    Resolved --> Closed: "PM / Admin (preserves resolvedBy/At)"
    Resolved --> Open: "PM / Admin (clears resolvedBy/At)"
    Closed --> Open: "PM / Admin (clears resolvedBy/At)"
```

---

## 8. Database Design

```mermaid
erDiagram
    User ||--o{ RefreshToken : "has"
    User ||--o{ Project : "manages / creates"
    User }o--o{ Project : "members"
    Project ||--o{ Task : "contains"
    Project ||--o{ Bug : "contains"
    Project ||--o{ ActivityLog : "logs"
    User ||--o{ Task : "assigned / createdBy"
    User ||--o{ Bug : "reportedBy / assignee / resolvedBy"
    User ||--o{ ActivityLog : "actor"
```

IssueFlow uses 6 primary collections (`users`, `refreshtokens`, `projects`, `tasks`, `bugs`, `activitylogs`) plus an internal `system_sentinels` coordination document (`last-admin-guard`). See [docs/DATABASE.md](docs/DATABASE.md) for full schemas, indexes, TTL cleanup, and ACID transaction flows.

---

## 9. API Documentation

All application routes live under **`/api/v1/`**; only `/api/health` is unversioned.

| Module | Base Path | Key Endpoints |
|---|---|---|
| **Health** | `/api/health` | `GET /` (DB-aware health check: `200` / `503`) |
| **Auth** | `/api/v1/auth` | `POST /login`, `POST /refresh`, `POST /logout`, `GET /me` |
| **Users** | `/api/v1/users` | `GET /`, `GET /:id`, `POST /`, `PATCH /:id` |
| **Projects** | `/api/v1/projects` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/archive`, `DELETE /:id`, `POST /:id/members`, `DELETE /:id/members/:userId`, `GET /:id/activity` |
| **Tasks** | `/api/v1/tasks` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/status`, `DELETE /:id` |
| **Bugs** | `/api/v1/bugs` | `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/status`, `DELETE /:id` |
| **Dashboard** | `/api/v1/dashboard` | `GET /admin`, `GET /manager`, `GET /developer` |

See [docs/API.md](docs/API.md) for full query/body schemas, allowed roles, response envelopes, and error codes.

---

## 10. Installation & Setup

### Prerequisites
- **Node.js `26.15.1` LTS** (pinned in `.nvmrc`, `.node-version`, and both `package.json` `engines`)
- **MongoDB Replica Set** (MongoDB Atlas in production, or local `mongod --replSet rs0` + `rs.initiate()` for development)

### Setup Steps

```powershell
# 1. Clone the repository
git clone https://github.com/Sam2485/IssueFlow-Frigga.git
cd IssueFlow-Frigga

# 2. Install backend and frontend dependencies
cd backend
npm install
cd ../frontend
npm install

# 3. Configure environment files (never commit real .env files)
cd ..
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
# Edit backend/.env with your MONGODB_URI (Atlas mongodb+srv://... or local ?replicaSet=rs0), JWT secrets (>= 32 chars), and seed credentials

# 4. Seed the initial Admin account (from backend/)
cd backend
npm run seed:admin

# 5. Start the backend API (http://localhost:5000)
npm run dev

# 6. In a second terminal, start the frontend app (http://localhost:5173)
cd frontend
npm run dev
```

*(There is no public self-registration endpoint; new accounts are provisioned by an Admin.)*

### MongoDB Atlas Setup

MongoDB Atlas clusters run as replica sets by default, so IssueFlow's multi-document ACID transactions (last-active-Admin protection, permanent project deletion, and task/bug deletion) work without any code changes.

1. **Create a MongoDB Atlas account:** Sign up or sign in at [https://www.mongodb.com/atlas](https://www.mongodb.com/atlas).
2. **Create a free cluster:** Create a new project (e.g., `IssueFlow`), click **Create** / **Build a Database**, choose the **M0 (Free)** tier, select a nearby cloud region, and wait for provisioning to complete.
3. **Create a database user:** Go to **Security → Database Access → Add New Database User**, choose **Password** authentication, enter a username and a strong password, grant **Read and write to any database** (or scope it to the `issueflow` database), and save.
4. **Configure Network Access:** Go to **Security → Network Access → Add IP Address**. For local development, click **Add Current IP Address** (avoid `0.0.0.0/0` in production; only use it temporarily if your IP changes frequently or your host requires it).
5. **Obtain the connection string:** Open **Database → Connect → Drivers**, choose **Node.js**, and copy the `mongodb+srv://...` connection string.
6. **Replace the placeholders:** Swap `<username>` and `<password>` with your database user's credentials (URL-encode special characters in the password such as `@`, `:`, `/`, `?`, `#`, or `%`), replace `<cluster-url>` with your cluster host, and add the database name `/issueflow` before any query parameters:
   ```text
   mongodb+srv://<username>:<password>@<cluster-url>/issueflow?retryWrites=true&w=majority
   ```
7. **Add `MONGODB_URI` to `backend/.env`:** Copy `backend/.env.example` to `backend/.env` (if you have not already) and set `MONGODB_URI` to your real connection string. If your M0 cluster takes longer on initial connect, you can also increase `MONGODB_SERVER_SELECTION_TIMEOUT_MS=10000`.
   > **Security warning:** Never commit `backend/.env` or paste real database credentials into source code, documentation, issues, or GitHub. `backend/.env` is already ignored by `.gitignore`.
8. **Start the backend:** From `backend/`, seed the initial Admin user once (if the database is empty) and start the API server:
   ```powershell
   npm run seed:admin
   npm run dev
   ```
   Wait for `[MongoDB] Connected successfully` and `IssueFlow backend (development) running on http://localhost:5000`.
9. **Verify the database connection:** Open or request `http://localhost:5000/api/health` and confirm it returns HTTP `200` with `"status": "healthy"` and `"database": "connected"` (it returns `503` degraded whenever MongoDB is disconnected).
10. **Connect MongoDB Compass to the Atlas cluster:** Open **MongoDB Compass**, click **Add new connection**, paste the exact same `mongodb+srv://...` connection string from step 6 (with your real username, URL-encoded password, and `/issueflow`), and click **Connect**. You will see the `issueflow` database and its collections (`users`, `refreshtokens`, `projects`, `tasks`, `bugs`, `activitylogs`, and `system_sentinels`) once the backend seeds/writes data. No Compass packages are needed inside the application.

### Production Index Sync & Docker Compose

- **Production indexes:** `autoIndex` is disabled when `NODE_ENV=production`. Run `npm run db:sync-indexes` inside `backend/` after deploying schema/index changes.
- **Docker Compose (local replica set + API + Nginx SPA):** Provide `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (`>= 32` chars each) in your shell or root `.env`, then run `docker compose up --build`. MongoDB automatically initializes `rs0` via its healthcheck.
- **CI Pipeline:** GitHub Actions (`.github/workflows/ci.yml`) runs Prettier, ESLint, tests, production build, and `npm audit --audit-level=high` for both backend and frontend on every push/PR to `main`.

---

## 11. Environment Variables

### Backend (`backend/.env.example`)

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | HTTP server port (default `5000`) |
| `MONGODB_URI` | MongoDB connection string (`mongodb+srv://<username>:<password>@<cluster-url>/issueflow` for Atlas, or `mongodb://...?replicaSet=rs0` locally; replica set required) |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | Connection timeout in ms (default `5000`) |
| `FRONTEND_URL` | Comma-separated allowed CORS & CSRF origins |
| `RATE_LIMIT_WINDOW_MS` | General API rate-limit window in ms (default `900000`) |
| `RATE_LIMIT_MAX` | Max requests per window (default `300`) |
| `JWT_ACCESS_SECRET` | Distinct random secret (`>= 32` chars) for access JWTs |
| `JWT_REFRESH_SECRET` | Distinct random secret (`>= 32` chars) for refresh JWTs |
| `JWT_ACCESS_EXPIRES_IN` | Access token lifetime (default `15m`) |
| `JWT_REFRESH_EXPIRES_IN` | Refresh token lifetime (default `7d`) |
| `COOKIE_SECURE` | Must be `true` in production or when `COOKIE_SAME_SITE=none` |
| `COOKIE_SAME_SITE` | `lax` (default), `strict`, or `none` |
| `SEED_ADMIN_NAME` / `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Credentials used by `npm run seed:admin` |

### Frontend (`frontend/.env.example`)

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Base API path (default `/api/v1`, proxied by Vite dev server to `http://localhost:5000`) |

---

## 12. Testing & Quality Checks

```powershell
# Backend
cd backend
npm run format:check
npm run lint
npm test
npm audit --audit-level=low

# Frontend
cd frontend
npm run format:check
npm run lint
npm test
npm run build
npm audit --audit-level=low
```

### Latest Verified Results (`2026-12-20`, Node.js `v26.15.1` / npm `11.21.3`)
- **Backend:** `18` test files, **`122/122` tests passed** (`36.66s`), ESLint & Prettier clean, `npm audit`: **`0` vulnerabilities**.
- **Frontend:** `13` test files, **`56/56` tests passed** (`9.29s`), ESLint & Prettier clean, Vite production build succeeded with route-level code splitting (`39.03 kB` CSS / `274.82 kB` initial JS entry + lazy route chunks), `npm audit`: **`0` vulnerabilities**.
- *(Coverage percentage tooling is intentionally not installed to avoid extra dependencies.)*

---

## 13. Security Highlights

- `bcryptjs` hashing with `passwordHash: { select: false }` and explicit DTO allowlists.
- Separate `HS256` access/refresh secrets with `type` claims, SHA-256 hashed refresh storage, TTL expiry, atomic rotation, and reuse detection.
- `HttpOnly`, `SameSite=Lax`, production-enforced `Secure` cookies; zero JWTs in `localStorage` / `sessionStorage`.
- Custom-header + Origin/Referer CSRF protection, restricted credentialed CORS, `helmet`, `100kb` payload limits, rate limiting, and recursive `$`/`.` NoSQL sanitization.
- Strict Zod 4 validation, two-layer RBAC + resource authorization, and production stack-trace suppression.

See [docs/SECURITY.md](docs/SECURITY.md) for the complete security review and limitations.

---

## 14. Engineering Decisions

- **Layered Backend:** Keeping controllers thin and services cohesive makes permissions, transactions, and workflows independently testable.
- **ACID Sentinel Transaction for Last Admin:** Eliminates race conditions that mutex leases or best-effort rollbacks cannot atomically guarantee.
- **Immutable `ActivityLog`:** Preserves audit history permanently even after permanent project, task, or bug deletion.
- **Dedicated Workflow Endpoints:** Separates metadata editing from role-gated state transitions, closing bypass vectors at both validator and service layers.
- **API Versioning (`/api/v1`):** Isolates breaking contract evolution while keeping `/api/health` unversioned for infrastructure probes.
- **Centralized External CSS Design System:** Enforces consistent tokens, accessibility (`focus-visible`, `prefers-reduced-motion`, modal focus trap), and zero inline styles or framework bloat.

---

## 15. Limitations & Future Improvements

**Current Limitations:**
- ~~No committed screenshots yet~~ *(now committed under `docs/Images/`).*
- `/activity` (global workspace feed) and `/settings` remain intentional placeholder routes.
- Substring search uses escaped `$regex` (`'i'`); very large datasets would benefit from Atlas Search or text indexes.
- Rate limiting uses Express's in-memory store (use Redis for multi-instance production scaling).

**Out of Scope (by design):**
- Public self-registration, email verification, and password-reset flows.
- Real-time WebSocket updates, file attachments, comments, or custom workflow builders.

**Potential Future Improvements:**
- Full CI Playwright end-to-end suite against a seeded MongoDB replica set.
- Self-service profile & password update UI.
- Email notifications for assignments and overdue deadlines.

---

## 16. Repository Structure

```text
├── backend/
│   ├── src/                 # config, constants, controllers, middleware, models, routes, services, utils, validators
│   ├── tests/               # helpers, unit, integration (18 files)
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/                 # assets, components, context, hooks, pages, routes, services, styles, tests, utils
│   ├── .env.example
│   └── package.json
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── SECURITY.md
│   ├── DATABASE.md
│   └── AI_DEVELOPMENT_ACTIVITIES.md
├── .editorconfig
├── .gitignore
├── .node-version
├── .nvmrc
└── README.md
```

---

## 17. AI-Assisted Development and Verification

IssueFlow was built transparently with two distinct AI tool roles alongside hands-on candidate verification:

- **Antigravity (primary implementation tool):** Used throughout all 16 approved development phases (architecture planning, layered backend implementation, external CSS design system, React frontend, test suites, documentation), plus subsequent MongoDB Atlas configuration and post-audit remediation (`c69470a`).
- **Code0 (post-implementation inspection & read-only audit):** Used after the 16-phase application was complete to inspect and understand the codebase, draft a repository-polish plan (`.code0/tasks/6b27c87b1e966c2ba1d5f337.md`, originally committed in `11781ac` and later cleaned up in `c69470a`), and conduct a read-only code audit. Code0 did not implement IssueFlow's application features.
- **Independent verification:** All audit findings were checked directly against source files, follow-up fixes were approved selectively, live MongoDB Atlas connectivity and transactions were tested directly, and the full test suites (`122/122` backend, `56/56` frontend), linters, formatters, and production build were executed on Node.js `v26.15.1`.

See [docs/AI_DEVELOPMENT_ACTIVITIES.md](docs/AI_DEVELOPMENT_ACTIVITIES.md) for the full 5-activity breakdown, supporting evidence, and attribution notes.

---

## 18. License

[LICENSE FILE](LICENSE)
