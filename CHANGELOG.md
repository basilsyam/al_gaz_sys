# Changelog

## [Unreleased] - 2026-12-10
### Added
- Added administrator-managed shared banks and wallets for transfer payments, retaining option names in payment history.
- Added provisional cylinder intake for missing beneficiaries, encrypted offline queuing for workers, and an administrator review record with a note. Provisional records remain outside government membership and financial calculations.
- `AGENTS.md` with permanent documentation maintenance rules.
- `docs/BACKEND_INTEGRATION.md`, `docs/BUSINESS_RULES.md`, `docs/SECURITY.md`, `docs/USER_GUIDE_AR.md`, `docs/KNOWN_LIMITATIONS.md`, `docs/TEST_REPORT.md`, `docs/MANUAL_TESTING_CHECKLIST_AR.md`, and `docs/openapi.yaml`.
- Development-only mock data reset endpoint (`POST /admin/mock/reset` in `mock/service.mjs`) and confirmed UI action in Admin settings (`src/main.tsx`, hidden when `VITE_API_MODE=real`).
- `typecheck` and `test:e2e` scripts in `package.json`.
- `PWAInstallPrompt` (`beforeinstallprompt`) and safe `UpdateNotice` (`SKIP_WAITING` + `تحديث التطبيق`) in `src/update.tsx`.
- `senderPhone` field and validation for `BANK_TRANSFER` payments in `src/operations.ts` and `src/field.tsx`.
- Section 66 financial unit tests in `src/operations.test.ts`.

### Changed
- Reconciled backend integration documents and OpenAPI JSON/YAML with administrator operations, transfer options and provisional intake. Documented outstanding production decisions and current validation differences.
- Added beneficiary search and intake and delivery actions to the administrator dashboard. The search covers the selected batch across all branches.
- Added a custom relationship field for intake and corrections when choosing قريب آخر. Existing records remain readable. Improved the responsive intake dialog and added separate camera and image-file controls.
- Completed PWA manifest properties (`display: "standalone"`, `start_url`, `scope`, `purpose: "any maskable"`) in `vite.config.ts` and favicon/touch-icon links in `index.html`.
- Added `QuotaExceededError` handling in `src/services/syncEngine.ts` and storage usage warning via `navigator.storage.estimate()` in `src/field.tsx`.
- Stopped automatic retries on `HTTP 403` in `src/services/syncEngine.ts` by marking denied mutations as `CONFLICT` (`blocked: true`) for review.
- Added `@media (prefers-reduced-motion: reduce)` in `src/style.css`.
- Enabled Admin online intake, delivery, and payment operations (`src/list.tsx`, `src/field.tsx`, `mock/operations.mjs`) with explicit active branch selection during intake.
