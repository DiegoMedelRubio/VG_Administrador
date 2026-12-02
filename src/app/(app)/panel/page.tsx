"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageLoader, Badge } from "@/components/ui/misc";
import { eur, fmtDate, fmtDuration } from "@/lib/format";
import { computeEconomics, lastMonths, monthKey } from "@/lib/economics";
import { ORDER_STATUS_META } from "@/lib/utils";
import type { Order, OrderItem, Expense, Task, TimeEntry } from "@/lib/types";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Package,
  ArrowUpRight,
  ListChecks,
  Clock,
  Plus,
} from "lucide-react";

export default function PanelPage() {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [times, setTimes] = useState<TimeEntry[]>([]);

  useEffect(() => {
    (async () => {
      const [o, i, e, t, tm] = await Promise.all([
        supabase
          .from("orders")
          .select("*, client:clients(id,name)")
          .order("created_at", { ascending: false }),
        supabase.from("order_items").select("order_id,quantity,unit_cost,unit_price"),
        supabase.from("expenses").select("*"),
        supabase.from("tasks").select("*").eq("done", false),
        supabase.from("time_entries").select("*").not("end_time", "is", null),
      ]);
      setOrders((o.data as Order[]) ?? []);
      setItems((i.data as OrderItem[]) ?? []);
      setExpenses((e.data as Expense[]) ?? []);
      setTasks((t.data as Task[]) ?? []);
      setTimes((tm.data as TimeEntry[]) ?? []);
      setLoading(false);
    })();
  }, [supabase]);

  const stats = useMemo(() => {
    const eco = computeEconomics(items, expenses);
    const activeOrders = orders.filter(
      (o) => o.status === "en_proceso" || o.status === "presupuesto",
    ).length;
    const thisMonth = monthKey(null);
    const secondsThisMonth = times
      .filter((t) => monthKey(t.start_time) === thisMonth)
      .reduce((s, t) => s + (t.duration_seconds || 0), 0);
    return { eco, activeOrders, secondsThisMonth };
  }, [items, expenses, orders, times]);

  const monthly = useMemo(() => {
    const months = lastMonths(6);
    const byOrderDate = new Map<string, string>();
    orders.forEach((o) => byOrderDate.set(o.id, monthKey(o.order_date || o.created_at)));
    const rev = new Map<string, number>();
    const cst = new Map<string, number>();
    items.forEach((it) => {
      const k = byOrderDate.get(it.order_id) ?? monthKey(null);
      rev.set(k, (rev.get(k) ?? 0) + it.quantity * it.unit_price);
      cst.set(k, (cst.get(k) ?? 0) + it.quantity * it.unit_cost);
    });
    expenses.forEach((ex) => {
      const k = monthKey(ex.expense_date);
      cst.set(k, (cst.get(k) ?? 0) + (ex.amount || 0));
    });
    const max = Math.max(
      1,
      ...months.map((m) => Math.max(rev.get(m.key) ?? 0, cst.get(m.key) ?? 0)),
    );
    return months.map((m) => ({
      ...m,
      revenue: rev.get(m.key) ?? 0,
      cost: cst.get(m.key) ?? 0,
      max,
    }));
  }, [orders, items, expenses]);

  if (loading) return <PageLoader />;

  const recent = orders.slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Hola de nuevo 👋</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Panel de <span className="brand text-gradient">Vilgoa</span>
          </h1>
        </div>
        <Link href="/pedidos/nuevo" className="btn-primary">
          <Plus size={16} /> Nuevo pedido
        </Link>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Ingresos"
          value={eur(stats.eco.revenue)}
          icon={<TrendingUp size={18} />}
          tone="good"
        />
        <Kpi
          label="Gastos"
          value={eur(stats.eco.cost)}
          icon={<TrendingDown size={18} />}
          tone="bad"
        />
        <Kpi
          label="Beneficio"
          value={eur(stats.eco.profit)}
          icon={<Wallet size={18} />}
          tone="accent"
          sub={`${stats.eco.margin.toFixed(0)}% margen`}
        />
        <Kpi
          label="Pedidos activos"
          value={String(stats.activeOrders)}
          icon={<Package size={18} />}
          tone="muted"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Chart */}
        <div className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Ingresos vs gastos</h2>
            <div className="flex items-center gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-accent" /> Ingresos
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-faint/60" /> Gastos
              </span>
            </div>
          </div>
          <div className="flex h-44 items-end justify-between gap-3">
            {monthly.map((m) => (
              <div key={m.key} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-36 w-full items-end justify-center gap-1">
                  <div
                    className="w-1/2 rounded-t-md bg-gradient-to-t from-accent/40 to-accent transition-all"
                    style={{ height: `${(m.revenue / m.max) * 100}%` }}
                    title={eur(m.revenue)}
                  />
                  <div
                    className="w-1/2 rounded-t-md bg-faint/40 transition-all"
                    style={{ height: `${(m.cost / m.max) * 100}%` }}
                    title={eur(m.cost)}
                  />
                </div>
                <span className="text-[11px] capitalize text-muted">{m.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Tareas + horas */}
        <div className="space-y-6">
          <div className="card p-5">
            <div className="mb-1 flex items-center gap-2 text-muted">
              <Clock size={16} />
              <span className="text-sm">Horas este mes</span>
            </div>
            <p className="text-2xl font-semibold">
              {fmtDuration(stats.secondsThisMonth)}
            </p>
          </div>
          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-muted">
                <ListChecks size={16} />
                <span className="text-sm">Tareas pendientes</span>
              </div>
              <Link href="/tareas" className="text-xs text-accent hover:underline">
                Ver todas
              </Link>
            </div>
            {tasks.length === 0 ? (
              <p className="text-sm text-faint">Todo al día ✨</p>
            ) : (
              <ul className="space-y-2">
                {tasks.slice(0, 4).map((t) => (
                  <li key={t.id} className="flex items-center gap-2 text-sm">
                    <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                    <span className="truncate">{t.title}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Pedidos recientes */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line/[0.08] p-5">
          <h2 className="font-semibold">Pedidos recientes</h2>
          <Link href="/pedidos" className="text-xs text-accent hover:underline">
            Ver todos
          </Link>
        </div>
        {recent.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted">
            Aún no hay pedidos.{" "}
            <Link href="/pedidos/nuevo" className="text-accent hover:underline">
              Crea el primero
            </Link>
            .
          </div>
        ) : (
          <ul className="divide-y divide-line/[0.06]">
            {recent.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/pedidos/${o.id}`}
                  className="flex items-center justify-between gap-3 p-4 transition hover:bg-white/[0.02]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{o.title}</p>
                    <p className="truncate text-xs text-muted">
                      {o.client?.name ?? "Sin cliente"} · {fmtDate(o.order_date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge
                      label={ORDER_STATUS_META[o.status]?.label ?? o.status}
                      className={ORDER_STATUS_META[o.status]?.cls}
                    />
                    <ArrowUpRight size={16} className="text-faint" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  icon,
  tone,
  sub,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone: "good" | "bad" | "accent" | "muted";
  sub?: string;
}) {
  const toneCls = {
    good: "text-good bg-good/10",
    bad: "text-bad bg-bad/10",
    accent: "text-accent bg-accent/10",
    muted: "text-muted bg-white/5",
  }[tone];
  return (
    <div className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs text-muted">{label}</span>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${toneCls}`}>
          {icon}
        </span>
      </div>
      <p className="text-xl font-semibold tracking-tight sm:text-2xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-faint">{sub}</p>}
    </div>
  );
}
