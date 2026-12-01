"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useTimer } from "@/components/timer/TimerProvider";
import { SectionTitle, PageLoader, Field } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { clock, fmtDuration, fmtDateTime } from "@/lib/format";
import type { Order, TimeEntry } from "@/lib/types";
import { Play, Square, Plus, Trash2, Clock, Package } from "lucide-react";

export default function TallerPage() {
  const supabase = useMemo(() => createClient(), []);
  const { active, elapsed, start, stop, refresh } = useTimer();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [orders, setOrders] = useState<Order[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<string>("");
  const [manualOpen, setManualOpen] = useState(false);

  async function load() {
    const [o, e] = await Promise.all([
      supabase
        .from("orders")
        .select("id,title,reference,status")
        .neq("status", "cancelado")
        .order("created_at", { ascending: false }),
      supabase
        .from("time_entries")
        .select("*, order:orders(id,title)")
        .not("end_time", "is", null)
        .order("start_time", { ascending: false })
        .limit(80),
    ]);
    setOrders((o.data as Order[]) ?? []);
    setEntries((e.data as TimeEntry[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byOrder = useMemo(() => {
    const map = new Map<string, { title: string; seconds: number }>();
    for (const e of entries) {
      const key = e.order_id ?? "none";
      const title = e.order?.title ?? "Sin pedido";
      const cur = map.get(key) ?? { title, seconds: 0 };
      cur.seconds += e.duration_seconds || 0;
      map.set(key, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].seconds - a[1].seconds);
  }, [entries]);

  async function onStart() {
    await start(selectedOrder || null);
    toast("Cronómetro en marcha");
  }
  async function onStop() {
    await stop();
    toast("Tiempo guardado");
    load();
  }

  async function removeEntry(e: TimeEntry) {
    const ok = await confirm({
      message: "¿Eliminar este registro de tiempo?",
      danger: true,
      confirmLabel: "Eliminar",
    });
    if (!ok) return;
    await supabase.from("time_entries").delete().eq("id", e.id);
    load();
  }

  if (loading) return <PageLoader />;

  return (
    <div>
      <SectionTitle
        title="Taller"
        desc="Cronometra tu trabajo y asígnalo a cada pedido. Sigue corriendo aunque cierres la app."
        right={
          <button className="btn-ghost" onClick={() => setManualOpen(true)}>
            <Plus size={16} /> Tiempo manual
          </button>
        }
      />

      {/* Cronómetro */}
      <div className="card relative overflow-hidden p-8 text-center">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background: active
              ? "radial-gradient(40rem 20rem at 50% 0%, rgb(124 108 246 / 0.18), transparent 70%)"
              : "none",
          }}
        />
        <div className="relative">
          <p className="mb-2 text-sm text-muted">
            {active
              ? active.order?.title
                ? `Trabajando en: ${active.order.title}`
                : "Trabajando (sin pedido asignado)"
              : "Listo para empezar"}
          </p>
          <div
            className={`font-mono text-6xl font-bold tabular-nums tracking-tight sm:text-7xl ${
              active ? "text-gradient" : "text-ink"
            }`}
          >
            {clock(active ? elapsed : 0)}
          </div>

          {!active ? (
            <div className="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 sm:flex-row">
              <select
                className="input"
                value={selectedOrder}
                onChange={(e) => setSelectedOrder(e.target.value)}
              >
                <option value="">Sin pedido asignado</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title}
                  </option>
                ))}
              </select>
              <button onClick={onStart} className="btn-primary w-full shrink-0 sm:w-auto">
                <Play size={18} fill="currentColor" /> Iniciar
              </button>
            </div>
          ) : (
            <button onClick={onStop} className="btn-danger mx-auto mt-6 px-8 py-3 text-base">
              <Square size={18} fill="currentColor" /> Parar y guardar
            </button>
          )}
        </div>
      </div>

      {/* Totales por pedido */}
      {byOrder.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-3 text-sm font-semibold text-muted">
            Tiempo total por pedido
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {byOrder.map(([key, v]) => (
              <div key={key} className="card flex items-center gap-3 p-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <Package size={18} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{v.title}</p>
                  <p className="text-xs text-muted">{fmtDuration(v.seconds)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Historial */}
      <div className="mt-6">
        <h2 className="mb-3 text-sm font-semibold text-muted">Registros recientes</h2>
        {entries.length === 0 ? (
          <div className="card p-6 text-center text-sm text-muted">
            Aún no has cronometrado nada.
          </div>
        ) : (
          <div className="card divide-y divide-line/[0.06]">
            {entries.map((e) => (
              <div key={e.id} className="group flex items-center gap-3 p-3.5">
                <Clock size={16} className="text-faint" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    {e.order?.title ?? "Sin pedido"}
                  </p>
                  <p className="text-xs text-faint">{fmtDateTime(e.start_time)}</p>
                </div>
                <span className="font-mono text-sm tabular-nums text-muted">
                  {fmtDuration(e.duration_seconds || 0)}
                </span>
                <button
                  onClick={() => removeEntry(e)}
                  className="rounded-lg p-1.5 text-faint opacity-0 transition hover:bg-bad/10 hover:text-bad group-hover:opacity-100"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ManualEntry
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        orders={orders}
        onSaved={() => {
          load();
          refresh();
        }}
      />
    </div>
  );
}

function ManualEntry({
  open,
  onClose,
  orders,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  orders: Order[];
  onSaved: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const [orderId, setOrderId] = useState("");
  const [minutes, setMinutes] = useState<number | "">("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!minutes || minutes <= 0) return;
    setSaving(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const now = new Date();
    const startTime = new Date(now.getTime() - Number(minutes) * 60000);
    const { error } = await supabase.from("time_entries").insert({
      user_id: user?.id,
      order_id: orderId || null,
      start_time: startTime.toISOString(),
      end_time: now.toISOString(),
      duration_seconds: Math.round(Number(minutes) * 60),
      note: note || null,
    });
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast("Tiempo añadido");
    setMinutes("");
    setNote("");
    onClose();
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title="Añadir tiempo manual">
      <form onSubmit={save} className="space-y-3">
        <Field label="Pedido">
          <select
            className="input"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
          >
            <option value="">Sin pedido</option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Minutos *">
          <input
            type="number"
            className="input"
            required
            min={1}
            value={minutes}
            onChange={(e) =>
              setMinutes(e.target.value ? Number(e.target.value) : "")
            }
          />
        </Field>
        <Field label="Nota">
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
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
