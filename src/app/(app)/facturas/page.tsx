"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, EmptyState, Badge } from "@/components/ui/misc";
import { eur, fmtDate } from "@/lib/format";
import type { Invoice } from "@/lib/types";
import { Plus, FileText, Sparkles } from "lucide-react";

const STATUS_CLS: Record<string, string> = {
  borrador: "bg-faint/15 text-muted",
  emitida: "bg-accent/15 text-accent",
  pagada: "bg-good/15 text-good",
};

export default function FacturasPage() {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Invoice[]>([]);

  useEffect(() => {
    supabase
      .from("invoices")
      .select("*, client:clients(id,name)")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        setRows((data as Invoice[]) ?? []);
        setLoading(false);
      });
  }, [supabase]);

  if (loading) return <PageLoader />;

  return (
    <div>
      <SectionTitle
        title="Facturas"
        desc="Facturas y presupuestos, con generación asistida por IA."
        right={
          <Link href="/facturas/nueva" className="btn-primary">
            <Plus size={16} /> Nueva factura
          </Link>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<FileText size={22} />}
          title="Sin facturas todavía"
          hint="Genera tu primera factura. Puedes subir diseños y el DTF y dejar que la IA calcule metros y precios."
          action={
            <Link href="/facturas/nueva" className="btn-primary">
              <Sparkles size={16} /> Crear con IA
            </Link>
          }
        />
      ) : (
        <div className="card divide-y divide-line/[0.06]">
          {rows.map((inv) => (
            <Link
              key={inv.id}
              href={`/facturas/${inv.id}`}
              className="flex items-center gap-4 p-4 transition hover:bg-white/[0.02]"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <FileText size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {inv.type === "presupuesto" ? "Presupuesto" : "Hoja de cobro"}{" "}
                  {inv.number ?? ""}
                </p>
                <p className="truncate text-xs text-muted">
                  {inv.client?.name ?? "Sin cliente"} · {fmtDate(inv.issue_date)}
                </p>
              </div>
              <Badge label={inv.status} className={`capitalize ${STATUS_CLS[inv.status]}`} />
              <span className="font-semibold tabular-nums">{eur(inv.total)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
