# IssueFlow – Project & Bug Tracking System
## Approved Architecture Document

> **Status:** All 16 implementation phases complete — **Target Runtime:** Node.js `v26.15.1` LTS (`Lithium`)  
> **Companion Docs:** [API Reference](API.md) · [Security Architecture](SECURITY.md) · [Database Design](DATABASE.md)

---

## 1. Approved Adjustments & Scope Constraints

1. **Task Workflow (Strict Role-Gated State Machine):**
   - **Developer** (assigned only):
     - `Todo` → `In Progress`
     - `In Progress` → `In Review`
   - **Project Manager** (assigned project) & **Admin**:
     - `Todo` → `In Progress`
     - `In Progress` → `In Review`
     - `In Review` → `Completed` *(approval required — Developers cannot mark tasks `Completed`)*
     - `In Review` → `In Progress` *(send back for revisions)*
     - `Completed` → `In Review` *(reopen if necessary)*
     - `In Progress` → `Todo` *(move back to backlog if necessary)*

2. **Bug Workflow (Strict Role-Gated State Machine):**
   - **Developer** (assigned only):
     - `Open` → `In Progress`
     - `In Progress` → `In Review`
     - `In Review` → `Resolved` *(Developers cannot close bugs directly)*
   - **Project Manager** (assigned project) & **Admin**:
     - All Developer transitions above (`Open → In Progress → In Review → Resolved`)
     - `In Review` → `In Progress` *(send back for rework)*
     - `In Progress` → `Open` *(return to triage)*
     - `Resolved` → `Closed` *(PM/Admin sign-off to close)*
     - `Resolved` → `Open` *(reopen on failed verification)*
     - `Closed` → `Open` *(reopen if regression occurs)*

3. **Authentication & Security Architecture:**
   - Retain short-lived JWT **Access Token** (`15m`) + rotating **Refresh Token** (`7d`) in `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookies.
   - Store SHA-256 hashes of refresh tokens in MongoDB (`RefreshToken` collection with TTL index), supporting rotation, revocation on logout, and reuse detection.
   - Enforce CSRF protection on cookie-authenticated state-changing requests (`Origin`/`Referer` allowlist + custom `X-Requested-With: IssueFlow` header).
   - Implement and thoroughly test authentication **before** proceeding to user, project, task, or bug modules.

4. **Strict Development Scope:**
   - No unnecessary extras outside approved requirements (no Jira-style short issue keys, no third-party state libraries, no TypeScript, no Tailwind).
   - Prioritize correctness, security, maintainability, and working functionality.

5. **Mandatory Coding Standards:**
   - External CSS files only — **never** inline CSS or React `style` props.
   - Build the centralized CSS design system (Phase 2) before creating individual frontend pages.
   - Layered backend architecture: Routes → Middleware/Validators → Thin Controllers → Business-Logic Services → Mongoose Models.
   - Focused, readable, maintainable files across frontend and backend.
   - Target Node.js runtime: **`26.15.1` LTS** (pinned in `.nvmrc`, `.node-version`, and `package.json` `engines`).

---

## 2. Project Overview & Problem Statement

**IssueFlow** is a MERN-stack project management and bug tracking platform for software development teams. It centralizes project ownership, task execution (list + Kanban), structured bug reporting and resolution, role-specific live analytics dashboards, and immutable activity logs under strict RBAC and resource-level authorization.

It replaces fragmented spreadsheets and chat threads with clear ownership, validated lifecycle transitions, real-time MongoDB-aggregated metrics, and backend-enforced permissions.

---

## 3. Technology Stack

| Layer | Technology | Notes |
|---|---|---|
| **Runtime** | Node.js `26.15.1` LTS | ES Modules (`"type": "module"`) across frontend & backend |
| **Frontend** | React 18, Vite `6.4.x` (`rollup` overridden to `@rollup/wasm-node`), JavaScript ES6+, React Router DOM, Axios, Context API, Lucide React, External CSS | Zero Tailwind, zero inline `style` props |
| **Backend** | Express `4.22.3` (`4.x`), Mongoose `9.x`, MongoDB, `bcryptjs`, `jsonwebtoken`, `zod` `4.x`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `dotenv` | Express 4 LTS chosen for predictable middleware compatibility |
| **Testing & Tooling** | ESLint `9.x`, Prettier, Vitest `5.x`, Supertest, `mongodb-memory-server` `12.x`, React Testing Library, Git | Consistent Vitest runner across both packages |

> **Frontend Rollup WASM Note:** Windows Application Control blocks the unsigned native Rollup binary (`@rollup/rollup-win32-x64-msvc`). Rather than weakening or bypassing OS security policies, `frontend/package.json` uses an npm `overrides` entry (`"rollup": "npm:@rollup/wasm-node@4.71.1"`) to substitute Rollup's official pure-WebAssembly build matching `vite@6.4.6`'s Rollup `4.71.1` dependency. No security policies are bypassed.

---

## 4. User Roles & Permissions Summary

| Capability | Admin | Project Manager | Developer |
|---|---|---|---|
| Manage all users (list, create, role, active) | Yes | Read selectable list (minimal fields) | No |
| Update own profile & password | Yes | Yes | Yes |
| Access Admin Dashboard | Yes | No | No |
| View projects | All | Managed projects | Joined projects |
| Create / update / archive projects | All (create/update/archive/delete) | Create; update/archive managed projects | No |
| Assign/change Project Manager | Yes | No | No |
| Add/remove project members | All | Managed projects | No |
| Create/delete/assign tasks, priority, deadline | All | Managed projects | No |
| Move task `Todo → In Progress → In Review` | Yes | Managed projects | Assigned tasks only |
| Approve task `In Review → Completed` or return `In Review → In Progress` | Yes | Managed projects | **No** |
| Reopen task `Completed → In Review` | Yes | Managed projects | **No** |
| Report bugs | Any project | Managed projects | Joined projects |
| Assign/reassign/delete bugs | All | Managed projects | No |
| Edit bug details (repro steps, expected/actual, severity) | All | Managed projects | Own reported bugs while `Open` |
| Move bug `Open → In Progress → In Review → Resolved` | Yes | Managed projects | Assigned bugs only |
| Close resolved bug (`Resolved → Closed`) | Yes | Managed projects | **No** |
| Reopen bug (`Resolved/Closed → Open`) | Yes | Managed projects | **No** |
| View Activity Logs | All | Managed projects | Joined projects |

> All permissions are enforced at **two levels**: RBAC route middleware AND service-level resource/membership verification.

---

## 5. Database Collections & Integrity Rules

1. **`users`** (`User`): `name`, `email` (unique, lowercase), `passwordHash` (`select: false`), `role` (`admin` | `project_manager` | `developer`, default `developer`), `jobTitle`, `isActive`, `lastLoginAt`, timestamps.
2. **`refreshtokens`** (`RefreshToken`): `user` (ref `User`), `tokenHash` (unique SHA-256), `expiresAt` (TTL index `expireAfterSeconds: 0`), `revokedAt`, `replacedByTokenHash`, timestamps.
3. **`projects`** (`Project`): `name`, `description`, `manager` (ref `User`), `members` (`[ObjectId]`), `startDate`, `deadline` (`>= startDate`), `status` (`Planning` | `Active` | `On Hold` | `Completed` | `Archived`), `createdBy`, timestamps. Completion percentage is computed dynamically via MongoDB aggregation.
4. **`tasks`** (`Task`): `project` (ref `Project`), `title`, `description`, `status` (`Todo` | `In Progress` | `In Review` | `Completed`), `priority` (`Low` | `Medium` | `High` | `Critical`), `assignee`, `createdBy`, `deadline`, `completedAt`, `position`, timestamps.
5. **`bugs`** (`Bug`): `project` (ref `Project`), `title`, `description`, `reproductionSteps`, `expectedResult`, `actualResult`, `severity` (`Low` | `Medium` | `High` | `Critical`), `status` (`Open` | `In Progress` | `In Review` | `Resolved` | `Closed`), `reportedBy`, `assignee`, `resolvedBy`, `resolvedAt`, timestamps.
6. **`activitylogs`** (`ActivityLog`): `project`, `entityType` (`project` | `task` | `bug`), `entityId`, `actor`, `action`, `summary`, `changes`, `createdAt` (append-only, no `updatedAt`). Historical records are preserved permanently even if the parent project is deleted.

**Core Integrity Rules:**
- Self-registration always assigns `developer` role (never trusts client-supplied role).
- **Last active Admin invariant (Strict ACID Transaction):** All operations that could deactivate or demote an active Admin execute inside a MongoDB multi-document transaction (`readConcern: 'snapshot'`, `writeConcern: 'majority'`) serialized via a shared sentinel document (`system_sentinels._id = 'last-admin-guard'`). Within that single transaction, the sentinel is incremented (producing deterministic WiredTiger `WriteConflict` serialization across competing operations), active Admins are counted with `{ session }`, updates returning `<= 1` active Admin abort with `409 LAST_ADMIN_PROTECTED`, and the user update plus refresh-session revocation commit or roll back atomically together. Transient transaction errors (`TransientTransactionError` / `WriteConflict` `112`) retry cleanly from a fresh snapshot.
  - **Replica-set requirement:** MongoDB must run as a replica set to support multi-document transactions (MongoDB Atlas replica sets in production; local single-node replica set in development via `mongod --replSet rs0` + `rs.initiate()`; `MongoMemoryReplSet` in automated integration tests).
- Assignees on tasks and bugs must be active members (or manager) of the parent project.
- Removing a member with open tasks/bugs is blocked with `409 Conflict` until reassigned.
- Archived projects reject new tasks, new bugs, and status updates with `409 Conflict`.

---

## 6. REST API Prefix Overview

All application APIs follow the **`/api/v1/`** convention. Only the health probe remains unversioned at `/api/health`.

- `/api/health` — Public health check (unversioned)
- `/api/v1/auth` — `login`, `refresh`, `logout`, `me` *(public self-registration intentionally omitted unless explicitly requested)*
- `/api/v1/users` — Admin CRUD & PM member-selection query
- `/api/v1/projects` — Project CRUD, archive/unarchive, members, activity
- `/api/v1/tasks` — Task CRUD, status/Kanban transition endpoint
- `/api/v1/bugs` — Bug CRUD, status transition endpoint
- `/api/v1/dashboard` — `/admin`, `/manager`, `/developer` (live MongoDB aggregations)

Standard response envelope:
- Success: `{ "success": true, "message": "...", "data": ..., "meta": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [...] } }`

---

## 7. Centralized CSS Design System (Phase 2)

Imported once in `frontend/src/main.jsx`:
1. `variables.css` — Colors, spacing (4px scale), typography, radii, shadows, transitions, z-index
2. `reset.css` — Consistent browser reset
3. `typography.css` — Apple-inspired system font stack, heading/body/label styles
4. `global.css` — Base root/body styles and accessible focus rings
5. `components.css` — Buttons, inputs, cards, badges, modals, tables, dropdowns, semantic `<progress>` bar, empty/loading/error states, pagination
6. `layout.css` — Sidebar, topbar, responsive breakpoints (desktop, laptop, tablet, mobile)
7. `utilities.css` — Spacing, flex, grid, text, visibility helpers

**Zero inline styles, zero React `style` props, zero Tailwind.**

---

## 8. Implementation Roadmap (16 Phases)

1. Project initialization and folder structure
2. Centralized frontend CSS design system
3. Backend configuration and MongoDB connection
4. Mongoose models and database relationships
5. Authentication and authorization *(incremental + thorough tests before continuing)*
6. Frontend authentication and application layout
7. User management and role permissions
8. Project management
9. Task management
10. Kanban board
11. Bug tracking
12. Role-specific dashboards and analytics
13. Search, filtering and pagination
14. Testing and debugging
15. UI refinement and responsive design
16. Final code review and GitHub documentation *(complete — pending final approval)*
