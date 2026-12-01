"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, Field } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { PRIORITY_META } from "@/lib/utils";
import { fmtDate, today } from "@/lib/format";
import type { Task, Order, Priority } from "@/lib/types";
import { Plus, Check, Trash2, ListChecks, Flag, Package } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

const EMPTY: Partial<Task> = { title: "", priority: "media" };

export default function TareasPage() {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Task[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Task>>(EMPTY);
  const [showDone, setShowDone] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load() {
    const [t, o] = await Promise.all([
      supabase
        .from("tasks")
        .select("*")
        .order("done")
        .order("priority", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase.from("orders").select("id,title,reference").order("created_at", {
        ascending: false,
      }),
    ]);
    setRows((t.data as Task[]) ?? []);
    setOrders((o.data as Order[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggle(t: Task) {
    const done = !t.done;
    setRows((r) =>
      r.map((x) => (x.id === t.id ? { ...x, done } : x)),
    );
    await supabase
      .from("tasks")
      .update({ done, completed_at: done ? new Date().toISOString() : null })
      .eq("id", t.id);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing.title?.trim()) return;
    setSaving(true);
    const payload = {
      title: editing.title,
      description: editing.description || null,
      priority: editing.priority || "media",
      due_date: editing.due_date || null,
      order_id: editing.order_id || null,
    };
    let error;
    if (editing.id) {
      ({ error } = await supabase.from("tasks").update(payload).eq("id", editing.id));
    } else {
      ({ error } = await supabase.from("tasks").insert(payload));
    }
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast(editing.id ? "Tarea actualizada" : "Tarea creada");
    setOpen(false);
    load();
  }

  async function remove(t: Task) {
    const ok = await confirm({
      message: `¿Eliminar "${t.title}"?`,
      danger: true,
      confirmLabel: "Eliminar",
    });
    if (!ok) return;
    await supabase.from("tasks").delete().eq("id", t.id);
    toast("Tarea eliminada");
    load();
  }

  if (loading) return <PageLoader />;

  const pending = rows.filter((t) => !t.done);
  const done = rows.filter((t) => t.done);
  const orderName = (id: string | null) =>
    orders.find((o) => o.id === id)?.title ?? null;

  return (
    <div>
      <SectionTitle
        title="Tareas"
        desc="Todo lo que tienes que hacer, por prioridad."
        right={
          <button
            className="btn-primary"
            onClick={() => {
              setEditing({ ...EMPTY, due_date: today() });
              setOpen(true);
            }}
          >
            <Plus size={16} /> Nueva tarea
          </button>
        }
      />

      {pending.length === 0 && done.length === 0 ? (
        <div className="card flex flex-col items-center p-12 text-center">
          <ListChecks size={28} className="mb-3 text-faint" />
          <p className="font-medium">Sin tareas pendientes</p>
          <p className="mt-1 text-sm text-muted">Disfruta del momento ✨</p>
        </div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {pending.map((t) => (
              <TaskRow
                key={t.id}
                t={t}
                orderName={orderName(t.order_id)}
                onToggle={() => toggle(t)}
                onEdit={() => {
                  setEditing(t);
                  setOpen(true);
                }}
                onDelete={() => remove(t)}
              />
            ))}
          </AnimatePresence>

          {done.length > 0 && (
            <div className="pt-4">
              <button
                onClick={() => setShowDone((s) => !s)}
                className="mb-2 text-sm text-muted hover:text-ink"
              >
                {showDone ? "Ocultar" : "Ver"} completadas ({done.length})
              </button>
              {showDone && (
                <div className="space-y-2 opacity-70">
                  {done.map((t) => (
                    <TaskRow
                      key={t.id}
                      t={t}
                      orderName={orderName(t.order_id)}
                      onToggle={() => toggle(t)}
                      onEdit={() => {
                        setEditing(t);
                        setOpen(true);
                      }}
                      onDelete={() => remove(t)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing.id ? "Editar tarea" : "Nueva tarea"}
      >
        <form onSubmit={save} className="space-y-3">
          <Field label="¿Qué hay que hacer? *">
            <input
              className="input"
              required
              autoFocus
              placeholder="Pedir camisetas negras talla M…"
              value={editing.title ?? ""}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
          </Field>
          <Field label="Detalles">
            <textarea
              className="input min-h-[60px]"
              value={editing.description ?? ""}
              onChange={(e) =>
                setEditing({ ...editing, description: e.target.value })
              }
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prioridad">
              <select
                className="input"
                value={editing.priority ?? "media"}
                onChange={(e) =>
                  setEditing({ ...editing, priority: e.target.value as Priority })
                }
              >
                <option value="baja">Baja</option>
                <option value="media">Media</option>
                <option value="alta">Alta</option>
              </select>
            </Field>
            <Field label="Fecha límite">
              <input
                type="date"
                className="input"
                value={editing.due_date ?? ""}
                onChange={(e) =>
                  setEditing({ ...editing, due_date: e.target.value })
                }
              />
            </Field>
          </div>
          <Field label="Pedido relacionado (opcional)">
            <select
              className="input"
              value={editing.order_id ?? ""}
              onChange={(e) =>
                setEditing({ ...editing, order_id: e.target.value || null })
              }
            >
              <option value="">— Ninguno —</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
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

function TaskRow({
  t,
  orderName,
  onToggle,
  onEdit,
  onDelete,
}: {
  t: Task;
  orderName: string | null;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const meta = PRIORITY_META[t.priority];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      className="card group flex items-center gap-3 p-3.5"
    >
      <button
        onClick={onToggle}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
          t.done
            ? "border-good bg-good/20 text-good"
            : "border-line/20 text-transparent hover:border-accent"
        }`}
      >
        <Check size={15} />
      </button>
      <div className="min-w-0 flex-1" onClick={onEdit} role="button">
        <p className={`truncate text-sm ${t.done ? "line-through text-muted" : ""}`}>
          {t.title}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-faint">
          <span className={`chip ${meta.cls} py-0.5`}>
            <Flag size={10} /> {meta.label}
          </span>
          {t.due_date && <span>{fmtDate(t.due_date)}</span>}
          {orderName && (
            <span className="flex items-center gap-1">
              <Package size={11} /> {orderName}
            </span>
          )}
        </div>
      </div>
      <button
        onClick={onDelete}
        className="rounded-lg p-1.5 text-faint opacity-0 transition hover:bg-bad/10 hover:text-bad group-hover:opacity-100"
      >
        <Trash2 size={15} />
      </button>
    </motion.div>
  );
}
