import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { request, message } from "./api/http";
import { device } from "./db/dexie";
import type { Catalog } from "./api";

export function TransferOptions({ options }: { options: Catalog["transferOptions"] }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  async function change(data: object) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await request("/admin/transfer-option", {}, { ...data, key: crypto.randomUUID(), device });
      setName(""); await client.invalidateQueries({ queryKey: ["catalog"] });
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <section><h2>البنوك والمحافظ المتاحة</h2><p>تظهر هذه القائمة لجميع نقاط التوزيع عند تسجيل تحويل.</p>
    <form onSubmit={e => { e.preventDefault(); void change({ action: "add", name }); }}>
      <label>اسم البنك أو المحفظة<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
      <button className="primary" type="submit" disabled={busy}>إضافة</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {!options.length && <p>لا توجد بنوك أو محافظ مضافة.</p>}
    {options.map(x => <div className="line" key={x.id}><span>{x.name} · {x.active ? "نشط" : "غير نشط"}</span><button disabled={busy} onClick={() => void change({ action: "toggle", id: x.id })}>{x.active ? "تعطيل" : "تفعيل"}</button></div>)}
  </section>;
}
