import { z } from "zod";
import { digits } from "./validation";
export const relations = [
  "صاحب الجرة نفسه",
  "أب",
  "أم",
  "ابن / ابنة",
  "أخ / أخت",
  "زوج / زوجة",
  "قريب آخر",
] as const;
export const methods = { CASH: "نقدي", BANK_TRANSFER: "تحويل بنكي" };
export const paidLabels = {
  UNPAID: "غير مدفوع",
  PARTIAL_PAID: "مدفوع جزئيًا",
  PAID_FULL: "مدفوع بالكامل",
};
export class Rule extends Error {}
export function cents(input: string) {
  const v = digits(input).replace("٫", ".");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(v))
    throw new Rule("أدخل مبلغًا صحيحًا حتى منزلتين عشريتين");
  const [a, b = ""] = v.split(".");
  return +a * 100 + Number(b.padEnd(2, "0"));
}
export const money = (v: number) =>
  (v / 100).toLocaleString("en", { minimumFractionDigits: 2 }) + " ₪";
const amount = z.number().int().positive().max(999999999999);
export const intake = z.object({
  name: z.string().trim().min(1),
  national: z.string().regex(/^\d{9}$/),
  relation: z.enum(relations),
  relationOther: z.string().trim().max(100).optional(),
  phone: z.string().regex(/^\+?[\d ()-]{7,22}$/),
  arrival: z.iso.datetime(),
  notes: z.string().max(2000),
});
const payment = z
  .object({
    id: z.uuid(),
    amount,
    method: z.enum(["CASH", "BANK_TRANSFER"]),
    sender: z.string().trim(),
    senderPhone: z.string().trim().optional(),
    transferOptionId: z.string().optional(),
    transferOptionName: z.string().optional(),
    date: z.iso.datetime(),
  })
  .refine((p) => p.method === "CASH" || !!p.sender);
export const command = z.object({
  key: z.uuid(),
  device: z.uuid(),
  actor: z.string(),
  batch: z.string(),
  branch: z.string(),
  member: z.string(),
  operation: z.uuid(),
  base: z.number().int().nonnegative(),
  at: z.iso.datetime(),
  action: z.enum(["intake", "correct", "deliver", "pay", "edit", "cancel"]),
  info: intake.optional(),
  payment: payment.optional(),
  target: z.uuid().optional(),
  price: amount.optional(),
  weight: z.number().positive().optional(),
  photo: z.uuid().optional(),
  config: z.number().optional(),
});
export const provisionalSchema = z.object({ kind: z.literal("provisional"), key: z.uuid(), device: z.uuid(), actor: z.string(), branch: z.string().min(1), batch: z.string().min(1), member: z.uuid(), name: z.string().trim().min(1).max(150), national: z.string().regex(/^\d{9}$/), phone: z.string().trim().min(7).max(22), notes: z.string().trim().min(1).max(2000), photo: z.uuid(), at: z.iso.datetime() });
export type Provisional = z.infer<typeof provisionalSchema>;
export type Command = z.infer<typeof command>;
export type Payment = z.infer<typeof payment> & {
  createdBy: string;
  updatedBy: string;
  updated: string;
  canceled?: string;
  canceledBy?: string;
};
export type Operation = {
  id: string;
  batch: string;
  branch: string;
  member: string;
  version: number;
  price: number;
  weight: number;
  photo?: string;
  info: z.infer<typeof intake>;
  createdBy: string;
  delivered?: string;
  deliveredBy?: string;
  status: "EMPTY_COLLECTED" | "FILLED_DELIVERED";
  payments: Payment[];
};
export const actions = {
  intake: "استلام الجرة الفارغة",
  correct: "تعديل بيانات الاستلام",
  deliver: "تسليم الجرة المعبأة",
  pay: "تسجيل دفعة",
  edit: "تعديل دفعة",
  cancel: "إلغاء دفعة",
};
export function balance(o: Operation) {
  const active = o.payments.filter((x) => !x.canceled),
    cash = active
      .filter((x) => x.method === "CASH")
      .reduce((a, x) => a + x.amount, 0),
    paid = active.reduce((a, x) => a + x.amount, 0),
    due = o.price - paid;
  return {
    cash,
    bank: paid - cash,
    paid,
    due,
    state: !paid
      ? ("UNPAID" as const)
      : due
        ? ("PARTIAL_PAID" as const)
        : ("PAID_FULL" as const),
  };
}
export function apply(
  old: Operation | undefined,
  raw: Command,
  config: { active: boolean; price: number; weight: number; version: number },
): Operation {
  const c = command.parse(raw);
  if (c.info?.relation === "قريب آخر" && !c.info.relationOther?.trim())
    throw new Rule("اكتب صلة القرابة الأخرى");
  if ((old?.version ?? 0) !== c.base)
    throw new Rule("تغير السجل أو سبق الاستلام. يلزم مراجعة العملية");
  let o: Operation;
  if (c.action === "intake") {
    if (old || !config.active) throw new Rule("الكشف مغلق أو سبق الاستلام");
    if (
      c.price !== config.price ||
      c.weight !== config.weight ||
      c.config !== config.version
    )
      throw new Rule("تغيرت إعدادات الكشف");
    if (!c.info || !c.photo) throw new Rule("بيانات الاستلام والصورة مطلوبة");
    o = {
      id: c.operation,
      member: c.member,
      batch: c.batch,
      branch: c.branch,
      version: 0,
      price: c.price,
      weight: c.weight,
      photo: c.photo,
      info: c.info,
      createdBy: c.actor,
      status: "EMPTY_COLLECTED",
      payments: [],
    };
  } else {
    if (
      !old ||
      old.id !== c.operation ||
      old.member !== c.member ||
      old.branch !== c.branch ||
      old.batch !== c.batch
    )
      throw new Rule("العملية غير متاحة لهذه النقطة");
    o = structuredClone(old);
    if (c.action === "correct") {
      if (!c.info) throw new Rule("تحقق من بيانات الاستلام");
      o.info = c.info;
    }
    if (c.action === "deliver") {
      if (o.status !== "EMPTY_COLLECTED") throw new Rule("تم التسليم سابقًا");
      o.status = "FILLED_DELIVERED";
      o.delivered = c.at;
      o.deliveredBy = c.actor;
    }
  }
  const p = c.payment,
    existing = o.payments.find(
      (x) => x.id === (c.action === "cancel" ? c.target : p?.id),
    );
  if (c.action === "cancel" || c.action === "edit") {
    if (!existing || existing.canceled) throw new Rule("الدفعة غير متاحة");
    if (c.action === "cancel") {
      existing.canceled = c.at;
      existing.canceledBy = c.actor;
    } else if (p) Object.assign(existing, p);
    else throw new Rule("بيانات الدفعة مطلوبة");
    existing.updated = c.at;
    existing.updatedBy = c.actor;
  } else if (p) {
    if (existing || c.action === "correct")
      throw new Rule("دفعة مكررة أو غير صالحة");
    o.payments.push({
      ...p,
      createdBy: c.actor,
      updatedBy: c.actor,
      updated: c.at,
    });
  } else if (c.action === "pay") throw new Rule("أدخل الدفعة");
  if (balance(o).due < 0) throw new Rule("المبلغ يتجاوز الرصيد المتبقي");
  o.version++;
  return o;
}
export type Expense = {
  id: string;
  batch: string;
  branch: string;
  name: string;
  amount: number;
  date: string;
  version: number;
  canceled: boolean;
};
export function totals(ops: Operation[], cost: number, expenses: Expense[]) {
  let cash = 0,
    bank = 0,
    due = 0;
  for (const o of ops) {
    const b = balance(o);
    cash += b.cash;
    bank += b.bank;
    due += b.due;
  }
  const spent = expenses.reduce((n, e) => n + (e.canceled ? 0 : e.amount), 0),
    fill = ops.length * cost;
  return [
    cash + bank,
    cash,
    bank,
    due,
    fill,
    spent,
    cash + bank - fill - spent,
  ];
}
export type Filters = {
  batch: string;
  branch: string;
  q: string;
  status: string;
  state: string;
  method: string;
  from: string;
  to: string;
  page: number;
  size: number;
};
export function matches(
  r: { name: string; id: string; phone: string; code: string },
  o: Operation,
  f: Filters,
) {
  const active = o.payments.filter((p) => !p.canceled),
    dates = active
      .filter((p) => !f.method || p.method === f.method)
      .map((p) => p.date);
  if (!f.method) dates.push(o.info.arrival);
  return (
    (!f.status || o.status === f.status) &&
    (!f.state || balance(o).state === f.state) &&
    dates.some(
      (d) =>
        (!f.from || d.slice(0, 10) >= f.from) &&
        (!f.to || d.slice(0, 10) <= f.to),
    ) &&
    [
      r.name,
      r.id,
      r.phone,
      r.code,
      o.info.phone,
      ...o.payments.map((p) => p.sender),
    ].some((s) => s.toLowerCase().includes(digits(f.q || "").toLowerCase()))
  );
}
export const expense = z.object({
  id: z.uuid(),
  batch: z.string(),
  branch: z.string(),
  name: z.string().trim().min(1),
  amount,
  date: z.iso.date(),
  version: z.number().int().nonnegative(),
  canceled: z.boolean(),
});

export const operationSchema = z.object({
  id: z.string(),
  member: z.string(),
  batch: z.string(),
  branch: z.string(),
  version: z.number().int().positive(),
  price: amount,
  weight: z.number().positive(),
  photo: z.uuid().optional(),
  info: intake,
  createdBy: z.string(),
  delivered: z.iso.datetime().optional(),
  deliveredBy: z.string().optional(),
  status: z.enum(["EMPTY_COLLECTED", "FILLED_DELIVERED"]),
  payments: z.array(
    z.object({
      ...payment.shape,
      createdBy: z.string(),
      updatedBy: z.string(),
      updated: z.iso.datetime(),
      canceled: z.iso.datetime().optional(),
      canceledBy: z.string().optional(),
    }),
  ),
});
