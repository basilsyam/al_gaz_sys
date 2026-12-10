import { RecordDialog, WorkerStats, ProvisionalForm } from "./field";
import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, digits, states, labels, type Person } from "./api";
import * as U from "./ui";
const schema = z.object({ q: z.string().max(100, "اكتب حتى ١٠٠ حرف") });
function Availability({ r }: { r: Person }) {
  return r.availability === "UNAVAILABLE_OTHER_BRANCH" ? (
    <U.StatusBadge tone="warn">
      تم تسجيل الاستلام في نقطة توزيع أخرى
    </U.StatusBadge>
  ) : r.status ? (
    <U.Cylinder status={r.status} />
  ) : null;
}
function Cards({ rows, open }: { rows: Person[]; open: (p: Person) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({
    count: rows.length,
    getScrollElement: () => ref.current,
    estimateSize: () => 148,
    overscan: 3,
  });
  return (
    <div ref={ref} style={{ maxHeight: "55dvh", overflow: "auto" }}>
      <div style={{ height: v.getTotalSize(), position: "relative" }}>
        {v.getVirtualItems().map((i) => {
          const r = rows[i.index];
          return (
            <div
              key={r.key}
              data-index={i.index}
              ref={v.measureElement}
              style={{ position: "absolute", top: i.start, width: "100%" }}
            >
              <button className="person" onClick={() => open(r)}>
                {r.name}
                <small>
                  الرمز {r.code} · الهوية {r.id}
                </small>
                <Availability r={r} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
export default function List({
  operations,
  role,
  batch,
  branch,
}: {
  operations?: string;
  role: string;
  batch: string;
  branch: string;
}) {
  const [status, s] = useState(""),
    [page, p] = useState(0),
    [desc, d] = useState(false),
    [person, open] = useState<Person>(), [provisional, setProvisional] = useState(false);
  const {
    register,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: { q: "" },
  });
  const [size, Z] = useState(role === "worker" ? 20 : 25);
  const f = {
    size,
    operations,
    role,
    batch,
    branch,
    q: digits(watch("q")).slice(0, 100),
    status,
    page,
    desc,
  };
  const result = useQuery({
    queryKey: ["people", f],
    queryFn: () => api.list(f),
  });
  const hint = "ابحث بالاسم أو رقم الهوية أو الرمز أو الجوال";
  return (
    <section>
      {role === "worker" && <WorkerStats batch={batch} />}
      <h2>البحث عن مواطن</h2>
      {!operations && <button onClick={()=>setProvisional(true)}>استلام مؤقت لشخص غير موجود في الكشف</button>}
      <U.SearchInput
        aria-label={hint}
        placeholder={hint}
        {...register("q", { onChange: () => p(0) })}
      />
      {errors.q && <small role="alert">{errors.q.message}</small>}
      <U.FilterBar>
        {role === "worker" ? (
          <U.Tabs
            items={["الكل", "بانتظار الاستلام", "تم الاستلام", "تم التسليم"]}
            value={["", ...states].indexOf(status)}
            set={(i) => {
              s(states[i - 1] || "");
              p(0);
            }}
          />
        ) : (
          <select
            aria-label="حالة الجرة"
            value={status}
            onChange={(e) => {
              s(e.target.value);
              p(0);
            }}
          >
            <option value="">كل الحالات</option>
            {states.map((x, i) => (
              <option key={x} value={x}>
                {labels[i]}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => {
            d(!desc);
            p(0);
          }}
        >
          الاسم {desc ? "↓" : "↑"}
        </button>
        {role === "admin" && (
          <select
            aria-label="عدد الصفوف"
            value={size}
            onChange={(e) => {
              Z(+e.target.value);
              p(0);
            }}
          >
            {[25, 50, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        )}
        <span role="status">{result.data?.total} نتيجة</span>
      </U.FilterBar>
      {result.isError ? (
        <U.ErrorState retry={result.refetch} />
      ) : !result.data ? (
        <U.LoadingSkeleton />
      ) : !result.data.total ? (
        <U.EmptyState>لم يتم العثور على مواطن مطابق</U.EmptyState>
      ) : (
        <>
          {role === "worker" ? (
            <Cards
              key={JSON.stringify(f)}
              rows={result.data.rows}
              open={open}
            />
          ) : (
            <U.DataTable
              rows={result.data.rows}
              id={(r) => r.key}
              columns={{
                المواطن: (r) => r.name,
                الرمز: (r) => r.code,
                الهوية: (r) => r.id,
                الحالة: (r) => <Availability r={r} />,
                التفاصيل: (r) => <button onClick={() => open(r)}>عرض</button>,
              }}
            />
          )}
          <U.PaginationControls
            size={size}
            page={page}
            total={result.data.total}
            set={p}
          />
        </>
      )}
      {person &&
        (person.availability === "UNAVAILABLE_OTHER_BRANCH" ? (
          <U.BottomSheet title={person.name} close={() => open(undefined)}>
            <Availability r={person} />
          </U.BottomSheet>
        ) : (
          <RecordDialog
            id={person.key}
            batch={batch}
            admin={role === "admin"}
            person={person}
            close={() => open(undefined)}
          />
        ))}
      {provisional && <ProvisionalForm batch={batch} admin={role === "admin"} close={()=>setProvisional(false)}/>}
    </section>
  );
}
