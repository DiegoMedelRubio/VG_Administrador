"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, EmptyState, Badge } from "@/components/ui/misc";
import { eur, fmtDate } from "@/lib/format";
import { computeEconomics } from "@/lib/economics";
import { ORDER_STATUS_META } from "@/lib/utils";
import type { Order, OrderItem, Expense } from "@/lib/types";
import { Plus, Package, Search, ArrowUpRight } from "lucide-react";

const STATUSES = [
  "presupuesto",
  "en_proceso",
  "terminado",
  "entregado",
  "cancelado",
];

export default function PedidosPage() {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("todos");

  useEffect(() => {
    (async () => {
      const [o, i, e] = await Promise.all([
        supabase
          .from("orders")
          .select("*, client:clients(id,name)")
          .order("created_at", { ascending: false }),
        supabase.from("order_items").select("order_id,quantity,unit_cost,unit_price"),
        supabase.from("expenses").select("order_id,amount"),
      ]);
      setOrders((o.data as Order[]) ?? []);
      setItems((i.data as OrderItem[]) ?? []);
      setExpenses((e.data as Expense[]) ?? []);
      setLoading(false);
    })();
  }, [supabase]);

  const ecoByOrder = useMemo(() => {
    const m = new Map<string, ReturnType<typeof computeEconomics>>();
    for (const o of orders) {
      const its = items.filter((i) => i.order_id === o.id);
      const exs = expenses.filter((e) => e.order_id === o.id);
      m.set(o.id, computeEconomics(its, exs));
    }
    return m;
  }, [orders, items, expenses]);

  if (loading) return <PageLoader />;

  const filtered = orders.filter((o) => {
    const matchStatus = status === "todos" || o.status === status;
    const matchQ =
      !q ||
      o.title.toLowerCase().includes(q.toLowerCase()) ||
      o.client?.name?.toLowerCase().includes(q.toLowerCase()) ||
      o.reference?.toLowerCase().includes(q.toLowerCase());
    return matchStatus && matchQ;
  });

  return (
    <div>
      <SectionTitle
        title="Pedidos"
        desc="Todos tus pedidos con sus beneficios de un vistazo."
        right={
          <Link href="/pedidos/nuevo" className="btn-primary">
            <Plus size={16} /> Nuevo pedido
          </Link>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            className="input pl-9"
            placeholder="Buscar pedido o cliente…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            onClick={() => setStatus("todos")}
            className={`chip shrink-0 ${status === "todos" ? "bg-accent/15 text-accent" : "bg-white/5 text-muted"}`}
          >
            Todos
          </button>
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={`chip shrink-0 ${status === s ? ORDER_STATUS_META[s].cls : "bg-white/5 text-muted"}`}
            >
              {ORDER_STATUS_META[s].label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package size={22} />}
          title={orders.length === 0 ? "Aún no hay pedidos" : "Nada coincide"}
          hint={
            orders.length === 0
              ? "Crea tu primer pedido y empieza a controlar costes y beneficios."
              : "Prueba con otro filtro o búsqueda."
          }
          action={
            orders.length === 0 ? (
              <Link href="/pedidos/nuevo" className="btn-primary">
                <Plus size={16} /> Nuevo pedido
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3">
          {filtered.map((o) => {
            const eco = ecoByOrder.get(o.id)!;
            return (
              <Link
                key={o.id}
                href={`/pedidos/${o.id}`}
                className="card group flex items-center gap-4 p-4 transition hover:border-accent/30"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{o.title}</p>
                    <Badge
                      label={ORDER_STATUS_META[o.status]?.label ?? o.status}
                      className={ORDER_STATUS_META[o.status]?.cls}
                    />
                  </div>
                  <p className="truncate text-xs text-muted">
                    {o.client?.name ?? "Sin cliente"}
                    {o.reference ? ` · ${o.reference}` : ""} · {fmtDate(o.order_date)}
                  </p>
                </div>
                <div className="hidden text-right sm:block">
                  <p className="text-xs text-faint">Ingresos</p>
                  <p className="text-sm font-medium">{eur(eco.revenue)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-faint">Beneficio</p>
                  <p
                    className={`text-sm font-semibold ${eco.profit >= 0 ? "text-good" : "text-bad"}`}
                  >
                    {eur(eco.profit)}
                  </p>
                </div>
                <ArrowUpRight
                  size={16}
                  className="text-faint transition group-hover:text-accent"
                />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
