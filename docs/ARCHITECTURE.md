# Architecture and release decisions

React Router separates role shells. React Query owns read views and is cleared on account changes. Shared domain functions in src/operations.ts use integer agorot, immutable sale snapshots and versioned operations. Worker data passes through src/db/dexie.ts and src/services/syncEngine.ts. Sheet processing is isolated in an on-demand ExcelJS worker. The bundled browser-image-compression worker loads locally. Workbox precaches static worker assets and excludes the large Excel parser. Waiting updates prompt users to finish work and close all windows.

The Vite fixture is local test infrastructure only. It serializes a small synthetic dataset in a temporary SQLite file and simulates API transactions. This storage layout and the mock session format impose no production technology. Real mode requires a separate implementation. Use typed contracts in src/api/contracts.ts, src/api/admin.ts, src/api/http.ts and src/operations.ts. The proposed HTTP surface is in openapi.json.

## Decisions requiring distributor and backend sign-off

- A closed batch blocks new intake. The mock permits completion of already accepted deliveries and collection or correction of payments. Confirm this delivery policy before release.
- A price change does not reprice existing sales. The approved cost formula uses the current official batch cost for every received cylinder. Editing that cost changes the historical report. Audit all changes.
- Date filters currently use UTC calendar days for transactions. Confirm local reporting boundaries. Phone validation blocks missing or suspicious numbers. Duplicate codes require review and source correction. Confirm these import rules.
- An administrator can retain the authoritative record and archive the rejected proposal with a review note. Physical reconciliation and any necessary correcting payments must be handled explicitly. No automatic financial merge occurs.
- Test camera permissions, device loss, quota exhaustion, browser eviction, service-worker upgrades, encryption key rotation, large directories, flaky connections and concurrent branch devices on supported phones. No field latency guarantee or independent security audit is implied.
- The mock accepts small inline JPEGs, validates their envelope and byte limit and trusts synthetic fixtures. Production must decode and sanitize files, limit requests, remove metadata, enforce content policy, rate-limit authentication, retain backups and keep authoritative audit trails. Protect the origin from script injection. Do not expose mock credentials or run Vite on a public network.
