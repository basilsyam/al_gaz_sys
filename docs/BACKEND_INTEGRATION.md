# Backend Integration Guide

Implement shared transfer options and provisional intake/review as specified in API_CONTRACT.md. Preserve historical payments and queued operations, enforce role and branch scope, idempotency, image validation and audit. Provisional records must not be silently added to an official batch or financial totals.

## 1. Switching from Mock to Real API
1. Copy `.env.example` to `.env.production` (do not commit private env files).
2. Set `VITE_API_MODE=real` and `VITE_API_BASE_URL=https://api.example.com/api/v1`.
3. Build static assets with `npm run build` (`dist/` does not include the mock service).
4. Serve `dist/` over HTTPS with SPA fallback to `index.html` for all non-`/api/` routes.

The worker client currently expects the full authorized initial snapshot in one `/sync/pull?cursor=-1` response. Pagination for large initial downloads is a recommended production change that requires coordination with the frontend. The frontend validates batch `version`, `rows`, `cursor`, `resolved`, the authorized catalog and worker branch on this response. The server must return only authorized operation and photo data for that branch.

## 2. Authentication & CORS
- Implement `/login`, `/refresh`, `/logout`, `/me` as documented in [API_CONTRACT.md](API_CONTRACT.md) and [openapi.json](openapi.json).
- Access tokens are kept in memory (`src/api/http.ts`) and sent as `Authorization: Bearer <token>`.
- Refresh tokens must use `HttpOnly`, `Secure`, `SameSite` cookies with CSRF protection and strict CORS `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true`.
- Production builds must never enable mock authentication.

## 3. Server-Side Enforcement Checklist
- Derive user role and `branchId` from the verified session on every request.
- Enforce `BRANCH_WORKER` isolation: never return `costPrice`, expenses, profit, audit logs, or other-branch private operations/photos/payments to workers.
- Enforce atomic uniqueness on `(batchId, member)` for intake operations (`409` or `accepted: false` conflict receipt).
- Validate payment totals atomically so active payments do not exceed historical selling price.
- Validate optimistic concurrency (`baseVersion`) on edits, deliveries, and cancellations.
- Enforce idempotency by `command.key` so network retries replay the original receipt without duplicating records.
- Return monotonic `cursor` values for `/sync/pull` and preserve `resolved` command keys.

## 4. Unresolved Production Policies
- Maximum offline authorization lease (`VITE_OFFLINE_HOURS`, default 8h in dev).
- Production key delivery, rotation, and device binding for `/sync/key`.
- Offline intake acceptance policy when a batch is closed remotely.
- Delivery policy for previously received cylinders after batch closure.
- Photo replacement policy after `FILLED_DELIVERED`.
- Administrative recovery workflow for deactivated/reassigned worker devices.
- Data retention and authorized purge schedules.
- Workflow for reconciling a reviewed provisional intake with an official beneficiary, including duplicate checks, photo custody, delivery and financial handling.
- Consistent server validation for transfer sender phone. The current UI requires it while the mock schema accepts older records without it.
