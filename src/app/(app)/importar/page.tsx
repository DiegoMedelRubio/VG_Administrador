"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, Field } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { downloadFile } from "@/lib/utils";
import { Download, Upload, Database, Copy, Check } from "lucide-react";

const SCHEMA_EXAMPLE = `{
  "_type": "vilgoa_order",
  "_version": 1,
  "order": {
    "title": "Camisetas peña El Barrio",
    "reference": "P-2026-014",
    "status": "en_proceso",
    "order_date": "2026-05-01",
    "due_date": "2026-05-10",
    "notes": "Entrega en mano",
    "client": { "name": "Peña El Barrio", "nif": "", "email": "" }
  },
  "items": [
    { "description": "Camiseta negra", "size": "M", "quantity": 10, "unit_cost": 3.5, "unit_price": 12 },
    { "description": "Camiseta negra", "size": "L", "quantity": 8, "unit_cost": 3.5, "unit_price": 12 }
  ],
  "expenses": [
    { "category": "dtf", "description": "DTF del pedido", "amount": 14.4, "dtf_meters": 1.8 }
  ]
}`;

export default function ImportarPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then(setText);
  }

  async function doImport() {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(text);
    } catch {
      return toast("El JSON no es válido.", "error");
    }
    if (data._type !== "vilgoa_order") {
      return toast("Formato no reconocido. Usa un export de pedido de Vilgoa.", "error");
    }
    setImporting(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const uid = user!.id;
      const order = data.order as Record<string, unknown>;
      const clientInfo = order.client as Record<string, unknown> | null;

      // Cliente: buscar por nombre o crear
      let clientId: string | null = null;
      if (clientInfo?.name) {
        const { data: existing } = await supabase
          .from("clients")
          .select("id")
          .ilike("name", String(clientInfo.name))
          .maybeSingle();
        if (existing) clientId = existing.id;
        else {
          const { data: nc } = await supabase
            .from("clients")
            .insert({
              user_id: uid,
              name: String(clientInfo.name),
              nif: (clientInfo.nif as string) || null,
              email: (clientInfo.email as string) || null,
            })
            .select("id")
            .single();
          clientId = nc?.id ?? null;
        }
      }

      const { data: newOrder, error } = await supabase
        .from("orders")
        .insert({
          user_id: uid,
          client_id: clientId,
          title: String(order.title || "Pedido importado"),
          reference: (order.reference as string) || null,
          status: (order.status as string) || "presupuesto",
          order_date: (order.order_date as string) || null,
          due_date: (order.due_date as string) || null,
          notes: (order.notes as string) || null,
        })
        .select("id")
        .single();
      if (error) throw error;

      const items = (data.items as Record<string, unknown>[]) || [];
      if (items.length) {
        await supabase.from("order_items").insert(
          items.map((it, idx) => ({
            user_id: uid,
            order_id: newOrder.id,
            description: String(it.description || "Prenda"),
            size: (it.size as string) || null,
            quantity: Number(it.quantity) || 1,
            unit_cost: Number(it.unit_cost) || 0,
            unit_price: Number(it.unit_price) || 0,
            position: idx,
          })),
        );
      }

      const expenses = (data.expenses as Record<string, unknown>[]) || [];
      if (expenses.length) {
        await supabase.from("expenses").insert(
          expenses.map((ex) => ({
            user_id: uid,
            order_id: newOrder.id,
            category: (ex.category as string) || "otros",
            description: (ex.description as string) || null,
            amount: Number(ex.amount) || 0,
            dtf_meters: ex.dtf_meters != null ? Number(ex.dtf_meters) : null,
          })),
        );
      }

      toast("Pedido importado ✨");
      router.push(`/pedidos/${newOrder.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al importar", "error");
    } finally {
      setImporting(false);
    }
  }

  async function fullBackup() {
    setExporting(true);
    try {
      const tables = [
        "settings",
        "clients",
        "suppliers",
        "garment_models",
        "orders",
        "order_items",
        "expenses",
        "invoices",
        "invoice_items",
        "tasks",
        "time_entries",
      ];
      const backup: Record<string, unknown> = {
        _type: "vilgoa_backup",
        _version: 1,
        exported_at: new Date().toISOString(),
      };
      for (const t of tables) {
        const { data } = await supabase.from(t).select("*");
        backup[t] = data ?? [];
      }
      downloadFile(
        `vilgoa-backup-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(backup, null, 2),
      );
      toast("Copia de seguridad descargada");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setExporting(false);
    }
  }

  function copySchema() {
    navigator.clipboard.writeText(SCHEMA_EXAMPLE);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <SectionTitle
        title="Importar / Exportar"
        desc="Trae pedidos hechos con Claude en el móvil, o haz una copia de seguridad."
      />

      {/* Importar */}
      <div className="card space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <Upload size={16} className="text-muted" /> Importar un pedido
        </h2>
        <Field label="Pega el JSON del pedido o sube un archivo">
          <textarea
            className="input min-h-[140px] font-mono text-xs"
            placeholder='{ "_type": "vilgoa_order", ... }'
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn-soft cursor-pointer">
            <Upload size={15} /> Subir archivo .json
            <input type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
          </label>
          <button onClick={doImport} disabled={importing || !text.trim()} className="btn-primary ml-auto">
            {importing ? "Importando…" : "Importar pedido"}
          </button>
        </div>
      </div>

      {/* Formato para Claude */}
      <div className="card mt-5 space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold">
            <Database size={16} className="text-muted" /> Formato para Claude (móvil)
          </h2>
          <button onClick={copySchema} className="btn-soft text-xs">
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
        <p className="text-sm text-muted">
          Dile a Claude: <span className="text-ink">“prepárame este pedido para importar en Vilgoa con este formato JSON”</span> y pégale esto:
        </p>
        <pre className="overflow-x-auto rounded-xl bg-black/30 p-3 text-xs text-muted">
          {SCHEMA_EXAMPLE}
        </pre>
      </div>

      {/* Exportar */}
      <div className="card mt-5 flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Download size={16} className="text-muted" /> Copia de seguridad
          </h2>
          <p className="mt-1 text-sm text-muted">Descarga todos tus datos en un archivo JSON.</p>
        </div>
        <button onClick={fullBackup} disabled={exporting} className="btn-ghost">
          <Download size={15} /> {exporting ? "Exportando…" : "Exportar todo"}
        </button>
      </div>
    </div>
  );
}
