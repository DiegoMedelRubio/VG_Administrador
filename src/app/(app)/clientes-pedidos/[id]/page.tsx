"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageLoader, Field } from "@/components/ui/misc";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ui/Confirm";
import { signedUrl } from "@/lib/upload";
import { findGarment, findColor } from "@/lib/mockups";
import { PROJECT_STATUS } from "@/lib/portal";
import { fmtDateTime } from "@/lib/format";
import type { Project, ClientSubmission, ProjectStatus, SizeRow, NameRow, PersoElement } from "@/lib/types";
import {
  ArrowLeft,
  Check,
  MessageSquare,
  Package,
  Download,
  Send,
  KeyRound,
  Copy,
  Ban,
  CircleCheck,
  Shirt,
  Trash2,
} from "lucide-react";

interface Msg {
  id: string;
  sender: "admin" | "client";
  body: string;
  created_at: string;
}
interface MockupRow {
  id: string;
  version?: number;
  image_url: string | null;
  data: {
    garmentId?: string;
    color?: string;
    frontPath?: string;
    backPath?: string;
    colorNote?: string;
    personalized?: boolean;
    elements?: PersoElement[];
    // modelo antiguo (compat):
    commonImage?: string | null;
    nameSettings?: {
      showName?: boolean;
      second?: "ninguno" | "numero" | "imagen";
      imageMode?: "comun" | "porPersona";
    };
    history?: { version: number; frontPath: string | null; backPath: string | null; at: string }[];
  } | null;
}

function describePersonalization(s: MockupRow["data"]): string {
  if (!s?.personalized) return "";
  const els = s.elements;
  if (els?.length) {
    const parts: string[] = [];
    if (els.some((e) => e.kind === "nombre")) parts.push("Nombre");
    if (els.some((e) => e.kind === "numero")) parts.push("Número");
    const imgs = els.filter((e) => e.kind === "imagen");
    if (imgs.some((e) => e.imageMode === "comun")) parts.push("Imagen común");
    if (imgs.some((e) => e.imageMode === "porPersona")) parts.push("Imagen por persona");
    return parts.join(" + ");
  }
  // fallback modelo antiguo
  const ns = s.nameSettings;
  if (!ns) return "";
  const parts: string[] = [];
  if (ns.showName) parts.push("Nombre");
  if (ns.second === "numero") parts.push("Número");
  if (ns.second === "imagen") parts.push(ns.imageMode === "comun" ? "Imagen común" : "Imagen por persona");
  return parts.join(" + ");
}

export default function ClientePedidoDetail() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState<Project | null>(null);
  const [sub, setSub] = useState<ClientSubmission | null>(null);
  const [mockup, setMockup] = useState<MockupRow | null>(null);
  const [designs, setDesigns] = useState<{ id: string; file_url: string; file_name: string }[]>([]);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);

  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState<{ username: string; code: string } | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("projects")
      .select("*, client_submissions(*), mockups(*), project_designs(*), project_messages(*)")
      .eq("id", id)
      .single();
    const p = data as
      | (Project & {
          client_submissions: ClientSubmission[];
          mockups: MockupRow[];
          project_designs: { id: string; file_url: string; file_name: string }[];
          project_messages: Msg[];
        })
      | null;
    if (!p) {
      setLoading(false);
      return;
    }
    setProject(p);
    setSub(p.client_submissions?.[0] ?? null);
    const mk = p.mockups?.[0] ?? null;
    setMockup(mk);
    setDesigns(p.project_designs ?? []);
    setMsgs((p.project_messages ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at)));
    // boceto
    const fp = mk?.data?.frontPath || mk?.image_url;
    const bp = mk?.data?.backPath;
    setFrontUrl(fp ? await signedUrl(supabase, fp) : null);
    setBackUrl(bp ? await signedUrl(supabase, bp) : null);
    setLoading(false);
  }, [id, supabase]);

  useEffect(() => {
    load();
  }, [load]);

  async function setStatus(status: ProjectStatus) {
    setProject((p) => (p ? { ...p, status } : p));
    await supabase.from("projects").update({ status }).eq("id", id);
  }

  async function sendMsg(body: string, status?: ProjectStatus, subStatus?: ClientSubmission["status"]) {
    if (!body.trim()) return;
    setBusy(true);
    await supabase.from("project_messages").insert({ project_id: id, sender: "admin", body });
    if (status) await supabase.from("projects").update({ status }).eq("id", id);
    if (subStatus && sub) await supabase.from("client_submissions").update({ status: subStatus }).eq("id", sub.id);
    setMsg("");
    setBusy(false);
    load();
  }

  async function approve() {
    await sendMsg("✓ Boceto aprobado. ¡Pasamos a producción!", "aprobado", "aprobado");
    toast("Pedido aprobado");
  }

  async function openDesign(path: string) {
    const url = await signedUrl(supabase, path);
    if (url) window.open(url, "_blank");
  }

  async function convert() {
    if (!project) return;
    const ok = await confirm({
      message: "Se creará un pedido en la app con las prendas y tallas de este cliente. ¿Continuar?",
      confirmLabel: "Crear pedido",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const g = findGarment(sub?.garment_type);
      const colLabel = sub?.garment_color ? findColor(sub.garment_type || "", sub.garment_color)?.label : "";
      const { data: order, error } = await supabase
        .from("orders")
        .insert({
          user_id: user?.id,
          client_id: project.client_id,
          title: project.name,
          status: "en_proceso",
          notes: sub?.notes || null,
        })
        .select("id")
        .single();
      if (error) throw error;

      const sizes = (sub?.sizes as SizeRow[]) || [];
      const base = `${g?.short || "Prenda"}${colLabel ? ` ${colLabel}` : ""}`;
      const rows: { size: string | null; quantity: number; description: string }[] =
        sizes.length > 0
          ? sizes.map((r) => ({
              size: r.talla,
              quantity: r.cantidad || 1,
              description: `${base} (talla ${r.talla})`,
            }))
          : [{ size: null, quantity: (sub?.names?.length as number) || 1, description: base }];
      const items = rows.map((x, i) => ({
        user_id: user?.id,
        order_id: order.id,
        description: x.description,
        size: x.size,
        quantity: x.quantity,
        unit_cost: 0,
        unit_price: 0,
        position: i,
      }));
      await supabase.from("order_items").insert(items);
      await supabase.from("projects").update({ order_id: order.id, status: "en_produccion" }).eq("id", id);
      toast("Pedido creado ✓");
      router.push(`/pedidos/${order.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setBusy(false);
    }
  }

  async function deleteProject() {
    if (!project) return;
    const ok = await confirm({
      message: `Se eliminará el proyecto “${project.name}”, el acceso del cliente (@${project.username}) y todos sus datos (boceto, diseños, personas y mensajes). Esta acción no se puede deshacer.`,
      confirmLabel: "Eliminar definitivamente",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/client-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: id, action: "delete" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Error");
      toast("Proyecto eliminado");
      router.push("/clientes-pedidos");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
      setBusy(false);
    }
  }

  async function accessAction(action: "reset" | "disable" | "enable") {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/client-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: id, action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Error");
      if (action === "reset") setAccess({ username: json.username, code: json.code });
      else toast(action === "disable" ? "Acceso desactivado" : "Acceso reactivado");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setBusy(false);
    }
  }

  function copyAccess(username: string, code?: string) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const txt = `Entra en tu proyecto de Vilgoa:\n${origin}/cliente\nUsuario: ${username}${code ? `\nCódigo: ${code}` : ""}`;
    navigator.clipboard?.writeText(txt).then(() => toast("Acceso copiado"));
  }

  if (loading) return <PageLoader />;
  if (!project)
    return (
      <div className="card p-10 text-center text-muted">
        No encontrado.{" "}
        <Link href="/clientes-pedidos" className="text-accent hover:underline">
          Volver
        </Link>
      </div>
    );

  const st = PROJECT_STATUS[project.status];
  const sizes = (sub?.sizes as SizeRow[]) || [];
  const names = (sub?.names as NameRow[]) || [];
  const units = sizes.reduce((s, r) => s + (r.cantidad || 0), 0);
  const g = findGarment(sub?.garment_type);
  const colLabel = sub?.garment_color ? findColor(sub.garment_type || "", sub.garment_color)?.label : "";
  const commonImages: string[] = (() => {
    const els = mockup?.data?.elements;
    if (els?.length) return els.filter((e) => e.kind === "imagen" && e.imageMode === "comun" && e.commonImage).map((e) => e.commonImage!);
    return mockup?.data?.commonImage ? [mockup.data.commonImage] : [];
  })();

  return (
    <div className="space-y-5">
      <Link href="/clientes-pedidos" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={16} /> Portal cliente
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{project.name}</h1>
            <span className={`chip ${st?.cls}`}>{st?.label}</span>
          </div>
          <p className="mt-1 text-sm text-muted">@{project.username}</p>
        </div>
        <select
          value={project.status}
          onChange={(e) => setStatus(e.target.value as ProjectStatus)}
          className="input w-auto py-2 text-sm"
        >
          {Object.entries(PROJECT_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </div>

      {project.needs_measurements && (
        <div className="rounded-xl bg-warn/10 px-4 py-3 text-sm text-warn">
          ⚠ El cliente no tenía claras las tallas — necesita una tabla de medidas de la prenda.
        </div>
      )}

      {/* Boceto */}
      <div className="card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <Shirt size={16} className="text-muted" /> Boceto ·{" "}
          {g ? `${g.short} ${colLabel ?? ""}` : `Prenda propia${mockup?.data?.colorNote ? ` · ${mockup.data.colorNote}` : ""}`}
        </h2>
        {frontUrl || backUrl ? (
          <div className="grid grid-cols-2 gap-3">
            {frontUrl && <BocetoImg url={frontUrl} label="Delante" />}
            {backUrl && <BocetoImg url={backUrl} label="Detrás" />}
          </div>
        ) : (
          <p className="text-sm text-faint">Sin boceto. El cliente eligió prenda y color pero no colocó diseños.</p>
        )}
      </div>

      {/* Historial de versiones */}
      {(mockup?.data?.history?.length ?? 0) > 1 && (
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">Versiones del boceto</h2>
          <div className="space-y-2 text-sm">
            {mockup!
              .data!.history!.slice()
              .reverse()
              .map((h, i) => (
                <div key={i} className="flex items-center justify-between border-b border-line/[0.05] pb-1.5">
                  <span className="text-muted">
                    Versión {h.version} · {fmtDateTime(h.at)}
                  </span>
                  <div className="flex gap-3">
                    {h.frontPath && (
                      <button onClick={() => openDesign(h.frontPath!)} className="text-accent hover:underline">
                        Delante
                      </button>
                    )}
                    {h.backPath && (
                      <button onClick={() => openDesign(h.backPath!)} className="text-accent hover:underline">
                        Detrás
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Diseños originales */}
      <div className="card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <Download size={16} className="text-muted" /> Diseños originales
        </h2>
        {designs.length === 0 ? (
          <p className="text-sm text-faint">Sin diseños subidos.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {designs.map((d) => (
              <button
                key={d.id}
                onClick={() => openDesign(d.file_url)}
                className="flex items-center gap-2 rounded-xl border border-line/[0.08] bg-white/[0.02] p-2.5 text-left hover:border-accent/40"
              >
                <Download size={15} className="text-muted" />
                <span className="truncate text-sm">{d.file_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tallas y nombres */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-3 font-semibold">Tallas {units > 0 && <span className="text-muted">· {units} uds</span>}</h2>
          {sizes.length === 0 ? (
            <p className="text-sm text-faint">
              {project.needs_measurements ? "Pendiente de tabla de medidas." : "Sin tallas."}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {sizes.map((r, i) => (
                <span key={i} className="chip bg-white/5 text-muted">
                  {r.talla}: <b className="text-ink">{r.cantidad}</b>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="card p-5">
          <h2 className="mb-1 font-semibold">Personas {names.length > 0 && <span className="text-muted">· {names.length}</span>}</h2>
          {mockup?.data?.personalized && describePersonalization(mockup.data) && (
            <p className="mb-3 text-xs text-accent">Cada prenda lleva: {describePersonalization(mockup.data)}</p>
          )}
          {commonImages.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-3">
              {commonImages.map((path, i) => (
                <button key={i} onClick={() => openDesign(path)} className="inline-flex items-center gap-1.5 text-xs text-accent hover:underline">
                  <Download size={13} /> Ver imagen común{commonImages.length > 1 ? ` ${i + 1}` : ""}
                </button>
              ))}
            </div>
          )}
          {names.length === 0 ? (
            <p className="text-sm text-faint">Sin personas.</p>
          ) : (
            <div className="max-h-56 space-y-1 overflow-y-auto text-sm">
              {names.map((n, i) => {
                const imgPaths = [...Object.values(n.images ?? {}), ...(n.imagen ? [n.imagen] : [])];
                return (
                  <div key={i} className="flex items-center justify-between gap-2 border-b border-line/[0.05] pb-1">
                    <span className="truncate">{n.nombre || <span className="text-faint">(sin nombre)</span>}</span>
                    <span className="flex shrink-0 items-center gap-2 text-muted">
                      {n.numero ? `#${n.numero}` : ""} {n.talla || ""}
                      {imgPaths.map((path, j) => (
                        <button key={j} onClick={() => openDesign(path)} className="inline-flex items-center gap-1 text-accent hover:underline">
                          <Download size={12} /> img{imgPaths.length > 1 ? ` ${j + 1}` : ""}
                        </button>
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {sub?.notes && (
        <div className="card p-5">
          <h2 className="mb-2 font-semibold">Notas del cliente</h2>
          <p className="text-sm text-muted">“{sub.notes}”</p>
        </div>
      )}

      {/* Mensajes */}
      <div className="card p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <MessageSquare size={16} className="text-muted" /> Mensajes con el cliente
        </h2>
        <div className="mb-3 flex max-h-56 flex-col gap-2 overflow-y-auto">
          {msgs.length === 0 ? (
            <p className="text-sm text-faint">Sin mensajes todavía.</p>
          ) : (
            msgs.map((m) => (
              <div
                key={m.id}
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                  m.sender === "admin" ? "self-end rounded-br-md bg-accent text-white" : "self-start rounded-bl-md bg-white/[0.05]"
                }`}
              >
                {m.body}
                <div className={`mt-0.5 text-[10px] ${m.sender === "admin" ? "text-white/60" : "text-faint"}`}>
                  {fmtDateTime(m.created_at)}
                </div>
              </div>
            ))
          )}
        </div>
        <div className="flex gap-2">
          <input
            className="input"
            placeholder="Escribe al cliente (pedir cambios, dudas…)"
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && sendMsg(msg, "cambios_pedidos", "cambios_pedidos")}
          />
          <button className="btn-primary px-3.5" disabled={busy} onClick={() => sendMsg(msg, "cambios_pedidos", "cambios_pedidos")}>
            <Send size={16} />
          </button>
        </div>
        <p className="mt-1.5 text-xs text-faint">Enviar un mensaje marca el pedido como “cambios pedidos”.</p>
      </div>

      {/* Acciones */}
      <div className="card space-y-3 p-5">
        <h2 className="font-semibold">Acciones</h2>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" style={{ background: "var(--good)" }} onClick={approve} disabled={busy}>
            <Check size={16} /> Aprobar boceto
          </button>
          {project.order_id ? (
            <Link href={`/pedidos/${project.order_id}`} className="btn-ghost">
              <Package size={16} /> Ver pedido creado
            </Link>
          ) : (
            <button className="btn-ghost" onClick={convert} disabled={busy}>
              <Package size={16} /> Convertir en pedido
            </button>
          )}
        </div>
        <div className="border-t border-line/[0.08] pt-3">
          <p className="mb-2 text-xs font-medium text-muted">Acceso del cliente (@{project.username})</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-soft text-xs" onClick={() => copyAccess(project.username)}>
              <Copy size={14} /> Copiar enlace
            </button>
            <button className="btn-soft text-xs" onClick={() => accessAction("reset")} disabled={busy}>
              <KeyRound size={14} /> Regenerar código
            </button>
            <button className="btn-soft text-xs" onClick={() => accessAction("disable")} disabled={busy}>
              <Ban size={14} /> Desactivar
            </button>
            <button className="btn-soft text-xs" onClick={() => accessAction("enable")} disabled={busy}>
              <CircleCheck size={14} /> Reactivar
            </button>
          </div>
        </div>
        <div className="border-t border-line/[0.08] pt-3">
          <p className="mb-2 text-xs font-medium text-muted">Zona de peligro</p>
          <button
            className="btn-soft text-xs text-bad hover:bg-bad/10"
            onClick={deleteProject}
            disabled={busy}
          >
            <Trash2 size={14} /> Eliminar proyecto y cliente
          </button>
          <p className="mt-1.5 text-xs text-faint">Borra el acceso del cliente y todos los datos de este portal. No se puede deshacer.</p>
        </div>
      </div>

      {/* Modal de nuevo código */}
      <Modal open={!!access} onClose={() => setAccess(null)} title="Nuevo acceso del cliente">
        {access && (
          <div className="space-y-4">
            <p className="text-sm text-muted">Código regenerado. Cópialo ahora, no se vuelve a mostrar.</p>
            <div className="space-y-2 rounded-xl border border-line/10 bg-white/[0.03] p-4 text-sm">
              <Field label="Usuario">
                <div className="font-mono">{access.username}</div>
              </Field>
              <Field label="Código nuevo">
                <div className="font-mono">{access.code}</div>
              </Field>
            </div>
            <button className="btn-primary w-full" onClick={() => copyAccess(access.username, access.code)}>
              <Copy size={16} /> Copiar acceso
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function BocetoImg({ url, label }: { url: string; label: string }) {
  return (
    <div className="relative aspect-square overflow-hidden rounded-xl border border-line/10 bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={label} className="h-full w-full object-contain" />
      <span className="absolute bottom-1 left-1 rounded bg-black/50 px-1.5 text-[10px] text-white">{label}</span>
    </div>
  );
}
