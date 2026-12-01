"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, EmptyState, Field } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { uploadPrivateFile, signedUrl } from "@/lib/upload";
import { eur, fmtDate, today, meters } from "@/lib/format";
import { EXPENSE_CAT_META } from "@/lib/utils";
import type { Expense, Order, ExpenseCategory } from "@/lib/types";
import {
  Plus,
  Receipt,
  Pencil,
  Trash2,
  Paperclip,
  Package,
  Filter,
} from "lucide-react";

const EMPTY: Partial<Expense> = { category: "prendas", amount: 0 };
const CATS: ExpenseCategory[] = [
  "prendas",
  "dtf",
  "envio",
  "material",
  "software",
  "otros",
];

export default function GastosPage() {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Expense[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Expense>>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filter, setFilter] = useState<string>("todos");

  async function load() {
    const [e, o] = await Promise.all([
      supabase
        .from("expenses")
        .select("*, order:orders(id,title)")
        .order("expense_date", { ascending: false }),
      supabase.from("orders").select("id,title").order("created_at", {
        ascending: false,
      }),
    ]);
    setRows((e.data as (Expense & { order?: Order })[]) ?? []);
    setOrders((o.data as Order[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { path } = await uploadPrivateFile(supabase, file, "gastos");
      setEditing((p) => ({ ...p, file_url: path }));
      toast("Archivo adjuntado");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setUploading(false);
    }
  }

  async function openAttachment(path: string) {
    const url = await signedUrl(supabase, path);
    if (url) window.open(url, "_blank");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      category: editing.category || "otros",
      description: editing.description || null,
      amount: Number(editing.amount) || 0,
      expense_date: editing.expense_date || today(),
      supplier_name: editing.supplier_name || null,
      order_id: editing.order_id || null,
      file_url: editing.file_url || null,
      dtf_meters:
        editing.category === "dtf" && editing.dtf_meters
          ? Number(editing.dtf_meters)
          : null,
    };
    let error;
    if (editing.id) {
      ({ error } = await supabase
        .from("expenses")
        .update(payload)
        .eq("id", editing.id));
    } else {
      ({ error } = await supabase.from("expenses").insert(payload));
    }
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast(editing.id ? "Gasto actualizado" : "Gasto registrado");
    setOpen(false);
    load();
  }

  async function remove(x: Expense) {
    const ok = await confirm({
      message: "¿Eliminar este gasto?",
      danger: true,
      confirmLabel: "Eliminar",
    });
    if (!ok) return;
    await supabase.from("expenses").delete().eq("id", x.id);
    toast("Gasto eliminado");
    load();
  }

  if (loading) return <PageLoader />;

  const filtered =
    filter === "todos" ? rows : rows.filter((r) => r.category === filter);
  const total = filtered.reduce((s, r) => s + (r.amount || 0), 0);

  return (
    <div>
      <SectionTitle
        title="Gastos"
        desc="Controla lo que gastas en prendas, DTF, envíos y más."
        right={
          <button
            className="btn-primary"
            onClick={() => {
              setEditing({ ...EMPTY, expense_date: today() });
              setOpen(true);
            }}
          >
            <Plus size={16} /> Nuevo gasto
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Filter size={15} className="text-faint" />
        <button
          onClick={() => setFilter("todos")}
          className={`chip ${filter === "todos" ? "bg-accent/15 text-accent" : "bg-white/5 text-muted"}`}
        >
          Todos
        </button>
        {CATS.map((c) => (
          <button
            key={c}
            onClick={() => setFilter(c)}
            className={`chip ${filter === c ? EXPENSE_CAT_META[c].cls : "bg-white/5 text-muted"}`}
          >
            {EXPENSE_CAT_META[c].label}
          </button>
        ))}
        <span className="ml-auto text-sm text-muted">
          Total: <span className="font-semibold text-ink">{eur(total)}</span>
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Receipt size={22} />}
          title="Sin gastos aquí"
          hint="Registra tus compras para controlar los costes de cada pedido."
        />
      ) : (
        <div className="card divide-y divide-line/[0.06]">
          {filtered.map((x) => (
            <div key={x.id} className="group flex items-center gap-3 p-4">
              <span
                className={`chip shrink-0 ${EXPENSE_CAT_META[x.category]?.cls}`}
              >
                {EXPENSE_CAT_META[x.category]?.label}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {x.description || EXPENSE_CAT_META[x.category]?.label}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-faint">
                  <span>{fmtDate(x.expense_date)}</span>
                  {x.supplier_name && <span>{x.supplier_name}</span>}
                  {x.dtf_meters != null && <span>{meters(x.dtf_meters)}</span>}
                  {x.order?.title && (
                    <span className="flex items-center gap-1">
                      <Package size={11} /> {x.order.title}
                    </span>
                  )}
                </div>
              </div>
              {x.file_url && (
                <button
                  onClick={() => openAttachment(x.file_url!)}
                  className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-accent"
                  title="Ver adjunto"
                >
                  <Paperclip size={15} />
                </button>
              )}
              <span className="font-semibold tabular-nums text-bad">
                −{eur(x.amount)}
              </span>
              <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                <button
                  onClick={() => {
                    setEditing(x);
                    setOpen(true);
                  }}
                  className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-ink"
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={() => remove(x)}
                  className="rounded-lg p-1.5 text-muted hover:bg-bad/10 hover:text-bad"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing.id ? "Editar gasto" : "Nuevo gasto"}
      >
        <form onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría">
              <select
                className="input"
                value={editing.category ?? "prendas"}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    category: e.target.value as ExpenseCategory,
                  })
                }
              >
                {CATS.map((c) => (
                  <option key={c} value={c}>
                    {EXPENSE_CAT_META[c].label}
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
                value={editing.amount ?? ""}
                onChange={(e) =>
                  setEditing({ ...editing, amount: Number(e.target.value) })
                }
              />
            </Field>
          </div>
          <Field label="Descripción">
            <input
              className="input"
              placeholder="20 camisetas blancas…"
              value={editing.description ?? ""}
              onChange={(e) =>
                setEditing({ ...editing, description: e.target.value })
              }
            />
          </Field>
          {editing.category === "dtf" && (
            <Field label="Metros de DTF" hint="Para repartir el coste entre pedidos">
              <input
                type="number"
                step="0.01"
                className="input"
                value={editing.dtf_meters ?? ""}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    dtf_meters: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha">
              <input
                type="date"
                className="input"
                value={editing.expense_date ?? today()}
                onChange={(e) =>
                  setEditing({ ...editing, expense_date: e.target.value })
                }
              />
            </Field>
            <Field label="Proveedor">
              <input
                className="input"
                value={editing.supplier_name ?? ""}
                onChange={(e) =>
                  setEditing({ ...editing, supplier_name: e.target.value })
                }
              />
            </Field>
          </div>
          <Field label="Pedido relacionado">
            <select
              className="input"
              value={editing.order_id ?? ""}
              onChange={(e) =>
                setEditing({ ...editing, order_id: e.target.value || null })
              }
            >
              <option value="">— Gasto general —</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Factura / ticket (opcional)">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line/15 bg-white/[0.03] px-3 py-2.5 text-sm text-muted hover:border-accent/50">
              <Paperclip size={15} />
              {uploading
                ? "Subiendo…"
                : editing.file_url
                  ? "Archivo adjuntado ✓"
                  : "Adjuntar archivo"}
              <input type="file" className="hidden" onChange={onFile} />
            </label>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-soft" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
