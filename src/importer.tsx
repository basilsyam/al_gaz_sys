import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { batchSchema, validate } from "./validation";
import { change } from "./api/admin";
import { message } from "./api/http";
import * as U from "./ui";
export const fields = {
  name: "اسم الكشف",
  ref: "رقم الكشف (اختياري)",
  date: "تاريخ الكشف",
  weight: "وزن التعبئة بالكيلوغرام",
  cost: "تكلفة التعبئة للجرّة ₪",
  price: "سعر البيع للمواطن ₪",
};
export default function Importer() {
  const form = useForm({ resolver: zodResolver(batchSchema) }),
    nav = useNavigate(),
    client = useQueryClient();
  const [step, S] = useState(1),
    [file, F] = useState<File>(),
    [sheets, H] = useState<string[]>([]),
    [sheet, T] = useState(""),
    [rows, R] = useState<ReturnType<typeof validate>>([]),
    [error, E] = useState(""),
    [progress, P] = useState(""),
    [page, G] = useState(0),
    [only, O] = useState(false),
    [busy, B] = useState(false);
  const worker = useRef<Worker | null>(null),
    key = useRef(crypto.randomUUID()),
    lock = useRef(false);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    if (!file && !form.formState.isDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    const click = (e: MouseEvent) => {
      if (
        (e.target as Element).closest("a") &&
        !confirm("مغادرة الصفحة وفقدان بيانات الاستيراد؟")
      )
        e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", click, true);
    };
  }, [file, form.formState.isDirty]);
  function parse(name: string) {
    T(name);
    R([]);
    G(0);
    E("");
    P("جارٍ التحقق…");
    worker.current?.postMessage({ sheet: name });
  }
  function choose(f?: File) {
    worker.current?.terminate();
    key.current = crypto.randomUUID();
    F(f);
    H([]);
    T("");
    R([]);
    E("");
    P("");
    O(false);
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) return E("اختر ملفًا بصيغة xlsx فقط");
    P("جارٍ قراءة الملف…");
    const w = (worker.current = new Worker(
      new URL("./excel.worker.ts", import.meta.url),
      { type: "module" },
    ));
    w.onerror = () => {
      P("");
      E("تعذرت قراءة الملف");
    };
    w.onmessage = ({ data: d }) => {
      P(d.progress || "");
      if (d.error) E(d.error);
      if (d.sheets) {
        H(d.sheets);
        if (d.selected) parse(d.selected);
      }
      if (d.rows) {
        R(d.rows);
        if (!d.rows.length) E("لا توجد بيانات في الورقة");
      }
    };
    w.postMessage({ file: f });
  }
  const bad = rows.filter((r) => r.errors),
    shown = only ? bad : rows;
  async function save() {
    if (lock.current || bad.length || !rows.length) return;
    lock.current = true;
    B(true);
    E("");
    try {
      const result = await change({
        kind: "batches",
        action: "save",
        data: form.getValues(),
        rows,
        key: key.current,
      });
      await client.invalidateQueries();
      nav("/admin/batches/" + result.id, { replace: true });
    } catch (e) {
      E(message(e));
    } finally {
      lock.current = false;
      B(false);
    }
  }
  return (
    <section>
      <h2>رفع كشف حكومي جديد</h2>
      <p>
        الخطوة {step} من 3 ·{" "}
        {["بيانات الكشف", "رفع ملف Excel", "المعاينة والتأكيد"][step - 1]}
      </p>
      <form hidden={step !== 1} onSubmit={form.handleSubmit(() => S(2))}>
        {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
          <U.FormField
            key={k}
            label={fields[k]}
            error={form.formState.errors[k]?.message}
          >
            <input
              type={k === "date" ? "date" : "text"}
              inputMode={
                ["weight", "cost", "price"].includes(k) ? "decimal" : undefined
              }
              {...form.register(k)}
            />
          </U.FormField>
        ))}
        <U.AppButton type="submit">التالي</U.AppButton>
      </form>
      {step === 2 && (
        <>
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              choose(e.dataTransfer.files[0]);
            }}
          >
            اختر ملف الكشف الحكومي بصيغة Excel
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {file && (
            <p>
              {file.name} · {Math.ceil(file.size / 1024)} كيلوبايت{" "}
              <button onClick={() => choose()}>إزالة الملف</button>
            </p>
          )}
          {sheets.length > 0 && (
            <label>
              ورقة العمل
              <select
                value={sheet}
                disabled={!!progress}
                onChange={(e) => parse(e.target.value)}
              >
                <option disabled value="">
                  اختر الورقة
                </option>
                {sheets.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          <p role="status">{progress}</p>
          <U.AppButton
            disabled={!rows.length || !!progress}
            onClick={() => S(3)}
          >
            معاينة الكشف
          </U.AppButton>
        </>
      )}
      {step === 3 && (
        <>
          <h2>
            {form.getValues("name")} · {sheet}
          </h2>
          <p>
            إجمالي الصفوف {rows.length} · الصالحة {rows.length - bad.length} ·
            غير الصالحة {bad.length} · الهويات المكررة{" "}
            {new Set(rows.filter((r) => r.duplicate).map((r) => r.id)).size}
          </p>
          {!!bad.length && (
            <>
              <p role="alert">صحح الصفوف في الملف ثم أعد رفعه.</p>
              <button
                onClick={() => {
                  O(!only);
                  G(0);
                }}
              >
                {only ? "عرض الكل" : "عرض المشكلات فقط"}
              </button>
            </>
          )}
          <U.DataTable
            rows={shown.slice(page * 20, page * 20 + 20)}
            id={(r) => String(r.line)}
            columns={{
              الصف: (r) => r.line,
              الرمز: (r) => r.code,
              الهوية: (r) => r.id,
              الاسم: (r) => r.name,
              الجوال: (r) => <bdi>{r.phone}</bdi>,
              التحقق: (r) => r.errors || "صالح",
            }}
          />
          <U.PaginationControls page={page} set={G} total={shown.length} />
          <U.AppButton loading={busy} disabled={!!bad.length} onClick={save}>
            تأكيد رفع الكشف
          </U.AppButton>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {step > 1 && (
        <button
          disabled={busy}
          onClick={() => {
            S(step - 1);
            E("");
          }}
        >
          رجوع
        </button>
      )}
    </section>
  );
}
