# Permanent Documentation Maintenance Rule (`AGENTS.md`)

Whenever any future modification affects the application's behavior, workflow, data structure, business rules, permissions, or API requirements, update all affected documentation and contracts **within the same task**.

## Scope of Covered Changes
- User workflows, government Excel import, government batch management, and citizen information
- Intake and delivery operations, cylinder photographs, form fields, and validation
- Payment methods, installments, payment editing/cancellation, debt management, and financial calculations
- Authentication, permissions, branch/batch isolation, offline storage, synchronization, and error handling
- API endpoints, request/response structures, TypeScript interfaces, Zod schemas, and IndexedDB schemas

## Mandatory Checklist for Relevant Changes
1. Identify the affected business rules and API contracts.
2. Implement the requested modification.
3. Update the affected TypeScript types and Zod validation schemas (`src/operations.ts`, `src/api/contracts.ts`, `src/api/admin.ts`, `src/api/http.ts`).
4. Update the Mock API (`mock/service.mjs`, `mock/operations.mjs`) and Real API adapters where applicable.
5. Update affected IndexedDB schemas and migrations (`src/db/dexie.ts`) while preserving existing pending records.
6. Update the relevant backend documentation in `docs/` (`API_CONTRACT.md`, `BACKEND_INTEGRATION.md`, `BUSINESS_RULES.md`, `OFFLINE_SYNC.md`, `SECURITY.md`, `ARCHITECTURE.md`).
7. Update `docs/openapi.json` and `docs/openapi.yaml` when API behavior changes.
8. Update and run automated tests (`npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and `npm run test:e2e` when applicable).
9. Record the modification in `CHANGELOG.md`.
10. Verify consistency between the application and its documentation.

## Guardrails
- Never leave outdated API documentation after modifying application behavior.
- Never introduce undocumented API requirements or change an existing API contract silently.
- Clearly identify breaking changes and their impact on backend integration.
- For purely visual modifications that do not affect API behavior or business logic, do not unnecessarily rewrite backend contracts.
