"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, Field } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { today } from "@/lib/format";
import type { Client, OrderStatus } from "@/lib/types";
import { ArrowLeft } from "lucide-react";

export default function NuevoPedidoPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { toast } = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "",
    client_id: "",
    reference: "",
    status: "presupuesto" as OrderStatus,
    order_date: today(),
    due_date: "",
    notes: "",
  });

  useEffect(() => {
    supabase
      .from("clients")
      .select("id,name")
      .order("name")
      .then(({ data }) => setClients((data as Client[]) ?? []));
  }, [supabase]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    const { data, error } = await supabase
      .from("orders")
      .insert({
        title: form.title,
        client_id: form.client_id || null,
        reference: form.reference || null,
        status: form.status,
        order_date: form.order_date || null,
        due_date: form.due_date || null,
        notes: form.notes || null,
      })
      .select("id")
      .single();
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast("Pedido creado");
    router.push(`/pedidos/${data.id}`);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/pedidos"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={16} /> Pedidos
      </Link>
      <SectionTitle title="Nuevo pedido" desc="Luego podrás añadir prendas, archivos y facturas." />

      <form onSubmit={submit} className="card space-y-4 p-5">
        <Field label="Título / descripción *">
          <input
            className="input"
            required
            autoFocus
            placeholder="Camisetas equipo fútbol local"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cliente">
            <select
              className="input"
              value={form.client_id}
              onChange={(e) => setForm({ ...form, client_id: e.target.value })}
            >
              <option value="">— Sin cliente —</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Referencia / nº pedido">
            <input
              className="input"
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
            />
          </Field>
          <Field label="Estado">
            <select
              className="input"
              value={form.status}
              onChange={(e) =>
                setForm({ ...form, status: e.target.value as OrderStatus })
              }
            >
              <option value="presupuesto">Presupuesto</option>
              <option value="en_proceso">En proceso</option>
              <option value="terminado">Terminado</option>
              <option value="entregado">Entregado</option>
            </select>
          </Field>
          <Field label="Fecha del pedido">
            <input
              type="date"
              className="input"
              value={form.order_date}
              onChange={(e) => setForm({ ...form, order_date: e.target.value })}
            />
          </Field>
          <Field label="Fecha de entrega">
            <input
              type="date"
              className="input"
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Notas">
          <textarea
            className="input min-h-[80px]"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Link href="/pedidos" className="btn-soft">
            Cancelar
          </Link>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Creando…" : "Crear pedido"}
          </button>
        </div>
      </form>
    </div>
  );
}
