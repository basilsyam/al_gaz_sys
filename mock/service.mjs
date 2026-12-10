import { route, upgrade, financial } from "./operations.mjs";
import { DatabaseSync } from "node:sqlite";
import {
  randomUUID as uid,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  batchSchema,
  branchSchema,
  employeeSchema,
  member,
  validate,
} from "../src/validation";
const now = () => new Date().toISOString();
function fail(message = "الطلب غير صالح", status = 400) {
  throw Object.assign(new Error(message), { publicMessage: message, status });
}
function hash(pass, salt = uid()) {
  return salt + ":" + scryptSync(pass, salt, 32).toString("hex");
}
const clean = (r) =>
  Object.fromEntries(Object.entries(r).filter(([k]) => k !== "secret"));
function seed() {
  const branches = ["غزة المركزية", "دير البلح", "خان يونس"].map((name, i) => ({
    id: String(i + 1),
    name,
    address: name,
    phone: "",
    active: i !== 2,
    version: 1,
  }));
  const employees = ["أحمد عوض", "محمد سالم", "سارة علي", "عمر حسن"].map(
    (name, i) => ({
      id: String(i),
      name,
      username: i ? "worker" + i : "admin",
      branch: i ? String(i) : "",
      active: i !== 3,
      phone: "",
      secret: hash(i ? "Worker123!" : "Admin123!"),
      date: now(),
      version: 1,
    }),
  );
  const batches = [1, 2, 3].map((i) => ({
    id: String(i),
    name: "كشف رقم " + (40 + i),
    ref: String(40 + i),
    date: "2026-0" + i + "-01",
    weight: [6, 8, 6][i - 1],
    price: [6000, 8000, 6500][i - 1],
    cost: 4000,
    active: i !== 3,
    version: 1,
  }));
  const people = [],
    ops = {};
  for (const b of batches)
    for (let i = 0; i < 400; i++) {
      const key = uid();
      people.push({
        key,
        batch: b.id,
        name:
          ["أحمد محمود", "سارة محمد", "يوسف خالد", "مريم علي", "عمر حسن"][
            i % 5
          ] +
          " " +
          ["النجار", "المصري", "عوض", "سليم"][i % 4],
        id: String(i).padStart(9, "0"),
        phone: String(i).padStart(10, "0"),
        code: b.id + " " + (i + 1),
      });
      if (i % 4)
        ops[key] = {
          branch: String(1 + (i % 2)),
          status: i % 3 ? "FILLED_DELIVERED" : "EMPTY_COLLECTED",
        };
    }
  return { branches, employees, batches, people, ops, audit: [], requests: {} };
}
const status = (x) => (x.active ? "مفتوح" : "مغلق");
function summary(db, batch, branch = "") {
  const counts = [0, 0, 0],
    recent = [];
  for (const r of db.people) {
    const op = db.ops[r.key];
    if ((batch && r.batch !== batch) || (branch && op?.branch !== branch))
      continue;
    counts[!op ? 0 : op.status === "EMPTY_COLLECTED" ? 1 : 2]++;
    if (op)
      recent.push({
        time: op.delivered || op.info.arrival,
        availability: "OWN_BRANCH_OPERATION",
        ...r,
        status: op.status,
        branch: db.branches.find((x) => x.id === op.branch).name,
      });
  }
  return {
    counts,
    recent: recent.sort((a, b) => b.time.localeCompare(a.time)).slice(0, 5),
    money: financial(db, batch, branch).map((n) => n / 100),
  };
}
function page(rows, q) {
  const size = [20, 25, 50, 100].includes(+q.size) ? +q.size : 25,
    start = Math.max(0, Number(q.page) || 0) * size;
  return { total: rows.length, rows: rows.slice(start, start + size) };
}
function manage(db, user, p) {
  const { kind, action, id, data = {}, key } = p;
  if (!["branches", "employees", "batches"].includes(kind)) fail();
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(p))
    .digest("hex");
  if (!key || !z.uuid().safeParse(key).success) fail();
  if (db.requests[key]) {
    if (db.requests[key].fingerprint !== fingerprint)
      fail("تغير الطلب، أعد فتح النموذج");
    return db.requests[key].result;
  }
  const rows = db[kind],
    old = rows.find((x) => x.id === id);
  if (id && (!old || old.version !== p.version))
    fail("تغير السجل، أعد تحميل الصفحة", 409);
  if (old && kind === "employees" && !old.branch) fail();
  const before = old ? clean(old) : null;
  let item = old || { id: uid(), version: 0, date: now() },
    event = old ? "تعديل" : "إضافة";
  if (action === "reset" && kind === "employees" && old) {
    if (!data.password || typeof data.password !== "string") fail();
    item.secret = hash(data.password);
    event = "إعادة تعيين كلمة المرور";
  } else if (action === "toggle" && old) {
    item.active = !item.active;
    event =
      kind === "batches"
        ? item.active
          ? "إعادة فتح"
          : "إغلاق"
        : item.active
          ? "تفعيل"
          : "تعطيل";
  } else if (action === "save") {
    if (kind === "batches") {
      const values = batchSchema.parse(data);
      if (!old) {
        const checked = validate(member.array().min(1).parse(p.rows));
        if (checked.some((r) => r.errors)) fail("صحح صفوف الكشف أولًا");
        const signature = createHash("sha256")
          .update(
            JSON.stringify([
              values.date,
              checked.map((r) => [r.id, r.code]).sort(),
            ]),
          )
          .digest("hex");
        if (rows.some((x) => x.signature === signature))
          fail("سبق استيراد هذا الكشف في التاريخ نفسه");
        Object.assign(item, { active: true, imported: true, signature });
        for (const { name, id, code, phone } of checked)
          db.people.push({ key: uid(), batch: item.id, name, id, code, phone });
        event = "إنشاء كشف واستيراد Excel";
      }
      Object.assign(item, values);
    } else if (kind === "branches") {
      const v = branchSchema.parse(data);
      if (rows.some((x) => x !== old && x.name === v.name))
        fail("اسم النقطة مستخدم");
      Object.assign(item, v);
    } else {
      const v = employeeSchema.parse(data);
      if (
        rows.some(
          (x) =>
            x !== old && x.username.toLowerCase() === v.username.toLowerCase(),
        )
      )
        fail("اسم المستخدم مستخدم بالفعل");
      if (
        !db.branches.some(
          (x) => x.id === v.branch && (x.active || old?.branch === v.branch),
        )
      )
        fail("اختر نقطة نشطة");
      if (!old) {
        if (!data.password || typeof data.password !== "string") fail();
        item.secret = hash(data.password);
      }
      if (old && old.branch !== v.branch) event = "نقل موظف";
      Object.assign(item, v);
    }
  } else fail();
  if (!old) {
    item.createdAt = now();
    item.createdBy = user.id;
  }
  item.version++;
  item.updatedAt = now();
  if (!old) rows.unshift(item);
  db.audit.unshift({
    id: uid(),
    name: event,
    kind,
    entity: item.id,
    actor: user.id,
    device: p.device || "محلي",
    role: "ADMIN",
    date: now(),
    batch: kind === "batches" ? item.id : "",
    branch: kind === "branches" ? item.id : item.branch || "",
    before,
    after: clean(item),
  });
  const result = { id: item.id };
  db.requests[key] = { fingerprint, result };
  return result;
}
export default function fixture() {
  function setup(server) {
    const sql = new DatabaseSync(
      process.env.GAS_TEST_MEMORY === "1"
        ? ":memory:"
        : join(tmpdir(), "gas-part2-mock.sqlite"),
    );
    sql.exec(
      "PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS fixture(data TEXT)",
    );
    if (!sql.prepare("SELECT 1 FROM fixture").get())
      sql.prepare("INSERT INTO fixture VALUES (?)").run(JSON.stringify(seed()));
    const sessions = new Map();
    server.middlewares.use("/api/v1", async (req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      const send = (x) => res.end(JSON.stringify(x));
      let transaction = false;
      try {
        if (
          !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
            req.socket.remoteAddress,
          ) ||
          (req.headers.origin &&
            new URL(req.headers.origin).host !== req.headers.host)
        )
          fail("غير مصرح", 403);
        if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host))
          fail("غير مصرح", 403);
        const url = new URL(req.url, "http://localhost"),
          path = url.pathname,
          q = Object.fromEntries(url.searchParams),
          post = req.method === "POST";
        if (
          post &&
          !req.headers["content-type"]?.startsWith("application/json")
        )
          fail();
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 32000000) fail("الملف كبير جدًا");
        }
        const p = JSON.parse(body || "{}");
        if (
          post &&
          path !== "/login" &&
          path !== "/refresh" &&
          path !== "/logout"
        ) {
          sql.exec("BEGIN IMMEDIATE");
          transaction = true;
        }
        const db = JSON.parse(
          sql.prepare("SELECT data FROM fixture").get().data,
        );
        const cookie = "gas" + req.headers.host.split(":").at(-1),
          sid = req.headers.cookie
            ?.split("; ")
            .find((x) => x.startsWith(cookie + "="))
            ?.split("=")[1];
        const setCookie = (v) =>
          res.setHeader(
            "Set-Cookie",
            cookie +
              "=" +
              v +
              "; Path=/api/v1; HttpOnly; SameSite=Strict" +
              (!v ? "; Max-Age=0" : ""),
          );
        if (post && path === "/logout") {
          sessions.delete(sid);
          setCookie("");
          return send({});
        }
        let session = sessions.get(sid);
        if (post && path === "/login") {
          const u = db.employees.find(
            (x) =>
              x.username.toLowerCase() === p.username?.trim().toLowerCase(),
          );
          if (
            !u ||
            !timingSafeEqual(
              Buffer.from(u.secret),
              Buffer.from(hash(p.password, u.secret.split(":")[0])),
            )
          )
            fail("اسم المستخدم أو كلمة المرور غير صحيحة", 401);
          sessions.delete(sid);
          const token = uid();
          session = {
            id: u.id,
            version: u.version,
            expires: Date.now() + 28800000,
          };
          sessions.set(token, session);
          setCookie(token);
        }
        const u = db.employees.find((x) => x.id === session?.id),
          b = db.branches.find((x) => x.id === u?.branch);
        if (!u || session.expires < Date.now()) fail("انتهت الجلسة", 401);
        if (!u.active || (u.branch && !b?.active))
          fail("الحساب أو نقطة التوزيع غير نشطة", 401);
        if (session.version !== u.version)
          fail("تغيرت بيانات الحساب، سجل الدخول مجددًا", 401);
        const admin = !u.branch,
          profile = {
            id: u.id,
            username: u.username,
            fullName: u.name,
            phone: u.phone,
            isActive: true,
            createdAt: u.date,
            updatedAt: u.updatedAt || u.date,
            ...(admin
              ? { role: "ADMIN" }
              : { role: "BRANCH_WORKER", branchId: b.id, branchName: b.name }),
          };
        if (post && ["/login", "/refresh"].includes(path)) {
          if (!session.access || session.until < Date.now())
            session.access = uid();
          session.until = Date.now() + 900000;
          return send({ access: session.access, user: profile });
        }
        if (
          !session.access ||
          session.until < Date.now() ||
          req.headers.authorization !== "Bearer " + session.access
        )
          fail("انتهت الجلسة", 401);
        upgrade(db);
        if (
          [
            "/sync/key",
            "/sync/pull",
            "/sync/push",
            "/photo",
            "/admin/ledger",
            "/admin/expense",
            "/admin/resolve",
            "/admin/transfer-option",
            "/provisional",
            "/admin/provisional-review",
          ].includes(path)
        ) {
          const result = route(db, u, path, q, p, post, page);
          if (transaction) {
            sql.prepare("UPDATE fixture SET data=?").run(JSON.stringify(db));
            sql.exec("COMMIT");
            transaction = false;
          }
          return send(result);
        }
        if (path === "/availability" && !admin) {
          const batch = db.batches.find((x) => x.id === q.batch),
            member = db.people.find(
              (x) => x.batch === q.batch && x.key === q.member,
            );
          if (!batch || !member) fail();
          return send({
            available: batch.active && !db.ops[member.key],
            version: batch.version,
          });
        }
        if (path === "/me") return send(profile);
        if (path === "/catalog")
          return send({
            name: u.name,
            transferOptions: db.transferOptions,
            branch: b?.name || "",
            branches: admin ? db.branches.map((x) => x.name) : [b.name],
            options: admin
              ? db.branches.map(({ id, name, active }) => ({
                  id,
                  name,
                  active,
                }))
              : [],
            batches: db.batches.map(
              ({ id, name, weight, price, active, ref, date }) => ({
                id,
                name,
                weight,
                price: price / 100,
                status: status({ active }),
                ref,
                date,
              }),
            ),
          });
        const branch = db.branches.find((x) => x.name === q.branch)?.id;
        if (q.branch && !branch && path === "/admin/summary")
          fail("نقطة غير متاحة");
        if (path === "/beneficiaries") {
          if (q.branch && (!admin || !branch)) fail("غير مصرح", 403);
          const rows = db.people
            .filter(
              (r) =>
                r.batch === q.batch &&
                [r.name, r.id, r.code, r.phone].some((x) =>
                  x.includes(q.q || ""),
                ),
            )
            .map((r) => {
              const op = db.ops[r.key];
              if (op && !admin && op.branch !== u.branch)
                return {
                  ...r,
                  availability: "UNAVAILABLE_OTHER_BRANCH",
                  branch: "",
                };
              return {
                ...r,
                availability: op ? "OWN_BRANCH_OPERATION" : "AVAILABLE",
                branch: op?.branch || "",
                status: op?.status || "PENDING_INTAKE",
              };
            })
            .filter(
              (r) =>
                (!branch || r.branch === branch) &&
                (!q.status || q.status === r.status) &&
                (!q.operations || r.branch),
            )
            .sort((a, b) => a.name.localeCompare(b.name, "ar"));
          if (q.desc === "true") rows.reverse();
          return send(page(rows, q));
        }
        if (!admin) fail("غير مصرح", 403);
        if (path === "/admin/mock/reset" && post) {
          const fresh = seed();
          sql.prepare("UPDATE fixture SET data=?").run(JSON.stringify(fresh));
          sql.exec("COMMIT");
          transaction = false;
          return send({ ok: true });
        }
        if (path === "/admin/summary")
          return send(summary(db, q.batch, branch));
        if (path === "/admin/change" && post) {
          const result = manage(db, u, p);
          if (p.kind === "batches") db.logs.push({ batch: result.id });
          sql.prepare("UPDATE fixture SET data=?").run(JSON.stringify(db));
          sql.exec("COMMIT");
          transaction = false;
          return send(result);
        }
        if (
          path === "/admin/list" &&
          ["employees", "branches", "batches", "audit"].includes(q.kind)
        ) {
          const rows = db[q.kind]
            .filter(
              (x) =>
                (q.kind !== "employees" || x.branch) &&
                (!q.id || x.id === q.id) &&
                (q.kind !== "audit" ||
                  !q.batch ||
                  !x.batch ||
                  x.batch === q.batch) &&
                (!q.branch || x.branch === q.branch) &&
                (!q.active || String(x.active) === q.active) &&
                (!q.from || x.date >= q.from) &&
                (!q.to || x.date <= q.to + "T23:59:59Z") &&
                [
                  x.name,
                  x.ref,
                  x.username,
                  x.phone,
                  x.actor,
                  x.kind,
                  x.batch,
                  x.branch,
                  x.device,
                  x.entity,
                ].some((v) =>
                  v?.toLowerCase().includes((q.q || "").toLowerCase()),
                ),
            )
            .map((x) => {
              const item = clean(x);
              if (["branches", "batches"].includes(q.kind)) {
                item.debt =
                  q.kind === "branches"
                    ? financial(db, q.batch, x.id)[3]
                    : financial(db, x.id, "")[3];
                item.conflicts = db.conflicts.filter(
                  (c) =>
                    !c.resolved &&
                    (q.kind === "branches"
                      ? c.branch === x.id
                      : c.batch === x.id),
                ).length;
              }
              if (q.kind === "branches")
                Object.assign(item, {
                  counts: summary(db, q.batch, x.id).counts,
                  all: summary(db, "", x.id).counts,
                  staff: db.employees
                    .filter((e) => e.branch === x.id)
                    .map((e) => e.name + (e.active ? "" : " (معطل)")),
                });
              if (q.kind === "batches") item.counts = summary(db, x.id).counts;
              return item;
            });
          if (q.sort)
            rows.sort((a, b) =>
              String(a[q.sort]).localeCompare(String(b[q.sort]), "ar", {
                numeric: true,
              }),
            );
          if (q.desc === "true") rows.reverse();
          return send({
            ...page(rows, q),
            totals:
              q.kind === "batches"
                ? [
                    rows.filter((x) => x.active).length,
                    rows.filter((x) => !x.active).length,
                    ...[0, 1, 2].map((i) =>
                      rows.reduce((n, x) => n + x.counts[i], 0),
                    ),
                  ]
                : [],
          });
        }
        fail();
      } catch (e) {
        if (transaction) sql.exec("ROLLBACK");
        res.statusCode = e.status || 400;
        send({
          message: e.publicMessage || "تعذر تنفيذ الطلب. تحقق من البيانات.",
        });
      }
    });
  }
  return {
    name: "local-gas-fixtures",
    configureServer: setup,
    configurePreviewServer: setup,
  };
}
