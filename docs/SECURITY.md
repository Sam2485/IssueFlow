# IssueFlow Security Architecture

This document summarizes the security controls actually implemented in IssueFlow and known limitations.

---

## 1. Password Security & Account Lifecycle

- Passwords are hashed using `bcryptjs` (`10` salt rounds) in `backend/src/utils/token.js`. Plain-text passwords are never persisted or logged.
- `User.passwordHash` uses Mongoose `select: false` so queries omit hashes unless explicitly requested via `.select('+passwordHash')` inside `auth.service.js`.
- `formatUserDTO()` enforces an explicit field allowlist so internal/sensitive fields are never serialized in API responses.
- During login, credentials are verified **before** checking `isActive` so attackers cannot enumerate deactivated accounts using an incorrect password.
- Deactivating a user or changing their role immediately revokes all active refresh tokens inside the same ACID transaction.

---

## 2. JWT Access Tokens, Refresh Rotation & Reuse Detection

- **Separate Secrets & Token Types:** `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must be distinct strings of at least `32` characters (validated by Zod at startup). Tokens are signed and verified explicitly with `HS256` and include a `type` claim (`'access'` or `'refresh'`), preventing token confusion.
- **Short-Lived Access Token:** Defaults to `15m`, stored in `HttpOnly` cookie `issueflow_access_token` (`path: '/'`).
- **Rotating Refresh Token:** Defaults to `7d`, includes a random `jti` (`crypto.randomUUID()`), and is stored in `HttpOnly` cookie `issueflow_refresh_token` scoped to `path: '/api/v1/auth'`.
- **Hashed Persistence:** Only the SHA-256 hash (`crypto.createHash('sha256')`) is stored in MongoDB's `refreshtokens` collection (with a unique index and TTL index on `expiresAt`). Raw refresh tokens are never persisted.
- **Atomic Rotation & Replay Detection:** Refresh uses `findOneAndUpdate({ _id, revokedAt: null }, ...)` to guarantee at most one concurrent rotation succeeds. Presenting any already-revoked or rotated token returns `401 REFRESH_TOKEN_REUSED` and triggers `revokeAllUserSessions(userId)`.
- **Zero Browser Storage:** The frontend never accesses or stores tokens in `localStorage` or `sessionStorage`. Concurrent 401s share a single-flight refresh promise with a `_retry` guard in `frontend/src/services/api.js` to avoid refresh storms and infinite loops.

---

## 3. Cookie & CSRF Protection

- **Cookies:** `HttpOnly: true`, `SameSite: 'lax'`, `Secure: true` in production (`env.js` refuses `COOKIE_SECURE=false` in production and refuses `SameSite=none` without `Secure=true`).
- **CSRF Middleware (`backend/src/middleware/csrf.middleware.js`):**
  - Applied to all state-changing routes (`POST`, `PUT`, `PATCH`, `DELETE`) under `/api/v1/*`.
  - Requires custom header `X-Requested-With: IssueFlow`, which standard HTML forms and simple cross-origin requests cannot send without CORS preflight approval.
  - Validates `Origin` (or `Referer` fallback) against the configured `FRONTEND_URL` allowlist whenever either header is sent.

---

## 4. CORS, Helmet, Body Limits & Rate Limiting

- **`app.disable('x-powered-by')`** removes Express server fingerprinting.
- **`helmet()`** applies secure HTTP response headers.
- **Restricted CORS (`backend/src/config/cors.js`):** Validates origins against the parsed `FRONTEND_URL` allowlist with `credentials: true`. Wildcard `*` origins are never used.
- **Payload limits:** `express.json({ limit: '100kb' })` and `express.urlencoded({ extended: false, limit: '100kb' })`.
- **Rate limiting:** General `/api` limiter (`RATE_LIMIT_MAX` per `RATE_LIMIT_WINDOW_MS`, default `300 / 15m`) plus stricter auth limiter on `/login` and `/refresh` (`20 / 15m`), skipped only in `NODE_ENV=test`.

---

## 5. Input Validation, Sanitization & Mass-Assignment Prevention

- **NoSQL Injection Mitigation:** `sanitizeRequest` recursively deletes `$`-prefixed and `.`-containing keys from `req.body`, `req.query`, and `req.params`.
- **Regex Injection Mitigation:** Search inputs pass through `escapeRegex()` before constructing case-insensitive `$regex` expressions.
- **Zod 4 Validation (`validate.middleware.js`):**
  - Replaces `req.body` and `req.params` with parsed Zod output (stripping unknown fields on create/update schemas that allow stripping).
  - Applies `.strict()` on all list/dashboard query schemas and workflow-protected schemas (`updateTaskSchema`, `createBugSchema`, `updateBugSchema`, `updateBugStatusSchema`) so disallowed keys fail loudly with `400 VALIDATION_ERROR`.
- **Workflow Bypass Defense in Depth:** Both Zod validators and service functions explicitly reject `status`/`completedAt` on `PATCH /api/v1/tasks/:id` and `status`/`resolvedBy`/`resolvedAt`/`reportedBy`/`project` on `PATCH /api/v1/bugs/:id`.

---

## 6. Authorization & Data Integrity

- **Two-Layer Authorization:** Route-level `authorizeRoles(...)` middleware **plus** service-level resource guards (`ensureProjectAccess`, `ensureCanManageProject`, `ensureProjectNotArchived`, assigned/reporter ownership checks).
- **Dashboard Isolation:** Role filtering executes inside MongoDB `$match` stages before any aggregation counts are computed; `summary.users` is returned exclusively on `/api/v1/dashboard/admin`.
- **ACID Last-Active-Admin Invariant:** Deactivation and role-demotion paths execute inside a MongoDB multi-document transaction (`snapshot` / `majority`) serialized via a shared sentinel document (`system_sentinels._id = 'last-admin-guard'`), preventing concurrent mutual demotion or deactivation from removing the final active Admin.
- **Immutable Audit Trail:** `ActivityLog` uses `immutable: true` fields, omits `updatedAt`, and registers Mongoose `pre` hooks (plus static `bulkWrite` override) blocking updates and deletes. Historical logs survive permanent project/task/bug deletion.
- **Safe Error Handling:** `error.middleware.js` normalizes `AppError`, malformed JSON, `CastError`, `ValidationError`, and duplicate key `11000`. Production responses omit stack traces and return generic messages for `500` errors.

---

## 7. Known Security Limitations & Production Recommendations

- **No public self-registration or password reset:** Accounts are provisioned by Admins; email-based verification/reset flows are outside scope.
- **CSRF header without Origin/Referer:** Non-browser clients omitting both `Origin` and `Referer` are permitted when supplying `X-Requested-With: IssueFlow`. Browser clients always send `Origin` on cross-origin state-changing requests and enforce `SameSite=Lax`.
- **Bcrypt cost factor:** Currently `10` (balanced for responsiveness and test speed); consider `12` in high-security production deployments.
- **In-memory rate limiting:** `express-rate-limit` uses default in-memory storage; horizontally scaled multi-instance deployments should swap in a shared store (e.g., Redis).
- **Direct MongoDB admin access:** Mongoose immutability hooks guard application code paths on `ActivityLog`, not privileged direct database shell writes (`collection.deleteMany`). Production database users should follow least-privilege roles.
