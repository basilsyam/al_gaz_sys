import { Ledger, ExpenseManager } from "./ledger";
import { money } from "./operations";
import { lazy, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import {
  batchSchema,
  branchSchema,
  employeeSchema,
  password,
  digits,
} from "./validation";
import {
  change,
  records,
  type Kind,
  type RecordRow as Row,
  type Change,
} from "./api/admin";
import { message } from "./api/http";
import type { Catalog } from "./api";
import * as U from "./ui";
const Importer = lazy(() => import("./importer")),
  Dashboard = lazy(() => import("./dashboard")),
  List = lazy(() => import("./list"));
type Props = {
  kind: Kind;
  batch: string;
  detail?: string;
  options: Catalog["options"];
};
const titles = {
  branches: "نقطة توزيع",
  employees: "موظف",
  batches: "كشف",
  audit: "سجل",
};
const names: Record<string, string> = {
  name: "الاسم",
  address: "العنوان",
  phone: "رقم الهاتف",
  username: "اسم المستخدم",
  branch: "نقطة التوزيع",
  password: "كلمة المرور",
  confirm: "تأكيد كلمة المرور",
  ref: "رقم الكشف (اختياري)",
  date: "تاريخ الكشف",
  weight: "وزن التعبئة بالكيلوغرام",
  price: "سعر البيع ₪",
  cost: "تكلفة التعبئة ₪",
};
type Edit = { row?: Row; action: Change["action"] };
function Editor({
  edit,
  kind,
  options,
  close,
  done,
}: {
  edit: Edit;
  kind: Kind;
  options: Props["options"];
  close: () => void;
  done: () => void;
}) {
  const { row: r, action } = edit,
    b = kind === "batches",
    e = kind === "employees",
    reset = action === "reset",
    toggle = action === "toggle",
    pass = reset || (e && !r);
  const fields = reset
    ? []
    : b
      ? ["name", "ref", "date", "weight", "price", "cost"]
      : e
        ? ["name", "username", "phone", "branch"]
        : ["name", "address", "phone"];
  if (pass) fields.push("password", "confirm");
  const form = useForm<Record<string, string>>({
    defaultValues: Object.fromEntries(
      fields.map((k) => [
        k,
        r
          ? String(
              k === "price" || k === "cost"
                ? r[k] / 100
                : (r[k as keyof Row] ?? ""),
            )
          : "",
      ]),
    ),
  });
  const [active, A] = useState(r?.active ?? true),
    [error, E] = useState(""),
    [key] = useState(() => crypto.randomUUID());
  const title = reset
    ? "إعادة تعيين كلمة المرور"
    : toggle
      ? b
        ? r?.active
          ? "إغلاق الكشف"
          : "إعادة فتح الكشف"
        : r?.active
          ? "تعطيل"
          : "تفعيل"
      : (r ? "تعديل " : "إضافة ") + titles[kind];
  const busy = form.formState.isSubmitting;
  async function submit(values: Record<string, string>) {
    E("");
    const data = { ...values, active };
    if (!toggle) {
      const checks = [
        ...(!reset
          ? [b ? batchSchema : e ? employeeSchema : branchSchema]
          : []),
        ...(pass ? [password] : []),
      ];
      for (const schema of checks) {
        const result = schema.safeParse(data);
        if (!result.success) {
          for (const i of result.error.issues)
            form.setError(String(i.path[0]), { message: i.message });
          return;
        }
      }
      if (
        r &&
        !reset &&
        (b || (e && r.branch !== values.branch) || active !== r.active) &&
        !confirm(
          "سيطبق التغيير على العمل اللاحق. تبقى السجلات السابقة وملكية العمليات محفوظة. هل تريد المتابعة؟",
        )
      )
        return;
    }
    try {
      await change({ kind, id: r?.id, version: r?.version, action, data, key });
      done();
    } catch (err) {
      E(message(err));
    }
  }
  const cancel = () => {
    if (!busy && (!form.formState.isDirty || confirm("تجاهل التعديلات؟")))
      close();
  };
  return (
    <U.Modal title={title} close={cancel}>
      <form onSubmit={form.handleSubmit(submit)}>
        {toggle && r && (
          <>
            <h2>{r.name}</h2>
            {b && (
              <>
                <p>
                  المواطنون {r.counts.reduce((a, x) => a + x, 0)} · بانتظار
                  الاستلام {r.counts[0]} · بانتظار التسليم {r.counts[1]} · تم
                  التسليم {r.counts[2]}
                </p>
                {r.active && (
                  <p>
                    بعد الإغلاق يتوقف الاستلام الجديد وتبقى السجلات والمديونيات
                    محفوظة.
                  </p>
                )}
                {!!r.counts[1] && (
                  <p role="alert">يوجد جرار مستلمة لم تُسلّم بعد.</p>
                )}
              </>
            )}
            {kind === "branches" && (
              <p>
                الموظفون {r.staff.join("، ") || "لا يوجد"} · بانتظار التسليم في
                جميع الكشوفات {r.all[1]}. التعطيل يمنع عمل الموظفين في النقطة.
              </p>
            )}
            {!e && (
              <p>
                المديونيات {money(r.debt)} · تعارضات مسجلة {r.conflicts}. قد
                توجد عمليات على أجهزة غير متصلة.
              </p>
            )}
          </>
        )}
        {!toggle &&
          fields.map((k) => (
            <U.FormField
              key={k}
              label={names[k]}
              error={form.formState.errors[k]?.message}
            >
              {k === "branch" ? (
                <select {...form.register(k)}>
                  <option value="">اختر نقطة</option>
                  {options.map((x) => (
                    <option
                      key={x.id}
                      value={x.id}
                      disabled={!x.active && r?.branch !== x.id}
                    >
                      {x.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={
                    ["password", "confirm"].includes(k)
                      ? "password"
                      : k === "date"
                        ? "date"
                        : "text"
                  }
                  autoComplete={
                    ["password", "confirm"].includes(k) ? "new-password" : "off"
                  }
                  {...form.register(k)}
                />
              )}
            </U.FormField>
          ))}
        {!r && !b && (
          <label>
            <input
              type="checkbox"
              checked={active}
              onChange={(x) => A(x.target.checked)}
            />{" "}
            نشط
          </label>
        )}
        {b && !toggle && (
          <p>
            يبقى سعر البيع والوزن المسجلان عند الاستلام ثابتين. تغيير تكلفة
            التعبئة يعيد حساب تكلفة جميع الجرار المستلمة في الكشف.
          </p>
        )}
        {e && r && !reset && !toggle && (
          <p>نقل الموظف ينهي جلسته ولا ينقل العمليات السابقة.</p>
        )}
        {error && <p role="alert">{error}</p>}
        <U.AppButton
          loading={busy}
          type="submit"
          variant={toggle && r?.active ? "danger" : "primary"}
        >
          {toggle ? "تأكيد" : "حفظ"}
        </U.AppButton>
        <button type="button" onClick={cancel}>
          إلغاء
        </button>
      </form>
    </U.Modal>
  );
}
function Details({
  options,
  r,
  kind,
  batch,
  actions,
}: {
  options: Props["options"];
  r: Row;
  kind: Kind;
  batch: string;
  actions: ReactNode;
}) {
  const [tab, T] = useState(0),
    branch = kind === "branches",
    id = branch ? batch : r.id;
  return (
    <>
      <section>
        <h2>
          {r.name} ·{" "}
          {branch
            ? r.active
              ? "نشطة"
              : "غير نشطة"
            : r.active
              ? "مفتوح"
              : "مغلق"}
        </h2>
        {branch ? (
          <>
            <p>
              {r.address} · {r.phone}
            </p>
            الموظفون {r.staff.join("، ") || "لا يوجد"}
          </>
        ) : (
          <p>
            {r.ref} · {r.date} · {r.weight} كغم · البيع {r.price / 100} ₪ ·
            التكلفة {r.cost / 100} ₪
          </p>
        )}
        {actions}
        <U.Tabs
          items={
            branch
              ? ["نظرة عامة", "عمليات الاستلام والتسليم", "التحصيل والمديونيات"]
              : [
                  "نظرة عامة",
                  "المواطنون",
                  "عمليات الاستلام والتسليم",
                  "التحصيل والمديونيات",
                  "المصاريف والأرباح",
                ]
          }
          value={tab}
          set={T}
        />
      </section>
      {tab === 0 ? (
        <Dashboard batch={id} branch={branch ? r.name : ""} />
      ) : !branch && tab === 1 ? (
        <List key="all" role="admin" batch={id} branch="" />
      ) : tab === (branch ? 1 : 2) ? (
        <List
          key="ops"
          role="admin"
          operations="yes"
          batch={id}
          branch={branch ? r.name : ""}
        />
      ) : tab === 4 ? (
        <ExpenseManager batch={id} options={options} />
      ) : (
        <Ledger admin batch={id} branch={branch ? r.name : ""} />
      )}
    </>
  );
}
export default function Manage({ kind, batch, detail, options }: Props) {
  const b = kind === "batches",
    e = kind === "employees",
    audit = kind === "audit",
    client = useQueryClient();
  const [edit, M] = useState<Edit>(),
    [log, L] = useState<Row>(),
    [notice, N] = useState(""),
    [f, F] = useState({
      q: "",
      active: "",
      branch: "",
      from: "",
      to: "",
      page: 0,
      size: 25,
      sort: "",
      desc: false,
    });
  const set = (v: Partial<typeof f>) => F({ ...f, page: 0, ...v });
  const params = { ...f, q: digits(f.q), kind, batch, id: detail };
  const q = useQuery({
    queryKey: ["admin", params],
    queryFn: ({ signal }) => records(params, signal),
    enabled: detail !== "new",
  });
  if (detail === "new" && b) return <Importer />;
  const href = (r: Row) =>
    "/admin/" + kind + "/" + r.id + "?batch=" + (b ? r.id : batch);
  const actions = (r: Row) => (
    <div className="filters">
      {!detail && !e && <Link to={href(r)}>التفاصيل</Link>}
      <button onClick={() => M({ row: r, action: "save" })}>تعديل</button>
      <button onClick={() => M({ row: r, action: "toggle" })}>
        {b
          ? r.active
            ? "إغلاق الكشف"
            : "إعادة فتح الكشف"
          : r.active
            ? "تعطيل"
            : "تفعيل"}
      </button>
      {e && (
        <button onClick={() => M({ row: r, action: "reset" })}>
          إعادة تعيين كلمة المرور
        </button>
      )}
    </div>
  );
  const columns: Record<string, (r: Row) => ReactNode> = {
    الاسم: (r) => r.name,
  };
  if (audit) {
    columns["الوقت"] = (r) => new Date(r.date).toLocaleString("ar");
    columns["السجل"] = (r) =>
      (titles[r.kind as Kind] || r.name) +
      " · " +
      ((r.after as Row)?.name || r.entity);
    columns["المنفذ"] = (r) => r.actor;
    columns["التفاصيل"] = (r) => <button onClick={() => L(r)}>عرض</button>;
  } else {
    if (b) {
      columns["التاريخ"] = (r) => r.date;
      columns["المواطنون"] = (r) => r.counts.reduce((a, x) => a + x, 0);
      columns["الوزن / البيع / التكلفة"] = (r) =>
        r.weight + " كغم · " + r.price / 100 + " ₪ · " + r.cost / 100 + " ₪";
      columns["بانتظار الاستلام"] = (r) => r.counts[0];
      columns["التقدم"] = (r) => (
        <progress
          value={r.counts[2]}
          max={r.counts.reduce((a, x) => a + x, 0) || 1}
        />
      );
    }
    if (e) {
      columns["المستخدم"] = (r) => r.username;
      columns["النقطة"] = (r) => options.find((x) => x.id === r.branch)?.name;
      columns["تاريخ الإنشاء"] = (r) => r.date.slice(0, 10);
    }
    if (!b) columns["الهاتف"] = (r) => <bdi>{r.phone || "—"}</bdi>;
    if (!b && !e) {
      columns["العنوان"] = (r) => r.address;
      columns["الموظفون"] = (r) => r.staff.length;
      columns["المديونيات"] = (r) => money(r.debt);
    }
    if (!e)
      columns["المستلم / المسلّم"] = (r) =>
        r.counts[1] + r.counts[2] + " / " + r.counts[2];
    columns["الحالة"] = (r) => (
      <U.StatusBadge tone={r.active ? "ok" : ""}>
        {b ? (r.active ? "مفتوح" : "مغلق") : r.active ? "نشط" : "غير نشط"}
      </U.StatusBadge>
    );
    columns["الإجراءات"] = actions;
  }
  const t = q.data?.totals || [];
  return (
    <>
      {notice && <U.Toast>{notice}</U.Toast>}
      {!detail && (
        <section>
          <div className="line">
            <h2>{q.data?.total ?? "…"} سجل</h2>
            {b ? (
              <Link className="cta" to="/admin/batches/new">
                رفع كشف حكومي جديد
              </Link>
            ) : (
              !audit && (
                <U.AppButton onClick={() => M({ action: "save" })}>
                  إضافة {titles[kind]}
                </U.AppButton>
              )
            )}
          </div>
          {b && t.length > 0 && (
            <p>
              مفتوحة {t[0]} · مغلقة {t[1]} · المواطنون {t[2] + t[3] + t[4]} ·
              المستلم {t[3] + t[4]} · المسلّم {t[4]}
            </p>
          )}
          <U.FilterBar>
            <input
              type="search"
              aria-label="بحث"
              placeholder="بحث"
              value={f.q}
              onChange={(x) => set({ q: x.target.value })}
            />
            {!audit && (
              <select
                aria-label="الحالة"
                value={f.active}
                onChange={(x) => set({ active: x.target.value })}
              >
                <option value="">كل الحالات</option>
                <option value="true">{b ? "مفتوح" : "نشط"}</option>
                <option value="false">{b ? "مغلق" : "غير نشط"}</option>
              </select>
            )}
            {e && (
              <select
                aria-label="النقطة"
                onChange={(x) => set({ branch: x.target.value })}
              >
                <option value="">كل النقاط</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
            {audit && (
              <select
                aria-label="تصفية سجل التدقيق حسب النقطة"
                value={f.branch}
                onChange={(x) => set({ branch: x.target.value })}
              >
                <option value="">كل النقاط</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
            {(b || audit) && (
              <>
                <label>
                  من{" "}
                  <input
                    type="date"
                    onChange={(x) => set({ from: x.target.value })}
                  />
                </label>
                <label>
                  إلى{" "}
                  <input
                    type="date"
                    onChange={(x) => set({ to: x.target.value })}
                  />
                </label>
              </>
            )}
            <select
              aria-label="ترتيب"
              onChange={(x) => set({ sort: x.target.value })}
            >
              <option value="">الترتيب الافتراضي</option>
              <option value="name">الاسم</option>
              {kind !== "branches" && <option value="date">التاريخ</option>}
            </select>
            <button onClick={() => set({ desc: !f.desc })}>
              {f.desc ? "تنازلي" : "تصاعدي"}
            </button>
            <select
              aria-label="عدد الصفوف"
              onChange={(x) => set({ size: +x.target.value })}
            >
              {[25, 50, 100].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </U.FilterBar>
        </section>
      )}
      {q.isError ? (
        <U.ErrorState retry={q.refetch} />
      ) : !q.data ? (
        <U.LoadingSkeleton />
      ) : !q.data.rows.length ? (
        <U.EmptyState>لا توجد سجلات مطابقة</U.EmptyState>
      ) : detail ? (
        <Details
          options={options}
          r={q.data.rows[0]}
          {...{ kind, batch }}
          actions={actions(q.data.rows[0])}
        />
      ) : (
        <section className="scroll">
          <U.DataTable rows={q.data.rows} id={(r) => r.id} columns={columns} />
          <U.PaginationControls
            page={f.page}
            total={q.data.total}
            size={f.size}
            set={(page) => set({ page })}
          />
        </section>
      )}
      {edit && (
        <Editor
          {...{ kind, options, edit }}
          close={() => M(undefined)}
          done={() => {
            M(undefined);
            N("تم حفظ التغييرات");
            void client.invalidateQueries();
          }}
        />
      )}
      {log && (
        <U.Modal title={log.name} close={() => L(undefined)}>
          <p>
            الجهاز {log.device} · الكشف {log.batch} · النقطة {log.branch}
          </p>
          <details>
            <summary>كامل التغييرات</summary>
            <pre dir="ltr">
              {JSON.stringify(
                { before: log.before, after: log.after },
                null,
                2,
              )}
            </pre>
          </details>
          {[log.before, log.after].map(
            (v, i) =>
              v && (
                <div key={i}>
                  <h2>{i ? "بعد" : "قبل"}</h2>
                  {Object.entries(v)
                    .filter(([k]) => names[k] || k === "active")
                    .map(([k, x]) => (
                      <p key={k}>
                        {names[k] || "الحالة"} ·{" "}
                        {typeof x === "boolean"
                          ? x
                            ? "نشط"
                            : "غير نشط"
                          : ["cost", "price"].includes(k)
                            ? Number(x) / 100
                            : String(x)}
                      </p>
                    ))}
                </div>
              ),
          )}
        </U.Modal>
      )}
    </>
  );
}
