"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageLoader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { downloadInvoicePdf } from "@/components/InvoicePDF";
import { eur, fmtDate } from "@/lib/format";
import type { Invoice, InvoiceItem, Settings, Client, InvoiceStatus } from "@/lib/types";
import { ArrowLeft, Download, Trash2, Package } from "lucide-react";

export default function FacturaDetailPage() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [client, setClient] = useState<Client | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    (async () => {
      const inv = await supabase
        .from("invoices")
        .select("*, client:clients(*)")
        .eq("id", id)
        .single();
      const i = inv.data as Invoice & { client: Client | null };
      setInvoice(i);
      setClient(i?.client ?? null);
      const [it, s] = await Promise.all([
        supabase.from("invoice_items").select("*").eq("invoice_id", id).order("position"),
        supabase.from("settings").select("*").maybeSingle(),
      ]);
      setItems((it.data as InvoiceItem[]) ?? []);
      setSettings((s.data as Settings) ?? null);
      setLoading(false);
    })();
  }, [id, supabase]);

  async function setStatus(status: InvoiceStatus) {
    setInvoice((i) => (i ? { ...i, status } : i));
    await supabase.from("invoices").update({ status }).eq("id", id);
  }

  async function onDownload() {
    if (!invoice) return;
    setDownloading(true);
    try {
      await downloadInvoicePdf({ invoice, items, settings, client });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al generar PDF", "error");
    } finally {
      setDownloading(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      message: "¿Eliminar esta factura?",
      danger: true,
      confirmLabel: "Eliminar",
    });
    if (!ok) return;
    await supabase.from("invoices").delete().eq("id", id);
    toast("Factura eliminada");
    router.push("/facturas");
  }

  if (loading) return <PageLoader />;
  if (!invoice)
    return (
      <div className="card p-10 text-center text-muted">
        Factura no encontrada.{" "}
        <Link href="/facturas" className="text-accent hover:underline">
          Volver
        </Link>
      </div>
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/facturas"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft size={16} /> Facturas
        </Link>
        <div className="flex items-center gap-2">
          <select
            value={invoice.status}
            onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
            className="input w-auto py-2 text-sm"
          >
            <option value="borrador">Borrador</option>
            <option value="emitida">Emitida</option>
            <option value="pagada">Pagada</option>
          </select>
          <button onClick={onDownload} className="btn-primary" disabled={downloading}>
            <Download size={16} /> {downloading ? "Generando…" : "Descargar PDF"}
          </button>
        </div>
      </div>

      {invoice.order_id && (
        <Link
          href={`/pedidos/${invoice.order_id}`}
          className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
        >
          <Package size={14} /> Ver pedido asociado
        </Link>
      )}

      {/* Vista previa tipo documento */}
      <div className="card overflow-hidden">
        <div className="border-b border-line/[0.08] bg-white/[0.02] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xl font-semibold text-gradient">
                {settings?.business_name || "Vilgoa"}
              </p>
              <p className="mt-1 whitespace-pre-line text-xs text-muted">
                {[
                  settings?.nif ? `NIF: ${settings.nif}` : "",
                  settings?.address,
                  [settings?.postal_code, settings?.city].filter(Boolean).join(" "),
                ]
                  .filter(Boolean)
                  .join("\n")}
              </p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold uppercase">
                {invoice.type === "presupuesto" ? "Presupuesto" : "Factura"}
              </p>
              <p className="text-sm text-muted">Nº {invoice.number || "—"}</p>
              <p className="text-xs text-faint">{fmtDate(invoice.issue_date)}</p>
            </div>
          </div>
          <div className="mt-5">
            <p className="text-xs uppercase tracking-wide text-faint">Facturar a</p>
            <p className="font-medium">{client?.name || "Cliente"}</p>
            {client?.nif && <p className="text-xs text-muted">NIF: {client.nif}</p>}
          </div>
        </div>

        <div className="p-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-faint">
                <th className="pb-2 font-medium">Concepto</th>
                <th className="pb-2 text-right font-medium">Uds</th>
                <th className="pb-2 text-right font-medium">Precio</th>
                <th className="pb-2 text-right font-medium">Importe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/[0.06]">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="py-2.5">{it.description}</td>
                  <td className="py-2.5 text-right tabular-nums">{it.quantity}</td>
                  <td className="py-2.5 text-right tabular-nums">{eur(it.unit_price)}</td>
                  <td className="py-2.5 text-right tabular-nums">{eur(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-5 ml-auto w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between text-muted">
              <span>Subtotal</span>
              <span className="tabular-nums">{eur(invoice.subtotal)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>IVA ({invoice.iva_rate}%)</span>
              <span className="tabular-nums">{eur(invoice.iva_amount)}</span>
            </div>
            <div className="flex justify-between border-t border-accent/40 pt-2 text-base font-semibold">
              <span>TOTAL</span>
              <span className="text-accent tabular-nums">{eur(invoice.total)}</span>
            </div>
          </div>

          {invoice.notes && (
            <p className="mt-6 whitespace-pre-line text-xs text-muted">{invoice.notes}</p>
          )}
        </div>
      </div>

      <button onClick={remove} className="btn-danger">
        <Trash2 size={15} /> Eliminar factura
      </button>
    </div>
  );
}
