import { randomUUID as uid, randomBytes, createHash } from "node:crypto";
import {
  apply,
  actions,
  command,
  expense,
  totals,
  matches,
  Rule,
  provisionalSchema,
} from "../src/operations";
const now = () => new Date().toISOString();
function fail(publicMessage, status = 400) {
  throw Object.assign(new Error(), { publicMessage, status });
}
export function upgrade(db) {
  db.expenses ??= [];
  db.conflicts ??= [];
  db.photos ??= {};
  db.keys ??= {};
  db.logs ??= [];
  db.transferOptions ??= [];
  db.provisionals ??= [];
  for (const r of db.people) {
    const o = db.ops[r.key];
    if (!o || o.id) continue;
    const b = db.batches.find((x) => x.id === r.batch);
    Object.assign(o, {
      id: r.key,
      member: r.key,
      batch: r.batch,
      version: 1,
      price: b.price,
      weight: b.weight,
      createdBy: "تجريبي",
      payments: [],
      info: {
        name: r.name,
        national: r.id,
        phone: r.phone,
        relation: "صاحب الجرة نفسه",
        arrival: b.date + "T08:00:00.000Z",
        notes: "سجل تجريبي قديم دون صورة",
      },
    });
  }
}
export function financial(db, batch, branch) {
  const b = db.batches.find((x) => x.id === batch);
  return totals(
    Object.values(db.ops).filter(
      (x) => x.batch === batch && (!branch || x.branch === branch),
    ),
    b?.cost || 0,
    db.expenses.filter(
      (x) => x.batch === batch && (!branch || x.branch === branch),
    ),
  );
}
function project(db, r, u) {
  const o = db.ops[r.key],
    other = o && u.branch && u.branch !== o.branch;
  return {
    person: {
      ...r,
      branch: other ? "" : o?.branch || "",
      availability: other
        ? "UNAVAILABLE_OTHER_BRANCH"
        : o
          ? "OWN_BRANCH_OPERATION"
          : "AVAILABLE",
      status: other ? undefined : o?.status || "PENDING_INTAKE",
    },
    op: other ? undefined : o,
  };
}
function audit(db, u, p, name, before, after) {
  db.audit.unshift({
    id: uid(),
    date: now(),
    actor: u.id,
    role: u.branch ? "BRANCH_WORKER" : "ADMIN",
    device: p.device,
    kind: p.action || "expense",
    name,
    entity: p.member || p.id,
    batch: p.batch,
    branch: p.branch,
    before,
    after,
  });
}
export function route(db, u, path, q, p, post, page) {
  const admin = !u.branch,
    scope = u.id + "/" + u.branch;
  if (path === "/sync/key" && !admin && post)
    return { secret: (db.keys[scope] ??= randomBytes(32).toString("base64")) };
  if (path === "/sync/pull" && !admin && !post) {
    const start = Number(q.cursor) || 0,
      changes = db.logs.slice(Math.max(0, start)),
      keys = new Set(changes.map((x) => x.member));
    const rows = db.people
      .filter(
        (r) =>
          start < 0 ||
          keys.has(r.key) ||
          changes.some((x) => !x.member && x.batch === r.batch),
      )
      .map((r) => project(db, r, u));
    return {
      cursor: db.logs.length,
      rows,
      resolved: db.conflicts
        .filter((x) => x.actor === u.id && x.branch === u.branch && x.resolved)
        .map((x) => x.key),
      batches: db.batches.map(
        ({ id, name, weight, price, active, version }) => ({
          id,
          name,
          weight,
          price: price / 100,
          status: active ? "مفتوح" : "مغلق",
          version,
        }),
      ),
      name: u.name,
      branch: db.branches.find((x) => x.id === u.branch).name,
      branches: [],
      options: [],
      transferOptions: db.transferOptions,
    };
  }
  if (path === "/photo" && !post) {
    const item = db.photos[q.id];
    if (
      !item ||
      (!admin &&
        !Object.values(db.ops).some(
          (o) => o.branch === u.branch && o.photo === q.id,
        ))
    )
      fail("الصورة غير متاحة", 403);
    return { image: item.image };
  }
  if (admin && !post && path === "/admin/ledger") {
    const branch = db.branches.find((x) => x.name === q.branch)?.id;
    if (q.branch && !branch) fail("النقطة غير متاحة");
    if (q.kind === "conflicts")
      return page(
        db.conflicts.filter((x) => !q.batch || x.batch === q.batch),
        q,
      );
    if (q.kind === "provisionals") return page(db.provisionals.filter(x => !q.batch || x.batch === q.batch), q);
    if (q.kind === "expenses")
      return page(
        db.expenses.filter(
          (x) => x.batch === q.batch && (!branch || x.branch === branch),
        ),
        q,
      );
    return page(
      db.people
        .filter(
          (r) =>
            r.batch === q.batch &&
            (!q.member || r.key === q.member) &&
            db.ops[r.key] &&
            (!branch || db.ops[r.key].branch === branch) &&
            matches(r, db.ops[r.key], q),
        )
        .map((r) => project(db, r, u)),
      q,
    );
  }
  if (!post || !p.key || !p.device) fail("غير مصرح", 403);
  const receipt = scope + "/" + p.key,
    hash = createHash("sha256").update(JSON.stringify(p)).digest("hex"),
    seen = db.requests[receipt];
  if (seen) {
    if (seen.hash !== hash) fail("مفتاح مستخدم لطلب مختلف", 409);
    return seen.result;
  }
  let result = { key: p.key, accepted: true };
  if (path === "/provisional") {
    const v = provisionalSchema.parse(p), batch = db.batches.find(x => x.id === v.batch);
    if (v.actor !== u.id || (!admin && v.branch !== u.branch) || !db.branches.some(x => x.id === v.branch && x.active) || !batch?.active) fail("العملية غير متاحة", 403);
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.image || "")) fail("صورة غير صالحة");
    const bytes = Buffer.from(p.image.split(",")[1], "base64");
    if (bytes.length > 153600 || bytes[0] !== 255 || bytes[1] !== 216) fail("صورة غير صالحة");
    if (db.provisionals.some(x => x.batch === v.batch && x.national === v.national && !x.reviewed)) fail("يوجد تسجيل مؤقت لهذه الهوية في الكشف", 409);
    db.photos[v.photo] = { image: p.image, branch: v.branch };
    db.provisionals.unshift({ ...v, reviewed: false });
    audit(db, u, v, "استلام مؤقت للمراجعة", null, v);
  } else if (admin && path === "/admin/provisional-review") {
    const item = db.provisionals.find(x => x.key === p.id);
    if (!item || item.reviewed || typeof p.note !== "string" || !p.note.trim()) fail("أدخل نتيجة المراجعة");
    const before = { ...item }; item.reviewed = true; item.reviewNote = p.note.trim(); item.reviewedBy = u.id; item.reviewedAt = now();
    audit(db, u, { ...p, batch: item.batch, branch: item.branch, action: "provisionalReview" }, "مراجعة استلام مؤقت", before, item);
  } else if (admin && path === "/admin/transfer-option") {
    const name = typeof p.name === "string" ? p.name.trim() : "";
    if (p.action === "add") {
      if (!name || name.length > 100 || db.transferOptions.some(x => x.name === name)) fail("أدخل اسمًا غير مكرر");
      const item = { id: uid(), name, active: true };
      db.transferOptions.push(item);
      audit(db, u, { ...p, action: "transferOption" }, "إضافة بنك أو محفظة", null, item);
    } else if (p.action === "toggle") {
      const item = db.transferOptions.find(x => x.id === p.id);
      if (!item) fail("الخيار غير موجود");
      const before = { ...item }; item.active = !item.active;
      audit(db, u, { ...p, action: "transferOption" }, item.active ? "تفعيل بنك أو محفظة" : "تعطيل بنك أو محفظة", before, item);
    } else fail("طلب غير صالح");
  } else if (path === "/sync/push") {
    const c = command.parse(p),
      r = db.people.find((x) => x.key === c.member && x.batch === c.batch),
      b = db.batches.find((x) => x.id === c.batch);
    if (
      !r ||
      !b ||
      c.actor !== u.id ||
      (!admin && c.branch !== u.branch) ||
      (admin && !db.branches.some((br) => br.id === c.branch && br.active))
    )
      fail("غير مصرح", 403);
    if (c.photo) {
      if (
        c.action !== "intake" ||
        db.photos[c.photo] ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.image || "")
      )
        fail("صورة غير صالحة");
      const bytes = Buffer.from(p.image.split(",")[1], "base64");
      if (bytes.length > 153600 || bytes[0] !== 255 || bytes[1] !== 216)
        fail("حجم الصورة أو نوعها غير صالح");
      db.photos[c.photo] = { image: p.image, branch: c.branch };
    }
    const old = db.ops[c.member];
    try {
      if (p.blocked) throw new Rule("عملية تابعة لتعارض سابق");
      if (c.info?.relation === "قريب آخر" && !c.info.relationOther?.trim())
        throw new Rule("اكتب صلة القرابة الأخرى");
      const next = apply(old, c, b);
      if (c.payment?.method === "BANK_TRANSFER" && c.payment.transferOptionId) {
        const option = db.transferOptions.find(x => x.id === c.payment.transferOptionId);
        if (!option || option.name !== c.payment.transferOptionName) throw new Rule("خيار التحويل غير معروف أو تغير اسمه");
      }
      if (
        c.info?.relation === "صاحب الجرة نفسه" &&
        (c.info.name !== r.name || c.info.national !== r.id)
      )
        throw new Rule("بيانات صاحب الجرة لا تطابق الكشف");
      db.ops[c.member] = next;
      db.logs.push({ member: c.member, batch: c.batch });
      audit(db, u, c, actions[c.action], old, next);
      result.version = next.version;
    } catch (e) {
      if (!(e instanceof Rule)) throw e;
      db.conflicts.unshift({
        ...c,
        name: r.name,
        reason: e.message,
        server: old,
        resolved: false,
      });
      audit(db, u, c, "تعارض يحتاج مراجعة", old, c);
      result = { key: p.key, accepted: false, reason: e.message };
    }
  } else if (admin && path === "/admin/resolve") {
    const x = db.conflicts.find((x) => x.key === p.id);
    if (!x || x.resolved || !p.note?.trim()) fail("أدخل نتيجة المراجعة");
    audit(
      db,
      u,
      { ...x, device: p.device, action: "resolve" },
      "اعتماد سجل الخادم وأرشفة التعارض",
      x,
      { note: p.note },
    );
    x.resolved = true;
    x.note = p.note;
  } else if (admin && path === "/admin/expense") {
    const v = expense.parse(p.data),
      old = db.expenses.find((x) => x.id === v.id);
    if (
      !db.batches.some((x) => x.id === v.batch) ||
      (v.branch && !db.branches.some((x) => x.id === v.branch))
    )
      fail("نطاق غير صالح");
    if (
      (old?.version || 0) !== v.version ||
      (old && (old.canceled || old.batch !== v.batch)) ||
      (!old && v.canceled)
    )
      fail("تغير المصروف، حدّث الصفحة", 409);
    v.version++;
    audit(
      db,
      u,
      { ...v, device: p.device },
      v.canceled ? "إلغاء مصروف" : old ? "تعديل مصروف" : "إضافة مصروف",
      old,
      v,
    );
    if (old) db.expenses[db.expenses.indexOf(old)] = v;
    else db.expenses.unshift(v);
  } else fail("غير مصرح", 403);
  db.requests[receipt] = { hash, result };
  return result;
}
