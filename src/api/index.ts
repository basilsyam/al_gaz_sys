export * from "./contracts";
import { catalog, page, stats, type Service } from "./contracts";
import { request } from "./http";
import { localCatalog, localList } from "./offline";
export const api: Service = {
  catalog: async (role) =>
    role === "worker"
      ? localCatalog()
      : catalog.parse(await request("/catalog")),
  list: async (f) =>
    f.role === "worker"
      ? localList(f)
      : page.parse(await request("/beneficiaries", f)),
  stats: async (batch, branch) =>
    stats.parse(await request("/admin/summary", { batch, branch })),
};
