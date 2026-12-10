import { useQuery } from "@tanstack/react-query";
import {
  Users,
  Clock,
  PackageCheck,
  Package,
  CheckCircle,
  ArrowLeft,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "./api";
import * as U from "./ui";
export default function Dashboard({
  batch,
  branch,
}: {
  batch: string;
  branch: string;
}) {
  const q = useQuery({
    queryKey: ["summary", batch, branch],
    queryFn: () => api.stats(batch, branch),
  });
  if (q.isError) return <U.ErrorState retry={q.refetch} />;
  if (!q.data) return <U.LoadingSkeleton />;
  const [a, b, c] = q.data.counts,
    n = a + b + c;
  return (
    <>
      <div className="stats">
        {[
          "إجمالي المواطنين",
          "بانتظار الاستلام",
          "الجرار المستلمة",
          "مستلمة ولم تُسلّم",
          "الجرار المسلّمة",
        ].map((x, i) => (
          <U.StatCard
            key={x}
            label={x}
            icon={
              [
                <Users />,
                <Clock />,
                <PackageCheck />,
                <Package />,
                <CheckCircle />,
              ][i]
            }
          >
            {branch && i < 2 ? "—" : [n, a, b + c, b, c][i]}
          </U.StatCard>
        ))}
      </div>
      {branch && (
        <small>
          النسبة تخص الجرار المستلمة في النقطة. المواطنون بانتظار الاستلام غير
          مرتبطين بنقطة.
        </small>
      )}
      <div className="panels">
        <section>
          <h2>تقدّم التوزيع</h2>
          <div className="progress">
            <div
              aria-hidden
              className="ring"
              style={{
                background:
                  "conic-gradient(#0f766e 0 " +
                  (100 * c) / (n || 1) +
                  "%,#e5a232 0 " +
                  (100 * (b + c)) / (n || 1) +
                  "%,#e2e8f0 0)",
              }}
            >
              <div>
                {n ? Math.round((c * 100) / n) + "%" : "—"}
                <small>تم التسليم</small>
              </div>
            </div>
            <div>
              {["تم التسليم", "بانتظار التسليم", "بانتظار الاستلام"].map(
                (x, i) => (
                  <p key={x} className="line">
                    <span>
                      <i
                        style={{
                          background: ["#0f766e", "#e5a232", "#e2e8f0"][i],
                        }}
                      />
                      {x}
                    </span>
                    <b>{branch && i === 2 ? "—" : [c, b, a][i]}</b>
                  </p>
                ),
              )}
            </div>
          </div>
        </section>
        <section>
          <div className="line">
            <h2>الملخص المالي</h2>
            <small>بالشيكل ₪</small>
          </div>
          <div className="money">
            {[
              "إجمالي التحصيل",
              "نقدي",
              "تحويلات بنكية",
              "المديونيات",
              "تكاليف التعبئة",
              "المصاريف",
              "صافي الأرباح",
            ].map((x, i) => (
              <p key={x}>
                {x}
                <bdi>{q.data!.money[i]?.toLocaleString("en") ?? "—"}</bdi>
              </p>
            ))}
          </div>
          <small>
            الربح مبني على المبالغ المحصّلة. مصاريف الكشف المشتركة تظهر عند
            اختيار كل النقاط.
          </small>
        </section>
      </div>
      <section>
        <div className="line">
          <h2>أحدث عمليات التوزيع</h2>
          <Link
            to={
              "/admin/distribution?batch=" +
              batch +
              "&branch=" +
              encodeURIComponent(branch)
            }
          >
            عرض الكل <ArrowLeft />
          </Link>
        </div>
        {q.data.recent.length ? (
          <U.DataTable
            rows={q.data.recent}
            id={(r) => r.code}
            columns={{
              المواطن: (r) => r.name,
              "رمز الكشف": (r) => r.code,
              "نقطة التوزيع": (r) => r.branch,
              الحالة: (r) => <U.Cylinder status={r.status!} />,
            }}
          />
        ) : (
          <U.EmptyState>لا توجد عمليات</U.EmptyState>
        )}
      </section>
    </>
  );
}
