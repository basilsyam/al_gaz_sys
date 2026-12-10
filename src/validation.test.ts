import { test, expect } from "vitest";
import { validate, batchSchema } from "./validation";
const row = {
  name: " أمل ",
  line: 3,
  id: "٠٠١٢٣٤٥٦٧",
  code: "A 1",
  phone: "+970590000001",
};
test("preserves spelling, zeros and prefixes", () =>
  expect(validate([row])[0]).toMatchObject({
    id: "001234567",
    name: "أمل",
    phone: row.phone,
    errors: "",
  }));
test("marks every duplicate and rejects incomplete or scientific IDs", () => {
  expect(
    validate([row, { ...row, id: "001234567" }]).every((r) => r.duplicate),
  ).toBe(true);
  expect(validate([{ ...row, id: "1e8", name: "" }])[0].errors).toBeTruthy();
});
test("minor units without extra precision", () => {
  const b = {
    name: "كشف",
    ref: "",
    date: "2026-01-01",
    weight: "٦",
    cost: "0",
    price: "٦٠٫٥٠",
  };
  expect(batchSchema.parse(b).price).toBe(6050);
  expect(batchSchema.safeParse({ ...b, price: "1.001" }).success).toBe(false);
});
