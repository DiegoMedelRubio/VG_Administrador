"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageLoader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { downloadInvoicePdf } from "@/components/InvoicePDF";
import {
  downloadInvoiceTemplatePdf,
  templateTotals,
  type InvoiceTemplateData,
} from "@/components/InvoicePDFTemplate";
import { eur, fmtDate } from "@/lib/format";
import type {
  Invoice,
  InvoiceItem,
  Settings,
  Client,
  InvoiceStatus,
  Order,
  OrderItem,
  NameRow,
} from "@/lib/types";
import {
  ArrowLeft,
  Download,
  Trash2,
  Package,
  Sparkles,
  FileText,
  Plus,
  Users,
  AlertTriangle,
  Wand2,
} from "lucide-react";

type GenMode = "ia" | "plantilla";
interface Person {
  name: string;
  garment: string;
  price: number | "";
}
interface Extra {
  concept: string;
  qty: number;
  amount: number | "";
}

// Las filas de persona guardan "Nombre | Prenda" en description.
function splitPersonDesc(desc: string): { name: string; garment: string } {
  const idx = desc.indexOf(" | ");
  if (idx === -1) return { name: desc, garment: "" };
  return { name: desc.slice(0, idx), garment: desc.slice(idx + 3) };
}

// Separa "Nombre — prenda, color" (de order_items) en nombre y prenda.
// Acepta guion largo, en-dash o guion corto rodeado de espacios como separador.
function splitNameGarment(text: string): { name: string; garment: string } {
  const m = text.match(/\s[—–-]\s/);
  if (!m || m.index === undefined) return { name: "", garment: text.trim() };
  return {
    name: text.slice(0, m.index).trim(),
    garment: text.slice(m.index + m[0].length).trim(),
  };
}

// Reparte un importe (en euros) entre n personas en céntimos enteros, dando el
// céntimo sobrante a las primeras, para que la suma cuadre exactamente.
function splitEvenly(totalEuros: number, n: number): number[] {
  if (n <= 0) return [];
  const totalCents = Math.round(totalEuros * 100);
  const base = Math.floor(totalCents / n);
  const rem = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < rem ? 1 : 0)) / 100);
}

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
  const [order, setOrder] = useState<Order | null>(null);
  const [downloading, setDownloading] = useState(false);

  const [mode, setMode] = useState<GenMode>("ia");
  const [people, setPeople] = useState<Person[]>([]);
  const [extras, setExtras] = useState<Extra[]>([]);
  const [bulkPrice, setBulkPrice] = useState<number | "">("");
  const [savingTpl, setSavingTpl] = useState(false);

  useEffect(() => {
    (async () => {
      const inv = await supabase
        .from("invoices")
        .select("*, client:clients(*)")
        .eq("id", id)
        .single();
      const i = inv.data as (Invoice & { client: Client | null }) | null;
      setInvoice(i);
      setClient(i?.client ?? null);
      const [it, s] = await Promise.all([
        supabase.from("invoice_items").select("*").eq("invoice_id", id).order("position"),
        supabase.from("settings").select("*").maybeSingle(),
      ]);
      const allItems = (it.data as InvoiceItem[]) ?? [];
      setItems(allItems);
      setSettings((s.data as Settings) ?? null);

      // Reconstruir personas/extras guardadas de la plantilla.
      setPeople(
        allItems
          .filter((r) => r.kind === "persona")
          .map((r) => {
            const { name, garment } = splitPersonDesc(r.description);
            return { name, garment, price: Number(r.unit_price) || 0 };
          }),
      );
      setExtras(
        allItems
          .filter((r) => r.kind === "extra")
          .map((r) => ({ concept: r.description, qty: Number(r.quantity) || 1, amount: Number(r.amount) || 0 })),
      );

      if (i?.order_id) {
        const o = await supabase.from("orders").select("*").eq("id", i.order_id).maybeSingle();
        setOrder((o.data as Order) ?? null);
      }
      setLoading(false);
    })();
  }, [id, supabase]);

  // Solo las líneas genéricas (flujo IA / manual) van al PDF con IA.
  const iaItems = useMemo(
    () => items.filter((r) => r.kind !== "persona" && r.kind !== "extra"),
    [items],
  );

  async function setStatus(status: InvoiceStatus) {
    setInvoice((i) => (i ? { ...i, status } : i));
    await supabase.from("invoices").update({ status }).eq("id", id);
  }

  async function onDownload() {
    if (!invoice) return;
    setDownloading(true);
    try {
      await downloadInvoicePdf({ invoice, items: iaItems, settings, client });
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

  // ---------- Plantilla ----------
  async function precargarPersonas() {
    if (!invoice?.order_id) {
      toast("Este pedido no tiene ficha de portal ni líneas de pedido vinculadas.", "error");
      return;
    }
    if (people.length > 0) {
      const ok = await confirm({
        message: "¿Reemplazar las personas actuales por las del pedido?",
        confirmLabel: "Reemplazar",
      });
      if (!ok) return;
    }
    try {
      // 1) Intentar desde la ficha del portal (client_submissions).
      const proj = await supabase
        .from("projects")
        .select("id")
        .eq("order_id", invoice.order_id)
        .maybeSingle();
      let loaded: Person[] = [];
      if (proj.data?.id) {
        const sub = await supabase
          .from("client_submissions")
          .select("names, garment_type, garment_color")
          .eq("project_id", proj.data.id)
          .maybeSingle();
        const s = sub.data as
          | { names: NameRow[] | null; garment_type: string | null; garment_color: string | null }
          | null;
        if (s?.names?.length) {
          loaded = s.names.map((n) => ({
            name: n.nombre || "",
            garment: [s.garment_type, n.talla, s.garment_color].filter(Boolean).join(" · "),
            price: "" as const,
          }));
        }
      }
      // 2) Fallback: líneas del pedido (order_items), expandiendo por cantidad.
      //    La descripción suele venir como "Nombre — prenda, color": separamos
      //    el nombre de la prenda y añadimos la talla.
      if (loaded.length === 0) {
        const oi = await supabase
          .from("order_items")
          .select("description,size,quantity,unit_price")
          .eq("order_id", invoice.order_id)
          .order("position");
        const rows = (oi.data as OrderItem[]) ?? [];
        for (const r of rows) {
          const { name: pName, garment: gPart } = splitNameGarment(r.description || "");
          const garment = [gPart, r.size].filter(Boolean).join(" · ");
          const n = Math.max(1, Math.round(Number(r.quantity) || 1));
          for (let k = 0; k < n; k++) {
            loaded.push({ name: pName, garment, price: Number(r.unit_price) || "" });
          }
        }
      }
      if (loaded.length === 0) {
        toast("No encontré personas en la ficha del portal ni en el pedido.", "error");
        return;
      }
      // Precio por persona: respeta el que ya traiga cada línea y reparte el
      // resto del total de la hoja SOLO entre las que no tienen precio, en
      // céntimos enteros (el sobrante a las primeras) para que la suma cuadre.
      const invTotal = Number(invoice.total) || 0;
      const sumWith = loaded.reduce((s, p) => s + (Number(p.price) > 0 ? Number(p.price) : 0), 0);
      const missingIdx = loaded
        .map((p, i) => (Number(p.price) > 0 ? -1 : i))
        .filter((i) => i >= 0);
      const remaining = Math.round((invTotal - sumWith) * 100) / 100;
      if (missingIdx.length > 0 && remaining > 0) {
        const shares = splitEvenly(remaining, missingIdx.length);
        missingIdx.forEach((idx, k) => {
          loaded[idx] = { ...loaded[idx], price: shares[k] };
        });
      }
      setPeople(loaded);
      toast(`Precargadas ${loaded.length} personas. Revisa nombres y precios.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al precargar", "error");
    }
  }

  const peopleForTotals = people.map((p) => ({ price: Number(p.price) || 0 }));
  const extrasForTotals = extras.map((e) => ({ amount: Number(e.amount) || 0 }));
  const totals = templateTotals({ people: peopleForTotals, extras: extrasForTotals });

  function validateTemplate(): string | null {
    if (people.length === 0) return "Añade al menos una persona.";
    if (people.some((p) => !(Number(p.price) > 0)))
      return "El precio de cada persona debe ser mayor que 0.";
    const sum =
      Math.round(
        (peopleForTotals.reduce((s, p) => s + p.price, 0) +
          extrasForTotals.reduce((s, e) => s + e.amount, 0)) *
          100,
      ) / 100;
    if (sum !== totals.total) return "El total no cuadra con la suma de líneas.";
    return null;
  }

  async function saveTemplate(): Promise<boolean> {
    const err = validateTemplate();
    if (err) {
      toast(err, "error");
      return false;
    }
    setSavingTpl(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // Reemplazar solo las filas de plantilla; las líneas IA/manual se conservan.
      await supabase.from("invoice_items").delete().eq("invoice_id", id).in("kind", ["persona", "extra"]);

      const personaRows = people.map((p, idx) => {
        const price = Math.round((Number(p.price) || 0) * 100) / 100;
        return {
          user_id: user?.id,
          invoice_id: id,
          kind: "persona" as const,
          description: `${p.name || ""} | ${p.garment || ""}`,
          quantity: 1,
          unit_price: price,
          amount: price,
          position: idx,
        };
      });
      const extraRows = extras.map((e, idx) => {
        const amount = Math.round((Number(e.amount) || 0) * 100) / 100;
        const qty = Math.max(1, Math.round(Number(e.qty) || 1));
        return {
          user_id: user?.id,
          invoice_id: id,
          kind: "extra" as const,
          description: e.concept || "Extra",
          quantity: qty,
          unit_price: Math.round((amount / qty) * 100) / 100,
          amount,
          position: 1000 + idx,
        };
      });

      const rows = [...personaRows, ...extraRows];
      if (rows.length) {
        const { error } = await supabase.from("invoice_items").insert(rows);
        if (error) throw error;
      }

      // Sincroniza el total de la factura con el total de la plantilla
      // (personas + extras) para que, al marcar cobrada, entre el importe
      // correcto. Sin IVA.
      const peopleTotal = personaRows.reduce((s, r) => s + r.amount, 0);
      const extrasTotal = extraRows.reduce((s, r) => s + r.amount, 0);
      const grand = Math.round((peopleTotal + extrasTotal) * 100) / 100;
      await supabase
        .from("invoices")
        .update({ subtotal: grand, iva_rate: 0, iva_amount: 0, total: grand })
        .eq("id", id);
      setInvoice((inv) =>
        inv ? { ...inv, subtotal: grand, iva_rate: 0, iva_amount: 0, total: grand } : inv,
      );

      toast("Plantilla guardada");
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al guardar la plantilla", "error");
      return false;
    } finally {
      setSavingTpl(false);
    }
  }

  async function onDownloadTemplate() {
    const ok = await saveTemplate();
    if (!ok) return;
    const data: InvoiceTemplateData = {
      number: invoice?.number ?? null,
      orderTitle: order?.title ?? null,
      deliveryDate: order?.delivery_date ?? order?.due_date ?? null,
      businessName: settings?.business_name || "Vilgoa",
      logoUrl: settings?.logo_url ?? null,
      phone: settings?.phone ?? null,
      email: settings?.email ?? null,
      people: people.map((p) => ({
        name: p.name,
        garment: p.garment,
        price: Number(p.price) || 0,
      })),
      extras: extras.map((e) => ({
        concept: e.concept,
        qty: Math.max(1, Math.round(Number(e.qty) || 1)),
        amount: Number(e.amount) || 0,
      })),
    };
    try {
      await downloadInvoiceTemplatePdf(data);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al generar PDF", "error");
    }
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

  const validationErr = mode === "plantilla" ? validateTemplate() : null;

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

      {/* Selector de modo de generación */}
      <div className="card p-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => setMode("ia")}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
              mode === "ia" ? "bg-accent text-white" : "text-muted hover:bg-white/[0.04]"
            }`}
          >
            <Sparkles size={15} /> Generar con IA
          </button>
          <button
            onClick={() => setMode("plantilla")}
            className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
              mode === "plantilla" ? "bg-accent text-white" : "text-muted hover:bg-white/[0.04]"
            }`}
          >
            <FileText size={15} /> Generar con plantilla
          </button>
        </div>
        <p className="px-2 pb-1 pt-2 text-center text-xs text-faint">
          {mode === "ia"
            ? "Documento clásico con las líneas de la factura (como hasta ahora)."
            : "Plantilla determinista por persona, sin IA. Ideal para enviar por WhatsApp."}
        </p>
      </div>

      {/* ---------- MODO IA ---------- */}
      {mode === "ia" && (
        <>
          <div className="flex justify-end">
            <button onClick={onDownload} className="btn-primary" disabled={downloading}>
              <Download size={16} /> {downloading ? "Generando…" : "Descargar PDF"}
            </button>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-line/[0.08] bg-white/[0.02] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="brand text-2xl text-gradient">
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
                    {invoice.type === "presupuesto" ? "Presupuesto" : "Hoja de cobro"}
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
                  {iaItems.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5">{it.description}</td>
                      <td className="py-2.5 text-right tabular-nums">{it.quantity}</td>
                      <td className="py-2.5 text-right tabular-nums">{eur(it.unit_price)}</td>
                      <td className="py-2.5 text-right tabular-nums">{eur(it.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-5 ml-auto w-full max-w-xs text-sm">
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
        </>
      )}

      {/* ---------- MODO PLANTILLA ---------- */}
      {mode === "plantilla" && (
        <div className="space-y-5">
          {/* Personas */}
          <div className="card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-semibold">
                <Users size={16} className="text-accent" /> Personas
              </h2>
              <div className="flex items-center gap-2">
                <button className="btn-soft text-xs" onClick={precargarPersonas}>
                  <Wand2 size={14} /> Precargar del pedido
                </button>
                <button
                  className="btn-soft text-xs"
                  onClick={() => setPeople((p) => [...p, { name: "", garment: "", price: "" }])}
                >
                  <Plus size={14} /> Añadir persona
                </button>
              </div>
            </div>

            {people.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.03] p-2.5">
                <span className="text-xs text-muted">Aplicar precio a todas:</span>
                <input
                  type="number"
                  step="0.01"
                  className="input w-28 text-right"
                  placeholder="€ / persona"
                  value={bulkPrice}
                  onChange={(e) => setBulkPrice(e.target.value ? Number(e.target.value) : "")}
                />
                <button
                  className="btn-soft text-xs"
                  onClick={() => {
                    if (bulkPrice === "" || !(Number(bulkPrice) > 0)) return;
                    setPeople((ps) => ps.map((p) => ({ ...p, price: Number(bulkPrice) })));
                  }}
                >
                  Aplicar
                </button>
              </div>
            )}

            {people.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                Sin personas todavía. Precarga del pedido o añade a mano.
              </p>
            ) : (
              <div className="space-y-2">
                <div className="hidden gap-2 px-1 text-xs text-faint sm:flex">
                  <span className="flex-1">Nombre</span>
                  <span className="flex-1">Prenda (tipo · talla · color)</span>
                  <span className="w-24 text-right">Precio €</span>
                  <span className="w-8" />
                </div>
                {people.map((p, i) => (
                  <div key={i} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className="input flex-1"
                      placeholder="Nombre"
                      value={p.name}
                      onChange={(e) =>
                        setPeople((ps) => ps.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
                      }
                    />
                    <input
                      className="input flex-1"
                      placeholder="Camiseta · M · Negro"
                      value={p.garment}
                      onChange={(e) =>
                        setPeople((ps) => ps.map((x, j) => (j === i ? { ...x, garment: e.target.value } : x)))
                      }
                    />
                    <input
                      type="number"
                      step="0.01"
                      className="input w-full text-right sm:w-24"
                      placeholder="0,00"
                      value={p.price}
                      onChange={(e) =>
                        setPeople((ps) =>
                          ps.map((x, j) =>
                            j === i ? { ...x, price: e.target.value ? Number(e.target.value) : "" } : x,
                          ),
                        )
                      }
                    />
                    <button
                      onClick={() => setPeople((ps) => ps.filter((_, j) => j !== i))}
                      className="self-center rounded-lg px-2 text-faint hover:text-bad"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Extras */}
          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Extras</h2>
              <button
                className="btn-soft text-xs"
                onClick={() => setExtras((x) => [...x, { concept: "", qty: 1, amount: "" }])}
              >
                <Plus size={14} /> Añadir extra
              </button>
            </div>
            {extras.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted">
                Opcional. Ej.: «Envío — 5 €», «Descuento — -5 €».
              </p>
            ) : (
              <div className="space-y-2">
                {extras.map((e, i) => (
                  <div key={i} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className="input flex-1"
                      placeholder="Concepto (Envío, Descuento…)"
                      value={e.concept}
                      onChange={(ev) =>
                        setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, concept: ev.target.value } : x)))
                      }
                    />
                    <input
                      type="number"
                      className="input w-full text-right sm:w-16"
                      placeholder="Uds"
                      value={e.qty}
                      onChange={(ev) =>
                        setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, qty: Number(ev.target.value) } : x)))
                      }
                    />
                    <input
                      type="number"
                      step="0.01"
                      className="input w-full text-right sm:w-24"
                      placeholder="Importe"
                      value={e.amount}
                      onChange={(ev) =>
                        setExtras((xs) =>
                          xs.map((x, j) =>
                            j === i ? { ...x, amount: ev.target.value ? Number(ev.target.value) : "" } : x,
                          ),
                        )
                      }
                    />
                    <button
                      onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))}
                      className="self-center rounded-lg px-2 text-faint hover:text-bad"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Totales + acción */}
          <div className="card p-5">
            <div className="ml-auto w-full max-w-xs space-y-1.5 text-sm">
              <div className="flex justify-between text-muted">
                <span>Personas ({people.length})</span>
                <span className="tabular-nums">{eur(totals.peopleTotal)}</span>
              </div>
              {extras.length > 0 && (
                <div className="flex justify-between text-muted">
                  <span>Extras</span>
                  <span className="tabular-nums">{eur(totals.extrasTotal)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-accent/40 pt-2 text-base font-semibold">
                <span>TOTAL</span>
                <span className="text-accent tabular-nums">{eur(totals.total)}</span>
              </div>
            </div>

            {validationErr && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-warn/10 p-3 text-xs text-warn">
                <AlertTriangle size={15} /> {validationErr}
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                onClick={onDownloadTemplate}
                disabled={savingTpl || !!validationErr}
                className="btn-primary"
              >
                <Download size={16} /> {savingTpl ? "Guardando…" : "Guardar y descargar PDF"}
              </button>
            </div>
            <p className="mt-2 text-right text-xs text-faint">
              Se guarda asociado a esta hoja; sin IVA. No registra ingreso: eso ocurre al marcar el
              pedido como cobrado/entregado.
            </p>
          </div>
        </div>
      )}

      <button onClick={remove} className="btn-danger">
        <Trash2 size={15} /> Eliminar factura
      </button>
    </div>
  );
}
