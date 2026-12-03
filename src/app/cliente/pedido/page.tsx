"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageLoader, Spinner } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { uploadPortalFile, downloadBlobUrl } from "@/lib/upload";
import { GARMENTS, findGarment, findColor } from "@/lib/mockups";
import type { Project, ClientSubmission, SizeRow, NameRow } from "@/lib/types";
import {
  ArrowLeft,
  Plus,
  Trash2,
  ImagePlus,
  RotateCcw,
  Maximize2,
  X,
  Send,
  Shirt,
  ChevronLeft,
  ChevronRight,
  PartyPopper,
  Upload,
  AlertTriangle,
  Palette,
  User,
} from "lucide-react";

type NameSettings = { numPos: "abajo" | "arriba"; color: string; font: "sans" | "serif" | "mono" };
const FONT_FAMILY: Record<NameSettings["font"], string> = {
  sans: "var(--sans)",
  serif: "'Playfair Display', Georgia, serif",
  mono: "ui-monospace, monospace",
};

const STEPS = ["Diseños", "Prenda", "Boceto", "Tallas", "Nombres", "Enviar"];
const SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const BASE = 0.34; // tamaño base del diseño respecto al lienzo

interface DesignItem {
  id: string;
  path: string;
  name: string;
  url: string; // blob URL para mostrar/componer
}
interface Placement {
  id: string;
  designPath: string;
  side: "front" | "back";
  x: number; // 0..1
  y: number;
  scale: number;
  rot: number;
}

export default function PedidoWizardPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState<Project | null>(null);
  const [subId, setSubId] = useState<string | null>(null);
  const [mockupId, setMockupId] = useState<string | null>(null);

  const [step, setStep] = useState(0);
  const [designs, setDesigns] = useState<DesignItem[]>([]);
  const [garmentId, setGarmentId] = useState<string>("camiseta-gildan-gn200");
  const [color, setColor] = useState<string>("negro");
  const [side, setSide] = useState<"front" | "back">("front");
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [hasSizes, setHasSizes] = useState<boolean | null>(null);
  const [sizes, setSizes] = useState<SizeRow[]>([{ talla: "M", cantidad: 1 }]);
  const [namesMode, setNamesMode] = useState<"table" | "paste">("table");
  const [names, setNames] = useState<NameRow[]>([]);
  const [namesText, setNamesText] = useState("");
  const [notes, setNotes] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [customFront, setCustomFront] = useState<{ path: string; url: string } | null>(null);
  const [customBack, setCustomBack] = useState<{ path: string; url: string } | null>(null);
  const [colorNote, setColorNote] = useState("");
  const [nameSettings, setNameSettings] = useState<NameSettings>({ numPos: "abajo", color: "#ffffff", font: "sans" });
  const [person, setPerson] = useState(0);

  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<string | null>(null);

  /* ---------- carga inicial ---------- */
  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/cliente");
      return;
    }
    const { data } = await supabase
      .from("projects")
      .select("*, client_submissions(*), mockups(*), project_designs(*)")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const p = data as
      | (Project & {
          client_submissions: ClientSubmission[];
          mockups: {
            id: string;
            data:
              | {
                  garmentId?: string;
                  color?: string;
                  placements?: Placement[];
                  custom?: { front: string | null; back: string | null };
                  colorNote?: string;
                  nameSettings?: NameSettings;
                }
              | null;
          }[];
          project_designs: { id: string; file_url: string; file_name: string }[];
        })
      | null;
    if (!p) {
      setLoading(false);
      return;
    }
    setProject(p);
    const sub = p.client_submissions?.[0];
    if (sub) {
      setSubId(sub.id);
      if (sub.status === "enviado") setDone(true);
      setSizes(sub.sizes?.length ? sub.sizes : [{ talla: "M", cantidad: 1 }]);
      setHasSizes(sub.has_sizes ? true : sub.sizes?.length ? true : null);
      setNames(sub.names ?? []);
      setNotes(sub.notes ?? "");
      if (sub.garment_type && findGarment(sub.garment_type)) setGarmentId(sub.garment_type);
      if (sub.garment_color) setColor(sub.garment_color);
    }
    const mk = p.mockups?.[0];
    if (mk) {
      setMockupId(mk.id);
      if (mk.data?.garmentId) setGarmentId(mk.data.garmentId);
      if (mk.data?.color) setColor(mk.data.color);
      if (mk.data?.placements) setPlacements(mk.data.placements);
      if (mk.data?.colorNote) setColorNote(mk.data.colorNote);
      if (mk.data?.nameSettings) setNameSettings(mk.data.nameSettings);
      if (mk.data?.custom?.front) {
        const u = await downloadBlobUrl(supabase, mk.data.custom.front);
        if (u) setCustomFront({ path: mk.data.custom.front, url: u });
      }
      if (mk.data?.custom?.back) {
        const u = await downloadBlobUrl(supabase, mk.data.custom.back);
        if (u) setCustomBack({ path: mk.data.custom.back, url: u });
      }
    }
    // descarga blobs de los diseños
    const ds: DesignItem[] = [];
    for (const d of p.project_designs ?? []) {
      const url = (await downloadBlobUrl(supabase, d.file_url)) ?? "";
      ds.push({ id: d.id, path: d.file_url, name: d.file_name, url });
    }
    setDesigns(ds);
    setLoading(false);
  }, [supabase, router]);

  useEffect(() => {
    load();
  }, [load]);

  /* ---------- drag de diseños en el lienzo ---------- */
  useEffect(() => {
    function move(e: PointerEvent) {
      const id = dragRef.current;
      if (!id || !canvasRef.current) return;
      const r = canvasRef.current.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      setPlacements((ps) => ps.map((p) => (p.id === id ? { ...p, x, y } : p)));
    }
    function up() {
      dragRef.current = null;
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const isOtra = garmentId === "otra";
  const garment = findGarment(garmentId);
  const col = findColor(garmentId, color);
  const frontBase = isOtra ? customFront?.url ?? null : col?.front ?? null;
  const backBase = isOtra ? customBack?.url ?? null : col?.back ?? null;
  const sideImg = side === "front" ? frontBase : backBase;
  const designOf = (path: string) => designs.find((d) => d.path === path);
  const selPl = placements.find((p) => p.id === sel) ?? null;

  /* ---------- subir diseños ---------- */
  async function addDesigns(files: FileList | null) {
    const arr = files ? Array.from(files) : []; // copiar antes de que el onChange limpie el input
    console.log("[VG] addDesigns", arr.length, "project:", project?.id);
    if (arr.length === 0 || !project) return;
    setUploading(true);
    try {
      for (const file of arr) {
        const { path } = await uploadPortalFile(supabase, file, project.id, "designs");
        console.log("[VG] subido a storage:", path);
        const { data, error } = await supabase
          .from("project_designs")
          .insert({ project_id: project.id, file_url: path, file_name: file.name })
          .select("id")
          .single();
        console.log("[VG] insert:", error?.message ?? ("ok " + data?.id));
        setDesigns((d) => [
          ...d,
          { id: data?.id ?? path, path, name: file.name, url: URL.createObjectURL(file) },
        ]);
      }
    } catch (e) {
      console.error("[VG] addDesigns error:", e);
      toast(e instanceof Error ? e.message : "Error al subir", "error");
    } finally {
      setUploading(false);
    }
  }
  async function removeDesign(d: DesignItem) {
    await supabase.from("project_designs").delete().eq("id", d.id);
    setDesigns((x) => x.filter((y) => y.id !== d.id));
    setPlacements((ps) => ps.filter((p) => p.designPath !== d.path));
  }

  async function addCustomGarment(file: File | undefined, which: "front" | "back") {
    if (!file || !project) return;
    setUploading(true);
    try {
      const { path } = await uploadPortalFile(supabase, file, project.id, "garment");
      const url = URL.createObjectURL(file);
      if (which === "front") setCustomFront({ path, url });
      else setCustomBack({ path, url });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setUploading(false);
    }
  }

  function addPlacement(designPath: string) {
    const id = crypto.randomUUID();
    setPlacements((ps) => [...ps, { id, designPath, side, x: 0.5, y: 0.42, scale: 1, rot: 0 }]);
    setSel(id);
  }
  function updateSel(patch: Partial<Placement>) {
    if (!sel) return;
    setPlacements((ps) => ps.map((p) => (p.id === sel ? { ...p, ...patch } : p)));
  }
  function removeSel() {
    if (!sel) return;
    setPlacements((ps) => ps.filter((p) => p.id !== sel));
    setSel(null);
  }

  /* ---------- guardado de borrador ---------- */
  const saveDraft = useCallback(
    async (submit = false) => {
      if (!project) return null;
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const payload = {
        project_id: project.id,
        garment_type: garmentId,
        garment_color: color,
        sizes,
        names,
        has_sizes: hasSizes === true,
        notes: notes || null,
        status: submit ? "enviado" : "borrador",
        submitted_at: submit ? new Date().toISOString() : null,
      };
      let sid = subId;
      if (sid) {
        await supabase.from("client_submissions").update(payload).eq("id", sid);
      } else {
        const { data } = await supabase.from("client_submissions").insert(payload).select("id").single();
        sid = data?.id ?? null;
        setSubId(sid);
      }
      const mkData = {
        garmentId,
        color,
        placements,
        custom: { front: customFront?.path ?? null, back: customBack?.path ?? null },
        colorNote,
        nameSettings,
      };
      if (mockupId) {
        await supabase.from("mockups").update({ data: mkData }).eq("id", mockupId);
      } else {
        const { data } = await supabase
          .from("mockups")
          .insert({ project_id: project.id, data: mkData, version: 1 })
          .select("id")
          .single();
        setMockupId(data?.id ?? null);
      }
      // al enviar: estado del proyecto + aviso de medidas
      if (submit) {
        await supabase
          .from("projects")
          .update({ status: "nuevo", needs_measurements: hasSizes === false })
          .eq("id", project.id);
      }
      void user;
      return sid;
    },
    [
      project,
      supabase,
      garmentId,
      color,
      sizes,
      names,
      hasSizes,
      notes,
      subId,
      placements,
      mockupId,
      customFront,
      customBack,
      colorNote,
      nameSettings,
    ],
  );

  /* ---------- exportar boceto a PNG ---------- */
  async function exportSide(s: "front" | "back"): Promise<Blob | null> {
    const c = findColor(garmentId, color);
    const src = isOtra
      ? s === "front"
        ? customFront?.url
        : customBack?.url
      : s === "front"
        ? c?.front
        : c?.back;
    const pls = placements.filter((p) => p.side === s);
    if (!src || pls.length === 0) return null;
    const S = 1000;
    const canvas = document.createElement("canvas");
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const loadImg = (u: string) =>
      new Promise<HTMLImageElement>((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = u;
      });
    try {
      const g = await loadImg(src);
      // contain
      const sc = Math.min(S / g.width, S / g.height);
      const gw = g.width * sc,
        gh = g.height * sc;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, S, S);
      ctx.drawImage(g, (S - gw) / 2, (S - gh) / 2, gw, gh);
      for (const p of pls) {
        const d = designOf(p.designPath);
        if (!d?.url) continue;
        const di = await loadImg(d.url);
        const w = BASE * S * p.scale;
        const h = w * (di.height / di.width);
        ctx.save();
        ctx.translate(p.x * S, p.y * S);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.drawImage(di, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
      return await new Promise((res) => canvas.toBlob((b) => res(b), "image/png"));
    } catch {
      return null;
    }
  }

  async function submit() {
    if (!project) return;
    setBusy(true);
    try {
      // componer y subir PNG del boceto (si hay)
      let frontPath: string | null = null;
      let backPath: string | null = null;
      const fb = await exportSide("front");
      if (fb) ({ path: frontPath } = await uploadPortalFile(supabase, fb, project.id, "mockups", "boceto-delante.png"));
      const bb = await exportSide("back");
      if (bb) ({ path: backPath } = await uploadPortalFile(supabase, bb, project.id, "mockups", "boceto-detras.png"));
      if (mockupId) {
        const { data: cur } = await supabase.from("mockups").select("data, version").eq("id", mockupId).single();
        const prevHistory =
          (cur?.data?.history as { version: number; frontPath: string | null; backPath: string | null; at: string }[]) || [];
        const version = cur?.version || 1;
        const history = [...prevHistory, { version, frontPath, backPath, at: new Date().toISOString() }];
        await supabase
          .from("mockups")
          .update({
            data: {
              garmentId,
              color,
              placements,
              custom: { front: customFront?.path ?? null, back: customBack?.path ?? null },
              colorNote,
              nameSettings,
              frontPath,
              backPath,
              history,
            },
            image_url: frontPath,
            version: version + 1,
          })
          .eq("id", mockupId);
      }
      await saveDraft(true);
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al enviar", "error");
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    setBusy(true);
    await saveDraft(false);
    setBusy(false);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
    window.scrollTo({ top: 0 });
  }
  function back() {
    setStep((s) => Math.max(0, s - 1));
    window.scrollTo({ top: 0 });
  }

  function parseNameLines(text: string): NameRow[] {
    return text
      .replace(/\r/g, "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const parts = l.split(/[,;\t]/).map((x) => x.trim());
        return { nombre: parts[0] || "", numero: parts[1] || "", talla: (parts[2] || "").toUpperCase() };
      })
      .filter((r) => !/^nombre$/i.test(r.nombre)); // descarta cabecera
  }
  function applyPaste() {
    const rows = parseNameLines(namesText);
    setNames(rows);
    toast(`${rows.length} nombres cargados`);
  }
  async function importCsv(file: File | undefined) {
    if (!file) return;
    const rows = parseNameLines(await file.text());
    setNames(rows);
    toast(`${rows.length} nombres importados`);
  }

  if (loading) return <PageLoader />;
  if (!project)
    return (
      <div className="mx-auto max-w-lg p-6 text-center text-muted">
        No tienes ningún proyecto.{" "}
        <button className="text-accent underline" onClick={() => router.replace("/cliente")}>
          Volver
        </button>
      </div>
    );

  if (done)
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-good/15 text-good">
          <PartyPopper size={30} />
        </div>
        <h1 className="brand text-2xl">¡Pedido enviado!</h1>
        <p className="mt-2 text-muted">
          Vilgoa ya tiene tu boceto, tu prenda, las tallas y los nombres. Te avisará con el estado.
        </p>
        <button className="btn-primary mt-6" onClick={() => router.replace("/cliente")}>
          Ir a mi proyecto
        </button>
      </div>
    );

  const sizesTotal = sizes.reduce((s, r) => s + (Number(r.cantidad) || 0), 0);

  const nameTallaCount = names.reduce<Record<string, number>>((acc, n) => {
    const t = (n.talla || "?").toUpperCase();
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});
  const dupNames = (() => {
    const seen = new Set<string>();
    const dup = new Set<string>();
    names.forEach((n) => {
      const k = n.nombre.trim().toLowerCase();
      if (!k) return;
      if (seen.has(k)) dup.add(n.nombre.trim());
      seen.add(k);
    });
    return [...dup];
  })();
  const namesWithoutTalla = names.filter((n) => n.nombre.trim() && !n.talla).length;
  const nameWarnings: string[] = [];
  if (dupNames.length) nameWarnings.push(`Nombres repetidos: ${dupNames.join(", ")}`);
  if (namesWithoutTalla)
    nameWarnings.push(`${namesWithoutTalla} ${namesWithoutTalla === 1 ? "persona" : "personas"} sin talla`);
  if (hasSizes === true && names.length > 0 && names.length !== sizesTotal)
    nameWarnings.push(`La lista tiene ${names.length} personas pero indicaste ${sizesTotal} prendas`);

  return (
    <div className="mx-auto min-h-screen max-w-lg px-4 pb-28 pt-5">
      {/* Cabecera + progreso */}
      <div className="mb-4 flex items-center gap-3">
        <button onClick={() => router.replace("/cliente")} className="btn-soft px-2.5 py-2">
          <ArrowLeft size={16} />
        </button>
        <div className="flex-1">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              Paso {step + 1} de {STEPS.length}
            </span>
            <span>{STEPS[step]}</span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-accent to-accent2 transition-all"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* ---------- 0: Diseños ---------- */}
      {step === 0 && (
        <Section title="Sube tus diseños" hint="Las imágenes que quieres estampar (logo, texto, escudo…).">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed border-line/15 bg-white/[0.03] px-4 py-10 text-center text-muted hover:border-accent/50">
            <ImagePlus size={26} />
            <span className="text-sm font-medium">{uploading ? "Subiendo…" : "Toca para añadir diseños"}</span>
            <span className="text-xs text-faint">PNG o JPG · varios a la vez</span>
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addDesigns(e.target.files); e.target.value = ""; }} />
          </label>
          {designs.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-2">
              {designs.map((d) => (
                <div key={d.id} className="group relative aspect-square overflow-hidden rounded-xl border border-line/10 bg-white/[0.03]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={d.url} alt={d.name} className="h-full w-full object-contain" />
                  <button onClick={() => removeDesign(d)} className="absolute right-1 top-1 rounded-full bg-bad p-1 text-white opacity-0 transition group-hover:opacity-100">
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* ---------- 1: Prenda + color ---------- */}
      {step === 1 && (
        <Section title="Elige la prenda" hint="Y el color que quieres.">
          <div className="grid grid-cols-4 gap-2">
            {GARMENTS.map((g) => (
              <button
                key={g.id}
                onClick={() => {
                  setGarmentId(g.id);
                  if (!findColor(g.id, color)) setColor(g.colors[0].color);
                }}
                className={`rounded-xl border p-2.5 text-xs font-medium transition ${
                  garmentId === g.id ? "border-accent bg-accent/10 text-accent" : "border-line/10 text-muted hover:bg-white/[0.04]"
                }`}
              >
                <Shirt size={19} className="mx-auto mb-1.5" />
                {g.short}
              </button>
            ))}
            <button
              onClick={() => setGarmentId("otra")}
              className={`rounded-xl border p-2.5 text-xs font-medium transition ${
                isOtra ? "border-accent bg-accent/10 text-accent" : "border-line/10 text-muted hover:bg-white/[0.04]"
              }`}
            >
              <ImagePlus size={19} className="mx-auto mb-1.5" />
              Otra
            </button>
          </div>
          {garment && (
            <>
              <div className="mt-4 overflow-hidden rounded-2xl border border-line/10 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={col?.front} alt="" className="mx-auto aspect-square w-full max-w-[280px] object-contain" />
              </div>
              <p className="mt-3 text-xs font-medium text-muted">Color: {col?.label}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {garment.colors.map((c) => (
                  <button
                    key={c.color}
                    onClick={() => setColor(c.color)}
                    title={c.label}
                    className={`h-10 w-10 overflow-hidden rounded-lg border-2 ${color === c.color ? "border-accent" : "border-line/10"}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.front} alt={c.label} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </>
          )}
          {isOtra && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-muted">
                Sube una foto de tu prenda (p. ej. una chaqueta). Delante obligatorio, detrás opcional.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {(["front", "back"] as const).map((w) => {
                  const cur = w === "front" ? customFront : customBack;
                  return (
                    <label
                      key={w}
                      className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-line/15 bg-white text-faint hover:border-accent/50"
                    >
                      {cur ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cur.url} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <>
                          <Upload size={20} />
                          <span className="text-xs">{w === "front" ? "Delante" : "Detrás"}</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          addCustomGarment(e.target.files?.[0], w);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  );
                })}
              </div>
              <div>
                <label className="label flex items-center gap-1.5">
                  <Palette size={13} /> Color que quieres
                </label>
                <input
                  className="input"
                  placeholder="Ej. verde botella, negro, Pantone 7484…"
                  value={colorNote}
                  onChange={(e) => setColorNote(e.target.value)}
                />
                <p className="mt-1 text-xs text-faint">
                  En fotos propias no cambiamos el color automáticamente; lo apuntamos como nota para Vilgoa.
                </p>
              </div>
            </div>
          )}
        </Section>
      )}

      {/* ---------- 2: Editor de boceto ---------- */}
      {step === 2 && (
        <Section title="Coloca tus diseños" hint="Arrastra para mover. Toca un diseño para escalar o girar.">
          <div className="mb-3 flex gap-1 rounded-xl bg-white/[0.05] p-1">
            {(["front", "back"] as const).map((s) => (
              <button
                key={s}
                onClick={() => { setSide(s); setSel(null); }}
                disabled={s === "back" && !backBase}
                className={`flex-1 rounded-lg py-2 text-sm font-medium transition disabled:opacity-40 ${side === s ? "bg-card text-ink shadow-soft" : "text-muted"}`}
              >
                {s === "front" ? "Delante" : "Detrás"}
              </button>
            ))}
          </div>

          <div
            ref={canvasRef}
            className="relative mx-auto aspect-square w-full max-w-[340px] touch-none select-none overflow-hidden rounded-2xl border border-line/10 bg-white"
            onPointerDown={() => setSel(null)}
          >
            {sideImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sideImg} alt="" className="pointer-events-none h-full w-full object-contain" />
            ) : (
              <div className="grid h-full place-items-center text-sm text-faint">Esta cara no tiene foto</div>
            )}
            {placements
              .filter((p) => p.side === side)
              .map((p) => {
                const d = designOf(p.designPath);
                if (!d) return null;
                return (
                  <div
                    key={p.id}
                    onPointerDown={(e) => { e.stopPropagation(); setSel(p.id); dragRef.current = p.id; }}
                    className={`absolute cursor-grab ${sel === p.id ? "outline outline-2 outline-accent" : ""}`}
                    style={{
                      left: `${p.x * 100}%`,
                      top: `${p.y * 100}%`,
                      width: `${BASE * 100 * p.scale}%`,
                      transform: `translate(-50%,-50%) rotate(${p.rot}deg)`,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={d.url} alt="" className="pointer-events-none w-full" draggable={false} />
                  </div>
                );
              })}
          </div>

          {/* añadir diseño */}
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium text-muted">Añadir un diseño a esta cara:</p>
            {designs.length === 0 ? (
              <p className="text-xs text-faint">No has subido diseños. Vuelve al paso 1.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {designs.map((d) => (
                  <button key={d.id} onClick={() => addPlacement(d.path)} className="h-12 w-12 overflow-hidden rounded-lg border border-line/10 bg-white/[0.03]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={d.url} alt="" className="h-full w-full object-contain" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* controles del diseño seleccionado */}
          {selPl && (
            <div className="mt-4 space-y-3 rounded-xl border border-line/10 bg-white/[0.03] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">Diseño seleccionado</span>
                <button onClick={removeSel} className="text-bad"><Trash2 size={15} /></button>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted">
                <Maximize2 size={14} />
                <input type="range" min={0.3} max={2.2} step={0.01} value={selPl.scale} onChange={(e) => updateSel({ scale: Number(e.target.value) })} className="flex-1 accent-[color:var(--accent)]" />
              </label>
              <label className="flex items-center gap-2 text-xs text-muted">
                <RotateCcw size={14} />
                <input type="range" min={-180} max={180} step={1} value={selPl.rot} onChange={(e) => updateSel({ rot: Number(e.target.value) })} className="flex-1 accent-[color:var(--accent)]" />
              </label>
            </div>
          )}
        </Section>
      )}

      {/* ---------- 3: Tallas ---------- */}
      {step === 3 && (
        <Section title="Tallas y cantidades" hint="¿Tienes claro qué tallas y cuántas?">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setHasSizes(true)} className={`rounded-xl border p-4 text-sm font-medium ${hasSizes === true ? "border-accent bg-accent/10 text-accent" : "border-line/10 text-muted"}`}>
              Sí, las sé
            </button>
            <button onClick={() => setHasSizes(false)} className={`rounded-xl border p-4 text-sm font-medium ${hasSizes === false ? "border-warn bg-warn/10 text-warn" : "border-line/10 text-muted"}`}>
              No, necesito tabla de medidas
            </button>
          </div>
          {hasSizes === true && (
            <div className="mt-4 space-y-2">
              {sizes.map((r, i) => (
                <div key={i} className="flex gap-2">
                  <select className="input" value={r.talla} onChange={(e) => setSizes((s) => s.map((x, j) => (j === i ? { ...x, talla: e.target.value } : x)))}>
                    {SIZES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <input type="number" min={0} className="input w-24 text-right" value={r.cantidad} onChange={(e) => setSizes((s) => s.map((x, j) => (j === i ? { ...x, cantidad: Number(e.target.value) } : x)))} />
                  <button onClick={() => setSizes((s) => s.filter((_, j) => j !== i))} className="px-2 text-faint hover:text-bad"><Trash2 size={15} /></button>
                </div>
              ))}
              <div className="flex items-center justify-between">
                <button className="btn-soft text-xs" onClick={() => setSizes((s) => [...s, { talla: "M", cantidad: 1 }])}><Plus size={14} /> Añadir talla</button>
                <span className="text-sm text-muted">Total: <b className="text-ink">{sizesTotal}</b></span>
              </div>
            </div>
          )}
          {hasSizes === false && (
            <p className="mt-4 rounded-xl bg-warn/10 p-3 text-sm text-warn">
              Perfecto. Vilgoa te preparará una tabla de medidas de esta prenda y te la hará llegar.
            </p>
          )}
        </Section>
      )}

      {/* ---------- 4: Nombres ---------- */}
      {step === 4 && (
        <Section title="Nombres y dorsales" hint="Opcional. Para prendas personalizadas por persona.">
          <div className="mb-3 flex gap-1 rounded-xl bg-white/[0.05] p-1">
            {(["table", "paste"] as const).map((m) => (
              <button key={m} onClick={() => setNamesMode(m)} className={`flex-1 rounded-lg py-2 text-sm font-medium ${namesMode === m ? "bg-card text-ink shadow-soft" : "text-muted"}`}>
                {m === "table" ? "Uno a uno" : "Pegar / CSV"}
              </button>
            ))}
          </div>
          {namesMode === "paste" && (
            <div className="space-y-2">
              <textarea className="input min-h-[110px] font-mono text-xs" placeholder={"Nombre, número, talla\nMarta, 10, M\nPablo, 7, L"} value={namesText} onChange={(e) => setNamesText(e.target.value)} />
              <div className="flex gap-2">
                <button className="btn-ghost flex-1" onClick={applyPaste}>Cargar lista</button>
                <label className="btn-soft cursor-pointer">
                  <Upload size={14} /> Importar CSV
                  <input type="file" accept=".csv,text/csv,.txt" className="hidden" onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
              <p className="text-xs text-faint">Pega desde Excel o sube un CSV: una persona por línea (nombre, número, talla).</p>
            </div>
          )}
          <div className="mt-3 space-y-2">
            {names.map((n, i) => (
              <div key={i} className="flex gap-2">
                <input className="input flex-1" placeholder="Nombre" value={n.nombre} onChange={(e) => setNames((x) => x.map((r, j) => (j === i ? { ...r, nombre: e.target.value } : r)))} />
                <input className="input w-16 text-center" placeholder="Nº" value={n.numero ?? ""} onChange={(e) => setNames((x) => x.map((r, j) => (j === i ? { ...r, numero: e.target.value } : r)))} />
                <select className="input w-20" value={n.talla ?? ""} onChange={(e) => setNames((x) => x.map((r, j) => (j === i ? { ...r, talla: e.target.value } : r)))}>
                  <option value="">—</option>
                  {SIZES.map((t) => <option key={t}>{t}</option>)}
                </select>
                <button onClick={() => setNames((x) => x.filter((_, j) => j !== i))} className="px-1 text-faint hover:text-bad"><Trash2 size={15} /></button>
              </div>
            ))}
            <button className="btn-soft text-xs" onClick={() => setNames((x) => [...x, { nombre: "", numero: "", talla: "" }])}><Plus size={14} /> Añadir persona</button>
          </div>

          {names.length > 0 && (
            <>
              {nameWarnings.length > 0 && (
                <div className="mt-4 space-y-1 rounded-xl bg-warn/10 p-3 text-xs text-warn">
                  {nameWarnings.map((w, i) => (
                    <p key={i} className="flex items-center gap-1.5">
                      <AlertTriangle size={13} /> {w}
                    </p>
                  ))}
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(nameTallaCount).map(([t, n]) => (
                  <span key={t} className="chip bg-white/5 text-muted">
                    {t}: <b className="text-ink">{n}</b>
                  </span>
                ))}
              </div>

              <div className="mt-4 space-y-3 rounded-xl border border-line/10 bg-white/[0.03] p-3">
                <p className="text-xs font-medium text-muted">Estilo del nombre y dorsal (igual en todas las prendas)</p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                  <label className="flex items-center gap-1.5">
                    Número
                    <select className="input py-1" value={nameSettings.numPos} onChange={(e) => setNameSettings((s) => ({ ...s, numPos: e.target.value as NameSettings["numPos"] }))}>
                      <option value="abajo">debajo</option>
                      <option value="arriba">encima</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    Letra
                    <select className="input py-1" value={nameSettings.font} onChange={(e) => setNameSettings((s) => ({ ...s, font: e.target.value as NameSettings["font"] }))}>
                      <option value="sans">Moderna</option>
                      <option value="serif">Clásica</option>
                      <option value="mono">Técnica</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    Color
                    <input type="color" value={nameSettings.color} onChange={(e) => setNameSettings((s) => ({ ...s, color: e.target.value }))} className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0" />
                  </label>
                </div>
              </div>

              {backBase && (
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-muted">Vista previa de la espalda</p>
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <button onClick={() => setPerson((p) => (p - 1 + names.length) % names.length)} className="rounded-lg bg-white/5 p-1">
                        <ChevronLeft size={15} />
                      </button>
                      <span className="flex items-center gap-1">
                        <User size={12} /> {Math.min(person, names.length - 1) + 1}/{names.length}
                      </span>
                      <button onClick={() => setPerson((p) => (p + 1) % names.length)} className="rounded-lg bg-white/5 p-1">
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="relative mx-auto mt-2 aspect-square w-full max-w-[280px] overflow-hidden rounded-2xl border border-line/10 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={backBase} alt="" className="h-full w-full object-contain" />
                    {names[Math.min(person, names.length - 1)] && (
                      <div
                        className="absolute left-1/2 top-[40%] w-full -translate-x-1/2 -translate-y-1/2 text-center leading-none"
                        style={{ color: nameSettings.color, fontFamily: FONT_FAMILY[nameSettings.font] }}
                      >
                        {(() => {
                          const n = names[Math.min(person, names.length - 1)];
                          const num = n.numero ? <div className="text-4xl font-black">{n.numero}</div> : null;
                          const nombre = <div className="mt-1 text-base font-bold uppercase tracking-wide">{n.nombre || "—"}</div>;
                          return nameSettings.numPos === "arriba" ? (<>{num}{nombre}</>) : (<>{nombre}{num}</>);
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </Section>
      )}

      {/* ---------- 5: Resumen ---------- */}
      {step === 5 && (
        <Section title="Revisa y envía" hint="Comprueba que todo está bien.">
          <div className="grid grid-cols-2 gap-2">
            {(["front", "back"] as const).map((s) => {
              const img = s === "front" ? frontBase : backBase;
              if (!img) return null;
              return (
                <div key={s} className="relative aspect-square overflow-hidden rounded-xl border border-line/10 bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img} alt="" className="h-full w-full object-contain" />
                  {placements.filter((p) => p.side === s).map((p) => {
                    const d = designOf(p.designPath);
                    if (!d) return null;
                    return (
                      <div key={p.id} className="absolute" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${BASE * 100 * p.scale}%`, transform: `translate(-50%,-50%) rotate(${p.rot}deg)` }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={d.url} alt="" className="w-full" />
                      </div>
                    );
                  })}
                  <span className="absolute bottom-1 left-1 rounded bg-black/50 px-1.5 text-[10px] text-white">{s === "front" ? "Delante" : "Detrás"}</span>
                </div>
              );
            })}
          </div>
          <dl className="mt-4 space-y-1.5 text-sm">
            <Row k="Prenda" v={isOtra ? `Prenda propia${colorNote ? ` · ${colorNote}` : ""}` : `${garment?.short} · ${col?.label}`} />
            <Row k="Tallas" v={hasSizes === false ? "Necesita tabla de medidas" : `${sizesTotal} prendas`} />
            <Row k="Nombres" v={names.length ? `${names.length} personas` : "—"} />
            <Row k="Diseños" v={`${designs.length}`} />
          </dl>
          <textarea className="input mt-3 min-h-[70px]" placeholder="Notas para Vilgoa (color exacto, detalles, plazos…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Section>
      )}

      {/* Barra inferior */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line/10 bg-surface/90 p-3 backdrop-blur-xl" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto flex max-w-lg gap-2">
          {step > 0 && (
            <button onClick={back} className="btn-soft"><ChevronLeft size={16} /> Atrás</button>
          )}
          {step < STEPS.length - 1 ? (
            <button onClick={next} disabled={busy} className="btn-primary ml-auto">
              {busy ? <Spinner /> : <>Siguiente <ChevronRight size={16} /></>}
            </button>
          ) : (
            <button onClick={submit} disabled={busy} className="btn-primary ml-auto">
              {busy ? <Spinner /> : <>Enviar pedido <Send size={16} /></>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {hint && <p className="mb-4 mt-1 text-sm text-muted">{hint}</p>}
      {children}
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between border-b border-line/[0.06] pb-1.5">
      <dt className="text-muted">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
