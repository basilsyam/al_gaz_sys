import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  Clock,
  Package,
  CheckCircle,
  Inbox,
  Wifi,
  WifiOff,
  Search,
  X,
} from "lucide-react";
import { labels, states, type Catalog, type Person } from "./api";
type Child = { children: ReactNode };
export function AppButton({
  variant = "primary",
  loading,
  disabled,
  children,
  ...p
}: ComponentProps<"button"> & { variant?: string; loading?: boolean }) {
  return (
    <button
      type="button"
      className={variant}
      disabled={disabled || loading}
      {...p}
    >
      {loading ? "يرجى الانتظار…" : children}
    </button>
  );
}
export function IconButton({
  label,
  ...p
}: ComponentProps<"button"> & { label: string }) {
  return <AppButton variant="ghost" aria-label={label} title={label} {...p} />;
}
export function TextInput(p: ComponentProps<"input">) {
  return <input {...p} />;
}
export function NumberInput(p: ComponentProps<"input">) {
  return <TextInput inputMode="decimal" dir="ltr" {...p} />;
}
export function DateField(p: ComponentProps<"input">) {
  return <TextInput type="date" {...p} />;
}
export function Checkbox(p: ComponentProps<"input">) {
  return <TextInput type="checkbox" {...p} />;
}
export function TextArea(p: ComponentProps<"textarea">) {
  return <textarea {...p} />;
}
export function SelectField(p: ComponentProps<"select">) {
  return <select {...p} />;
}
export function RadioGroup(p: ComponentProps<"fieldset">) {
  return <fieldset {...p} />;
}
export function FormField({
  label,
  error,
  children,
}: Child & { label: string; error?: string }) {
  return (
    <label>
      {label}
      {children}
      {error && <small role="alert">{error}</small>}
    </label>
  );
}
export function SearchInput(p: ComponentProps<"input">) {
  return (
    <div className="search">
      <Search />
      <TextInput type="search" {...p} />
    </div>
  );
}
export function Card({ children }: Child) {
  return <section>{children}</section>;
}
export function PageHeader({ children }: Child) {
  return <h1>{children}</h1>;
}
export function SectionHeader({ children }: Child) {
  return <h2>{children}</h2>;
}
export function StatCard({
  label,
  children,
  icon,
}: Child & { label: string; icon: ReactNode }) {
  return (
    <Card>
      <div className="line">
        {label}
        {icon}
      </div>
      <strong>{children}</strong>
    </Card>
  );
}
export function StatusBadge({
  tone = "",
  children,
}: Child & { tone?: string }) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function Cylinder({
  status,
}: {
  status: NonNullable<Person["status"]>;
}) {
  const i = states.indexOf(status),
    Icon = [Clock, Package, CheckCircle][i];
  return (
    <StatusBadge tone={["", "warn", "ok"][i]}>
      <Icon />
      {labels[i]}
    </StatusBadge>
  );
}
export function LoadingSkeleton() {
  return (
    <div role="status" className="loading">
      جارٍ تحميل البيانات…
    </div>
  );
}
export function EmptyState({ children }: Child) {
  return (
    <div className="empty">
      <Inbox />
      {children}
    </div>
  );
}
export function ErrorState({ retry }: { retry: () => void }) {
  return (
    <section role="alert">
      تعذر تحميل البيانات. <AppButton onClick={retry}>إعادة المحاولة</AppButton>
    </section>
  );
}
export function Modal({
  children,
  close,
  title,
  kind = "",
}: Child & { close: () => void; title: string; kind?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className={kind} aria-label={title} onCancel={close}>
      <div className="line">
        <h2>{title}</h2>
        <IconButton label="إغلاق" onClick={close}>
          <X />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
export function Drawer(p: ComponentProps<typeof Modal>) {
  return <Modal {...p} kind="drawer" />;
}
export function BottomSheet(p: ComponentProps<typeof Modal>) {
  return <Modal {...p} kind="sheet" />;
}
export function ConfirmDialog({
  confirm,
  ...p
}: ComponentProps<typeof Modal> & { confirm: () => void }) {
  return (
    <Modal {...p}>
      {p.children}
      <AppButton variant="danger" onClick={confirm}>
        تأكيد
      </AppButton>
      <AppButton variant="ghost" onClick={p.close}>
        إلغاء
      </AppButton>
    </Modal>
  );
}
export function DropdownMenu({ label, children }: Child & { label: string }) {
  return (
    <details
      onKeyDown={(e) => {
        if (e.key === "Escape") e.currentTarget.open = false;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.open = false;
      }}
    >
      <summary>{label}</summary>
      <section>{children}</section>
    </details>
  );
}
export function Toast({ children }: Child) {
  return <div role="status">{children}</div>;
}
export function FilterBar({ children }: Child) {
  return <div className="filters">{children}</div>;
}
export function Tabs({
  items,
  value,
  set,
}: {
  items: string[];
  value: number;
  set: (i: number) => void;
}) {
  return (
    <FilterBar>
      {items.map((x, i) => (
        <AppButton
          key={x}
          variant={i === value ? "primary" : "outline"}
          aria-pressed={i === value}
          onClick={() => set(i)}
        >
          {x}
        </AppButton>
      ))}
    </FilterBar>
  );
}
export function OfflineBadge() {
  const [online, set] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => set(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return (
    <StatusBadge tone={online ? "ok" : "warn"}>
      {online ? <Wifi /> : <WifiOff />}
      {online ? "متصل" : "غير متصل"}
    </StatusBadge>
  );
}
export function SyncStatusBar({ children }: Child) {
  return (
    <div role="status">
      <OfflineBadge /> {children}
    </div>
  );
}
export function BatchSelector({
  items,
  id,
  set,
}: {
  items: Catalog["batches"];
  id: string;
  set: (id: string) => void;
}) {
  return (
    <select
      aria-label="الكشف الحكومي"
      value={id}
      onChange={(e) => set(e.target.value)}
    >
      {items.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name} · {b.status} · {b.weight} كغم · {b.price} ₪
        </option>
      ))}
    </select>
  );
}
export function PaginationControls({
  size = 20,
  page,
  total,
  set,
}: {
  page: number;
  total: number;
  size?: number;
  set: (p: number) => void;
}) {
  return (
    <div className="line">
      <button disabled={!page} onClick={() => set(page - 1)}>
        السابق
      </button>
      {page + 1} / {Math.max(1, Math.ceil(total / size))}
      <button
        disabled={(page + 1) * size >= total}
        onClick={() => set(page + 1)}
      >
        التالي
      </button>
    </div>
  );
}
export function DataTable<T>({
  rows,
  columns,
  id,
}: {
  rows: T[];
  columns: Record<string, (r: T) => ReactNode>;
  id: (r: T) => string;
}) {
  return (
    <table>
      <thead>
        <tr>
          {Object.keys(columns).map((x) => (
            <th key={x}>{x}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={id(r)}>
            {Object.entries(columns).map(([k, render]) => (
              <td key={k} data-label={k}>
                {render(r)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
