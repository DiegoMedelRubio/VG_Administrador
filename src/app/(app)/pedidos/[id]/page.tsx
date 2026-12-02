"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageLoader, Field, Badge } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { uploadPrivateFile, signedUrl } from "@/lib/upload";
import { eur, fmtDate, fmtDateTime, fmtDuration, meters, today } from "@/lib/format";
import { computeEconomics } from "@/lib/economics";
import { ORDER_STATUS_META, EXPENSE_CAT_META } from "@/lib/utils";
import type {
  Order,
  OrderItem,
  Expense,
  OrderFile,
  TimeEntry,
  Invoice,
  GarmentModel,
  Client,
  OrderStatus,
  FileKind,
} from "@/lib/types";
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Plus,
  Package,
  Receipt,
  FileText,
  Clock,
  Paperclip,
  Download,
  Sparkles,
  Image as ImageIcon,
  Scissors,
} from "lucide-react";
import { downloadFile } from "@/lib/utils";

const FILE_KINDS: { value: FileKind; label: string; icon: React.ReactNode }[] = [
  { value: "diseno", label: "Diseño", icon: <ImageIcon size={14} /> },
  { value: "dtf", label: "DTF", icon: <Scissors size={14} /> },
  { value: "factura_proveedor", label: "Factura proveedor", icon: <Receipt size={14} /> },
  { value: "otro", label: "Otro", icon: <Paperclip size={14} /> },
];

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [files, setFiles] = useState<OrderFile[]>([]);
  const [times, setTimes] = useState<TimeEntry[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [models, setModels] = useState<GarmentModel[]>([]);
  const [clients, setClients] = useState<Client[]>([]);

  const [editOpen, setEditOpen] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [expOpen, setExpOpen] = useState(false);
  const [tab, setTab] = useState("prendas");

  const load = useCallback(async () => {
    const [o, i, e, f, t, inv, m, c] = await Promise.all([
      supabase.from("orders").select("*, client:clients(*)").eq("id", id).single(),
      supabase.from("order_items").select("*").eq("order_id", id).order("position"),
      supabase.from("expenses").select("*").eq("order_id", id).order("expense_date"),
      supabase.from("order_files").select("*").eq("order_id", id).order("created_at"),
      supabase
        .from("time_entries")
        .select("*")
        .eq("order_id", id)
        .not("end_time", "is", null)
        .order("start_time", { ascending: false }),
      supabase.from("invoices").select("*").eq("order_id", id).order("created_at"),
      supabase.from("garment_models").select("*").order("name"),
      supabase.from("clients").select("id,name").order("name"),
    ]);
    setOrder((o.data as Order) ?? null);
    setItems((i.data as OrderItem[]) ?? []);
    setExpenses((e.data as Expense[]) ?? []);
    setFiles((f.data as OrderFile[]) ?? []);
    setTimes((t.data as TimeEntry[]) ?? []);
    setInvoices((inv.data as Invoice[]) ?? []);
    setModels((m.data as GarmentModel[]) ?? []);
    setClients((c.data as Client[]) ?? []);
    setLoading(false);
  }, [id, supabase]);

  useEffect(() => {
    load();
  }, [load]);

  const eco = useMemo(() => computeEconomics(items, expenses), [items, expenses]);
  const totalSeconds = useMemo(
    () => times.reduce((s, t) => s + (t.duration_seconds || 0), 0),
    [times],
  );

  async function changeStatus(status: OrderStatus) {
    setOrder((o) => (o ? { ...o, status } : o));
    await supabase.from("orders").update({ status }).eq("id", id);
  }

  async function deleteItem(it: OrderItem) {
    await supabase.from("order_items").delete().eq("id", it.id);
    load();
  }
  async function deleteExpense(x: Expense) {
    await supabase.from("expenses").delete().eq("id", x.id);
    load();
  }
  async function deleteFile(f: OrderFile) {
    const ok = await confirm({ message: "¿Eliminar este archivo?", danger: true, confirmLabel: "Eliminar" });
    if (!ok) return;
    await supabase.from("order_files").delete().eq("id", f.id);
    load();
  }
  async function openFile(f: OrderFile) {
    if (!f.file_url) return;
    const url = await signedUrl(supabase, f.file_url);
    if (url) window.open(url, "_blank");
  }

  async function uploadKind(kind: FileKind, file: File) {
    try {
      const { path } = await uploadPrivateFile(supabase, file, `pedidos/${id}`);
      const {
        data: { user },
      } = await supabase.auth.getUser();
      await supabase.from("order_files").insert({
        user_id: user?.id,
        order_id: id,
        kind,
        file_url: path,
        file_name: file.name,
      });
      toast("Archivo subido");
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error", "error");
    }
  }

  async function removeOrder() {
    const ok = await confirm({
      message: `¿Eliminar el pedido "${order?.title}" y todo lo asociado? No se puede deshacer.`,
      danger: true,
      confirmLabel: "Eliminar pedido",
    });
    if (!ok) return;
    await supabase.from("orders").delete().eq("id", id);
    toast("Pedido eliminado");
    router.push("/pedidos");
  }

  function exportOrder() {
    const payload = {
      _type: "vilgoa_order",
      _version: 1,
      order: {
        title: order?.title,
        reference: order?.reference,
        status: order?.status,
        order_date: order?.order_date,
        due_date: order?.due_date,
        notes: order?.notes,
        client: order?.client
          ? { name: order.client.name, nif: order.client.nif, email: order.client.email }
          : null,
      },
      items: items.map((i) => ({
        description: i.description,
        size: i.size,
        quantity: i.quantity,
        unit_cost: i.unit_cost,
        unit_price: i.unit_price,
      })),
      expenses: expenses.map((e) => ({
        category: e.category,
        description: e.description,
        amount: e.amount,
        expense_date: e.expense_date,
        dtf_meters: e.dtf_meters,
      })),
      economics: eco,
    };
    downloadFile(
      `pedido-${(order?.title ?? "vilgoa").replace(/\s+/g, "-").toLowerCase()}.json`,
      JSON.stringify(payload, null, 2),
    );
  }

  if (loading) return <PageLoader />;
  if (!order)
    return (
      <div className="card p-10 text-center text-muted">
        Pedido no encontrado.{" "}
        <Link href="/pedidos" className="text-accent hover:underline">
          Volver
        </Link>
      </div>
    );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <Link
          href="/pedidos"
          className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft size={16} /> Pedidos
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{order.title}</h1>
            <p className="mt-1 text-sm text-muted">
              {order.client?.name ?? "Sin cliente"}
              {order.reference ? ` · ${order.reference}` : ""} · {fmtDate(order.order_date)}
              {order.due_date ? ` · entrega ${fmtDate(order.due_date)}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={order.status}
              onChange={(e) => changeStatus(e.target.value as OrderStatus)}
              className={`chip cursor-pointer border-0 ${ORDER_STATUS_META[order.status]?.cls}`}
            >
              {Object.entries(ORDER_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <button onClick={() => setEditOpen(true)} className="btn-soft">
              <Pencil size={15} /> Editar
            </button>
          </div>
        </div>
      </div>

      {/* Economía */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Ingresos" value={eur(eco.revenue)} className="text-ink" />
        <Stat label="Costes" value={eur(eco.cost)} className="text-bad" />
        <Stat
          label="Beneficio"
          value={eur(eco.profit)}
          className={eco.profit >= 0 ? "text-good" : "text-bad"}
          sub={`${eco.margin.toFixed(0)}% margen`}
        />
        <Stat label="Tiempo" value={fmtDuration(totalSeconds)} className="text-accent" />
      </div>

      {/* Pestañas */}
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-white/[0.04] p-1">
        {(
          [
            ["prendas", "Prendas", items.length],
            ["gastos", "Gastos", expenses.length],
            ["archivos", "Archivos", files.length],
            ["facturas", "Facturas", invoices.length],
            ["tiempo", "Tiempo", times.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
              tab === key ? "bg-card text-ink shadow-soft" : "text-muted hover:text-ink"
            }`}
          >
            {label}
            {count > 0 && (
              <span className="rounded-full bg-white/10 px-1.5 text-[11px] tabular-nums text-muted">
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Prendas */}
      {tab === "prendas" && (
        <Section
          title="Prendas"
          icon={<Package size={16} />}
          action={
            <button className="btn-soft text-xs" onClick={() => setItemOpen(true)}>
              <Plus size={14} /> Añadir
            </button>
          }
        >
          {items.length === 0 ? (
            <Empty text="Sin prendas. Añade las que lleva este pedido." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-faint">
                    <th className="pb-2 font-medium">Prenda</th>
                    <th className="pb-2 font-medium">Talla</th>
                    <th className="pb-2 text-right font-medium">Uds</th>
                    <th className="pb-2 text-right font-medium">Coste</th>
                    <th className="pb-2 text-right font-medium">PVP</th>
                    <th className="pb-2 text-right font-medium">Subtotal</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/[0.06]">
                  {items.map((it) => (
                    <tr key={it.id} className="group">
                      <td className="py-2.5">{it.description}</td>
                      <td className="py-2.5 text-muted">{it.size || "—"}</td>
                      <td className="py-2.5 text-right tabular-nums">{it.quantity}</td>
                      <td className="py-2.5 text-right tabular-nums text-muted">
                        {eur(it.unit_cost)}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">{eur(it.unit_price)}</td>
                      <td className="py-2.5 text-right font-medium tabular-nums">
                        {eur(it.quantity * it.unit_price)}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          onClick={() => deleteItem(it)}
                          className="rounded-lg p-1 text-faint opacity-0 transition hover:text-bad group-hover:opacity-100"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 flex items-center justify-between border-t border-line/[0.08] pt-3 text-sm">
                <span className="text-muted">{eco.units} prendas · ingresos</span>
                <span className="font-semibold tabular-nums">{eur(eco.revenue)}</span>
              </div>
            </div>
          )}
        </Section>
      )}

      {/* Gastos */}
      {tab === "gastos" && (
        <Section
          title="Gastos del pedido"
          icon={<Receipt size={16} />}
          action={
            <button className="btn-soft text-xs" onClick={() => setExpOpen(true)}>
              <Plus size={14} /> Añadir
            </button>
          }
        >
          {expenses.length === 0 ? (
            <Empty text="Sin gastos extra (DTF, envíos…) asociados." />
          ) : (
            <div className="divide-y divide-line/[0.06]">
              {expenses.map((x) => (
                <div key={x.id} className="group flex items-center gap-3 py-2.5 text-sm">
                  <span className={`chip ${EXPENSE_CAT_META[x.category]?.cls}`}>
                    {EXPENSE_CAT_META[x.category]?.label}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {x.description || "—"}
                    {x.dtf_meters ? ` · ${meters(x.dtf_meters)}` : ""}
                  </span>
                  <span className="tabular-nums text-bad">−{eur(x.amount)}</span>
                  <button
                    onClick={() => deleteExpense(x)}
                    className="rounded-lg p-1 text-faint opacity-0 transition hover:text-bad group-hover:opacity-100"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* Archivos */}
      {tab === "archivos" && (
        <Section title="Archivos" icon={<Paperclip size={16} />}>
          <div className="mb-3 flex flex-wrap gap-2">
            {FILE_KINDS.map((k) => (
              <label key={k.value} className="btn-soft cursor-pointer text-xs">
                {k.icon} {k.label}
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadKind(k.value, file);
                    e.target.value = "";
                  }}
                />
              </label>
            ))}
          </div>
          {files.length === 0 ? (
            <Empty text="Sube aquí los diseños, el DTF y las facturas de proveedor." />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {files.map((f) => (
                <div
                  key={f.id}
                  className="group flex items-center gap-2 rounded-xl border border-line/[0.08] bg-white/[0.02] p-2.5"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-muted">
                    {FILE_KINDS.find((k) => k.value === f.kind)?.icon}
                  </span>
                  <button onClick={() => openFile(f)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm">{f.file_name}</p>
                    <p className="text-xs capitalize text-faint">
                      {FILE_KINDS.find((k) => k.value === f.kind)?.label}
                    </p>
                  </button>
                  <button
                    onClick={() => deleteFile(f)}
                    className="rounded-lg p-1.5 text-faint opacity-0 transition hover:text-bad group-hover:opacity-100"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* Facturas */}
      {tab === "facturas" && (
        <Section
          title="Hojas de cobro"
          icon={<FileText size={16} />}
          action={
            <Link href={`/facturas/nueva?order=${id}`} className="btn-primary text-xs">
              <Sparkles size={14} /> Generar con IA
            </Link>
          }
        >
          {invoices.length === 0 ? (
            <Empty text="Genera una hoja de cobro o presupuesto para este pedido." />
          ) : (
            <div className="divide-y divide-line/[0.06]">
              {invoices.map((inv) => (
                <Link
                  key={inv.id}
                  href={`/facturas/${inv.id}`}
                  className="flex items-center gap-3 py-2.5 text-sm transition hover:text-accent"
                >
                  <FileText size={15} className="text-faint" />
                  <span className="flex-1">
                    {inv.type === "factura" ? "Hoja de cobro" : "Presupuesto"}{" "}
                    {inv.number ?? ""}
                  </span>
                  <Badge label={inv.status} className="bg-white/5 text-muted capitalize" />
                  <span className="font-medium tabular-nums">{eur(inv.total)}</span>
                </Link>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* Tiempo */}
      {tab === "tiempo" && (
        <Section
          title="Tiempo"
          icon={<Clock size={16} />}
          action={
            <Link href="/taller" className="btn-soft text-xs">
              <Clock size={14} /> Cronometrar
            </Link>
          }
        >
          {times.length === 0 ? (
            <Empty text="Aún no has cronometrado tiempo en este pedido. Hazlo desde el Taller." />
          ) : (
            <div className="divide-y divide-line/[0.06]">
              {times.map((t) => (
                <div key={t.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
                    <Clock size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate">{t.note || "Sesión de trabajo"}</p>
                    <p className="text-xs text-faint">{fmtDateTime(t.start_time)}</p>
                  </div>
                  <span className="tabular-nums text-muted">
                    {fmtDuration(t.duration_seconds || 0)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between pt-3 text-sm font-semibold">
                <span>Total</span>
                <span className="tabular-nums text-accent">{fmtDuration(totalSeconds)}</span>
              </div>
            </div>
          )}
        </Section>
      )}

      {/* Acciones */}
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <button onClick={exportOrder} className="btn-ghost">
          <Download size={15} /> Exportar pedido
        </button>
        <button onClick={removeOrder} className="btn-danger ml-auto">
          <Trash2 size={15} /> Eliminar pedido
        </button>
      </div>

      {/* Modales */}
      <EditOrderModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        order={order}
        clients={clients}
        onSaved={load}
      />
      <ItemModal
        open={itemOpen}
        onClose={() => setItemOpen(false)}
        orderId={id}
        models={models}
        onSaved={load}
      />
      <ExpenseModal
        open={expOpen}
        onClose={() => setExpOpen(false)}
        orderId={id}
        onSaved={load}
      />
    </div>
  );
}

/* ---------- helpers UI ---------- */
function Stat({
  label,
  value,
  className,
  sub,
}: {
  label: string;
  value: string;
  className?: string;
  sub?: string;
}) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${className}`}>{value}</p>
      {sub && <p className="text-xs text-faint">{sub}</p>}
    </div>
  );
}

function Section({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="card p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="text-muted">{icon}</span> {title}
        </h2>
        {action}
      </div>
      {children}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-3 text-sm text-faint">{text}</p>;
}

/* ---------- Editar pedido ---------- */
function EditOrderModal({
  open,
  onClose,
  order,
  clients,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  order: Order;
  clients: Client[];
  onSaved: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const [form, setForm] = useState(order);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(order), [order]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { error } = await supabase
      .from("orders")
      .update({
        title: form.title,
        client_id: form.client_id || null,
        reference: form.reference || null,
        order_date: form.order_date || null,
        due_date: form.due_date || null,
        notes: form.notes || null,
      })
      .eq("id", order.id);
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast("Pedido actualizado");
    onClose();
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title="Editar pedido">
      <form onSubmit={save} className="space-y-3">
        <Field label="Título">
          <input
            className="input"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cliente">
            <select
              className="input"
              value={form.client_id ?? ""}
              onChange={(e) => setForm({ ...form, client_id: e.target.value || null })}
            >
              <option value="">— Sin cliente —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Referencia">
            <input
              className="input"
              value={form.reference ?? ""}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
            />
          </Field>
          <Field label="Fecha pedido">
            <input
              type="date"
              className="input"
              value={form.order_date ?? ""}
              onChange={(e) => setForm({ ...form, order_date: e.target.value })}
            />
          </Field>
          <Field label="Entrega">
            <input
              type="date"
              className="input"
              value={form.due_date ?? ""}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Notas">
          <textarea
            className="input min-h-[70px]"
            value={form.notes ?? ""}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-soft" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- Añadir prenda ---------- */
function ItemModal({
  open,
  onClose,
  orderId,
  models,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  models: GarmentModel[];
  onSaved: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const [f, setF] = useState({
    description: "",
    size: "",
    quantity: 1,
    unit_cost: 0,
    unit_price: 0,
    model: "",
  });
  const [saving, setSaving] = useState(false);

  function pickModel(mid: string) {
    const m = models.find((x) => x.id === mid);
    setF((p) => ({
      ...p,
      model: mid,
      description: m ? m.name : p.description,
      unit_cost: m?.default_cost ?? p.unit_cost,
      unit_price: m?.default_price ?? p.unit_price,
    }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.description.trim()) return;
    setSaving(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error } = await supabase.from("order_items").insert({
      user_id: user?.id,
      order_id: orderId,
      garment_model_id: f.model || null,
      description: f.description,
      size: f.size || null,
      quantity: Number(f.quantity) || 1,
      unit_cost: Number(f.unit_cost) || 0,
      unit_price: Number(f.unit_price) || 0,
    });
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast("Prenda añadida");
    setF({ description: "", size: "", quantity: 1, unit_cost: 0, unit_price: 0, model: "" });
    onClose();
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title="Añadir prenda">
      <form onSubmit={save} className="space-y-3">
        {models.length > 0 && (
          <Field label="Desde un modelo (opcional)">
            <select className="input" value={f.model} onChange={(e) => pickModel(e.target.value)}>
              <option value="">— Escribir a mano —</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Descripción *">
          <input
            className="input"
            required
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Talla">
            <input
              className="input"
              value={f.size}
              onChange={(e) => setF({ ...f, size: e.target.value })}
            />
          </Field>
          <Field label="Unidades">
            <input
              type="number"
              min={1}
              className="input"
              value={f.quantity}
              onChange={(e) => setF({ ...f, quantity: Number(e.target.value) })}
            />
          </Field>
          <Field label="Coste/ud (€)">
            <input
              type="number"
              step="0.01"
              className="input"
              value={f.unit_cost}
              onChange={(e) => setF({ ...f, unit_cost: Number(e.target.value) })}
            />
          </Field>
          <Field label="PVP/ud (€)">
            <input
              type="number"
              step="0.01"
              className="input"
              value={f.unit_price}
              onChange={(e) => setF({ ...f, unit_price: Number(e.target.value) })}
            />
          </Field>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-soft" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Añadir"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- Añadir gasto ---------- */
function ExpenseModal({
  open,
  onClose,
  orderId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  onSaved: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const [f, setF] = useState({
    category: "dtf",
    description: "",
    amount: 0,
    dtf_meters: "" as number | "",
  });
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { error } = await supabase.from("expenses").insert({
      order_id: orderId,
      category: f.category,
      description: f.description || null,
      amount: Number(f.amount) || 0,
      expense_date: today(),
      dtf_meters: f.category === "dtf" && f.dtf_meters ? Number(f.dtf_meters) : null,
    });
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast("Gasto añadido");
    setF({ category: "dtf", description: "", amount: 0, dtf_meters: "" });
    onClose();
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title="Añadir gasto al pedido">
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoría">
            <select
              className="input"
              value={f.category}
              onChange={(e) => setF({ ...f, category: e.target.value })}
            >
              {Object.entries(EXPENSE_CAT_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Importe (€) *">
            <input
              type="number"
              step="0.01"
              required
              className="input"
              value={f.amount}
              onChange={(e) => setF({ ...f, amount: Number(e.target.value) })}
            />
          </Field>
        </div>
        <Field label="Descripción">
          <input
            className="input"
            value={f.description}
            onChange={(e) => setF({ ...f, description: e.target.value })}
          />
        </Field>
        {f.category === "dtf" && (
          <Field label="Metros de DTF">
            <input
              type="number"
              step="0.01"
              className="input"
              value={f.dtf_meters}
              onChange={(e) =>
                setF({ ...f, dtf_meters: e.target.value ? Number(e.target.value) : "" })
              }
            />
          </Field>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-soft" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Guardando…" : "Añadir"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
