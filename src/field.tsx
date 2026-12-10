import { useEffect, useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { request, type User } from "./api/http";
import { api, type Person } from "./api";
import {
  scope,
  entry,
  photo,
  device,
  meta,
  directory,
  type Entry,
} from "./db/dexie";
import { asData, info, run, save, saveProvisional, sync } from "./services/syncEngine";
import {
  actions,
  balance,
  cents,
  intake,
  methods,
  money,
  paidLabels,
  relations,
  Rule,
  type Command,
  type Operation,
  type Payment,
} from "./operations";
import { digits } from "./validation";
import * as U from "./ui";
export function ProvisionalForm({batch, admin, close}: {batch:string;admin:boolean;close:()=>void}) {
  const [image,setImage]=useState<Blob>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const client=useQueryClient();
  const options=useQuery({queryKey:["catalog", "admin"],queryFn:()=>api.catalog("admin"),enabled:admin});
  return <U.Modal title="استلام مؤقت لشخص غير موجود في الكشف" kind="record" close={()=>{if(!busy)close()}}>
    <p>يُحفظ هذا الاستلام للمراجعة ولا يُضاف إلى الكشف الحكومي أو الحسابات تلقائيًا.</p>
    <form onSubmit={async e=>{e.preventDefault();if(busy)return;const d=new FormData(e.currentTarget);setBusy(true);setError("");try{
      if(!image)throw new Rule("اختر صورة الجرّة");
      const user=admin?await request<User>("/me"):scope().user;
      const branch=admin?String(d.get("branch")||""):scope().user.branchId;
      const p={kind:"provisional" as const,key:crypto.randomUUID(),device,actor:user.id,branch,batch,member:crypto.randomUUID(),name:String(d.get("name")||"").trim(),national:digits(String(d.get("national")||"")),phone:digits(String(d.get("phone")||"")),notes:String(d.get("notes")||"").trim(),photo:crypto.randomUUID(),at:new Date().toISOString()};
      if(!/^\d{9}$/.test(p.national)||!p.name||!p.notes||!p.branch||p.phone.length<7)throw new Rule("تحقق من الاسم والهوية والهاتف والملاحظات ونقطة التوزيع");
      if(admin){const ack=await request<{accepted:boolean}>("/provisional",{},{...p,image:await asData(image)});if(!ack.accepted)throw new Rule("تعذر تسجيل الاستلام");await client.invalidateQueries();}else await saveProvisional(p,image);
      close();
    }catch(x){setError(x instanceof Error?x.message:"تعذر حفظ الاستلام")}finally{setBusy(false)}}}>
      {admin&&<label>نقطة التوزيع<select name="branch" required defaultValue=""><option value="">اختر النقطة</option>{options.data?.options.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
      <label>اسم المواطن<input name="name" maxLength={150} required /></label><label>رقم الهوية<input name="national" inputMode="numeric" required /></label><label>رقم الهاتف<input name="phone" type="tel" required /></label><label>سبب التسجيل والملاحظات<textarea name="notes" maxLength={2000} required /></label>
      <Camera set={setImage} blob={image} busy={setBusy}/>{error&&<p role="alert">{error}</p>}<U.AppButton type="submit" disabled={busy}>حفظ للمراجعة</U.AppButton>
    </form>
  </U.Modal>;
}
export function SyncStatusBar() {
  const client = useQueryClient(),
    [, rerender] = useState(0);
  const [lowStorage, setLowStorage] = useState(false);
  const q = useQuery({
    queryKey: ["sync"],
    queryFn: async () => {
      const res = await info();
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate().catch(() => undefined);
        if (est?.quota && est.usage !== undefined) {
          setLowStorage(est.usage / est.quota >= 0.9);
        }
      }
      return res;
    },
    networkMode: "always",
  });
  useEffect(() => {
    const update = () => {
        void client.invalidateQueries();
        rerender((x) => x + 1);
      },
      tick = () => {
        void run();
      },
      online = () => {
        void run(true);
      };
    window.addEventListener("field-change", update);
    window.addEventListener("sync-state", update);
    window.addEventListener("online", online);
    window.addEventListener("pageshow", tick);
    document.addEventListener("visibilitychange", tick);
    const timer = setInterval(tick, 15000);
    tick();
    return () => {
      clearInterval(timer);
      window.removeEventListener("field-change", update);
      window.removeEventListener("sync-state", update);
      window.removeEventListener("online", online);
      window.removeEventListener("pageshow", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [client]);
  const jobs = q.data?.jobs || [],
    conflicts = jobs.filter((j) => j.state === "CONFLICT"),
    failed = jobs.filter((j) => j.state === "FAILED");
  return (
    <div className="sync">
      <div className="line">
        <span>
          آخر مزامنة للدليل{" "}
          {q.data?.last
            ? new Date(q.data.last).toLocaleString("ar")
            : "لم تكتمل"}{" "}
          · معلّقة {jobs.length} · صور {jobs.filter((j) => j.photo).length} · فشل{" "}
          {failed.length} · تحتاج مراجعة {conflicts.length}
        </span>
        <button
          disabled={sync.busy || !navigator.onLine}
          onClick={() => run(true)}
        >
          {sync.busy ? "جارٍ المزامنة…" : "مزامنة الآن"}
        </button>
      </div>
      <div role="status">
        {sync.error ||
          (conflicts.length
            ? "تحتاج بعض العمليات إلى مراجعة الإدارة"
            : failed.length
              ? "لم يؤكد الخادم جميع العمليات. ستُعاد المحاولة."
              : jobs.length
                ? "محفوظ على الجهاز بانتظار المزامنة"
                : sync.notice.includes("مراجعة")
                  ? "اكتملت مراجعة التعارض"
                  : sync.notice)}
      </div>
      {[...conflicts, ...failed].map((j) => (
        <p key={j.key}>{j.reason}</p>
      ))}
      {lowStorage && (
        <p role="alert">
          مساحة التخزين على الجهاز منخفضة. يرجى المزامنة وتفريغ مساحة غير ضرورية.
        </p>
      )}
    </div>
  );
}
export function WorkerStats({ batch }: { batch: string }) {
  const q = useQuery({
    queryKey: ["local-counts", batch],
    queryFn: () => directory(batch),
    networkMode: "always",
  });
  if (q.isError) return <U.ErrorState retry={q.refetch} />;
  const rows = q.data || [],
    ops = rows.filter((x) => x.op),
    sent = ops.filter(
      (x) => x.op?.delivered || x.op?.status === "FILLED_DELIVERED",
    ).length;
  return (
    <>
      <small>
        أرقام محلية · الانتظار لكل الكشف، والاستلام والتسليم لهذه النقطة
      </small>
      <div className="mini">
        {["بانتظار الاستلام", "المستلمة", "بانتظار التسليم", "المسلّمة"].map(
          (x, i) => (
            <section key={x}>
              {x}
              <b>
                {q.data
                  ? [
                      rows.filter((r) => r.person.availability === "AVAILABLE")
                        .length,
                      ops.length,
                      ops.length - sent,
                      sent,
                    ][i]
                  : "—"}
              </b>
            </section>
          ),
        )}
      </div>
    </>
  );
}
function Preview({ blob }: { blob: Blob }) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return <img className="cylinder" alt="صورة الجرة عند الاستلام" src={url} />;
}
export function Picture({ id, admin }: { id: string; admin: boolean }) {
  const q = useQuery({
    queryKey: ["photo", id, admin],
    networkMode: "always",
    queryFn: async () =>
      admin
        ? (await request<{ image: string }>("/photo", { id })).image
        : (await photo(scope(), id)) || null,
  });
  return typeof q.data === "string" ? (
    <img className="cylinder" alt="صورة الجرة" src={q.data} />
  ) : q.data ? (
    <Preview blob={q.data} />
  ) : q.isLoading ? (
    <U.LoadingSkeleton />
  ) : (
    <U.ErrorState retry={q.refetch} />
  );
}
function Camera({
  set,
  blob,
  busy,
}: {
  set: (v?: Blob) => void;
  blob?: Blob;
  busy: (b: boolean) => void;
}) {
  const [progress, P] = useState<number>(),
    [error, E] = useState("");
  async function compress(file: File) {
    set();
    busy(true);
    E("");
    P(0);
    try {
      const compress = (await import("browser-image-compression")).default;
      for (const width of [1024, 768, 512]) {
        const result = await compress(file, {
          maxSizeMB: 150 / 1024,
          maxWidthOrHeight: width,
          useWebWorker: true,
          libURL: location.origin + "/compress.js",
          fileType: "image/jpeg",
          onProgress: P,
        });
        if (result.size && result.size <= 153600) {
          set(result);
          return;
        }
      }
      throw Error();
    } catch {
      E("تعذر ضغط الصورة إلى 150 كيلوبايت. التقط صورة أخرى.");
    } finally {
      P(undefined);
      busy(false);
    }
  }
  return (
    <>
      <label>
        {blob ? "إعادة تصوير الجرة" : "تصوير الجرة *"}
        <input
          disabled={progress !== undefined}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void compress(f);
            e.target.value = "";
          }}
        />
      </label>
      <label>
        اختيار صورة من الجهاز
        <input
          disabled={progress !== undefined}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void compress(f);
            e.target.value = "";
          }}
        />
      </label>
      {progress !== undefined && <progress max="100" value={progress} />}
      <p role="alert">{error}</p>
      {blob && <Preview blob={blob} />}
    </>
  );
}
const local = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
function PaymentForm({
  p,
  limit,
  optional,
  transferOptions,
}: {
  p?: Payment;
  limit: number;
  optional: boolean;
  transferOptions: {id: string; name: string; active: boolean}[];
}) {
  const [method, M] = useState(p?.method || "CASH"),
    [amount, A] = useState(p ? String(p.amount / 100) : "");
  return (
    <fieldset>
      <legend>{optional ? "دفعة اختيارية" : "بيانات الدفعة"}</legend>
      <label>
        المبلغ بالشيكل
        <input
          name="amount"
          inputMode="decimal"
          required={!optional}
          value={amount}
          onChange={(e) => A(e.target.value)}
        />
      </label>
      <button type="button" onClick={() => A(String(limit / 100))}>
        تسديد كامل المبلغ
      </button>
      <label>
        طريقة الدفع
        <select
          name="method"
          value={method}
          onChange={(e) => M(e.target.value as Payment["method"])}
        >
          <option value="CASH">نقدي</option>
          <option value="BANK_TRANSFER">تحويل بنكي</option>
        </select>
      </label>
      {method === "BANK_TRANSFER" && (
        <>
          <label>
            البنك أو المحفظة
            <select name="transferOptionId" defaultValue={p?.transferOptionId || ""}>
              <option value="">غير محدد</option>
              {transferOptions.filter(x => x.active || x.id === p?.transferOptionId).map(x => <option key={x.id} value={x.id}>{x.name}{x.active ? "" : " (غير نشط)"}</option>)}
            </select>
          </label>
          <label>
            اسم صاحب الحساب المحوّل
            <input name="sender" required={!!amount} defaultValue={p?.sender} />
          </label>
          <label>
            رقم جوال المحوّل
            <input
              name="senderPhone"
              type="tel"
              inputMode="tel"
              dir="ltr"
              required={!!amount}
              defaultValue={p?.senderPhone}
            />
          </label>
        </>
      )}
      <label>
        تاريخ الدفعة ووقتها
        <input
          type="datetime-local"
          name="date"
          required
          defaultValue={local(p ? new Date(p.date) : undefined)}
        />
      </label>
    </fieldset>
  );
}
function IntakeForm({ row }: { row: Entry }) {
  const { person: r, op } = row,
    i = op?.info,
    [relation, R] = useState<string>(i?.relation || relations[0]),
    owner = relation === relations[0];
  return (
    <>
      <label>
        صلة المسلّم بصاحب الجرة
        <select
          name="relation"
          value={relation}
          onChange={(e) => R(e.target.value)}
        >
          {relations.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      {relation === "قريب آخر" && (
        <label>
          صلة القرابة الأخرى *
          <input name="relationOther" required maxLength={100} defaultValue={i?.relationOther} placeholder="مثلاً: عم أو خالة" />
        </label>
      )}
      <label>
        اسم المسلّم الفعلي *
        <input
          key={"n" + owner}
          name="name"
          required
          readOnly={owner}
          defaultValue={owner ? r.name : i?.name}
        />
      </label>
      <label>
        هوية المسلّم *
        <input
          key={"i" + owner}
          name="national"
          dir="ltr"
          inputMode="numeric"
          required
          readOnly={owner}
          defaultValue={owner ? r.id : i?.national}
        />
      </label>
      <label>
        هاتف التواصل *
        <input
          name="phone"
          type="tel"
          required
          defaultValue={i?.phone || r.phone}
        />
      </label>
      <label>
        وقت الوصول
        <input
          type="datetime-local"
          required
          name="arrival"
          defaultValue={local(i ? new Date(i.arrival) : undefined)}
        />
      </label>
      <label>
        ملاحظات
        <textarea name="notes" maxLength={2000} defaultValue={i?.notes} />
      </label>
    </>
  );
}
export function DebtSummaryCard({ o }: { o: Operation }) {
  const b = balance(o);
  return (
    <>
      <U.Cylinder status={o.status} />{" "}
      <U.StatusBadge tone={b.due ? "warn" : "ok"}>
        {paidLabels[b.state]}
      </U.StatusBadge>
      <p>
        سعر الاستلام {money(o.price)} · المدفوع {money(b.paid)} · المتبقي{" "}
        <b>{money(b.due)}</b>
      </p>
    </>
  );
}
type Mode = { action: Command["action"]; payment?: Payment };
function PaymentHistory({
  o,
  edit,
}: {
  o: Operation;
  edit?: (m: Mode) => void;
}) {
  return (
    <>
      <h2>سجل الدفعات</h2>
      {!o.payments.length && <p>لا توجد دفعات</p>}
      {o.payments.map((p) => (
        <section key={p.id}>
          {money(p.amount)} · {methods[p.method]} {p.transferOptionName} {p.sender}
          {p.senderPhone ? ` (${p.senderPhone})` : ""} ·{" "}
          {new Date(p.date).toLocaleString("ar")}
          {p.canceled
            ? " · ملغاة"
            : edit && (
                <U.FilterBar>
                  <button onClick={() => edit({ action: "edit", payment: p })}>
                    تعديل دفعة
                  </button>
                  <button
                    onClick={() => edit({ action: "cancel", payment: p })}
                  >
                    إلغاء دفعة
                  </button>
                </U.FilterBar>
              )}
        </section>
      ))}
    </>
  );
}
export function RecordDialog({
  id,
  batch,
  admin,
  person: initialPerson,
  close,
}: {
  id: string;
  batch: string;
  admin: boolean;
  person?: Person;
  close: () => void;
}) {
  const client = useQueryClient(),
    [mode, M] = useState<Mode>(),
    [blob, B] = useState<Blob>(),
    [busy, W] = useState(false),
    [error, E] = useState(""),
    lock = useRef(false),
    base = useRef(0);
  const q = useQuery({
    queryKey: ["record", id, batch, admin],
    enabled: !mode,
    networkMode: "always",
    queryFn: async () => {
      if (admin) {
        const [ledger, cat, batchRes, me] = await Promise.all([
          request<{ rows: Entry[] }>("/admin/ledger", {
            batch,
            member: id,
          }),
          api.catalog("admin"),
          request<{
            rows: {
              id: string;
              name: string;
              weight: number;
              price: number;
              active: boolean;
              version: number;
            }[];
          }>("/admin/list", { kind: "batches", id: batch }),
          request<User>("/me"),
        ]);
        const bRow = batchRes.rows.find((x) => x.id === batch);
        return {
          row:
            ledger.rows[0] ??
            (initialPerson ? { person: initialPerson, op: undefined } : undefined),
          b: bRow
            ? {
                id: bRow.id,
                name: bRow.name,
                weight: bRow.weight,
                price: bRow.price / 100,
                status: bRow.active ? "مفتوح" : "مغلق",
                version: bRow.version,
              }
            : undefined,
          branches: cat.options.filter((x) => x.active),
          transferOptions: cat.transferOptions,
          actorId: me.id,
          blocked: false,
        };
      }
      const s = scope(),
        b = (await meta(s))?.catalog.batches.find((x) => x.id === batch),
        jobs = await s.db.queue
          .where("[batch+member]")
          .equals([batch, id])
          .toArray();
      return {
        row: await entry(s, id),
        b,
        branches: [] as { id: string; name: string; active: boolean }[],
        transferOptions: (await meta(s))?.catalog.transferOptions || [],
        actorId: s.user.id,
        blocked: jobs.some((j) => j.state === "CONFLICT"),
      };
    },
  });
  const row = q.data?.row,
    o = row?.op,
    b = q.data?.b,
    branches = q.data?.branches ?? [],
    transferOptions = q.data?.transferOptions ?? [],
    actorId = q.data?.actorId,
    blocked = q.data?.blocked,
    action = mode?.action,
    p = mode?.payment;
  const edit = (m: Mode) => {
    base.current = o?.version || 0;
    M(m);
    E("");
    B(undefined);
  };
  useEffect(() => {
    if (!mode) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [mode]);
  const cancel = () => {
    if (!busy && (!mode || confirm("تجاهل بيانات النموذج؟"))) close();
  };
  async function submit(form: HTMLFormElement) {
    if (!action || !row || !b || lock.current) return;
    lock.current = true;
    W(true);
    E("");
    try {
      const data = new FormData(form),
        get = (k: string) => String(data.get(k) || "").trim(),
        at = new Date().toISOString();
      const targetBranch = admin
        ? action === "intake"
          ? get("branch")
          : o?.branch || ""
        : scope().user.branchId;
      if (!targetBranch) throw new Rule("اختر نقطة التوزيع");
      const c: Command = {
        key: crypto.randomUUID(),
        device,
        actor: admin ? actorId || "" : scope().user.id,
        branch: targetBranch,
        batch,
        member: id,
        operation: o?.id || crypto.randomUUID(),
        base: base.current,
        action,
        at,
      };
      if (action === "intake" || action === "correct") {
        const v = intake.safeParse({
          name: get("name"),
          national: digits(get("national")),
          relation: get("relation"),
          relationOther: get("relation") === "قريب آخر" ? get("relationOther") : undefined,
          phone: digits(get("phone")),
          arrival: new Date(get("arrival")).toISOString(),
          notes: get("notes"),
        });
        if (!v.success)
          throw new Rule(
            "تحقق من الاسم والهوية المكونة من تسعة أرقام وهاتف التواصل",
          );
        if (v.data.relation === "قريب آخر" && !v.data.relationOther)
          throw new Rule("اكتب صلة القرابة الأخرى");
        c.info = v.data;
      }
      if (action === "intake") {
        if (!blob) throw new Rule("التقط صورة الجرة");
        Object.assign(c, {
          photo: crypto.randomUUID(),
          price: Math.round(b.price * 100),
          weight: b.weight,
          config: b.version,
        });
      }
      if (action === "cancel") c.target = p?.id;
      if (get("amount")) {
        const amount = cents(get("amount"));
        if (!amount)
          throw new Rule(
            "أدخل مبلغًا أكبر من صفر أو اترك الدفعة الاختيارية فارغة",
          );
        const method = get("method") as Payment["method"],
          senderPhone = digits(get("senderPhone"));
        if (
          method === "BANK_TRANSFER" &&
          !/^\+?[\d ()-]{7,22}$/.test(senderPhone)
        )
          throw new Rule("أدخل رقم جوال المحوّل بشكل صحيح");
        c.payment = {
          id: p?.id || crypto.randomUUID(),
          amount,
          method,
          sender: get("sender"),
          senderPhone: method === "BANK_TRANSFER" ? senderPhone : undefined,
          transferOptionId: method === "BANK_TRANSFER" ? get("transferOptionId") || undefined : undefined,
          transferOptionName: method === "BANK_TRANSFER" ? transferOptions.find(x => x.id === get("transferOptionId"))?.name : undefined,
          date: new Date(get("date")).toISOString(),
        };
      }
      if (admin) {
        const image = blob ? await asData(blob) : undefined;
        const ack = await request<{
          key: string;
          accepted: boolean;
          reason?: string;
        }>("/sync/push", {}, { ...c, image });
        if (!ack.accepted) throw new Rule(ack.reason || "تعارض في العملية");
        await client.invalidateQueries();
      } else {
        await save(c, blob);
      }
      close();
    } catch (e) {
      E(
        e instanceof Rule
          ? e.message
          : "تعذر الحفظ. تحقق من البيانات ومساحة الجهاز ثم أعد المحاولة.",
      );
    } finally {
      lock.current = false;
      W(false);
    }
  }
  const limit =
    (o ? balance(o).due : Math.round((b?.price || 0) * 100)) + (p?.amount || 0);
  return (
    <U.Modal
      kind="record"
      title={action ? actions[action] : "تفاصيل المواطن"}
      close={cancel}
    >
      {!row ? (
        q.isLoading ? (
          <U.LoadingSkeleton />
        ) : (
          <U.EmptyState>لا توجد عملية مسجلة</U.EmptyState>
        )
      ) : (
        <>
          <b>{row.person.name}</b>
          <p>
            الهوية {row.person.id} · الرمز {row.person.code} · الجوال{" "}
            <bdi>{row.person.phone}</bdi>
          </p>
          {b && (
            <p>
              {b.name} · {o?.weight ?? b.weight} كغم ·{" "}
              {money(o?.price ?? Math.round(b.price * 100))} · {b.status}
            </p>
          )}
          {o && (
            <>
              <DebtSummaryCard o={o} />
              {o.photo ? (
                <Picture id={o.photo} admin={admin} />
              ) : (
                <small>سجل تجريبي قديم بلا صورة</small>
              )}
              <p>
                المسلّم {o.info.name} · {o.info.relationOther || o.info.relation} · {o.info.national} ·{" "}
                <bdi>{o.info.phone}</bdi>
              </p>
              <p>
                الوصول {new Date(o.info.arrival).toLocaleString("ar")} ·{" "}
                {o.info.notes}
              </p>
              {o.delivered && (
                <p>
                  التسليم {new Date(o.delivered).toLocaleString("ar")} · الموظف{" "}
                  {o.deliveredBy}
                </p>
              )}
              <PaymentHistory
                o={o}
                edit={!mode && !blocked ? edit : undefined}
              />
            </>
          )}
          {blocked ? (
            <p role="alert">هذه العملية بانتظار مراجعة الإدارة</p>
          ) : row.person.availability === "UNAVAILABLE_OTHER_BRANCH" ? (
            <p>تم تسجيل الاستلام في نقطة توزيع أخرى</p>
          ) : !mode ? (
            <U.FilterBar>
              {!o ? (
                b?.status === "مفتوح" ? (
                  <U.AppButton onClick={() => edit({ action: "intake" })}>
                    {actions.intake}
                  </U.AppButton>
                ) : (
                  <p>الكشف مغلق أمام الاستلام الجديد</p>
                )
              ) : (
                <>
                  {o.status === "EMPTY_COLLECTED" && (
                    <U.AppButton onClick={() => edit({ action: "deliver" })}>
                      {actions.deliver}
                    </U.AppButton>
                  )}
                  {limit > 0 && (
                    <button onClick={() => edit({ action: "pay" })}>
                      تسجيل دفعة
                    </button>
                  )}
                  <button onClick={() => edit({ action: "correct" })}>
                    تعديل بيانات الاستلام
                  </button>
                </>
              )}
            </U.FilterBar>
          ) : (
            action && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(e.currentTarget);
                }}
              >
                {action === "intake" && admin && (
                  <label>
                    نقطة التوزيع (الاستلام والتسليم)
                    <select name="branch" required defaultValue="">
                      <option value="" disabled>
                        اختر نقطة التوزيع
                      </option>
                      {branches.map((br) => (
                        <option key={br.id} value={br.id}>
                          {br.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {["intake", "correct"].includes(action) && (
                  <IntakeForm row={row} />
                )}
                {action === "intake" && <Camera set={B} blob={blob} busy={W} />}
                {action === "deliver" && (
                  <p>طابق الصورة مع الجرة. يمكن التسليم مع بقاء الدين.</p>
                )}
                {["pay", "edit", "intake", "deliver"].includes(action) &&
                  limit > 0 && (
                    <PaymentForm
                      transferOptions={transferOptions}
                      p={p}
                      limit={limit}
                      optional={action === "deliver" || action === "intake"}
                    />
                  )}
                {action === "cancel" && (
                  <p role="alert">
                    هل تؤكد إلغاء دفعة {money(p!.amount)}؟ ستبقى في السجل.
                  </p>
                )}
                {error && <p role="alert">{error}</p>}
                <U.AppButton
                  type="submit"
                  disabled={busy}
                  variant={action === "cancel" ? "danger" : "primary"}
                >
                  تأكيد{" "}
                  {action === "deliver" ? "تسليم الجرة معبأة" : actions[action]}
                </U.AppButton>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("تجاهل بيانات النموذج؟")) M(undefined);
                  }}
                >
                  رجوع
                </button>
              </form>
            )
          )}
        </>
      )}
    </U.Modal>
  );
}
