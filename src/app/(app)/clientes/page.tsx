"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, EmptyState, Field } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import type { Client } from "@/lib/types";
import { Plus, Users, Pencil, Trash2, Mail, Phone } from "lucide-react";

const EMPTY: Partial<Client> = { name: "" };

export default function ClientesPage() {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Client[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Client>>(EMPTY);
  const [saving, setSaving] = useState(false);

  async function load() {
    const { data } = await supabase
      .from("clients")
      .select("*")
      .order("name");
    setRows((data as Client[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openNew() {
    setEditing(EMPTY);
    setOpen(true);
  }
  function openEdit(c: Client) {
    setEditing(c);
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing.name?.trim()) return;
    setSaving(true);
    const payload = {
      name: editing.name,
      nif: editing.nif || null,
      address: editing.address || null,
      city: editing.city || null,
      postal_code: editing.postal_code || null,
      email: editing.email || null,
      phone: editing.phone || null,
      notes: editing.notes || null,
    };
    let error;
    if (editing.id) {
      ({ error } = await supabase.from("clients").update(payload).eq("id", editing.id));
    } else {
      ({ error } = await supabase.from("clients").insert(payload));
    }
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast(editing.id ? "Cliente actualizado" : "Cliente creado");
    setOpen(false);
    load();
  }

  async function remove(c: Client) {
    const ok = await confirm({
      message: `¿Eliminar a ${c.name}? Sus pedidos no se borran, solo quedan sin cliente.`,
      danger: true,
      confirmLabel: "Eliminar",
    });
    if (!ok) return;
    const { error } = await supabase.from("clients").delete().eq("id", c.id);
    if (error) return toast(error.message, "error");
    toast("Cliente eliminado");
    load();
  }

  if (loading) return <PageLoader />;

  return (
    <div>
      <SectionTitle
        title="Clientes"
        desc="Tu agenda de clientes para pedidos y facturas."
        right={
          <button className="btn-primary" onClick={openNew}>
            <Plus size={16} /> Nuevo cliente
          </button>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Users size={22} />}
          title="Sin clientes todavía"
          hint="Añade tus clientes para asignarlos a pedidos y facturas."
          action={
            <button className="btn-primary" onClick={openNew}>
              <Plus size={16} /> Nuevo cliente
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((c) => (
            <div key={c.id} className="card group p-4">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.name}</p>
                  {c.nif && <p className="text-xs text-muted">{c.nif}</p>}
                </div>
                <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                  <button
                    onClick={() => openEdit(c)}
                    className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-ink"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={() => remove(c)}
                    className="rounded-lg p-1.5 text-muted hover:bg-bad/10 hover:text-bad"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <div className="mt-3 space-y-1 text-sm text-muted">
                {c.email && (
                  <p className="flex items-center gap-2">
                    <Mail size={13} /> {c.email}
                  </p>
                )}
                {c.phone && (
                  <p className="flex items-center gap-2">
                    <Phone size={13} /> {c.phone}
                  </p>
                )}
                {(c.address || c.city) && (
                  <p className="text-xs text-faint">
                    {[c.address, c.postal_code, c.city].filter(Boolean).join(", ")}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing.id ? "Editar cliente" : "Nuevo cliente"}
      >
        <form onSubmit={save} className="space-y-3">
          <Field label="Nombre / Empresa *">
            <input
              className="input"
              required
              value={editing.name ?? ""}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="NIF / CIF">
              <input
                className="input"
                value={editing.nif ?? ""}
                onChange={(e) => setEditing({ ...editing, nif: e.target.value })}
              />
            </Field>
            <Field label="Teléfono">
              <input
                className="input"
                value={editing.phone ?? ""}
                onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Email">
            <input
              type="email"
              className="input"
              value={editing.email ?? ""}
              onChange={(e) => setEditing({ ...editing, email: e.target.value })}
            />
          </Field>
          <Field label="Dirección">
            <input
              className="input"
              value={editing.address ?? ""}
              onChange={(e) => setEditing({ ...editing, address: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Código postal">
              <input
                className="input"
                value={editing.postal_code ?? ""}
                onChange={(e) =>
                  setEditing({ ...editing, postal_code: e.target.value })
                }
              />
            </Field>
            <Field label="Ciudad">
              <input
                className="input"
                value={editing.city ?? ""}
                onChange={(e) => setEditing({ ...editing, city: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Notas">
            <textarea
              className="input min-h-[70px]"
              value={editing.notes ?? ""}
              onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-soft" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
