import { test, expect } from "vitest";
import { apply, balance, cents, totals, type Command } from "./operations";
const id = () => crypto.randomUUID(),
  at = new Date().toISOString(),
  batch = { price: 6000, weight: 6, version: 1, active: true };
const c: Command = {
  key: id(),
  actor: "1",
  branch: "1",
  batch: "1",
  device: id(),
  member: id(),
  operation: id(),
  base: 0,
  action: "intake",
  at,
  price: 6000,
  config: 1,
  weight: 6,
  photo: id(),
  info: {
    name: "اختبار",
    national: "000000001",
    relation: "أب",
    phone: "0590000000",
    arrival: at,
    notes: "",
  },
};
const payment = {
  id: id(),
  amount: 1500,
  date: at,
  method: "CASH" as const,
  sender: "",
};
const get = () => apply(undefined, c, batch);
test("custom relationship is required on new intake and remains on the operation", () => {
  const info = { ...c.info!, relation: "قريب آخر" as const };
  expect(() => apply(undefined, { ...c, info }, batch)).toThrow("اكتب صلة القرابة الأخرى");
  expect(apply(undefined, { ...c, info: { ...info, relationOther: "خالة" } }, batch).info.relationOther).toBe("خالة");
});
test("unpaid delivery, closed collection, mixed methods, edit, cancellation and profit", () => {
  const delivered = apply(get(), { ...c, base: 1, action: "deliver" }, batch);
  expect(balance(delivered).due).toBe(6000);
  const closed = { ...batch, active: false };
  let o = apply(delivered, { ...c, base: 2, action: "pay", payment }, closed);
  o = apply(
    o,
    {
      ...c,
      base: 3,
      action: "pay",
      payment: {
        ...payment,
        id: id(),
        amount: 4500,
        method: "BANK_TRANSFER",
        sender: "اسم",
      },
    },
    closed,
  );
  expect(balance(o).state).toBe("PAID_FULL");
  o = apply(
    o,
    { ...c, base: 4, action: "edit", payment: { ...payment, amount: 500 } },
    closed,
  );
  expect(balance(o).due).toBe(1000);
  o = apply(o, { ...c, base: 5, action: "cancel", target: payment.id }, closed);
  expect(o.payments).toHaveLength(2);
  expect(
    totals([o], 4000, [
      {
        id: id(),
        batch: "1",
        branch: "",
        amount: 100,
        date: at,
        name: "نقل",
        version: 1,
        canceled: false,
      },
    ]),
  ).toEqual([4500, 0, 4500, 1500, 4000, 100, 400]);
});
test("rejects closed intake, stale versions, wrong scope, repeat delivery and overpayment", () => {
  expect(() => apply(undefined, c, { ...batch, active: false })).toThrow();
  const o = apply(undefined, { ...c, payment }, batch);
  expect(balance(o).state).toBe("PARTIAL_PAID");
  for (const patch of [
    { base: 0 },
    { branch: "2" },
    { batch: "2" },
    { member: id() },
    { payment: { ...payment, id: id(), amount: 5000 } },
  ])
    expect(() =>
      apply(o, { ...c, action: "deliver", base: 1, ...patch }, batch),
    ).toThrow();
  expect(() =>
    apply(
      apply(o, { ...c, action: "deliver", base: 1 }, batch),
      { ...c, action: "deliver", base: 2 },
      batch,
    ),
  ).toThrow();
  expect(cents("١٢٫٣٤")).toBe(1234);
  expect(() => cents("1.234")).toThrow();
});
test("section 66 financial scenario: 200 received, 12000 obligations, 10000 collected, 2000 debt, 9000 cost, 500 expense, 500 profit", () => {
  const ops = Array.from({ length: 200 }, (_, i) => {
    const baseOp = apply(
      undefined,
      {
        ...c,
        key: id(),
        member: id(),
        operation: id(),
        photo: id(),
        payment:
          i < 100
            ? { id: id(), amount: 6000, date: at, method: "CASH", sender: "" }
            : i < 166
              ? {
                  id: id(),
                  amount: 6000,
                  date: at,
                  method: "BANK_TRANSFER",
                  sender: "محول",
                }
              : i === 166
                ? {
                    id: id(),
                    amount: 4000,
                    date: at,
                    method: "BANK_TRANSFER",
                    sender: "محول",
                  }
                : undefined,
      },
      batch,
    );
    return i < 120
      ? apply(
          baseOp,
          {
            ...c,
            key: id(),
            member: baseOp.member,
            operation: baseOp.id,
            base: 1,
            action: "deliver",
          },
          batch,
        )
      : baseOp;
  });
  // 100 * 6000 = 600,000 agorot (6,000 ILS cash)
  // 66 * 6000 + 4000 = 400,000 agorot (4,000 ILS bank transfer)
  // 200 * 6000 = 1,200,000 agorot (12,000 ILS obligations)
  // 200 * 4500 = 900,000 agorot (9,000 ILS filling cost)
  // 50,000 agorot (500 ILS expenses) -> 50,000 agorot (500 ILS net profit)
  expect(
    totals(ops, 4500, [
      {
        id: id(),
        batch: "1",
        branch: "",
        amount: 50000,
        date: at,
        name: "نقل",
        version: 1,
        canceled: false,
      },
    ]),
  ).toEqual([1000000, 600000, 400000, 200000, 900000, 50000, 50000]);
  // Negative net profit when expenses exceed margin
  expect(
    totals(ops, 4500, [
      {
        id: id(),
        batch: "1",
        branch: "",
        amount: 200000,
        date: at,
        name: "مصاريف إضافية",
        version: 1,
        canceled: false,
      },
    ])[6],
  ).toBe(-100000);
});
