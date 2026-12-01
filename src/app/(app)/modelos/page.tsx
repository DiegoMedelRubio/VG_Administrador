"use client";

import { useEffect, useMemo, useState } from "react";
// eslint-disable-next-line @next/next/no-img-element
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, EmptyState, Field } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { uploadPublicImage } from "@/lib/upload";
import { eur, fmtDate } from "@/lib/format";
import type { GarmentModel } from "@/lib/types";
import { Plus, Shirt, Pencil, Trash2, ImagePlus, Tag } from "lucide-react";

const EMPTY: Partial<GarmentModel> = { name: "", type: "Camiseta" };
const TYPES = ["Camiseta", "Peto", "Sudadera", "Polo", "Gorra", "Bolsa", "Otro"];

export default function ModelosPage() {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<GarmentModel[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<GarmentModel>>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  async function load() {
    const { data } = await supabase
      .from("garment_models")
      .select("*")
      .order("name");
    setRows((data as GarmentModel[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadPublicImage(supabase, file, "modelos");
      setEditing((p) => ({ ...p, image_url: url }));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al subir", "error");
    } finally {
      setUploading(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing.name?.trim()) return;
    setSaving(true);
    const payload = {
      name: editing.name,
      type: editing.type || null,
      description: editing.description || null,
      image_url: editing.image_url || null,
      last_supplier_name: editing.last_supplier_name || null,
      last_price: editing.last_price ?? null,
      last_ordered_at: editing.last_ordered_at || null,
      default_cost: editing.default_cost ?? null,
      default_price: editing.default_price ?? null,
      notes: editing.notes || null,
    };
    let error;
    if (editing.id) {
      ({ error } = await supabase
        .from("garment_models")
        .update(payload)
        .eq("id", editing.id));
    } else {
      ({ error } = await supabase.from("garment_models").insert(payload));
    }
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast(editing.id ? "Modelo actualizado" : "Modelo creado");
    setOpen(false);
    load();
  }

  async function remove(m: GarmentModel) {
    const ok = await confirm({
      message: `¿Eliminar el modelo "${m.name}"?`,
      danger: true,
      confirmLabel: "Eliminar",
    });
    if (!ok) return;
    const { error } = await supabase.from("garment_models").delete().eq("id", m.id);
    if (error) return toast(error.message, "error");
    toast("Modelo eliminado");
    load();
  }

  if (loading) return <PageLoader />;

  return (
    <div>
      <SectionTitle
        title="Modelos"
        desc="Tus prendas típicas: dónde las pediste y a qué precio."
        right={
          <button
            className="btn-primary"
            onClick={() => {
              setEditing(EMPTY);
              setOpen(true);
            }}
          >
            <Plus size={16} /> Nuevo modelo
          </button>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Shirt size={22} />}
          title="Sin modelos guardados"
          hint="Guarda tus camisetas, petos, sudaderas… con su proveedor y precio de referencia."
          action={
            <button
              className="btn-primary"
              onClick={() => {
                setEditing(EMPTY);
                setOpen(true);
              }}
            >
              <Plus size={16} /> Nuevo modelo
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((m) => (
            <div key={m.id} className="card group overflow-hidden">
              <div className="relative flex h-36 items-center justify-center bg-gradient-to-br from-white/[0.03] to-white/[0.01]">
                {m.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.image_url}
                    alt={m.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Shirt size={40} className="text-faint" />
                )}
                <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition group-hover:opacity-100">
                  <button
                    onClick={() => {
                      setEditing(m);
                      setOpen(true);
                    }}
                    className="rounded-lg bg-black/40 p-1.5 text-white backdrop-blur hover:bg-black/60"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => remove(m)}
                    className="rounded-lg bg-black/40 p-1.5 text-bad backdrop-blur hover:bg-black/60"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-medium">{m.name}</p>
                  {m.type && <span className="chip bg-white/5 text-muted">{m.type}</span>}
                </div>
                {m.last_supplier_name && (
                  <p className="mt-1 text-xs text-muted">
                    Último: {m.last_supplier_name}
                    {m.last_ordered_at ? ` · ${fmtDate(m.last_ordered_at)}` : ""}
                  </p>
                )}
                <div className="mt-3 flex items-center gap-3 text-sm">
                  {m.last_price != null && (
                    <span className="flex items-center gap-1 text-muted">
                      <Tag size={13} /> {eur(m.last_price)}
                    </span>
                  )}
                  {m.default_price != null && (
                    <span className="text-good">PVP {eur(m.default_price)}</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing.id ? "Editar modelo" : "Nuevo modelo"}
        wide
      >
        <form onSubmit={save} className="space-y-3">
          <div className="flex gap-4">
            <div className="shrink-0">
              <label className="label">Imagen</label>
              <label className="flex h-24 w-24 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-line/15 bg-white/[0.03] text-faint hover:border-accent/50">
                {editing.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={editing.image_url}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : uploading ? (
                  <span className="text-xs">Subiendo…</span>
                ) : (
                  <ImagePlus size={22} />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onImage}
                />
              </label>
            </div>
            <div className="flex-1 space-y-3">
              <Field label="Nombre *">
                <input
                  className="input"
                  required
                  value={editing.name ?? ""}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              </Field>
              <Field label="Tipo">
                <select
                  className="input"
                  value={editing.type ?? ""}
                  onChange={(e) => setEditing({ ...editing, type: e.target.value })}
                >
                  {TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>

          <Field label="Descripción">
            <input
              className="input"
              placeholder="Color, material, tallaje…"
              value={editing.description ?? ""}
              onChange={(e) =>
                setEditing({ ...editing, description: e.target.value })
              }
            />
          </Field>

          <div className="rounded-xl border border-line/[0.08] bg-white/[0.02] p-3">
            <p className="mb-2 text-xs font-medium text-muted">
              Dónde lo pedí la última vez
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Proveedor / tienda">
                <input
                  className="input"
                  placeholder="Ej. Textil ABC"
                  value={editing.last_supplier_name ?? ""}
                  onChange={(e) =>
                    setEditing({ ...editing, last_supplier_name: e.target.value })
                  }
                />
              </Field>
              <Field label="Fecha">
                <input
                  type="date"
                  className="input"
                  value={editing.last_ordered_at ?? ""}
                  onChange={(e) =>
                    setEditing({ ...editing, last_ordered_at: e.target.value })
                  }
                />
              </Field>
              <Field label="Precio pagado (ud)">
                <input
                  type="number"
                  step="0.01"
                  className="input"
                  value={editing.last_price ?? ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      last_price: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </Field>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Coste por defecto (ud)" hint="Para autocompletar pedidos">
              <input
                type="number"
                step="0.01"
                className="input"
                value={editing.default_cost ?? ""}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    default_cost: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </Field>
            <Field label="Precio venta por defecto (ud)">
              <input
                type="number"
                step="0.01"
                className="input"
                value={editing.default_price ?? ""}
                onChange={(e) =>
                  setEditing({
                    ...editing,
                    default_price: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </Field>
          </div>

          <Field label="Notas">
            <textarea
              className="input min-h-[60px]"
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
