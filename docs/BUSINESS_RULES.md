# Business Rules

## 1. Government Batches & Beneficiaries
- A missing beneficiary may be recorded as provisional intake in an open batch with identity, phone, reason and photo. It stays outside the government directory and accounting. An administrator records the outcome of review without automatically creating an official membership or charging the person.
- Administrators manage a shared list of banks and wallets. Selection on a transfer is optional and retains an ID and name snapshot for history. Inactive choices remain visible on older payments.
- Authorized distributors import government Excel lists (`الرمز`, `رقم الهوية`, `الإسم`, `رقم الجوال`) via [importer.tsx](file:///d:/الغاز/src/importer.tsx).
- Multiple batches can be open simultaneously; each batch is isolated by `batchId` with its own `price`, `cost`, and `weight`.
- National IDs (9 digits), phone numbers, and government codes are preserved as strings.
- Imported beneficiaries start as `PENDING_INTAKE` with no branch assignment and no financial obligation.

## 2. Cylinder Workflow
- Exactly three user-facing statuses: `PENDING_INTAKE`, `EMPTY_COLLECTED`, `FILLED_DELIVERED`.
- No barcode, QR code, or physical cylinder serial tracking is used.
- Empty cylinder intake requires actual deliverer details, arrival timestamp, and a compressed JPEG photograph (`<= 150 KB`, max `1024px`).
- When the relationship is `قريب آخر`, new intake and corrections require a descriptive `relationOther` of at most 100 characters. Historical records may omit it.
- Admins can also perform intake, delivery, and payment operations online while explicitly selecting an active distribution branch for intake.
- The delivery screen asks the user to match the cylinder to its photo. The current UI does not record a separate matching confirmation. Delivery is allowed with zero, partial, or full payment.

## 3. Payments, Debts & Financials
- Financial obligation starts at accepted intake using the batch's selling price snapshot (`integer` minor units / agorot).
- Multiple installments (`CASH` or `BANK_TRANSFER` with sender name/phone) are supported.
- Workers can create, edit, and cancel payments for their own branch without Admin approval; canceled payments remain in history and are excluded from active totals.
- Debt collection remains available after delivery and after batch closure.
- Formulas (`src/operations.ts`):
  - `Total Received = EMPTY_COLLECTED + FILLED_DELIVERED`
  - `Total Obligations = Sum(accepted intake selling prices)`
  - `Total Collected = Sum(active payments)`
  - `Outstanding Debt = Total Obligations - Total Collected`
  - `Filling Cost = Received Cylinders * Batch Cost Price`
  - `Net Profit = Total Collected - Filling Cost - Active Operational Expenses`
