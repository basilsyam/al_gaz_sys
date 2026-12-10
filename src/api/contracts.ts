import { z } from "zod";
export const mock = (import.meta.env.VITE_API_MODE ?? "mock") === "mock";
export { digits } from "../validation";
export const states = [
  "PENDING_INTAKE",
  "EMPTY_COLLECTED",
  "FILLED_DELIVERED",
] as const;
export const labels = [
  "بانتظار الاستلام",
  "تم استلام الجرة الفارغة",
  "تم تسليم الجرة المعبأة",
];
export const person = z.object({
  name: z.string(),
  id: z.string(),
  phone: z.string(),
  code: z.string(),
  status: z.enum(states).optional(),
  availability: z.enum([
    "AVAILABLE",
    "OWN_BRANCH_OPERATION",
    "UNAVAILABLE_OTHER_BRANCH",
  ]),
  key: z.string(),
  batch: z.string(),
  branch: z.string(),
});
export type Person = z.infer<typeof person>;
export const catalog = z.object({
  transferOptions: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean() })).default([]),
  batches: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      weight: z.number(),
      price: z.number(),
      status: z.string(),
    }),
  ),
  options: z.array(
    z.object({ id: z.string(), name: z.string(), active: z.boolean() }),
  ),
  branches: z.array(z.string()),
  name: z.string(),
  branch: z.string(),
});
export type Catalog = z.infer<typeof catalog>;
export type Filter = {
  role: string;
  batch: string;
  branch: string;
  q: string;
  status: string;
  page: number;
  desc: boolean;
  size?: number;
  operations?: string;
};
export const page = z.object({ rows: person.array(), total: z.number() });
export const stats = z.object({
  counts: z.tuple([z.number(), z.number(), z.number()]),
  money: z.array(z.number().nullable()),
  recent: person.array(),
});
export interface Service {
  catalog: (role: string) => Promise<Catalog>;
  list: (f: Filter) => Promise<z.infer<typeof page>>;
  stats: (batch: string, branch: string) => Promise<z.infer<typeof stats>>;
}
