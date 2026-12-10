import axios from "axios";
import { z } from "zod";
const base = z.object({
  id: z.string(),
  username: z.string(),
  fullName: z.string(),
  isActive: z.literal(true),
  phone: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const profile = z.discriminatedUnion("role", [
  base.extend({ role: z.literal("ADMIN") }),
  base.extend({
    role: z.literal("BRANCH_WORKER"),
    branchId: z.string().min(1),
    branchName: z.string(),
  }),
]);
export type User = z.infer<typeof profile>;
const auth = z.object({ access: z.string().min(1), user: profile });
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api/v1",
  timeout: 30000,
  withCredentials: true,
});
let access = "",
  identity = "",
  epoch = 0,
  controller = new AbortController(),
  flight: Promise<User> | undefined;
http.interceptors.request.use(
  (config) => {
    if (access && !["/login", "/refresh", "/logout"].includes(config.url || ""))
      config.headers.set("Authorization", "Bearer " + access);
    return config;
  },
  undefined,
  { synchronous: true },
);
export const message = (e: unknown) =>
  axios.isAxiosError(e)
    ? e.response?.data?.message || (import.meta.env.VITE_API_MODE !== "real" ? "تعذر الاتصال بالخدمة المحلية. تأكد من تشغيل خادم التطبيق ثم حاول مجددًا." : "تعذر الاتصال بالخدمة. تحقق من الاتصال وحاول مجددًا.")
    : e instanceof PublicError
      ? e.message
      : "تعذر إتمام الطلب";
export class PublicError extends Error {}
export function bindOffline(u: User) {
  identity = JSON.stringify(u);
}
export function clear() {
  epoch++;
  controller.abort();
  controller = new AbortController();
  access = "";
  identity = "";
  flight = undefined;
}
async function session(path: string, data: object = {}) {
  const n = epoch;
  const result = auth.parse(
    (await http.post(path, data, { signal: controller.signal })).data,
  );
  const key = JSON.stringify(result.user);
  if (n !== epoch || (identity && identity !== key))
    throw new PublicError("تغير الحساب، سجل الدخول مجددًا");
  identity = key;
  access = result.access;
  return result.user;
}
export function refresh() {
  return (flight ??= session("/refresh").finally(() => {
    flight = undefined;
  }));
}
export async function login(username: string, password: string) {
  clear();
  const u = await session("/login", { username, password });
  localStorage.removeItem("gas-out");
  localStorage.setItem("gas-session", crypto.randomUUID());
  return u;
}
export async function logout() {
  localStorage.setItem("gas-out", "1");
  localStorage.setItem("gas-session", crypto.randomUUID());
  clear();
  await http.post("/logout", {});
}
export async function request<T>(
  url: string,
  params: object = {},
  data?: object,
  signal?: AbortSignal,
): Promise<T> {
  const n = epoch;
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = access;
    try {
      const r = await http.request<T>({
        url,
        params,
        data,
        method: data ? "POST" : "GET",

        signal: signal
          ? AbortSignal.any([signal, controller.signal])
          : controller.signal,
      });
      if (n !== epoch) throw new Error();
      return r.data;
    } catch (e) {
      if (n !== epoch || !axios.isAxiosError(e) || e.response?.status !== 401)
        throw e;
      try {
        if (attempt) throw e;
        if (token === access) await refresh();
      } catch (reason) {
        if (n === epoch && (!axios.isAxiosError(reason) || reason.response))
          window.dispatchEvent(
            new CustomEvent("expired", { detail: message(reason) }),
          );
        throw reason;
      }
      if (data && url !== "/sync/key" && !("key" in data)) throw e;
    }
  }
  throw new Error();
}
