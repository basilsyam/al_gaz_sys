import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { request, message } from "./api/http";
import { api, states, labels, type Catalog } from "./api";
import { directory, device, type Entry } from "./db/dexie";
import {
  actions,
  balance,
  cents,
  matches,
  methods,
  money,
  paidLabels,
  Rule,
  type Command,
  type Expense,
  type Operation,
} from "./operations";
import { Picture, RecordDialog, DebtSummaryCard } from "./field";
import * as U from "./ui";
type Page<T> = { rows: T[]; total: number };
function Options({
  label,
  items,
  set,
}: {
  label: string;
  items: Record<string, string>;
  set: (x: string) => void;
}) {
  return (
    <select aria-label={label} onChange={(e) => set(e.target.value)}>
      <option value="">{label}</option>
      {Object.entries(items).map(([k, v]) => (
        <option key={k} value={k}>
          {v}
        </option>
      ))}
    </select>
  );
}
export function Ledger({
  batch,
  branch = "",
  admin = false,
}: {
  batch: string;
  branch?: string;
  admin?: boolean;
}) {
  const [id, I] = useState(""),
    [f, F] = useState({
      batch,
      branch,
      q: "",
      status: "",
      state: "",
      method: "",
      from: "",
      to: "",
      page: 0,
      size: 25,
    });
  const set = (v: Partial<typeof f>) => F({ ...f, page: 0, ...v });
  const q = useQuery({
    queryKey: ["ledger", admin, f],
    networkMode: "always",
    queryFn: async () => {
      if (admin) return request<Page<Entry>>("/admin/ledger", f);
      const rows = (await directory(batch)).filter(
        (r) => r.op && matches(r.person, r.op, f),
      );
      return {
        rows: rows.slice(f.page * f.size, (f.page + 1) * f.size),
        total: rows.length,
      };
    },
  });
  return (
    <section className="scroll">
      <h2>التحصيل والمديونيات</h2>
      <U.FilterBar>
        <input
          type="search"
          aria-label="بحث في الديون"
          placeholder="المواطن أو الهوية أو الجوال أو الرمز أو المحوّل"
          onChange={(e) => set({ q: e.target.value })}
        />
        <Options
          label="كل حالات السداد"
          items={paidLabels}
          set={(state) => set({ state })}
        />
        <Options
          label="كل حالات الجرار"
          items={{ [states[1]]: labels[1], [states[2]]: labels[2] }}
          set={(status) => set({ status })}
        />
        <Options
          label="كل طرق الدفع"
          items={methods}
          set={(method) => set({ method })}
        />
        <label>
          من{" "}
          <input type="date" onChange={(e) => set({ from: e.target.value })} />
        </label>
        <label>
          إلى{" "}
          <input type="date" onChange={(e) => set({ to: e.target.value })} />
        </label>
      </U.FilterBar>
      <small>
        التاريخ يشمل الاستلام والدفعات السارية. عند اختيار طريقة دفع يُعتمد تاريخ
        الدفعة.
      </small>
      {q.isError ? (
        <U.ErrorState retry={q.refetch} />
      ) : !q.data ? (
        <U.LoadingSkeleton />
      ) : !q.data.total ? (
        <U.EmptyState>لا توجد عمليات مطابقة</U.EmptyState>
      ) : (
        <>
          <U.DataTable
            rows={q.data.rows}
            id={(r) => r.person.key}
            columns={{
              المواطن: (r) => (
                <div>
                  {r.person.name}
                  <small>
                    {r.person.id} · {r.person.code}
                  </small>
                  <bdi>{r.op?.info.phone}</bdi>
                </div>
              ),
              الحساب: (r) => (
                <div>
                  <DebtSummaryCard o={r.op!} />
                </div>
              ),
              التفاصيل: (r) => (
                <button onClick={() => I(r.person.key)}>
                  {!admin && balance(r.op!).due
                    ? "الدفعات والتحصيل"
                    : "عرض التفاصيل"}
                </button>
              ),
            }}
          />
          <U.PaginationControls
            page={f.page}
            size={f.size}
            total={q.data.total}
            set={(page) => set({ page })}
          />
        </>
      )}
      {id && <RecordDialog {...{ batch, admin, id }} close={() => I("")} />}
    </section>
  );
}
function useWrite() {
  const client = useQueryClient(),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  return {
    error,
    busy,
    send: async (path: string, data: object, done: () => void) => {
      if (busy) return;
      B(true);
      E("");
      try {
        await request(path, {}, { device, ...data });
        await client.invalidateQueries();
        done();
      } catch (e) {
        E(message(e));
      } finally {
        B(false);
      }
    },
  };
}
export function ExpenseManager({
  batch,
  branch = "",
  options,
}: {
  batch: string;
  branch?: string;
  options: Catalog["options"];
}) {
  const [page, P] = useState(0),
    [row, R] = useState<Expense>(),
    [error, E] = useState(""),
    write = useWrite();
  const q = useQuery({
    queryKey: ["expenses", batch, branch, page],
    queryFn: () =>
      request<Page<Expense>>("/admin/ledger", {
        kind: "expenses",
        batch,
        branch,
        page,
        size: 25,
      }),
  });
  const report = useQuery({
    queryKey: ["summary", batch, branch],
    queryFn: () => api.stats(batch, branch),
  });
  const m = report.data?.money;
  const name = (id: string) =>
    options.find((x) => x.id === id)?.name || "مشترك للكشف";
  const send = (data: Expense) =>
    write.send("/admin/expense", { key: crypto.randomUUID(), data }, () =>
      R(undefined),
    );
  return (
    <>
      <section>
        <h2>الربح التشغيلي على أساس التحصيل</h2>
        <p>
          صافي الربح يساوي التحصيل الفعلي بعد خصم تكلفة تعبئة الجرار المستلمة
          والمصاريف. المديونيات غير محصّلة وتظهر منفصلة.
        </p>
        {branch && <p>لا تشمل هذه النقطة مصاريف الكشف المشتركة.</p>}
        {m ? (
          <div className="money">
            {[
              "التحصيل",
              "النقدي",
              "التحويلات",
              "المديونيات",
              "التعبئة",
              "المصاريف",
              "صافي الربح",
            ].map((x, i) => (
              <p key={x}>
                {x}
                <bdi>{m[i]?.toFixed(2)} ₪</bdi>
              </p>
            ))}
          </div>
        ) : report.isError ? (
          <U.ErrorState retry={report.refetch} />
        ) : (
          <U.LoadingSkeleton />
        )}
      </section>
      <section>
        <div className="line">
          <h2>المصاريف التشغيلية</h2>
          <U.AppButton
            onClick={() => {
              E("");
              R({
                id: crypto.randomUUID(),
                batch,
                branch: options.find((x) => x.name === branch)?.id || "",
                name: "",
                amount: 0,
                date: new Date().toISOString().slice(0, 10),
                version: 0,
                canceled: false,
              });
            }}
          >
            إضافة مصروف
          </U.AppButton>
        </div>
        {q.isError ? (
          <U.ErrorState retry={q.refetch} />
        ) : !q.data ? (
          <U.LoadingSkeleton />
        ) : (
          <>
            {!q.data.total && <U.EmptyState>لا توجد مصاريف</U.EmptyState>}
            <U.DataTable
              rows={q.data.rows}
              id={(r) => r.id}
              columns={{
                المصروف: (r) => r.name,
                التاريخ: (r) => r.date,
                النقطة: (r) => name(r.branch),
                المبلغ: (r) => money(r.amount),
                الإجراءات: (r) =>
                  r.canceled ? (
                    "ملغى"
                  ) : (
                    <U.FilterBar>
                      <button
                        onClick={() => {
                          E("");
                          R(r);
                        }}
                      >
                        تعديل
                      </button>
                      <button
                        disabled={write.busy}
                        onClick={() => {
                          if (confirm("إلغاء هذا المصروف مع حفظ تاريخه؟"))
                            void send({ ...r, canceled: true });
                        }}
                      >
                        إلغاء المصروف
                      </button>
                    </U.FilterBar>
                  ),
              }}
            />
            <U.PaginationControls
              page={page}
              size={25}
              total={q.data.total}
              set={P}
            />
          </>
        )}
        {write.error && <p role="alert">{write.error}</p>}
        {row && (
          <U.Modal title="بيانات المصروف" close={() => R(undefined)}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                try {
                  const amount = cents(String(d.get("amount")));
                  if (!amount) throw new Rule("أدخل مبلغًا موجبًا");
                  void send({
                    ...row,
                    name: String(d.get("name")),
                    date: String(d.get("date")),
                    branch: String(d.get("branch")),
                    amount,
                  });
                } catch (x) {
                  E(x instanceof Rule ? x.message : "تحقق من المبلغ");
                }
              }}
            >
              <label>
                بيان المصروف
                <input name="name" required defaultValue={row.name} />
              </label>
              <label>
                المبلغ بالشيكل
                <input
                  name="amount"
                  required
                  inputMode="decimal"
                  defaultValue={row.amount / 100 || ""}
                />
              </label>
              <label>
                التاريخ
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={row.date}
                />
              </label>
              <label>
                نقطة التوزيع
                <select name="branch" defaultValue={row.branch}>
                  <option value="">مشترك للكشف</option>
                  {options.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <p role="alert">{error || write.error}</p>
              <U.AppButton type="submit" loading={write.busy}>
                حفظ المصروف
              </U.AppButton>
            </form>
          </U.Modal>
        )}
      </section>
    </>
  );
}
type Conflict = Command & {
  name: string;
  reason: string;
  resolved: boolean;
  note?: string;
  server?: Operation;
};
export function ConflictReviewPanel({ batch }: { batch: string }) {
  const [page, P] = useState(0),
    [item, I] = useState<Conflict>(),
    write = useWrite();
  const q = useQuery({
    queryKey: ["conflicts", batch, page],
    queryFn: () =>
      request<Page<Conflict>>("/admin/ledger", {
        kind: "conflicts",
        batch,
        page,
        size: 25,
      }),
  });
  return (
    <section>
      <h2>تعارضات المزامنة لهذا الكشف</h2>
      {q.isError ? (
        <U.ErrorState retry={q.refetch} />
      ) : !q.data ? (
        <U.LoadingSkeleton />
      ) : (
        <>
          {!q.data.total && <p>لا توجد تعارضات مسجلة</p>}
          {q.data.rows.map((x) => (
            <button key={x.key} onClick={() => I(x)}>
              {x.name} · {actions[x.action]} ·{" "}
              {x.resolved ? "تمت المراجعة" : "يحتاج مراجعة"}
            </button>
          ))}
          {!!q.data.total && (
            <U.PaginationControls
              page={page}
              size={25}
              total={q.data.total}
              set={P}
            />
          )}
        </>
      )}
      {item && (
        <U.Modal title={item.name} close={() => I(undefined)}>
          <p>
            {item.reason} · الموظف {item.actor} · {item.at}
          </p>
          <h2>الطلب المحلي</h2>
          <p>
            {actions[item.action]} {item.info?.name} {item.info?.phone}{" "}
            {item.payment && money(item.payment.amount)} {item.payment?.sender}
          </p>
          {item.photo && <Picture id={item.photo} admin />}
          {item.server && (
            <>
              <h2>السجل المعتمد عند التعارض</h2>
              <DebtSummaryCard o={item.server} />
              {item.server.photo && <Picture id={item.server.photo} admin />}
            </>
          )}
          <details>
            <summary>كامل بيانات المراجعة</summary>
            <pre dir="ltr">{JSON.stringify(item, null, 2)}</pre>
          </details>
          {item.resolved ? (
            <p>{item.note}</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const note = new FormData(e.currentTarget).get("note");
                if (
                  confirm(
                    "اعتماد سجل الخادم وأرشفة الطلب المحلي دون احتساب مبالغه؟",
                  )
                )
                  void write.send(
                    "/admin/resolve",
                    { id: item.key, key: crypto.randomUUID(), note },
                    () => I(undefined),
                  );
              }}
            >
              <p>
                تحقق ميدانيًا من الجرة والدفعات وصحح أي فرق قبل الاعتماد. تبقى
                النسخة المتعارضة محفوظة ولا تُدمج تلقائيًا.
              </p>
              <label>
                نتيجة المراجعة
                <textarea required name="note" />
              </label>
              <p role="alert">{write.error}</p>
              <U.AppButton type="submit" loading={write.busy}>
                اعتماد سجل الخادم وحفظ النسخة المتعارضة
              </U.AppButton>
            </form>
          )}
        </U.Modal>
      )}
    </section>
  );
}
type ProvisionalRow = { key:string; name:string; national:string; phone:string; branch:string; batch:string; notes:string; photo:string; at:string; reviewed:boolean; reviewNote?:string };
export function ProvisionalReview({batch}:{batch:string}) {
  const [page,P]=useState(0), [item,I]=useState<ProvisionalRow>(), write=useWrite();
  const q=useQuery({queryKey:["provisionals",batch,page],queryFn:()=>request<Page<ProvisionalRow>>("/admin/ledger",{kind:"provisionals",batch,page,size:25})});
  return <section><h2>الاستلامات المؤقتة للمراجعة</h2><p>لا تُحتسب هذه التسجيلات تلقائيًا في الكشف أو الحسابات.</p>
    {q.isError?<U.ErrorState retry={q.refetch}/>:!q.data?<U.LoadingSkeleton/>:<>{!q.data.total&&<p>لا توجد استلامات مؤقتة</p>}{q.data.rows.map(x=><button key={x.key} onClick={()=>I(x)}>{x.name} · {x.national} · {x.reviewed?"تمت المراجعة":"بانتظار المراجعة"}</button>)}<U.PaginationControls page={page} size={25} total={q.data.total} set={P}/></>}
    {item&&<U.Modal title={item.name} close={()=>I(undefined)}><p>الهوية {item.national} · الهاتف {item.phone} · نقطة التوزيع {item.branch}</p><p>{item.notes}</p><Picture id={item.photo} admin/>{item.reviewed?<p>نتيجة المراجعة {item.reviewNote}</p>:<form onSubmit={e=>{e.preventDefault();const note=String(new FormData(e.currentTarget).get("note")||"");void write.send("/admin/provisional-review",{id:item.key,key:crypto.randomUUID(),note},()=>I(undefined))}}><label>نتيجة المراجعة<textarea name="note" required maxLength={2000}/></label><p role="alert">{write.error}</p><U.AppButton type="submit" loading={write.busy}>حفظ المراجعة</U.AppButton></form>}</U.Modal>}
  </section>;
}
