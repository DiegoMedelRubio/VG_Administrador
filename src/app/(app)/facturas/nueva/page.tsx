"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, Field, Spinner, PageLoader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { eur, meters, today } from "@/lib/format";
import type {
  Order,
  OrderItem,
  Client,
  Settings,
  InvoiceType,
  DtfAnalysisResult,
} from "@/lib/types";
import {
  ArrowLeft,
  Sparkles,
  ImagePlus,
  X,
  Scissors,
  Receipt,
  Plus,
  Trash2,
  Wand2,
} from "lucide-react";

type ImgKind = "diseno" | "dtf" | "factura_dtf" | "factura_prendas";
interface Img {
  id: string;
  kind: ImgKind;
  file: File;
  preview: string;
}
interface Line {
  description: string;
  quantity: number;
  unit_price: number;
}

const UPLOAD_GROUPS: { kind: ImgKind; label: string; icon: React.ReactNode; hint: string }[] = [
  { kind: "diseno", label: "Diseños del pedido", icon: <ImagePlus size={15} />, hint: "Los dibujos de ESTE pedido" },
  { kind: "dtf", label: "Lámina DTF completa", icon: <Scissors size={15} />, hint: "El gang sheet que pediste" },
  { kind: "factura_dtf", label: "Factura del DTF", icon: <Receipt size={15} />, hint: "Opcional (foto)" },
  { kind: "factura_prendas", label: "Factura de prendas", icon: <Receipt size={15} />, hint: "Opcional (foto)" },
];

async function resizeToDataUrl(file: File, maxDim = 1600): Promise<string> {
  const dataUrl: string = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
  try {
    const img = document.createElement("img");
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = dataUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return dataUrl;
  }
}

export default function NuevaFacturaPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <NuevaFacturaInner />
    </Suspense>
  );
}

function NuevaFacturaInner() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const params = useSearchParams();
  const orderParam = params.get("order");
  const { toast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);

  const [orderId, setOrderId] = useState(orderParam ?? "");
  const [clientId, setClientId] = useState("");
  const [type, setType] = useState<InvoiceType>("factura");
  const [images, setImages] = useState<Img[]>([]);

  const [rollWidth, setRollWidth] = useState(60);
  const [dtfMeters, setDtfMeters] = useState<number | "">("");
  const [dtfCost, setDtfCost] = useState<number | "">("");
  const [garmentsCost, setGarmentsCost] = useState<number | "">("");
  const [targetMargin, setTargetMargin] = useState<number | "">(50);
  const [notes, setNotes] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [ai, setAi] = useState<DtfAnalysisResult | null>(null);
  const [lines, setLines] = useState<Line[]>([{ description: "", quantity: 1, unit_price: 0 }]);
  const [ivaRate, setIvaRate] = useState(21);
  const [invoiceNotes, setInvoiceNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const [o, c, s] = await Promise.all([
        supabase.from("orders").select("*, client:clients(id,name)").order("created_at", { ascending: false }),
        supabase.from("clients").select("*").order("name"),
        supabase.from("settings").select("*").maybeSingle(),
      ]);
      setOrders((o.data as Order[]) ?? []);
      setClients((c.data as Client[]) ?? []);
      const st = s.data as Settings | null;
      setSettings(st);
      if (st) {
        setRollWidth(st.dtf_roll_width_cm ?? 60);
        setIvaRate(st.default_iva ?? 21);
      }
    })();
  }, [supabase]);

  // Prefill desde pedido
  useEffect(() => {
    if (!orderId) return;
    (async () => {
      const [o, it] = await Promise.all([
        supabase.from("orders").select("*, client:clients(*)").eq("id", orderId).single(),
        supabase.from("order_items").select("*").eq("order_id", orderId).order("position"),
      ]);
      const ord = o.data as Order & { client: Client | null };
      if (ord?.client_id) setClientId(ord.client_id);
      const items = (it.data as OrderItem[]) ?? [];
      if (items.length) {
        const cost = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);
        setGarmentsCost(cost || "");
        setLines(
          items.map((i) => ({
            description: `${i.description}${i.size ? ` (${i.size})` : ""}`,
            quantity: i.quantity,
            unit_price: i.unit_price,
          })),
        );
      }
    })();
  }, [orderId, supabase]);

  async function addImages(kind: ImgKind, files: FileList | null) {
    if (!files) return;
    const arr = Array.from(files);
    const mapped = await Promise.all(
      arr.map(async (file) => ({
        id: crypto.randomUUID(),
        kind,
        file,
        preview: URL.createObjectURL(file),
      })),
    );
    setImages((p) => [...p, ...mapped]);
  }
  function removeImage(id: string) {
    setImages((p) => p.filter((x) => x.id !== id));
  }

  async function analyze() {
    const order = orders.find((o) => o.id === orderId);
    if (images.filter((i) => i.kind === "dtf" || i.kind === "diseno").length === 0) {
      toast("Sube al menos la lámina DTF y los diseños.", "error");
      return;
    }
    setAnalyzing(true);
    setAi(null);
    try {
      let items: { description: string; size?: string | null; quantity: number }[] = [];
      if (orderId) {
        const { data } = await supabase
          .from("order_items")
          .select("description,size,quantity")
          .eq("order_id", orderId);
        items = (data as OrderItem[])?.map((i) => ({
          description: i.description,
          size: i.size,
          quantity: i.quantity,
        })) ?? [];
      }
      const imgPayload = await Promise.all(
        images.map(async (im) => ({
          kind: im.kind,
          name: im.file.name,
          dataUrl: await resizeToDataUrl(im.file),
        })),
      );
      const res = await fetch("/api/analyze-dtf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderTitle: order?.title,
          items,
          rollWidthCm: rollWidth,
          dtfTotalMeters: dtfMeters === "" ? null : dtfMeters,
          dtfTotalCost: dtfCost === "" ? null : dtfCost,
          garmentsCostKnown: garmentsCost === "" ? null : garmentsCost,
          targetMargin: targetMargin === "" ? null : targetMargin,
          extraNotes: notes,
          images: imgPayload,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Error al analizar");
      const result = json.result as DtfAnalysisResult;
      setAi(result);
      if (result.suggested_invoice_lines?.length) {
        setLines(
          result.suggested_invoice_lines.map((l) => ({
            description: l.description,
            quantity: l.quantity || 1,
            unit_price: l.unit_price || 0,
          })),
        );
      }
      toast("Análisis completado ✨");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setAnalyzing(false);
    }
  }

  function applyOption(revenue: number) {
    const current = lines.reduce((s, l) => s + l.quantity * l.unit_price, 0);
    if (current <= 0) {
      setLines([{ description: "Pedido personalizado", quantity: 1, unit_price: revenue }]);
      return;
    }
    const k = revenue / current;
    setLines((ls) => ls.map((l) => ({ ...l, unit_price: Math.round(l.unit_price * k * 100) / 100 })));
    toast("Precios ajustados a la opción elegida");
  }

  const subtotal = lines.reduce((s, l) => s + (l.quantity || 0) * (l.unit_price || 0), 0);
  const ivaAmount = (subtotal * ivaRate) / 100;
  const total = subtotal + ivaAmount;

  async function save() {
    if (!clientId) {
      toast("Elige un cliente para la factura.", "error");
      return;
    }
    if (lines.length === 0 || subtotal <= 0) {
      toast("Añade al menos una línea con importe.", "error");
      return;
    }
    setSaving(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const prefix = settings?.invoice_prefix || "VG";
      const n = settings?.next_invoice_number || 1;
      const year = new Date().getFullYear();
      const number = `${prefix}-${year}-${String(n).padStart(4, "0")}`;

      const { data: inv, error } = await supabase
        .from("invoices")
        .insert({
          user_id: user?.id,
          order_id: orderId || null,
          client_id: clientId,
          number,
          type,
          issue_date: today(),
          subtotal: Math.round(subtotal * 100) / 100,
          iva_rate: ivaRate,
          iva_amount: Math.round(ivaAmount * 100) / 100,
          total: Math.round(total * 100) / 100,
          notes: invoiceNotes || null,
          status: "borrador",
        })
        .select("id")
        .single();
      if (error) throw error;

      await supabase.from("invoice_items").insert(
        lines.map((l, idx) => ({
          user_id: user?.id,
          invoice_id: inv.id,
          description: l.description,
          quantity: l.quantity,
          unit_price: l.unit_price,
          amount: Math.round(l.quantity * l.unit_price * 100) / 100,
          position: idx,
        })),
      );

      if (settings) {
        await supabase
          .from("settings")
          .update({ next_invoice_number: n + 1 })
          .eq("user_id", user?.id);
      }

      toast("Factura creada");
      router.push(`/facturas/${inv.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al guardar", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/facturas"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={16} /> Facturas
      </Link>
      <SectionTitle
        title="Nueva factura"
        desc="Sube los diseños y el DTF, deja que la IA calcule los metros y sugiera precios. O hazla a mano."
      />

      {/* Datos básicos */}
      <div className="card space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Tipo">
            <select className="input" value={type} onChange={(e) => setType(e.target.value as InvoiceType)}>
              <option value="factura">Factura</option>
              <option value="presupuesto">Presupuesto</option>
            </select>
          </Field>
          <Field label="Pedido">
            <select className="input" value={orderId} onChange={(e) => setOrderId(e.target.value)}>
              <option value="">— Sin pedido —</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cliente *">
            <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">— Elegir —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {clients.length === 0 && (
          <p className="text-xs text-warn">
            No tienes clientes.{" "}
            <Link href="/clientes" className="underline">
              Crea uno primero
            </Link>
            .
          </p>
        )}
      </div>

      {/* IA */}
      <div className="card mt-5 space-y-4 p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-accent2 text-white">
            <Sparkles size={16} />
          </span>
          <div>
            <h2 className="font-semibold">Cálculo con IA (opcional)</h2>
            <p className="text-xs text-muted">
              Mide los metros de DTF del pedido y sugiere precios con beneficio.
            </p>
          </div>
        </div>

        {/* Uploads */}
        <div className="grid gap-3 sm:grid-cols-2">
          {UPLOAD_GROUPS.map((g) => (
            <div key={g.kind}>
              <label className="label">{g.label}</label>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line/15 bg-white/[0.03] px-3 py-2.5 text-sm text-muted hover:border-accent/50">
                {g.icon} <span className="flex-1">{g.hint}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    addImages(g.kind, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {images
                  .filter((i) => i.kind === g.kind)
                  .map((im) => (
                    <div key={im.id} className="group relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={im.preview}
                        alt=""
                        className="h-14 w-14 rounded-lg object-cover"
                      />
                      <button
                        onClick={() => removeImage(im.id)}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-bad p-0.5 text-white opacity-0 transition group-hover:opacity-100"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>

        {/* Datos DTF */}
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Ancho rollo (cm)">
            <input type="number" className="input" value={rollWidth} onChange={(e) => setRollWidth(Number(e.target.value))} />
          </Field>
          <Field label="Metros DTF (factura)">
            <input
              type="number"
              step="0.01"
              className="input"
              placeholder="auto"
              value={dtfMeters}
              onChange={(e) => setDtfMeters(e.target.value ? Number(e.target.value) : "")}
            />
          </Field>
          <Field label="Coste DTF total (€)">
            <input
              type="number"
              step="0.01"
              className="input"
              placeholder="auto"
              value={dtfCost}
              onChange={(e) => setDtfCost(e.target.value ? Number(e.target.value) : "")}
            />
          </Field>
          <Field label="Margen objetivo (%)">
            <input
              type="number"
              className="input"
              value={targetMargin}
              onChange={(e) => setTargetMargin(e.target.value ? Number(e.target.value) : "")}
            />
          </Field>
        </div>
        <Field label="Notas para la IA">
          <input
            className="input"
            placeholder="Añade 2 tazas a 8€, descuento cliente habitual…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        <button onClick={analyze} disabled={analyzing} className="btn-primary w-full">
          {analyzing ? (
            <>
              <Spinner /> Analizando con IA…
            </>
          ) : (
            <>
              <Wand2 size={16} /> Analizar y sugerir precios
            </>
          )}
        </button>

        {/* Resultado IA */}
        {ai && (
          <div className="space-y-4 rounded-xl border border-accent/20 bg-accent/[0.04] p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MiniStat label="DTF del pedido" value={meters(ai.order_dtf_meters)} />
              <MiniStat label="Coste DTF" value={eur(ai.order_dtf_cost)} />
              <MiniStat label="Coste prendas" value={eur(ai.garments_cost)} />
              <MiniStat label="Coste total" value={eur(ai.total_cost)} strong />
            </div>

            {ai.reasoning && (
              <p className="rounded-lg bg-white/[0.03] p-3 text-xs text-muted">{ai.reasoning}</p>
            )}

            {ai.price_options?.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-medium text-muted">
                  Elige un precio (ajusta las líneas al total):
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {ai.price_options.map((opt, i) => (
                    <button
                      key={i}
                      onClick={() => applyOption(opt.total_revenue)}
                      className="rounded-xl border border-line/10 bg-card p-3 text-left transition hover:border-accent/50"
                    >
                      <p className="text-xs text-muted">{opt.label}</p>
                      <p className="text-lg font-semibold">{eur(opt.total_revenue)}</p>
                      <p className="text-xs text-good">
                        +{eur(opt.profit)} · {opt.margin_pct.toFixed(0)}%
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Líneas de factura */}
      <div className="card mt-5 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Líneas de la factura</h2>
          <button
            className="btn-soft text-xs"
            onClick={() => setLines((l) => [...l, { description: "", quantity: 1, unit_price: 0 }])}
          >
            <Plus size={14} /> Añadir línea
          </button>
        </div>
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="flex gap-2">
              <input
                className="input flex-1"
                placeholder="Concepto"
                value={l.description}
                onChange={(e) =>
                  setLines((ls) => ls.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))
                }
              />
              <input
                type="number"
                className="input w-16 text-right"
                value={l.quantity}
                onChange={(e) =>
                  setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))
                }
              />
              <input
                type="number"
                step="0.01"
                className="input w-24 text-right"
                value={l.unit_price}
                onChange={(e) =>
                  setLines((ls) => ls.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))
                }
              />
              <button
                onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                className="rounded-lg px-2 text-faint hover:text-bad"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <Field label="IVA (%)">
            <input
              type="number"
              className="input w-24"
              value={ivaRate}
              onChange={(e) => setIvaRate(Number(e.target.value))}
            />
          </Field>
          <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between text-muted">
              <span>Subtotal</span>
              <span className="tabular-nums">{eur(subtotal)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>IVA</span>
              <span className="tabular-nums">{eur(ivaAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-accent/40 pt-1.5 text-base font-semibold">
              <span>Total</span>
              <span className="text-accent tabular-nums">{eur(total)}</span>
            </div>
          </div>
        </div>

        <Field label="Notas en la factura">
          <textarea
            className="input mt-3 min-h-[60px]"
            placeholder="Forma de pago, plazos de entrega…"
            value={invoiceNotes}
            onChange={(e) => setInvoiceNotes(e.target.value)}
          />
        </Field>
      </div>

      <div className="mt-5 flex justify-end gap-2">
        <Link href="/facturas" className="btn-soft">
          Cancelar
        </Link>
        <button onClick={save} disabled={saving} className="btn-primary">
          {saving ? "Guardando…" : "Crear factura"}
        </button>
      </div>
    </div>
  );
}

function MiniStat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`tabular-nums ${strong ? "text-base font-semibold text-ink" : "text-sm"}`}>
        {value}
      </p>
    </div>
  );
}
