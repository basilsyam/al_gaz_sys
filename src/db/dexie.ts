import Dexie, { type Table } from "dexie";
import { z } from "zod";
import { catalog, type Catalog, type Person } from "../api/contracts";
import { profile, request, type User } from "../api/http";
import type { Command, Operation } from "../operations";
export type Entry = { person: Person; op?: Operation };
export type Batch = Catalog["batches"][number] & { version: number };
export type Directory = Omit<Catalog, "batches"> & { batches: Batch[] };
type Box = { iv: Uint8Array<ArrayBuffer>; body: ArrayBuffer };
export type Row = Box & { id: string; batch: string };
export type Job = {
  seq?: number;
  key: string;
  member: string;
  batch: string;
  photo?: string;
  payload: Box;
  state: "PENDING" | "FAILED" | "CONFLICT";
  blocked?: boolean;
  attempts: number;
  next: number;
  reason?: string;
};
class Store extends Dexie {
  people!: Table<Row, string>;
  operations!: Table<Row, string>;
  photos!: Table<
    { id: string; blob: Blob; iv: Uint8Array<ArrayBuffer> },
    string
  >;
  queue!: Table<Job, number>;
  archive!: Table<Job, string>;
  meta!: Table<Box, string>;
  constructor(scope: string) {
    super("gas-field-v1-" + scope);
    this.version(1).stores({
      people: "id,batch,[batch+id]",
      operations: "id,batch,[batch+id]",
      photos: "id",
      queue: "++seq,&key,[batch+member],state",
      archive: "key",
      meta: "",
    });
  }
}
export const device = localStorage.getItem("gas-device") || crypto.randomUUID();
localStorage.setItem("gas-device", device);
const keys = new Dexie("gas-device-access");
keys.version(1).stores({ keys: "" });
const keyStore = keys.table<CryptoKey, string>("keys");
const lease = "gas-field-lease",
  hours = Number(import.meta.env.VITE_OFFLINE_HOURS ?? 8);
type Worker = Extract<User, { role: "BRANCH_WORKER" }>;
export type Scope = {
  user: Worker;
  db: Store;
  key: CryptoKey;
  expires: number;
};
let active: Scope | undefined;
export const current = () => active;
export function guard(s: Scope) {
  if (
    active !== s ||
    Date.now() >= s.expires ||
    localStorage.getItem("gas-out")
  )
    throw Error("locked");
}
export function scope() {
  if (!active) throw Error("locked");
  guard(active);
  return active;
}
export function forget() {
  active?.db.close();
  active = undefined;
  void keyStore.delete("active").catch(() => {});
  localStorage.removeItem(lease);
  notify();
}
export function notify() {
  window.dispatchEvent(new Event("field-change"));
}
async function unlock(
  user: Worker,
  secret: string | CryptoKey,
  expires: number,
) {
  const key =
    typeof secret !== "string"
      ? secret
      : await crypto.subtle.importKey(
          "raw",
          Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)),
          "AES-GCM",
          false,
          ["encrypt", "decrypt"],
        );
  const db = new Store(
    encodeURIComponent(
      JSON.stringify([
        import.meta.env.VITE_API_BASE_URL || "/api/v1",
        user.id,
        user.branchId,
      ]),
    ),
  );
  active = { user, key, db, expires };
  return active;
}
export async function prepare(u: User) {
  if (u.role !== "BRANCH_WORKER") {
    forget();
    return;
  }
  const { secret } = await request<{ secret: string }>("/sync/key", {}, {}),
    expires =
      Date.now() + Math.max(0.05, Number.isFinite(hours) ? hours : 8) * 3600000;
  const s = await unlock(u, secret, expires);
  await keyStore.put(s.key, "active");
  localStorage.setItem(lease, JSON.stringify({ user: u, expires }));
  void navigator.storage?.persist?.().catch(() => false);
  notify();
}
export async function restore() {
  try {
    const v = JSON.parse(localStorage.getItem(lease) || "null"),
      u = profile.parse(v.user);
    if (
      u.role !== "BRANCH_WORKER" ||
      v.expires <= Date.now() ||
      localStorage.getItem("gas-out")
    )
      return null;
    if (!active) {
      const key = await keyStore.get("active");
      if (!key) return null;
      await unlock(u, key, v.expires);
    }
    if (active?.user.id !== u.id || active.user.branchId !== u.branchId)
      return null;
    guard(scope());
    return u;
  } catch {
    return null;
  }
}
export async function seal(s: Scope, value: unknown): Promise<Box> {
  const iv = crypto.getRandomValues(new Uint8Array(12)),
    body = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      s.key,
      new TextEncoder().encode(JSON.stringify(value)),
    );
  return { iv, body };
}
export async function read<T>(s: Scope, b: Box): Promise<T> {
  guard(s);
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b.iv },
    s.key,
    b.body,
  );
  guard(s);
  return JSON.parse(new TextDecoder().decode(raw));
}
export async function packPhoto(s: Scope, id: string, blob: Blob) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return {
    id,
    iv,
    blob: new Blob([
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        s.key,
        await blob.arrayBuffer(),
      ),
    ]),
  };
}
export async function photo(s: Scope, id: string) {
  const v = await s.db.photos.get(id);
  if (!v) return;
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: v.iv },
    s.key,
    await v.blob.arrayBuffer(),
  );
  guard(s);
  return new Blob([data], { type: "image/jpeg" });
}
export type Meta = { catalog: Directory; cursor: number; last: string };
export async function meta(s: Scope) {
  const v = await s.db.meta.get("snapshot");
  return v ? read<Meta>(s, v) : undefined;
}
export async function localCatalog() {
  const v = await meta(scope());
  if (!v) throw Error("download");
  return catalog.parse(v.catalog);
}
export async function entry(s: Scope, id: string): Promise<Entry> {
  const [p, o] = await Promise.all([
    s.db.people.get(id),
    s.db.operations.get(id),
  ]);
  if (!p) throw Error();
  return {
    person: await read<Person>(s, p),
    op: o ? await read<Operation>(s, o) : undefined,
  };
}
let cache: { s: Scope; batch: string; rows: Promise<Entry[]> } | undefined;
window.addEventListener("field-change", () => {
  cache = undefined;
});
export function directory(batch: string) {
  const s = scope();
  if (cache?.s === s && cache.batch === batch) return cache.rows;
  const rows = Promise.all([
    s.db.people.where("batch").equals(batch).toArray(),
    s.db.operations.where("batch").equals(batch).toArray(),
  ]).then(async ([people, ops]) => {
    const map = new Map(ops.map((o) => [o.id, o]));
    return Promise.all(
      people.map(async (p) => ({
        person: await read<Person>(s, p),
        op: map.has(p.id)
          ? await read<Operation>(s, map.get(p.id)!)
          : undefined,
      })),
    );
  });
  cache = { s, batch, rows };
  return rows;
}
export const pullSchema = catalog.extend({
  batches: z.array(
    catalog.shape.batches.element.extend({ version: z.number() }),
  ),
  cursor: z.number(),
  resolved: z.string().array(),
});
export type Payload = Command & { image?: string };

export function renew() {
  if (!active) return;
  const v = JSON.parse(localStorage.getItem(lease) || "null");
  if (
    v?.user.id !== active.user.id ||
    v?.user.branchId !== active.user.branchId
  )
    return;
  v.expires = active.expires =
    Date.now() + Math.max(0.05, Number.isFinite(hours) ? hours : 8) * 3600000;
  localStorage.setItem(lease, JSON.stringify(v));
}
