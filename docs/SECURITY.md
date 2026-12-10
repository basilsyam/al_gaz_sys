# Security & Data Protection

## 1. Frontend Safeguards
- **Role & Branch Isolation**: Routes and UI actions are guarded in [auth.tsx](file:///d:/الغاز/src/auth.tsx) and [main.tsx](file:///d:/الغاز/src/main.tsx). Worker IndexedDB stores (`src/db/dexie.ts`) are scoped by `API_BASE_URL + userId + branchId`.
- **Local Encryption**: Worker records, operations, queued commands, and photo Blobs in Dexie are encrypted using `AES-GCM` via Web Crypto (`CryptoKey` stored in `gas-device-access`).
- **Token Handling**: Access tokens remain in memory (`src/api/http.ts`) and are never persisted in IndexedDB or mutation payloads. Refresh uses cookies.
- **PWA Cache Boundaries**: `vite-plugin-pwa` (`vite.config.ts`) caches static shell assets only and excludes `/api/` from navigation fallback.
- **Data Minimization**: No biometrics, GPS tracking, third-party analytics, or sensitive PII in production console logs.

## 2. Limitations of Browser-Side Security
- Frontend role checks and separate IndexedDB databases do **not** replace backend authorization.
- IndexedDB and Web Crypto keys in the browser remain accessible to same-origin scripts (XSS) or a compromised/unlocked device.
- Client-side offline lease expiration relies on device clock unless revalidated online.
- The mock service (`mock/service.mjs`) is for local development/testing only and is excluded from `dist/`.
