"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, Field } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { uploadPublicImage } from "@/lib/upload";
import type { Settings } from "@/lib/types";
import { Building2, Scissors, FileText, LogOut, ImagePlus, Save } from "lucide-react";

export default function AjustesPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [s, setS] = useState<Partial<Settings>>({
    business_name: "Vilgoa",
    default_iva: 21,
    dtf_roll_width_cm: 60,
    invoice_prefix: "VG",
    next_invoice_number: 1,
  });

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setUserEmail(user?.email ?? "");
      const { data } = await supabase.from("settings").select("*").maybeSingle();
      if (data) setS(data as Settings);
      else if (user) setS((p) => ({ ...p, email: user.email ?? "" }));
      setLoading(false);
    })();
  }, [supabase]);

  async function onLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadPublicImage(supabase, file, "logo");
      setS((p) => ({ ...p, logo_url: url }));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setSaving(true);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const payload = {
      user_id: user!.id,
      business_name: s.business_name || "Vilgoa",
      nif: s.nif || null,
      address: s.address || null,
      city: s.city || null,
      postal_code: s.postal_code || null,
      phone: s.phone || null,
      email: s.email || null,
      logo_url: s.logo_url || null,
      default_iva: Number(s.default_iva) || 21,
      dtf_roll_width_cm: Number(s.dtf_roll_width_cm) || 60,
      dtf_price_per_meter: s.dtf_price_per_meter ?? null,
      invoice_prefix: s.invoice_prefix || "VG",
      next_invoice_number: Number(s.next_invoice_number) || 1,
      currency: "EUR",
    };
    const { error } = await supabase.from("settings").upsert(payload, { onConflict: "user_id" });
    setSaving(false);
    if (error) return toast(error.message, "error");
    toast("Ajustes guardados");
  }

  async function logout() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  if (loading) return <PageLoader />;

  return (
    <div className="mx-auto max-w-2xl">
      <SectionTitle title="Ajustes" desc="Tus datos para las facturas y los cálculos de DTF." />

      <div className="space-y-5">
        {/* Negocio */}
        <Card icon={<Building2 size={16} />} title="Datos del negocio">
          <div className="flex gap-4">
            <div>
              <label className="label">Logo</label>
              <label className="flex h-20 w-20 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-line/15 bg-white/[0.03] text-faint hover:border-accent/50">
                {s.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.logo_url} alt="" className="h-full w-full object-contain" />
                ) : uploading ? (
                  <span className="text-[10px]">Subiendo…</span>
                ) : (
                  <ImagePlus size={20} />
                )}
                <input type="file" accept="image/*" className="hidden" onChange={onLogo} />
              </label>
            </div>
            <div className="flex-1 space-y-3">
              <Field label="Nombre / Marca">
                <input className="input" value={s.business_name ?? ""} onChange={(e) => setS({ ...s, business_name: e.target.value })} />
              </Field>
              <Field label="NIF / CIF">
                <input className="input" value={s.nif ?? ""} onChange={(e) => setS({ ...s, nif: e.target.value })} />
              </Field>
            </div>
          </div>
          <Field label="Dirección">
            <input className="input" value={s.address ?? ""} onChange={(e) => setS({ ...s, address: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Código postal">
              <input className="input" value={s.postal_code ?? ""} onChange={(e) => setS({ ...s, postal_code: e.target.value })} />
            </Field>
            <Field label="Ciudad">
              <input className="input" value={s.city ?? ""} onChange={(e) => setS({ ...s, city: e.target.value })} />
            </Field>
            <Field label="Teléfono">
              <input className="input" value={s.phone ?? ""} onChange={(e) => setS({ ...s, phone: e.target.value })} />
            </Field>
            <Field label="Email">
              <input className="input" value={s.email ?? ""} onChange={(e) => setS({ ...s, email: e.target.value })} />
            </Field>
          </div>
        </Card>

        {/* DTF */}
        <Card icon={<Scissors size={16} />} title="DTF">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ancho del rollo (cm)" hint="Para calcular los metros">
              <input type="number" className="input" value={s.dtf_roll_width_cm ?? 60} onChange={(e) => setS({ ...s, dtf_roll_width_cm: Number(e.target.value) })} />
            </Field>
            <Field label="Precio por metro (€)" hint="Referencia de tu proveedor">
              <input type="number" step="0.01" className="input" value={s.dtf_price_per_meter ?? ""} onChange={(e) => setS({ ...s, dtf_price_per_meter: e.target.value ? Number(e.target.value) : null })} />
            </Field>
          </div>
        </Card>

        {/* Facturación */}
        <Card icon={<FileText size={16} />} title="Facturación">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Prefijo">
              <input className="input" value={s.invoice_prefix ?? "VG"} onChange={(e) => setS({ ...s, invoice_prefix: e.target.value })} />
            </Field>
            <Field label="Siguiente nº">
              <input type="number" className="input" value={s.next_invoice_number ?? 1} onChange={(e) => setS({ ...s, next_invoice_number: Number(e.target.value) })} />
            </Field>
            <Field label="IVA por defecto (%)">
              <input type="number" className="input" value={s.default_iva ?? 21} onChange={(e) => setS({ ...s, default_iva: Number(e.target.value) })} />
            </Field>
          </div>
        </Card>

        <button onClick={save} disabled={saving} className="btn-primary w-full">
          <Save size={16} /> {saving ? "Guardando…" : "Guardar ajustes"}
        </button>

        <div className="card flex items-center justify-between p-4">
          <div>
            <p className="text-sm font-medium">Sesión</p>
            <p className="text-xs text-muted">{userEmail}</p>
          </div>
          <button onClick={logout} className="btn-soft">
            <LogOut size={15} /> Cerrar sesión
          </button>
        </div>
      </div>
    </div>
  );
}

function Card({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <span className="text-muted">{icon}</span> {title}
      </h2>
      {children}
    </div>
  );
}
