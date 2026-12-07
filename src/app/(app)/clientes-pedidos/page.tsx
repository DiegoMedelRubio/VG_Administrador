"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { SectionTitle, PageLoader, EmptyState, Field, Badge } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { PROJECT_STATUS } from "@/lib/portal";
import { fmtDate } from "@/lib/format";
import type { Project, ClientSubmission } from "@/lib/types";
import { Plus, Share2, Shirt, Copy, Check, UserPlus, KeyRound, Trash2 } from "lucide-react";

export default function ClientesPedidosPage() {
  const supabase = useMemo(() => createClient(), []);
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<(Project & { client_submissions: ClientSubmission[] })[]>([]);
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase
      .from("projects")
      .select("*, client_submissions(*)")
      .order("created_at", { ascending: false });
    setRows((data as (Project & { client_submissions: ClientSubmission[] })[]) ?? []);
    setLoading(false);
  }

  async function remove(p: Project, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const ok = await confirm({
      message: `Se eliminará el proyecto “${p.name}”, el acceso del cliente (@${p.username}) y todos sus datos. Esta acción no se puede deshacer.`,
      confirmLabel: "Eliminar definitivamente",
    });
    if (!ok) return;
    setDeleting(p.id);
    try {
      const res = await fetch("/api/admin/client-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: p.id, action: "delete" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Error");
      setRows((rs) => rs.filter((r) => r.id !== p.id));
      toast("Proyecto eliminado");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error", "error");
    } finally {
      setDeleting(null);
    }
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return <PageLoader />;

  return (
    <div>
      <SectionTitle
        title="Portal cliente"
        desc="Pedidos que te envían tus clientes desde su propio proyecto."
        right={
          <button className="btn-primary" onClick={() => setOpen(true)}>
            <UserPlus size={16} /> Nuevo cliente
          </button>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<Share2 size={22} />}
          title="Sin proyectos de cliente"
          hint="Crea un cliente, dale su acceso y recibirás aquí su pedido (diseños, prenda, boceto, tallas y nombres) de una vez."
          action={
            <button className="btn-primary" onClick={() => setOpen(true)}>
              <UserPlus size={16} /> Nuevo cliente
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((p) => {
            const st = PROJECT_STATUS[p.status];
            const sub = p.client_submissions?.[0];
            const units = sub?.sizes?.reduce((s, r) => s + (r.cantidad || 0), 0) ?? 0;
            return (
              <Link
                key={p.id}
                href={`/clientes-pedidos/${p.id}`}
                className="card block p-4 transition hover:border-accent/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">{p.name}</p>
                      <Badge label={st?.label ?? p.status} className={st?.cls} />
                    </div>
                    <p className="text-xs text-muted">
                      @{p.username} · {fmtDate(p.created_at)}
                    </p>
                  </div>
                  <button
                    onClick={(e) => remove(p, e)}
                    disabled={deleting === p.id}
                    title="Eliminar proyecto y cliente"
                    className="shrink-0 rounded-lg p-2 text-faint transition hover:bg-bad/10 hover:text-bad disabled:opacity-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                {sub && sub.status !== "borrador" ? (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                    {sub.garment_type && (
                      <span className="flex items-center gap-1.5 capitalize">
                        <Shirt size={14} /> {sub.garment_type}
                        {sub.garment_color && (
                          <span className="h-3.5 w-3.5 rounded-full border border-line/20" style={{ background: sub.garment_color }} />
                        )}
                      </span>
                    )}
                    {units > 0 && <span>{units} prendas</span>}
                    {sub.notes && <span className="truncate">“{sub.notes}”</span>}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-faint">Aún no ha enviado el pedido.</p>
                )}
              </Link>
            );
          })}
        </div>
      )}

      <NewClientModal open={open} onClose={() => setOpen(false)} onCreated={load} />
    </div>
  );
}

function NewClientModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { toast } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [projectName, setProjectName] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  function gen() {
    const code = Math.random().toString(36).slice(2, 8) + Math.floor(10 + Math.random() * 89);
    setPassword(code);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/create-client", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, projectName }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Error");
      setCreated({ username, password });
      onCreated();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setUsername("");
    setPassword("");
    setProjectName("");
    setCreated(null);
    setCopied(false);
  }

  function copyAccess() {
    if (!created) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const txt = `Entra en tu proyecto de Vilgoa:\n${origin}/cliente\nUsuario: ${created.username}\nCódigo: ${created.password}`;
    navigator.clipboard?.writeText(txt).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      },
      () => toast("No se pudo copiar", "error"),
    );
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        onClose();
        setTimeout(reset, 200);
      }}
      title={created ? "Acceso del cliente" : "Nuevo cliente"}
    >
      {created ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Comparte este acceso con tu cliente. El código no se vuelve a mostrar, cópialo ahora.
          </p>
          <div className="space-y-2 rounded-xl border border-line/10 bg-white/[0.03] p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Enlace</span>
              <span className="font-mono text-xs">/cliente</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Usuario</span>
              <b className="font-mono">{created.username}</b>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Código</span>
              <b className="font-mono">{created.password}</b>
            </div>
          </div>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={copyAccess}>
              {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copiado" : "Copiar acceso"}
            </button>
            <button
              className="btn-soft"
              onClick={() => {
                onClose();
                setTimeout(reset, 200);
              }}
            >
              Cerrar
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label="Nombre del proyecto *">
            <input
              className="input"
              required
              placeholder="Peña El Zurracapote — fiestas"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
            />
          </Field>
          <Field label="Usuario del cliente *" hint="Minúsculas, sin espacios. Ej: penazurra">
            <input
              className="input"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
            />
          </Field>
          <Field label="Código de acceso *">
            <div className="flex gap-2">
              <input className="input" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn-soft shrink-0" onClick={gen}>
                <KeyRound size={15} /> Generar
              </button>
            </div>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn-soft"
              onClick={() => {
                onClose();
                setTimeout(reset, 200);
              }}
            >
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Creando…" : "Crear cliente"}
            </button>
          </div>
          <p className="text-xs text-faint">
            <Plus size={11} className="mb-0.5 inline" /> Necesita la variable SUPABASE_SERVICE_ROLE_KEY en Vercel.
          </p>
        </form>
      )}
    </Modal>
  );
}
