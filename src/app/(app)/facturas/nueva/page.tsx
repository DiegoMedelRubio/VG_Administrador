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
  Check,
  Send,
  FileText,
  Pencil,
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
interface ChatMsg {
  who: "me" | "ai";
  text: string;
}

const UPLOAD_GROUPS: {
  kind: ImgKind;
  label: string;
  icon: React.ReactNode;
  hint: string;
}[] = [
  { kind: "diseno", label: "Diseños del pedido", icon: <ImagePlus size={15} />, hint: "Los dibujos de ESTE pedido" },
  { kind: "dtf", label: "Lámina DTF completa", icon: <Scissors size={15} />, hint: "El gang sheet que pediste" },
  { kind: "factura_dtf", label: "Factura del DTF", icon: <Receipt size={15} />, hint: "Opcional (foto)" },
  { kind: "factura_prendas", label: "Factura de prendas", icon: <Receipt size={15} />, hint: "Opcional (foto)" },
];

const STEPS = ["Archivos", "Análisis DTF", "Precio", "Hoja de cobro"];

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

  const [step, setStep] = useState(0);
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
  const [invoiceNotes, setInvoiceNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([
    { who: "ai", text: "He preparado las líneas de la hoja de cobro. ¿Añado algún concepto más? Ej.: \"añade 5 € de envío\"." },
  ]);
  const [chatIn, setChatIn] = useState("");

  const docLabel = type === "presupuesto" ? "Presupuesto" : "Hoja de cobro";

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
      if (st) setRollWidth(st.dtf_roll_width_cm ?? 60);
    })();
  }, [supabase]);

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
    const mapped = Array.from(files).map((file) => ({
      id: crypto.randomUUID(),
      kind,
      file,
      preview: URL.createObjectURL(file),
    }));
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
        items =
          (data as OrderItem[])?.map((i) => ({
            description: i.description,
            size: i.size,
            quantity: i.quantity,
          })) ?? [];
      }
      const imgPayload = await Promise.all(
        images.map(async (im) => ({ kind: im.kind, name: im.file.name, dataUrl: await resizeToDataUrl(im.file) })),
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
      setStep(1);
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
    } else {
      const k = revenue / current;
      setLines((ls) => ls.map((l) => ({ ...l, unit_price: Math.round(l.unit_price * k * 100) / 100 })));
    }
    toast("Precios ajustados a la opción elegida");
  }

  function sendChat() {
    const text = chatIn.trim();
    if (!text) return;
    setChatIn("");
    setChat((c) => [...c, { who: "me", text }]);
    const m = text.match(/(\d+(?:[.,]\d+)?)\s*€?/);
    const price = m ? parseFloat(m[1].replace(",", ".")) : 0;
    let desc = text
      .replace(/a[ñn]ade|agrega|añadir|suma|pon|incluye/gi, "")
      .replace(/(\d+(?:[.,]\d+)?)\s*€?/, "")
      .replace(/\bde\b/gi, "")
      .trim();
    if (!desc) desc = "Concepto extra";
    desc = desc.charAt(0).toUpperCase() + desc.slice(1);
    setLines((ls) => [...ls, { description: desc, quantity: 1, unit_price: price }]);
    setTimeout(() => {
      setChat((c) => [
        ...c,
        { who: "ai", text: `Hecho ✓ He añadido "${desc}"${price ? ` por ${eur(price)}` : ""} y recalculado el total.` },
      ]);
    }, 500);
  }

  const total = lines.reduce((s, l) => s + (l.quantity || 0) * (l.unit_price || 0), 0);

  async function save() {
    if (!clientId) {
      toast("Elige un cliente.", "error");
      setStep(0);
      return;
    }
    if (lines.length === 0 || total <= 0) {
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
          subtotal: Math.round(total * 100) / 100,
          iva_rate: 0,
          iva_amount: 0,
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
        await supabase.from("settings").update({ next_invoice_number: n + 1 }).eq("user_id", user?.id);
      }
      toast("Hoja de cobro creada");
      router.push(`/facturas/${inv.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al guardar", "error");
    } finally {
      setSaving(false);
    }
  }

  const clientName = clients.find((c) => c.id === clientId)?.name ?? "Cliente";

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/facturas" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={16} /> Facturas
      </Link>
      <SectionTitle
        title="Nueva hoja de cobro"
        desc="Sube los diseños y el DTF, deja que la IA mida los metros y te sugiera precios. O hazla a mano."
      />

      {/* Pasos */}
      <div className="mb-6 flex flex-wrap items-center gap-x-1 gap-y-2">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <button
              onClick={() => (i < step ? setStep(i) : undefined)}
              className={`flex items-center gap-2 text-sm font-semibold ${
                i === step ? "text-ink" : i < step ? "text-muted" : "text-faint"
              } ${i < step ? "cursor-pointer" : "cursor-default"}`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs transition ${
                  i < step
                    ? "bg-good text-white"
                    : i === step
                      ? "bg-accent text-white"
                      : "bg-white/5 text-muted"
                }`}
              >
                {i < step ? <Check size={14} /> : i + 1}
              </span>
              <span className="hidden sm:inline">{i === 3 ? docLabel : s}</span>
            </button>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-5 bg-line/20" />}
          </div>
        ))}
      </div>

      {/* ---------- PASO 0: Archivos ---------- */}
      {step === 0 && (
        <div className="space-y-5">
          <div className="card space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Tipo">
                <select className="input" value={type} onChange={(e) => setType(e.target.value as InvoiceType)}>
                  <option value="factura">Hoja de cobro</option>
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

          <div className="card space-y-4 p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-accent2 text-white">
                <Sparkles size={16} />
              </span>
              <div>
                <h2 className="font-semibold">Archivos del pedido</h2>
                <p className="text-xs text-muted">Diseños, lámina DTF y, si las tienes, las facturas de proveedor.</p>
              </div>
            </div>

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
                          <img src={im.preview} alt="" className="h-14 w-14 rounded-lg object-cover" />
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

            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Ancho rollo (cm)">
                <input type="number" className="input" value={rollWidth} onChange={(e) => setRollWidth(Number(e.target.value))} />
              </Field>
              <Field label="Metros DTF (factura)">
                <input type="number" step="0.01" className="input" placeholder="auto" value={dtfMeters}
                  onChange={(e) => setDtfMeters(e.target.value ? Number(e.target.value) : "")} />
              </Field>
              <Field label="Coste DTF total (€)">
                <input type="number" step="0.01" className="input" placeholder="auto" value={dtfCost}
                  onChange={(e) => setDtfCost(e.target.value ? Number(e.target.value) : "")} />
              </Field>
              <Field label="Margen objetivo (%)">
                <input type="number" className="input" value={targetMargin}
                  onChange={(e) => setTargetMargin(e.target.value ? Number(e.target.value) : "")} />
              </Field>
            </div>
            <Field label="Notas para la IA">
              <input className="input" placeholder="Añade 2 tazas a 8 €, descuento cliente habitual…" value={notes}
                onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <button className="btn-soft" onClick={() => setStep(2)}>
              <Pencil size={15} /> Rellenar a mano
            </button>
            <button onClick={analyze} disabled={analyzing} className="btn-primary">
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
          </div>
        </div>
      )}

      {/* ---------- PASO 1: Análisis DTF ---------- */}
      {step === 1 && ai && (
        <div className="space-y-5">
          <div className="card space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Diseños localizados en el DTF</h2>
              <span className="chip bg-accent/15 text-accent">
                <Sparkles size={13} /> IA
              </span>
            </div>
            <DtfFilm designs={ai.identified_designs} meters={ai.order_dtf_meters} rollWidth={rollWidth} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MiniStat label="DTF del pedido" value={meters(ai.order_dtf_meters)} tone="text-accent" />
              <MiniStat label="Coste DTF" value={eur(ai.order_dtf_cost)} tone="text-bad" />
              <MiniStat label="Coste prendas" value={eur(ai.garments_cost)} />
              <MiniStat label="Coste total" value={eur(ai.total_cost)} strong />
            </div>
            {ai.reasoning && (
              <p className="rounded-xl bg-white/[0.03] p-3 text-xs text-muted">{ai.reasoning}</p>
            )}
          </div>
          <div className="flex justify-between">
            <button className="btn-soft" onClick={() => setStep(0)}>
              Atrás
            </button>
            <button className="btn-primary" onClick={() => setStep(2)}>
              Ver precios sugeridos
            </button>
          </div>
        </div>
      )}

      {/* ---------- PASO 2: Precio ---------- */}
      {step === 2 && (
        <div className="space-y-5">
          {ai?.price_options?.length ? (
            <div className="card p-5">
              <h2 className="mb-1 font-semibold">Precios óptimos sugeridos</h2>
              <p className="mb-4 text-xs text-muted">
                Coste total del pedido: <b className="text-ink">{eur(ai.total_cost)}</b>. Elige un precio y se ajustan las líneas.
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {ai.price_options.map((opt, i) => (
                  <button
                    key={i}
                    onClick={() => applyOption(opt.total_revenue)}
                    className="rounded-xl border border-line/10 bg-card p-3.5 text-left transition hover:border-accent/60"
                  >
                    <p className="text-xs text-muted">{opt.label}</p>
                    <p className="text-xl font-semibold">{eur(opt.total_revenue)}</p>
                    <p className="mt-0.5 text-xs text-good">
                      +{eur(opt.profit)} · {opt.margin_pct.toFixed(0)}%
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Chat */}
          <div className="card p-4">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles size={15} className="text-accent" />
              <b className="text-sm">Ajusta la hoja de cobro por chat</b>
            </div>
            <div className="flex max-h-56 flex-col gap-2 overflow-y-auto p-1">
              {chat.map((m, i) => (
                <div
                  key={i}
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                    m.who === "me"
                      ? "self-end rounded-br-md bg-accent text-white"
                      : "self-start rounded-bl-md bg-white/[0.05]"
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                className="input"
                placeholder='Ej. "añade 5 € de envío"'
                value={chatIn}
                onChange={(e) => setChatIn(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendChat()}
              />
              <button className="btn-primary px-3.5" onClick={sendChat}>
                <Send size={16} />
              </button>
            </div>
          </div>

          {/* Líneas */}
          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Líneas de la hoja de cobro</h2>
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
                    onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))}
                  />
                  <input
                    type="number"
                    step="0.01"
                    className="input w-24 text-right"
                    value={l.unit_price}
                    onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))}
                  />
                  <button onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="rounded-lg px-2 text-faint hover:text-bad">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-line/[0.08] pt-4">
              <span className="text-sm text-muted">Total</span>
              <span className="text-xl font-semibold text-accent tabular-nums">{eur(total)}</span>
            </div>
            <Field label="Notas en la hoja de cobro">
              <textarea
                className="input mt-3 min-h-[60px]"
                placeholder="Forma de pago, plazos de entrega…"
                value={invoiceNotes}
                onChange={(e) => setInvoiceNotes(e.target.value)}
              />
            </Field>
          </div>

          <div className="flex justify-between">
            <button className="btn-soft" onClick={() => setStep(ai ? 1 : 0)}>
              Atrás
            </button>
            <button className="btn-primary" onClick={() => setStep(3)}>
              <FileText size={16} /> Ver hoja de cobro
            </button>
          </div>
        </div>
      )}

      {/* ---------- PASO 3: Preview ---------- */}
      {step === 3 && (
        <div className="space-y-5">
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/[0.08] p-4">
              <div className="flex items-center gap-2 text-good">
                <Check size={16} /> <b className="text-sm">Lista para guardar</b>
              </div>
            </div>
            <div className="p-5">
              <div className="rounded-xl bg-white p-6 text-[#1a1725] shadow-soft">
                <div className="mb-4 flex items-start justify-between">
                  <div>
                    <div className="text-xl font-bold text-accent">{settings?.business_name || "Vilgoa"}</div>
                    <div className="mt-1 whitespace-pre-line text-[11px] text-[#8b86a0]">
                      {[settings?.nif ? `NIF ${settings.nif}` : "", settings?.address].filter(Boolean).join("\n")}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-bold uppercase">{docLabel}</div>
                    <div className="text-[11px] text-[#8b86a0]">{new Date().toLocaleDateString("es-ES")}</div>
                  </div>
                </div>
                <div className="text-[10px] uppercase tracking-wide text-[#8b86a0]">Para</div>
                <b>{clientName}</b>
                <table className="my-3 w-full text-[13px]">
                  <thead>
                    <tr className="text-[#8b86a0]">
                      <th className="border-b border-[#eee] py-1.5 text-left text-[10px] uppercase">Concepto</th>
                      <th className="border-b border-[#eee] py-1.5 text-right text-[10px] uppercase">Uds</th>
                      <th className="border-b border-[#eee] py-1.5 text-right text-[10px] uppercase">Precio</th>
                      <th className="border-b border-[#eee] py-1.5 text-right text-[10px] uppercase">Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => (
                      <tr key={i}>
                        <td className="border-b border-[#f1f1f4] py-2">{l.description || "—"}</td>
                        <td className="border-b border-[#f1f1f4] py-2 text-right tabular-nums">{l.quantity}</td>
                        <td className="border-b border-[#f1f1f4] py-2 text-right tabular-nums">{eur(l.unit_price)}</td>
                        <td className="border-b border-[#f1f1f4] py-2 text-right tabular-nums">{eur(l.quantity * l.unit_price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="ml-auto flex max-w-[220px] items-center justify-between border-t-2 border-accent pt-2 text-base font-bold">
                  <span>TOTAL</span>
                  <span className="text-accent tabular-nums">{eur(total)}</span>
                </div>
                {invoiceNotes && <p className="mt-4 whitespace-pre-line text-[11px] text-[#666]">{invoiceNotes}</p>}
              </div>
            </div>
          </div>

          <div className="flex justify-between">
            <button className="btn-soft" onClick={() => setStep(2)}>
              Atrás
            </button>
            <button className="btn-primary" onClick={save} disabled={saving}>
              {saving ? "Guardando…" : "Guardar hoja de cobro"}
            </button>
          </div>
          <p className="text-center text-xs text-faint">Al guardar podrás descargar el PDF desde la hoja de cobro.</p>
        </div>
      )}
    </div>
  );
}

function MiniStat({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: string;
}) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`tabular-nums ${strong ? "text-base font-semibold text-ink" : `text-sm ${tone ?? ""}`}`}>{value}</p>
    </div>
  );
}

/* Visualización de la lámina DTF con los diseños del pedido marcados */
function DtfFilm({
  designs,
  meters: m,
  rollWidth,
}: {
  designs: DtfAnalysisResult["identified_designs"];
  meters: number;
  rollWidth: number;
}) {
  const items = (designs && designs.length ? designs : []).slice(0, 10);
  return (
    <div
      className="relative overflow-hidden rounded-xl border border-line/15 p-3"
      style={{
        minHeight: 150,
        background:
          "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.035), rgb(255 255 255 / 0.035) 2px, transparent 2px, transparent 42px)",
      }}
    >
      <div className="flex flex-wrap content-start gap-2" style={{ minHeight: 120 }}>
        {items.length === 0 ? (
          <p className="text-xs text-faint">Sin diseños detectados.</p>
        ) : (
          items.map((d, i) => {
            const frac = Math.max(0.04, Math.min(0.5, d.estimated_area_fraction || 0.08));
            const w = 40 + frac * 240;
            const h = 40 + frac * 150;
            return (
              <div
                key={i}
                className={`grid place-items-center rounded-md border-2 text-center text-[10px] font-semibold ${
                  d.belongs_to_order
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-line/20 bg-white/[0.03] text-faint opacity-60"
                }`}
                style={{ width: w, height: h }}
                title={d.notes || d.name}
              >
                <span className="px-1 leading-tight">{d.name}</span>
              </div>
            );
          })
        )}
      </div>
      <div className="absolute bottom-1.5 right-2 text-[10px] text-faint">
        ↔ {rollWidth} cm · {meters(m)} del pedido
      </div>
    </div>
  );
}
