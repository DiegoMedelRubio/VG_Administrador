import type { OrderItem, Expense } from "./types";

export interface OrderEconomics {
  revenue: number; // ingresos (precio de venta de las líneas)
  itemsCost: number; // coste de las prendas (líneas)
  expensesCost: number; // gastos asociados (DTF, envío, etc.)
  cost: number; // coste total
  profit: number; // beneficio
  margin: number; // % margen sobre ingresos
  units: number; // total de prendas
}

export function computeEconomics(
  items: Pick<OrderItem, "quantity" | "unit_cost" | "unit_price">[],
  expenses: Pick<Expense, "amount">[] = [],
): OrderEconomics {
  const revenue = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const itemsCost = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);
  const expensesCost = expenses.reduce((s, e) => s + (e.amount || 0), 0);
  const cost = itemsCost + expensesCost;
  const profit = revenue - cost;
  const units = items.reduce((s, i) => s + i.quantity, 0);
  const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
  return { revenue, itemsCost, expensesCost, cost, profit, margin, units };
}

export function monthKey(dateStr: string | null): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function lastMonths(n: number): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: new Intl.DateTimeFormat("es-ES", { month: "short" }).format(d),
    });
  }
  return out;
}
