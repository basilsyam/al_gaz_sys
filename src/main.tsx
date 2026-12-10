import { SyncStatusBar } from "./field";
import { TransferOptions } from "./transfer-options";
import { Ledger, ExpenseManager, ConflictReviewPanel, ProvisionalReview } from "./ledger";
import { UpdateNotice, PWAInstallPrompt } from "./update";
import { Flame } from "lucide-react";
import { createRoot } from "react-dom/client";
import { lazy, Suspense, useState } from "react";
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  LayoutDashboard,
  Files,
  MapPin,
  Users,
  Package,
  Wallet,
  ChartColumn,
  History,
  Settings,
  Menu,
  House,
  Ellipsis,
} from "lucide-react";
import { api, mock } from "./api";
import { request } from "./api/http";
import * as U from "./ui";
import "@fontsource-variable/cairo/index.css";
import "./style.css";
const Dashboard = lazy(() => import("./dashboard")),
  List = lazy(() => import("./list"));
const client = new QueryClient({
  defaultOptions: {
    queries: {
      refetchInterval: 30000,
      staleTime: 10000,
      retry: 1,
      networkMode: "always",
    },
  },
});
const admin = [
  ["dashboard", "لوحة التحكم", LayoutDashboard],
  ["batches", "الكشوفات الحكومية", Files],
  ["branches", "نقاط التوزيع", MapPin],
  ["employees", "الموظفون", Users],
  ["distribution", "عمليات التوزيع", Package],
  ["debts", "التحصيل والمديونيات", Wallet],
  ["financials", "المصاريف والأرباح", ChartColumn],
  ["audit", "سجل التدقيق", History],
  ["settings", "الإعدادات", Settings],
] as const;
const worker = [
  ["home", "الرئيسية", House],
  ["batches", "الكشوفات", Files],
  ["debts", "التحصيل", Wallet],
  ["more", "المزيد", Ellipsis],
] as const;
import { ProtectedRoute, PermissionGuard } from "./auth";
import type { Kind } from "./api/admin";
const Manage = lazy(() => import("./manage"));
function Shell({ role, logout }: { role: string; logout: () => void }) {
  const w = role === "worker",
    nav = w ? worker : admin;
  const [initialBatch, pin] = useState("");
  const [fold, toggle] = useState(false),
    [drawer, show] = useState(false);
  const [params, set] = useSearchParams(),
    [, , path, detail, extra] = useLocation().pathname.split("/");
  const q = useQuery({
    queryKey: ["catalog", role],
    queryFn: () => api.catalog(role),
    refetchInterval: 15000,
    structuralSharing: true,
  });
  const first =
    q.data?.batches.find((x) => x.status === "مفتوح")?.id ||
    q.data?.batches[0]?.id;
  if (!initialBatch && first) pin(first);
  if (!path) return <Navigate replace to={nav[0][0]} />;
  if (q.isError)
    return (
      <>
        {w && <SyncStatusBar />}
        <U.ErrorState retry={q.refetch} />
        <button onClick={logout}>تسجيل الخروج</button>
      </>
    );
  if (!q.data) return <U.LoadingSkeleton />;
  const { batches, branches, name } = q.data;
  const selected = batches.find(
    (b) =>
      b.id ===
      ((path === "batches" && detail !== "new" && detail) ||
        params.get("batch") ||
        initialBatch ||
        batches.find((x) => x.status === "مفتوح")?.id ||
        batches[0]?.id),
  );
  const batch = selected?.id || "",
    branch = w ? "" : params.get("branch") || "",
    title = nav.find((x) => x[0] === path)?.[1];
  const url = (page: string, id = batch) =>
    "/" +
    role +
    "/" +
    page +
    "?batch=" +
    encodeURIComponent(id) +
    "&branch=" +
    encodeURIComponent(branch);
  const links = (
    <nav>
      {nav.map(([key, label, Icon]) => (
        <NavLink
          key={key}
          title={label}
          aria-label={label}
          to={url(key)}
          onClick={() => show(false)}
        >
          <Icon />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
  const exit = <button onClick={logout}>تسجيل الخروج</button>;
  const content = (
    <>
      <header>
        {!w && (
          <U.IconButton
            label="قائمة التنقل"
            onClick={() =>
              matchMedia("(max-width:900px)").matches
                ? show(true)
                : toggle(!fold)
            }
          >
            <Menu />
          </U.IconButton>
        )}
        <b>{w ? q.data.branch : title}</b>
        <U.OfflineBadge />
        <U.DropdownMenu label={name}>
          <p>
            {name} ·{" "}
            {w ? "موظف نقطة التوزيع · " + q.data.branch : "الموزع المعتمد"}
          </p>
          {exit}
        </U.DropdownMenu>
      </header>
      <UpdateNotice />
      <PWAInstallPrompt />
      {w && <SyncStatusBar />}
      <main>
        <small>{mock ? "بيانات تجريبية" : ""}</small>
        <div className="line heading">
          <h1>{w && path === "home" ? "توزيع الغاز" : title}</h1>
          <U.FilterBar>
            {detail !== "new" && (
              <U.BatchSelector
                items={batches}
                id={batch}
                set={(id) =>
                  detail && path === "batches"
                    ? location.assign(url("batches/" + id, id))
                    : set({ batch: id, branch })
                }
              />
            )}
            {!w &&
              ["dashboard", "distribution", "debts", "financials"].includes(
                path,
              ) && (
                <select
                  aria-label="نقطة التوزيع"
                  value={branch}
                  onChange={(e) => set({ batch, branch: e.target.value })}
                >
                  <option value="">كل نقاط التوزيع</option>
                  {branches.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              )}
          </U.FilterBar>
        </div>
        {selected?.status === "مغلق" && detail !== "new" && (
          <section>هذا الكشف مغلق ولا يمكن تسجيل استلام جرار جديدة.</section>
        )}
        <Suspense fallback={<U.LoadingSkeleton />}>
          <div
            key={JSON.stringify([
              role,
              path,
              detail,
              detail === "new" ? "" : batch,
              branch,
            ])}
          >
            {!title || extra ? (
              <U.EmptyState>الصفحة غير متاحة</U.EmptyState>
            ) : !w &&
              ["batches", "branches", "employees", "audit"].includes(path) ? (
              <PermissionGuard allowed={!w}>
                <>
                  {path === "audit" && <><ProvisionalReview batch={batch}/><ConflictReviewPanel batch={batch} /></>}
                  <Manage
                    kind={path as Kind}
                    batch={batch}
                    detail={detail}
                    options={q.data.options}
                  />
                </>
              </PermissionGuard>
            ) : path === "batches" && !detail ? (
              <>
                {["مفتوح", "مغلق"].map((state) => (
                  <section key={state}>
                    <h2>
                      {state === "مفتوح"
                        ? "الكشوفات المفتوحة"
                        : "الكشوفات المغلقة"}
                    </h2>
                    {batches
                      .filter((x) => x.status === state)
                      .map((x) => (
                        <Link key={x.id} to={url("batches/" + x.id, x.id)}>
                          {x.name} · {x.weight} كغم · {x.price} ₪
                        </Link>
                      ))}
                  </section>
                ))}
              </>
            ) : ["more", "settings"].includes(path) ? (
              <section>
                <p>
                  {name} · {w ? q.data.branch : "مدير النظام"}
                </p>
                {exit}
                {!w && path === "settings" && <TransferOptions options={q.data.transferOptions} />}
                {mock && !w && path === "settings" && (
                  <div style={{ marginTop: 16 }}>
                    <U.AppButton
                      variant="danger"
                      onClick={async () => {
                        if (
                          !confirm(
                            "سيتم إعادة ضبط بيانات المحاكاة التجريبية فقط. لن تُحذف العمليات المعلّقة المحفوظة محليًا في IndexedDB، ولكن قد تتعارض مع البيانات المعاد ضبطها. هل تريد المتابعة؟",
                          )
                        )
                          return;
                        await request("/admin/mock/reset", {}, {});
                        location.reload();
                      }}
                    >
                      إعادة ضبط بيانات المحاكاة
                    </U.AppButton>
                  </div>
                )}
              </section>
            ) : !selected ? (
              <U.EmptyState>الكشف غير متاح</U.EmptyState>
            ) : path === "debts" ? (
              <Ledger batch={batch} branch={branch} admin={!w} />
            ) : path === "financials" && !w ? (
              <ExpenseManager
                batch={batch}
                branch={branch}
                options={q.data.options}
              />
            ) : path === "dashboard" ? (
              <>
                <List role="admin" batch={batch} branch="" />
                <Dashboard {...{ batch, branch }} />
              </>
            ) : ["home", "distribution", "batches"].includes(path) ? (
              <List
                operations={path === "distribution" ? "yes" : undefined}
                {...{ role, batch, branch: path === "batches" ? "" : branch }}
              />
            ) : (
              <U.EmptyState>الصفحة غير متاحة.</U.EmptyState>
            )}
          </div>
        </Suspense>
      </main>
    </>
  );
  return w ? (
    <WorkerLayout>
      {content}
      {links}
    </WorkerLayout>
  ) : (
    <AdminLayout folded={fold}>
      <aside>
        <h2>
          <Flame />
          <span>إدارة توزيع الغاز</span>
        </h2>
        {links}
      </aside>
      {drawer && (
        <U.Drawer title="إدارة توزيع الغاز" close={() => show(false)}>
          {links}
        </U.Drawer>
      )}
      <div className="body">{content}</div>
    </AdminLayout>
  );
}
function AdminLayout({
  children,
  folded,
}: {
  children: React.ReactNode;
  folded: boolean;
}) {
  return <div className={folded ? "admin folded" : "admin"}>{children}</div>;
}
function WorkerLayout({ children }: { children: React.ReactNode }) {
  return <div className="worker">{children}</div>;
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <ProtectedRoute>
        {(role, logout) => <Shell key={role} role={role} logout={logout} />}
      </ProtectedRoute>
    </BrowserRouter>
  </QueryClientProvider>,
);
