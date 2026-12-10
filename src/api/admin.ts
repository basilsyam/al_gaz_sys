import { device } from "../db/dexie";
import { request } from "./http";
import type { Member } from "../validation";
export type Kind = "employees" | "branches" | "batches" | "audit";
export type RecordRow = {
  batch: string;
  debt: number;
  conflicts: number;
  device?: string;
  id: string;
  name: string;
  version: number;
  active: boolean;
  date: string;
  phone: string;
  address: string;
  username: string;
  branch: string;
  ref: string;
  weight: number;
  cost: number;
  price: number;
  counts: number[];
  all: number[];
  staff: string[];
  imported?: boolean;
  actor: string;
  entity: string;
  kind: string;
  before?: object;
  after?: object;
};
export type Change = {
  kind: Kind;
  id?: string;
  version?: number;
  action: "save" | "toggle" | "reset";
  data?: object;
  rows?: Member[];
  key: string;
};
export const records = (params: object, signal?: AbortSignal) =>
  request<{ rows: RecordRow[]; total: number; totals: number[] }>(
    "/admin/list",
    params,
    undefined,
    signal,
  );
export const change = (data: Change) =>
  request<{ id: string }>("/admin/change", {}, { ...data, device });
