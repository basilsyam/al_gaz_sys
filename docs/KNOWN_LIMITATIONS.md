# Known Limitations & Production Dependencies

## Technical Limitations
- **Cross-Branch Offline Uniqueness**: Two offline devices in different branches can provisionally record intake for the same citizen; authoritative uniqueness is enforced by the backend upon sync, with conflicts preserved for Admin review.
- **Browser Storage Persistence**: `navigator.storage.persist()` is best-effort; clearing browser data, factory resetting, or OS storage eviction can delete unsynchronized local records.
- **Offline Revocation**: Account deactivation, branch reassignment, or batch closure cannot be detected while a device is completely offline.
- **Background Sync**: Support varies across mobile browsers; reopening the app while online triggers synchronization reliably.
- **Mock Environment**: `mock/service.mjs` uses a local SQLite file (`gas-part2-mock.sqlite`) and synthetic demo accounts; it is not suitable for production data.

## Production Readiness Dependencies
- Independent backend implementation matching [API_CONTRACT.md](API_CONTRACT.md) and [openapi.json](openapi.json).
- HTTPS deployment with SPA fallback and strict CORS/cookie policies.
- Multi-device field acceptance testing on target Android devices under weak network conditions.
- Resolution of the production policies listed in [BACKEND_INTEGRATION.md](BACKEND_INTEGRATION.md).
