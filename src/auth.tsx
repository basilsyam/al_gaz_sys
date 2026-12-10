import { renew } from "./db/dexie";
import { run, pending, sync } from "./services/syncEngine";
import { current } from "./db/dexie";
import { bindOffline } from "./api/http";
import { useEffect, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Flame } from "lucide-react";
import { clear, login, logout, message, refresh, type User } from "./api/http";
import { mock } from "./api";
import { forget, restore, prepare } from "./api/offline";
import * as U from "./ui";
const schema = z.object({
  username: z.string().trim().min(1, "أدخل اسم المستخدم"),
  password: z.string().min(1, "أدخل كلمة المرور"),
});
function Login({
  enter,
  notice,
}: {
  enter: (u: User) => void;
  notice: string;
}) {
  const [visible, v] = useState(false),
    [error, set] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });
  return (
    <main className="login">
      <Flame />
      <h1>نظام إدارة توزيع الغاز</h1>
      <p>سجّل الدخول إلى حسابك</p>
      <form
        onSubmit={handleSubmit(async (x) => {
          try {
            await enter(await login(x.username, x.password));
          } catch (e) {
            set(message(e));
          }
        })}
      >
        <U.FormField label="اسم المستخدم" error={errors.username?.message}>
          <input autoComplete="username" {...register("username")} />
        </U.FormField>
        <U.FormField label="كلمة المرور" error={errors.password?.message}>
          <input
            autoComplete="current-password"
            type={visible ? "text" : "password"}
            {...register("password")}
          />
        </U.FormField>
        <button type="button" onClick={() => v(!visible)}>
          {visible ? "إخفاء" : "إظهار"} كلمة المرور
        </button>
        {(error || notice) && <p role="alert">{error || notice}</p>}
        <U.AppButton type="submit" loading={isSubmitting}>
          تسجيل الدخول
        </U.AppButton>
      </form>
      {mock && <small>بيئة تجريبية فقط. استخدم بيانات وهمية.</small>}
    </main>
  );
}
export function PermissionGuard({
  allowed,
  children,
}: {
  allowed: boolean;
  children: ReactNode;
}) {
  return allowed ? <>{children}</> : null;
}
export function RoleGuard({
  allowed,
  home,
  children,
}: {
  allowed: boolean;
  home: string;
  children: ReactNode;
}) {
  return allowed ? (
    <>{children}</>
  ) : (
    <main className="login">
      غير مصرح لك بالوصول إلى هذه الصفحة<Link to={home}>العودة للرئيسية</Link>
    </main>
  );
}
export function ProtectedRoute({
  children,
}: {
  children: (role: string, exit: () => void) => ReactNode;
}) {
  const [user, set] = useState<User | null>(),
    [notice, n] = useState(""),
    client = useQueryClient(),
    { pathname } = useLocation();
  function leave(reason: string) {
    clear();
    forget();
    client.clear();
    set(null);
    n(reason);
  }
  async function enter(u: User) {
    client.clear();
    n("");
    sync.notice = "";
    sync.error = "";
    try {
      await prepare(u);
      if (u.role === "BRANCH_WORKER") {
        await run(true);
        if (!current()) return;
      }
      set(u);
    } catch {
      const saved = await restore();
      if (
        saved?.id === u.id &&
        saved.role === "BRANCH_WORKER" &&
        u.role === "BRANCH_WORKER" &&
        saved.branchId === u.branchId
      )
        set(u);
      else leave("تعذر تجهيز الحساب. أعد تسجيل الدخول");
    }
  }
  useEffect(() => {
    let live = true;
    const expire = (e: Event) => leave((e as CustomEvent).detail);
    const check = () =>
      refresh()
        .then((u) => {
          if (live && user === undefined) enter(u);
        })
        .catch((e) => {
          if (live)
            void restore().then((u) => {
              if (u && !(e as { response?: unknown }).response) {
                bindOffline(u);
                set(u);
              } else leave(location.pathname === "/login" ? "" : message(e));
            });
        });
    if (localStorage.getItem("gas-out")) set(null);
    else if (!navigator.onLine)
      void restore().then((u) => {
        if (live) {
          if (u) bindOffline(u);
          set(u);
        }
      });
    else void check();
    const switched = (e: StorageEvent) => {
      if (e.key === "gas-session") location.reload();
    };
    window.addEventListener("storage", switched);
    window.addEventListener("expired", expire);
    const online = () => {
      if (!localStorage.getItem("gas-out"))
        void refresh()
          .then(() => {
            void run(true);
            return client.invalidateQueries();
          })
          .catch((e) => {
            if (e.response || !current()) leave(message(e));
          });
    };
    window.addEventListener("online", online);
    const timer = setInterval(() => {
      if (!navigator.onLine && location.pathname !== "/login")
        void restore().then((u) => {
          if (!u) leave("انتهت صلاحية الجلسة المحلية");
        });
      if (
        navigator.onLine &&
        location.pathname !== "/login" &&
        !localStorage.getItem("gas-out")
      )
        void refresh()
          .then(renew)
          .catch((e) => {
            if (e.response || !current()) leave(message(e));
          });
    }, 60000);
    return () => {
      live = false;
      window.removeEventListener("storage", switched);
      clearInterval(timer);
      window.removeEventListener("expired", expire);
      window.removeEventListener("online", online);
    };
  }, []);
  if (user === undefined) return <U.LoadingSkeleton />;
  if (!user)
    return pathname === "/login" ? (
      <Login enter={enter} notice={notice} />
    ) : (
      <Navigate replace to="/login" />
    );
  const role = user.role === "ADMIN" ? "admin" : "worker",
    home = role === "admin" ? "/admin/dashboard" : "/worker/home";
  if (["/", "/login", "/" + role].includes(pathname))
    return <Navigate replace to={home} />;
  return (
    <RoleGuard allowed={pathname.startsWith("/" + role + "/")} home={home}>
      {notice && <p role="status">{notice}</p>}
      {children(role, async () => {
        if (
          (await pending()) &&
          !confirm(
            "توجد عمليات لم تتم مزامنتها. ستبقى مشفرة على هذا الجهاز وتتطلب تسجيل الدخول بالحساب والنقطة نفسيهما لاستعادتها. هل تريد الخروج؟",
          )
        )
          return;
        leave("");
        void logout().catch(() =>
          n("تم الخروج محليًا فقط. تعذر إنهاء الجلسة لدى الخدمة."),
        );
      })}
    </RoleGuard>
  );
}
