import { operationSchema } from "../operations";
import { person as personSchema } from "../api/contracts";
import type { Row } from "../db/dexie";
import { request, message } from "../api/http";
import { apply, Rule, provisionalSchema, type Command, type Provisional } from "../operations";
import {
  current,
  scope,
  guard,
  read,
  seal,
  meta,
  entry,
  photo,
  packPhoto,
  notify,
  pullSchema,
  type Scope,
  type Entry,
} from "../db/dexie";
export const sync = { busy: false, error: "", notice: "" };
export async function saveProvisional(raw: Provisional, image: Blob) {
  const s = scope(), p = provisionalSchema.parse(raw);
  if (p.actor !== s.user.id || p.branch !== s.user.branchId || !image.size || image.size > 153600) throw new Rule("تحقق من البيانات والصورة");
  await locked(s, async () => {
    const batch = (await meta(s))?.catalog.batches.find(x => x.id === p.batch);
    if (!batch || batch.status !== "مفتوح") throw new Rule("الكشف مغلق أو غير متاح");
    const payload = await seal(s, p), pic = await packPhoto(s, p.photo, image);
    guard(s);
    await s.db.transaction("rw", [s.db.queue, s.db.photos], async () => {
      await s.db.photos.put(pic);
      await s.db.queue.add({key:p.key,member:p.member,batch:p.batch,photo:p.photo,payload,state:"PENDING",attempts:0,next:0});
    });
    sync.notice = "حُفظ التسجيل على الجهاز بانتظار الإرسال للمراجعة"; notify();
  });
  void run(true);
}
export const asData = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const f = new FileReader();
    f.onload = () => ok(String(f.result));
    f.onerror = no;
    f.readAsDataURL(b);
  });
const locked = <T>(s: Scope, fn: () => Promise<T>) =>
  navigator.locks.request(s.db.name, async () => {
    guard(s);
    return fn();
  });
export async function save(c: Command, image?: Blob) {
  const s = scope();
  if (c.action === "intake" && navigator.onLine) {
    const check = await request<{ available: boolean; version: number }>(
      "/availability",
      { batch: c.batch, member: c.member },
      undefined,
      AbortSignal.timeout(3500),
    ).catch(() => undefined);
    if (check && (!check.available || check.version !== c.config)) {
      void run(true);
      throw new Rule("تغير الكشف أو لم يعد الاستلام متاحًا. راجع السجل المحدث.");
    }
  }
  await locked(s, async () => {
    const db = s.db,
      { person, op } = await entry(s, c.member),
      b = (await meta(s))?.catalog.batches.find((x) => x.id === c.batch);
    if (
      !b ||
      person.batch !== b.id ||
      c.branch !== s.user.branchId ||
      c.actor !== s.user.id ||
      person.availability === "UNAVAILABLE_OTHER_BRANCH"
    )
      throw new Rule("العملية غير متاحة");
    if (
      (
        await db.queue
          .where("[batch+member]")
          .equals([b.id, c.member])
          .toArray()
      ).some((j) => j.state === "CONFLICT")
    )
      throw new Rule("تحتاج هذه العملية إلى مراجعة الإدارة");
    const next = apply(op, c, {
      ...b,
      price: Math.round(b.price * 100),
      active: b.status === "مفتوح",
    });
    if (c.action === "intake" && (!image || image.size > 153600 || !c.photo))
      throw new Rule("أرفق صورة صالحة");
    const pic =
      image && c.photo ? await packPhoto(s, c.photo, image) : undefined;
    const id = c.member,
      batch = c.batch,
      p = await seal(s, {
        ...person,
        status: next.status,
        branch: c.branch,
        availability: "OWN_BRANCH_OPERATION",
      }),
      o = await seal(s, next),
      payload = await seal(s, c);
    guard(s);
    try {
      await db.transaction(
        "rw",
        [db.people, db.operations, db.photos, db.queue],
        async () => {
          await db.people.put({ id, batch, ...p });
          await db.operations.put({ id, batch, ...o });
          if (pic) await db.photos.put(pic);
          await db.queue.add({
            key: c.key,
            member: id,
            batch,
            photo: c.photo,
            payload,
            state: "PENDING",
            attempts: 0,
            next: 0,
          });
        },
      );
    } catch (e) {
      if ((e as { name?: string })?.name === "QuotaExceededError")
        throw new Rule("مساحة التخزين على الجهاز غير كافية لحفظ العملية.");
      throw e;
    }
    sync.notice = "حُفظت العملية على الجهاز بانتظار تأكيد الخادم";
    notify();
  });
  if ("serviceWorker" in navigator)
    void navigator.serviceWorker
      .getRegistration()
      .then((r) =>
        (
          r as
            | (ServiceWorkerRegistration & {
                sync?: { register: (tag: string) => Promise<void> };
              })
            | undefined
        )?.sync?.register("gas-sync"),
      )
      .catch(() => {});
  void run(true);
}
async function pull(s: Scope, full = false): Promise<void> {
  const db = s.db,
    old = await meta(s),
    cursor = full ? -1 : (old?.cursor ?? -1);
  const response = await request<{ rows: Entry[] }>("/sync/pull", { cursor }),
    { cursor: next, resolved, ...catalog } = pullSchema.parse(response);
  const jobs = await db.queue.toArray(),
    done = jobs.filter((j) => resolved.includes(j.key)),
    pending = new Set(
      jobs.filter((j) => !resolved.includes(j.key)).map((j) => j.member),
    );
  if (done.length && !full) return pull(s, true);
  const people: Row[] = [],
    ops: Row[] = [],
    photos: Awaited<ReturnType<typeof packPhoto>>[] = [],
    remove: string[] = [];
  for (const row of response.rows) {
    const person = personSchema.parse(row.person),
      op = row.op ? operationSchema.parse(row.op) : undefined;
    if (person.availability === "UNAVAILABLE_OTHER_BRANCH") {
      person.branch = "";
      delete person.status;
      if (op) throw Error();
    }
    guard(s);
    const { key: id, batch } = person;
    if (pending.has(id)) continue;
    people.push({ id, batch, ...(await seal(s, person)) });
    if (op) {
      if (
        op.branch !== s.user.branchId ||
        op.batch !== batch ||
        op.member !== id
      )
        throw Error();
      ops.push({ id, batch, ...(await seal(s, op)) });
      if (op.photo && !(await db.photos.get(op.photo))) {
        const { image } = await request<{ image: string }>("/photo", {
          id: op.photo,
        });
        photos.push(
          await packPhoto(s, op.photo, await (await fetch(image)).blob()),
        );
      }
    } else remove.push(id);
  }
  const snapshot = await seal(s, {
    catalog,
    cursor: next,
    last: new Date().toISOString(),
  });
  const deferred = await seal(s, {
    catalog,
    cursor,
    last: new Date().toISOString(),
  });
  guard(s);
  await locked(s, () =>
    db.transaction("rw", db.tables, async () => {
      const exclude = new Set(
        (await db.queue.toArray())
          .filter((j) => !resolved.includes(j.key))
          .map((j) => j.member),
      );
      await db.people.bulkPut(people.filter((x) => !exclude.has(x.id)));
      await db.operations.bulkPut(ops.filter((x) => !exclude.has(x.id)));
      await db.operations.bulkDelete(remove.filter((id) => !exclude.has(id)));
      await db.photos.bulkPut(photos);
      for (const j of done) {
        await db.archive.put(j);
        await db.queue.delete(j.seq!);
      }
      await db.meta.put(
        response.rows.some((r) => exclude.has(r.person.key))
          ? deferred
          : snapshot,
        "snapshot",
      );
    }),
  );
}
async function push(s: Scope, manual: boolean) {
  const blocked = new Set<string>(),
    conflicts = new Set<string>();
  for (const j of await s.db.queue.orderBy("seq").toArray()) {
    guard(s);
    if (j.state === "CONFLICT") {
      conflicts.add(j.member);
      continue;
    }
    if (blocked.has(j.member) || (!manual && j.next > Date.now())) {
      blocked.add(j.member);
      continue;
    }
    try {
      const c = await read<Command | Provisional>(s, j.payload),
        image = j.photo ? await asData((await photo(s, j.photo))!) : undefined;
      guard(s);
      const blockedByConflict = j.blocked ?? conflicts.has(j.member);
      await s.db.queue.update(j.seq!, { blocked: blockedByConflict });
      guard(s);
      const ack = await request<{
        key: string;
        accepted: boolean;
        reason?: string;
      }>("kind" in c ? "/provisional" : "/sync/push", {}, { ...c, image, blocked: blockedByConflict });
      guard(s);
      if (ack.key !== j.key || typeof ack.accepted !== "boolean") throw Error();
      if (ack.accepted) {
        await s.db.queue.delete(j.seq!);
        sync.notice = "أكد الخادم حفظ العملية";
      } else {
        conflicts.add(j.member);
        await s.db.queue.update(j.seq!, {
          state: "CONFLICT",
          reason: ack.reason,
        });
        sync.notice = "توجد عملية تحتاج مراجعة الإدارة";
      }
    } catch (e) {
      guard(s);
      blocked.add(j.member);
      const denied =
        (e as { response?: { status?: number } })?.response?.status === 403;
      if (denied) conflicts.add(j.member);
      await s.db.queue.update(j.seq!, {
        state: denied ? "CONFLICT" : "FAILED",
        blocked: denied ? true : j.blocked,
        attempts: j.attempts + 1,
        next: denied
          ? Number.MAX_SAFE_INTEGER
          : Date.now() + Math.min(300000, 2000 * 2 ** j.attempts),
        reason: message(e),
      });
    }
  }
}
let again = false;
export async function run(manual = false) {
  const s = current();
  if (!s || !navigator.onLine) return;
  if (sync.busy) {
    again ||= manual;
    return;
  }
  sync.busy = true;
  sync.error = "";
  window.dispatchEvent(new Event("sync-state"));
  try {
    await navigator.locks.request(
      s.db.name + "-runner",
      { ifAvailable: true },
      async (lock) => {
        if (!lock) return;
        await push(s, manual);
        await pull(s);
      },
    );
  } catch {
    sync.error = "تعذرت المزامنة. ستُعاد المحاولة تلقائيًا.";
  } finally {
    sync.busy = false;
    notify();
    if (again) {
      again = false;
      void run(true);
    }
  }
}
export async function pending() {
  return current()?.db.queue.count() ?? 0;
}
export async function info() {
  const s = scope();
  return { jobs: await s.db.queue.toArray(), last: (await meta(s))?.last };
}
