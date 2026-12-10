import { directory } from "../db/dexie";
import type { Filter } from "./index";
export { localCatalog, prepare, restore, forget } from "../db/dexie";
export async function localList(f: Filter) {
  const rows = (await directory(f.batch))
    .map((r) => r.person)
    .filter(
      (r) =>
        (!f.status || r.status === f.status) &&
        [r.name, r.id, r.code, r.phone].some((x) =>
          x.toLowerCase().includes(f.q.toLowerCase()),
        ),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  if (f.desc) rows.reverse();
  const size = f.size || 20;
  return {
    total: rows.length,
    rows: rows.slice(f.page * size, (f.page + 1) * size),
  };
}
