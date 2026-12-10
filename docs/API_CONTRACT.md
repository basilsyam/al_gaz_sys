# Proposed integration contract

Base /api/v1. See [OpenAPI](openapi.json) for envelopes and [typed directory models](../src/api/contracts.ts), [commands and financial models](../src/operations.ts), [management types](../src/api/admin.ts) and [session profile](../src/api/http.ts) for nested fields. The production team may revise these proposals together with the frontend adapter.

## Common rules

The catalog and worker sync pull include `transferOptions` containing `{id,name,active}`. Admins manage this list using `POST /admin/transfer-option` with `{key,device,action,name?,id?}`. Transfer payments can include `transferOptionId` and `transferOptionName`; validate the ID and snapshot without invalidating existing payments that omit these fields.

`POST /provisional` accepts `{kind:'provisional',key,device,actor,branch,batch,member,name,national,phone,notes,photo,at,image}`. It authenticates the actor and branch, checks an open batch, validates a nine-digit ID and JPEG, and atomically stores the intake, photo, audit record and scoped idempotency receipt. It does not add an official beneficiary or financial obligation. Workers queue the request with encrypted photo locally when offline. `GET /admin/ledger?kind=provisionals&batch=...` returns paginated review records. `POST /admin/provisional-review` accepts `{id,key,device,note}` and records the reviewer, time and outcome without silently adding a beneficiary. These endpoints and response fields require backend implementation before real integration.

HTTPS, JSON, UTF-8, private no-store responses. Both means either authenticated role. Derive identity and permissions from the verified session on every request. Never authorize by supplied role, branch, actor or a record ID alone. Recheck active branch and account, membership, batch, operation, photo and payment ownership. Workers receive no cost, profit, expense, other-branch operation, audit or credential fields. Do not log passwords, tokens, image contents or identity numbers.

Use short-lived bearer access tokens in memory and an HttpOnly Secure SameSite refresh cookie, CSRF protection and restricted credentialed origins. The mock uses opaque tokens and a port-specific cookie. Production may use JWTs verified by the server. Only retry a mutation with its unchanged idempotency key. Read-only requests are repeatable. Login establishes a new session. Logout is repeatable. Refresh failures require reauthentication unless the device remains within its offline lease and the failure is a transport interruption.

All list pages use zero-based page and size (20, 25, 50 or 100), stable ordering, rows and total before pagination. Pull is a cursor stream, independent of UI pagination. The mock uses branch names for report filters and IDs for ownership and writes. Treat IDs, phone numbers and codes as strings. Use UTC ISO timestamps and YYYY-MM-DD dates. Financial writes use integer agorot except batch configuration forms, which send validated decimal strings. Catalog and summary display amounts are ILS.

Errors return a safe Arabic message. Use 400/422 for malformed data, 401 for expired or revoked authentication, 403 for denial, 404 for unavailable resources, 409 for stale versions or key reuse, 413 for oversized files, 429 for throttling and 5xx for transient failures. Do not disclose another branch's information in errors. A recorded synchronization conflict returns HTTP 200 with accepted false and a reason. A transport failure never acknowledges a command.

## Endpoints

### POST /login

Public. Validate credentials, active account and assigned branch. Establish the refresh session.

- Query — none
- JSON input — username password
- JSON output — access user

### POST /refresh

Cookie. Recheck account, assignment and revocation. One refresh in flight.

- Query — none
- JSON input — empty object
- JSON output — access user

### POST /logout

Cookie. Revoke session and expire cookie. Repetition is safe.

- Query — none
- JSON input — empty object
- JSON output — empty object

### GET /me

Both. Return active profile. Workers also require branchId and branchName.

- Query — none
- JSON input — none
- JSON output — id username fullName role

### GET /catalog

Both. Authorized selectors only. Omit costs. Worker options are empty.

- Query — none
- JSON input — none
- JSON output — batches branches options transferOptions name branch

### GET /beneficiaries

Both. Page the shared directory by batch. Other-branch ownership is redacted.

- Query — batch! branch q status page size desc operations
- JSON input — none
- JSON output — rows total

### GET /availability

Worker. Check open batch and unclaimed membership. This check does not reserve a cylinder.

- Query — batch! member!
- JSON input — none
- JSON output — available version

### POST /sync/key

Worker. Authenticated device recovery material for this user and branch. Never log or cache this response.

- Query — none
- JSON input — empty object
- JSON output — secret

### GET /sync/pull

Worker. Start at -1. Return authorized membership changes, own operations, reviewed UUIDs and current batch metadata.

- Query — cursor!
- JSON input — none
- JSON output — cursor rows resolved batches name branch branches options transferOptions

### POST /sync/push

Both. An admin selects an active branch for intake and uses the operation's existing branch for later changes. A worker is restricted to the assigned branch. Atomically validate and apply one intake, correction, delivery, payment creation, edit or cancellation. Preserve rejected proposals. Replay by scoped key.

- Query — none
- JSON input — key device actor branch batch member operation action base at info? photo? image? payment? target? price? weight? config? blocked?
- JSON output — key accepted version? reason?

### GET /photo

Both. Authorize workers through their own accepted operation. Admin may also inspect provisional and disputed photos. JPEG data URL. The current mock does not expose provisional photos to workers through this endpoint after submission.

- Query — id!
- JSON input — none
- JSON output — image

### GET /admin/list

Admin. Page branches, employees, batches or audit. Selected batch scopes branch statistics. Never expose password material.

- Query — kind! id batch branch active from to q page size sort desc
- JSON input — none
- JSON output — rows total totals

### POST /admin/change

Admin. Create, edit, toggle or reset. Enforce versions and idempotency. Batch creation includes validated Excel memberships.

- Query — none
- JSON input — key device kind action id? version? data? rows?
- JSON output — id

### GET /admin/summary

Admin. Confirmed counts, ILS summary and latest operations. Shared expenses stay batch-wide.

- Query — batch! branch
- JSON input — none
- JSON output — counts money recent

### GET /admin/ledger

Admin. Page operations with payments, expenses, conflict proposals or provisional intakes. For `kind=provisionals`, each row includes the submitted provisional fields except the image data, plus `reviewed` and, after review, `reviewNote`, `reviewedBy` and `reviewedAt`. Use `/photo?id=<photo>` for the image. The current implementation filters provisional rows by batch and paginates in the service response.

- Query — batch! branch kind member q status state method from to page size
- JSON input — none
- JSON output — rows total

### POST /admin/expense

Admin. Save or cancel a versioned expense. Keep previous values.

- Query — none
- JSON input — key device data
- JSON output — key accepted

### POST /admin/transfer-option

Admin. Add a unique, trimmed name (1–100 characters) with `{key,device,action:'add',name}`, or toggle an existing option with `{key,device,action:'toggle',id}`. Returns `{key,accepted:true}`. Existing names remain in historical payments. Only active options are offered for new choices. The mock accepts a previously selected inactive option during synchronization to preserve offline work. Mutations require an unchanged UUID key on retry.

### POST /provisional

Both. Submit a separate provisional record to an open batch with `{kind:'provisional',key,device,actor,branch,batch,member,name,national,phone,notes,photo,at,image}`. `member` is an internal client UUID for this provisional request, never a government membership ID. Name is 1–150 characters, national is exactly nine digits, phone 7–22 characters and notes 1–2000 characters. Photo is a UUID and image is an inline JPEG data URL of at most 153600 decoded bytes. `at` is an ISO UTC timestamp. Return `{key,accepted:true}` after durable storage. A second unresolved provisional for the same batch and national ID receives HTTP 409 in the mock. Replaying the same key and payload returns the original receipt. The record does not create an official membership, accepted operation, debt or payment.

### POST /admin/provisional-review

Admin. `{id,key,device,note}` identifies a provisional by its request key, with a non-empty review note. Return `{key,accepted:true}` and store `reviewed`, `reviewNote`, `reviewedBy`, `reviewedAt` and an audit event. Reviewing records an outcome. It does not merge or approve an official operation. The production workflow for subsequently linking or resolving the physical cylinder is still to be agreed.

### POST /admin/resolve

Admin. Archive a rejected proposal by key after explicit review. Preserve both histories.

- Query — none
- JSON input — key device id note
- JSON output — key accepted

An exclamation mark denotes a required query parameter. A question mark denotes an optional or action-specific body field.

The mock's `/admin/mock/reset` endpoint is a local development-only action. It is not part of the production API and must not be exposed on the real service.

### Example provisional submission and review

The image below is abbreviated for readability. A real request includes the full JPEG data URL. All UUIDs and personal details are synthetic.

```json
{"kind":"provisional","key":"502c0138-55c0-4a18-9f9c-731197e561a0","device":"cfa4d682-10e1-4766-a309-0a02325b5334","actor":"worker-1","branch":"branch-1","batch":"batch-1","member":"d769ed06-7c41-4315-8139-d3512c529901","name":"اسم تجريبي","national":"000000001","phone":"0590000001","notes":"الاسم غير موجود في الكشف","photo":"bb691f84-eed5-4a0f-8a3b-61c884e645d0","at":"2026-12-10T10:00:00.000Z","image":"data:image/jpeg;base64,..."}
```

```json
{"key":"502c0138-55c0-4a18-9f9c-731197e561a0","accepted":true}
```

An admin submits a separate request to `/admin/provisional-review` with the original key in `id`, a new idempotency `key`, the device UUID, and a review `note`. The outcome remains a reviewed provisional record. It is not equivalent to a confirmed cylinder intake.

### Transfer example

A catalog can return `"transferOptions":[{"id":"wallet-1","name":"محفظة تجريبية","active":true}]`. A bank-transfer payment may include `"transferOptionId":"wallet-1"` and `"transferOptionName":"محفظة تجريبية"`. The selector is optional so historical and unselected transfers remain readable. Existing disabled options remain available when editing their associated historical payment.

## Administrative changes

kind is branches, employees, batches or audit for reads. Audit is immutable. For writes action is save, toggle or reset. Supply id and expected version on updates. Branch data includes name, address, phone and active. Employees require name, username, phone, branch ID and active. Password is accepted on creation or explicit reset only. Hash credentials using a server-side password KDF. Invalidate affected sessions on reassignment, reset or deactivation. Never move historical operations.

Batch save uses name, ref, date, weight, cost and price. For creation, rows carry line, code, id, name and phone. Revalidate nine-digit normalized IDs, unique membership per batch, reviewed code duplicates and required fields. Commit the entire import, audit and receipt together. New memberships have no branch, operation or debt. Closure and reopening preserve records. Reject new intakes while closed. Recheck outstanding obligations on closure.

Expense data contains id, batch, optional branch (empty means shared), name, amount, date, version and canceled. Never delete financial history. Summary counts are pending, collected but undelivered and delivered. Money order is collected, cash, bank, due, filling cost, expenses and collection-based profit. Cost equals all received cylinders times the official batch cost. Branch views exclude shared expenses.

## Worker writes and reconciliation

Intake and correction `info` includes `relationOther` when `relation` is `قريب آخر`. The server must require a non-empty value of at most 100 characters for new writes. Existing records may omit the field. This is a behavioral contract change for clients creating or correcting these records.

Push one UUID command at a time per membership. Require immutable scope, device, actor, operation UUID, base version, action and at. Enforce a database uniqueness constraint on (batch, membership) and an atomic transaction covering authorization, version, financial checks, photo association, audit, cursor event and receipt. Scope receipts by principal and branch. Repeating identical bytes returns the original receipt. Reject a changed payload for the same key. Retain receipts beyond the maximum offline retry window.

- intake requires base zero, current config version, weight and selling price snapshot, info (name, national, relation, phone, arrival, notes), photo UUID and inline JPEG data URL up to 153600 decoded bytes. Optional payment is atomic. Validate actual image bytes. A separate upload protocol would require a durable staged receipt before committing intake.
- correct updates permitted intake details without transferring ownership or changing the price. deliver advances collected to delivered exactly once and records responsible worker and time. Optional payment is independent of eligibility. Never require payment before delivery.
- pay and edit carry payment id, positive amount, method CASH or BANK_TRANSFER, sender for bank transfers and date. The current form also requires a valid `senderPhone` for a bank transfer, while the shared Zod model and mock only require sender. Enforce the agreed production policy consistently. Optional `transferOptionId` and `transferOptionName` store a selected shared option and its name snapshot. cancel references target payment ID. Preserve creation, edit and cancellation metadata. Lock the operation or compare its version before recalculating the sum of active payments. Reject overpayment. Permit authorized debt collection after delivery and closure.
- Store conflicts durably, including rejected photos, dependent commands and payment proposals. Never book them as accepted revenue. Admin resolve requires a written review note and retains the accepted operation. Pull reports resolved keys to the submitting account. Reconcile physical and financial differences explicitly.
- Production must issue stable monotonic cursors, support bounded pages for large initial downloads, handle invalidated cursors and communicate revocations. Never use client wall-clock order as the conflict winner. Audit actor, device, server time, entity, previous and new values, scope and action.

## Projection examples

Worker directory entry for a citizen received elsewhere

```json
{"key":"m1","batch":"b1","name":"اسم تجريبي","id":"000000001","phone":"0590000001","code":"A 1","availability":"UNAVAILABLE_OTHER_BRANCH","branch":""}
```

Admin summary for a batch with two received cylinders

```json
{"counts":[10,1,1],"money":[90,60,30,30,80,5,5],"recent":[]}
```

