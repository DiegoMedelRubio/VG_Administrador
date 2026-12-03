"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageLoader, Spinner } from "@/components/ui/misc";
import { useToast } from "@/components/ui/Toaster";
import { uploadPortalFile, downloadBlobUrl } from "@/lib/upload";
import { GARMENTS, findGarment, findColor } from "@/lib/mockups";
import type { Project, ClientSubmission, SizeRow, NameRow, PersoElement } from "@/lib/types";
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
  User,
  Users,
  Tag,
  Type,
  Hash,
  Palette,
  Image as ImageIcon,
} from "lucide-react";

type Zone = { x: number; y: number; scale: number; rot: number };
type ElemKind = PersoElement["kind"];

const FONT_FAMILY: Record<NonNullable<PersoElement["font"]>, string> = {
  sans: "var(--sans)",
  serif: "'Playfair Display', Georgia, serif",
  mono: "ui-monospace, monospace",
};
const PIECE_LABEL: Record<ElemKind, string> = { nombre: "Nombre", numero: "Número", imagen: "Imagen" };
const SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const BASE = 0.34; // tamaño base del diseño respecto al lienzo
const NAME_CQW = 7; // % del ancho del lienzo para el nombre
const NUM_CQW = 11; // % del ancho del lienzo para el dorsal
const IMG_CQW = 22; // % del ancho del lienzo para la imagen por persona

const uid = () => crypto.randomUUID();
function defaultZone(kind: ElemKind): Zone {
  // nombre un poco más arriba, número/imagen debajo
  return { x: 0.5, y: kind === "nombre" ? 0.36 : 0.52, scale: 1, rot: 0 };
}
function newElement(kind: ElemKind, side: "front" | "back"): PersoElement {
  const base: PersoElement = { id: uid(), kind, side, zone: defaultZone(kind) };
  if (kind === "imagen") return { ...base, imageMode: "porPersona", commonImage: null };
  return { ...base, color: "#ffffff", font: "sans" };
}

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
  x: number;
  y: number;
  scale: number;
  rot: number;
}

function aggregateSizes(ns: NameRow[]): SizeRow[] {
  const m = new Map<string, number>();
  ns.forEach((n) => {
    const t = (n.talla || "?").toUpperCase();
    m.set(t, (m.get(t) || 0) + 1);
  });
  return [...m.entries()].map(([talla, cantidad]) => ({ talla, cantidad }));
}

function describeElements(els: PersoElement[]): string {
  if (!els.length) return "Personalizado";
  const parts: string[] = [];
  if (els.some((e) => e.kind === "nombre")) parts.push("Nombre");
  if (els.some((e) => e.kind === "numero")) parts.push("Número");
  const imgs = els.filter((e) => e.kind === "imagen");
  if (imgs.some((e) => e.imageMode === "comun")) parts.push("Imagen común");
  if (imgs.some((e) => e.imageMode === "porPersona")) parts.push("Imagen por persona");
  return parts.join(" + ") || "Personalizado";
}

// Migración: modelo antiguo (nameSettings + nameZone) -> piezas
function migrateOld(data: {
  nameSettings?: { showName?: boolean; second?: "ninguno" | "numero" | "imagen"; imageMode?: "comun" | "porPersona"; color?: string; font?: "sans" | "serif" | "mono" };
  nameZone?: Zone;
  nameSide?: "front" | "back";
  commonImage?: string | null;
}): PersoElement[] {
  const ns = data.nameSettings ?? {};
  const z = data.nameZone ?? { x: 0.5, y: 0.4, scale: 1, rot: 0 };
  const sd = data.nameSide ?? "back";
  const color = ns.color ?? "#ffffff";
  const font = ns.font ?? "sans";
  const out: PersoElement[] = [];
  if (ns.showName !== false) out.push({ id: uid(), kind: "nombre", side: sd, zone: { ...z }, color, font });
  if (ns.second === "numero") out.push({ id: uid(), kind: "numero", side: sd, zone: { ...z, y: Math.min(0.9, z.y + 0.14) }, color, font });
  if (ns.second === "imagen") out.push({ id: uid(), kind: "imagen", side: sd, zone: { ...z, y: Math.min(0.9, z.y + 0.14) }, imageMode: ns.imageMode ?? "porPersona", commonImage: data.commonImage ?? null });
  return out;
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
  const [sel, setSel] = useState<string | null>(null); // id de diseño o de pieza
  const [personalized, setPersonalized] = useState(false);
  const [elements, setElements] = useState<PersoElement[]>([]);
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
  const [personImgUrls, setPersonImgUrls] = useState<Record<string, string>>({}); // path -> blob url
  const [person, setPerson] = useState(0);
  const [previewSide, setPreviewSide] = useState<"front" | "back">("back");

  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<string | null>(null);
  const dragKind = useRef<"design" | "piece">("design");

  const STEPS = personalized
    ? ["Diseños", "Prenda", "Boceto", "Personas", "Enviar"]
    : ["Diseños", "Prenda", "Boceto", "Tallas", "Enviar"];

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
                  personalized?: boolean;
                  elements?: PersoElement[];
                  // modelo antiguo (migración):
                  nameSettings?: { showName?: boolean; second?: "ninguno" | "numero" | "imagen"; imageMode?: "comun" | "porPersona"; color?: string; font?: "sans" | "serif" | "mono" };
                  nameZone?: Zone;
                  nameSide?: "front" | "back";
                  commonImage?: string | null;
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
    const urlMap: Record<string, string> = {};
    const sub = p.client_submissions?.[0];
    let loadedNames: NameRow[] = [];
    if (sub) {
      setSubId(sub.id);
      if (sub.status === "enviado") setDone(true);
      setSizes(sub.sizes?.length ? sub.sizes : [{ talla: "M", cantidad: 1 }]);
      setHasSizes(sub.has_sizes ? true : sub.sizes?.length ? true : null);
      loadedNames = sub.names ?? [];
      setNames(loadedNames);
      setNotes(sub.notes ?? "");
      if (sub.garment_type && findGarment(sub.garment_type)) setGarmentId(sub.garment_type);
      if (sub.garment_color) setColor(sub.garment_color);
      // imágenes por persona (modelo nuevo + compat con "imagen")
      for (const n of loadedNames) {
        const paths = [...(n.imagen ? [n.imagen] : []), ...Object.values(n.images ?? {})];
        for (const pth of paths) {
          if (pth && !urlMap[pth]) {
            const u = await downloadBlobUrl(supabase, pth);
            if (u) urlMap[pth] = u;
          }
        }
      }
    }
    const mk = p.mockups?.[0];
    if (mk) {
      setMockupId(mk.id);
      if (mk.data?.garmentId) setGarmentId(mk.data.garmentId);
      if (mk.data?.color) setColor(mk.data.color);
      if (mk.data?.placements) setPlacements(mk.data.placements);
      if (mk.data?.colorNote) setColorNote(mk.data.colorNote);
      if (mk.data?.custom?.front) {
        const u = await downloadBlobUrl(supabase, mk.data.custom.front);
        if (u) setCustomFront({ path: mk.data.custom.front, url: u });
      }
      if (mk.data?.custom?.back) {
        const u = await downloadBlobUrl(supabase, mk.data.custom.back);
        if (u) setCustomBack({ path: mk.data.custom.back, url: u });
      }
      // piezas (nuevo) o migración del modelo antiguo
      let els: PersoElement[] = [];
      if (mk.data?.elements?.length) els = mk.data.elements;
      else if (mk.data?.personalized) els = migrateOld(mk.data);
      if (els.length) setElements(els);
      if (mk.data?.personalized) {
        setPersonalized(true);
        const firstSide = els[0]?.side ?? "back";
        setSide(firstSide);
        setPreviewSide(firstSide);
      }
      // precargar imágenes comunes de cada pieza
      for (const e of els) {
        if (e.commonImage && !urlMap[e.commonImage]) {
          const u = await downloadBlobUrl(supabase, e.commonImage);
          if (u) urlMap[e.commonImage] = u;
        }
      }
    }
    if (Object.keys(urlMap).length) setPersonImgUrls((m) => ({ ...m, ...urlMap }));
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

  /* ---------- arrastrar en el lienzo ---------- */
  useEffect(() => {
    function move(e: PointerEvent) {
      const id = dragRef.current;
      if (!id || !canvasRef.current) return;
      const r = canvasRef.current.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      if (dragKind.current === "piece") setElements((es) => es.map((el) => (el.id === id ? { ...el, zone: { ...el.zone, x, y } } : el)));
      else setPlacements((ps) => ps.map((p) => (p.id === id ? { ...p, x, y } : p)));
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
  const selPiece = elements.find((e) => e.id === sel) ?? null;

  // Si la cara de una pieza no tiene foto (p. ej. peto sin espalda), pásala a la que sí la tiene.
  useEffect(() => {
    if (!frontBase && !backBase) return;
    setElements((es) =>
      es.map((e) => {
        if (e.side === "back" && !backBase && frontBase) return { ...e, side: "front" };
        if (e.side === "front" && !frontBase && backBase) return { ...e, side: "back" };
        return e;
      }),
    );
  }, [frontBase, backBase]);

  // url de la imagen de una pieza para una persona dada
  const pieceImageUrl = (piece: PersoElement, row?: NameRow): string | undefined => {
    if (piece.kind !== "imagen") return undefined;
    if (piece.imageMode === "comun") return piece.commonImage ? personImgUrls[piece.commonImage] : undefined;
    const pth = row?.images?.[piece.id] ?? row?.imagen; // compat
    return pth ? personImgUrls[pth] : undefined;
  };

  /* ---------- subir diseños ---------- */
  async function addDesigns(files: FileList | null) {
    const arr = files ? Array.from(files) : [];
    if (arr.length === 0 || !project) return;
    setUploading(true);
    try {
      for (const file of arr) {
        const { path } = await uploadPortalFile(supabase, file, project.id, "designs");
        const { data } = await supabase
          .from("project_designs")
          .insert({ project_id: project.id, file_url: path, file_name: file.name })
          .select("id")
          .single();
        setDesigns((d) => [...d, { id: data?.id ?? path, path, name: file.name, url: URL.createObjectURL(file) }]);
      }
    } catch (e) {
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
  async function addCommonImage(pieceId: string, file: File | undefined) {
    if (!file || !project) return;
    setUploading(true);
    try {
      const { path } = await uploadPortalFile(supabase, file, project.id, "personas", "comun-" + file.name);
      const url = URL.createObjectURL(file);
      setPersonImgUrls((m) => ({ ...m, [path]: url }));
      setElements((es) => es.map((e) => (e.id === pieceId ? { ...e, commonImage: path } : e)));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setUploading(false);
    }
  }
  async function addPersonImage(index: number, pieceId: string, file: File | undefined) {
    if (!file || !project) return;
    setUploading(true);
    try {
      const { path } = await uploadPortalFile(supabase, file, project.id, "personas");
      const url = URL.createObjectURL(file);
      setPersonImgUrls((m) => ({ ...m, [path]: url }));
      setNames((x) => x.map((r, j) => (j === index ? { ...r, images: { ...(r.images ?? {}), [pieceId]: path } } : r)));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setUploading(false);
    }
  }

  function addPlacement(designPath: string) {
    const id = uid();
    setPlacements((ps) => [...ps, { id, designPath, side, x: 0.5, y: 0.42, scale: 1, rot: 0 }]);
    dragKind.current = "design";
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

  /* ---------- piezas personalizadas ---------- */
  function addElement(kind: ElemKind) {
    const el = newElement(kind, side);
    setElements((es) => [...es, el]);
    dragKind.current = "piece";
    setSel(el.id);
  }
  function updateElement(id: string, patch: Partial<PersoElement>) {
    setElements((es) => es.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }
  function removeElement(id: string) {
    setElements((es) => es.filter((e) => e.id !== id));
    setSel(null);
  }
  function setPersonalization(on: boolean) {
    setPersonalized(on);
    if (on) {
      const hasBack = isOtra ? !!customBack : !!findColor(garmentId, color)?.back;
      const sd: "front" | "back" = hasBack ? "back" : "front";
      setSide(sd);
      setPreviewSide(sd);
      if (elements.length === 0) {
        setElements([newElement("nombre", sd), { ...newElement("numero", sd), zone: { x: 0.5, y: 0.54, scale: 1, rot: 0 } }]);
      }
    }
    setSel(null);
  }

  /* ---------- guardado de borrador ---------- */
  const saveDraft = useCallback(
    async (submit = false) => {
      if (!project) return null;
      const aggSizes = personalized ? aggregateSizes(names) : sizes;
      const effHasSizes = personalized ? true : hasSizes === true;
      const payload = {
        project_id: project.id,
        garment_type: garmentId,
        garment_color: color,
        sizes: aggSizes,
        names,
        has_sizes: effHasSizes,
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
        personalized,
        elements,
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
      if (submit) {
        await supabase
          .from("projects")
          .update({ status: "nuevo", needs_measurements: personalized ? false : hasSizes === false })
          .eq("id", project.id);
      }
      return sid;
    },
    [project, supabase, garmentId, color, sizes, names, hasSizes, notes, subId, placements, mockupId, customFront, customBack, colorNote, personalized, elements],
  );

  /* ---------- exportar boceto a PNG ---------- */
  async function exportSide(s: "front" | "back"): Promise<Blob | null> {
    const c = findColor(garmentId, color);
    const src = isOtra ? (s === "front" ? customFront?.url : customBack?.url) : s === "front" ? c?.front : c?.back;
    const pls = placements.filter((p) => p.side === s);
    const els = personalized ? elements.filter((e) => e.side === s) : [];
    if (!src || (pls.length === 0 && els.length === 0)) return null;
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
      const sample = names[0];
      for (const e of els) {
        const scale = e.zone.scale;
        ctx.save();
        ctx.translate(e.zone.x * S, e.zone.y * S);
        ctx.rotate((e.zone.rot * Math.PI) / 180);
        if (e.kind === "nombre" || e.kind === "numero") {
          const fam = e.font === "serif" ? "Georgia, serif" : e.font === "mono" ? "monospace" : "Arial, sans-serif";
          ctx.fillStyle = e.color ?? "#ffffff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          if (e.kind === "nombre") {
            const f = (NAME_CQW / 100) * S * scale;
            ctx.font = `700 ${f}px ${fam}`;
            ctx.fillText(String(sample?.nombre || "NOMBRE").toUpperCase(), 0, 0);
          } else {
            const f = (NUM_CQW / 100) * S * scale;
            ctx.font = `900 ${f}px ${fam}`;
            ctx.fillText(sample?.numero && String(sample.numero).trim() ? String(sample.numero) : "00", 0, 0);
          }
        } else if (e.kind === "imagen") {
          const u = pieceImageUrl(e, sample);
          if (u) {
            try {
              const im = await loadImg(u);
              const w = (IMG_CQW / 100) * S * scale;
              const h = w * (im.height / im.width);
              ctx.drawImage(im, -w / 2, -h / 2, w, h);
            } catch {
              /* ignora imagen que no carga */
            }
          }
        }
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
      await saveDraft(true);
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
              personalized,
              elements,
              frontPath,
              backPath,
              history,
            },
            image_url: frontPath,
            version: version + 1,
          })
          .eq("id", mockupId);
      }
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
      .filter((r) => !/^nombre$/i.test(r.nombre));
  }
  function applyPaste() {
    const rows = parseNameLines(namesText);
    setNames(rows);
    toast(`${rows.length} personas cargadas`);
  }
  async function importCsv(file: File | undefined) {
    if (!file) return;
    const rows = parseNameLines(await file.text());
    setNames(rows);
    toast(`${rows.length} personas importadas`);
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
        <p className="mt-2 text-muted">Vilgoa ya tiene tu boceto y todos los detalles. Te avisará con el estado.</p>
        <button className="btn-primary mt-6" onClick={() => router.replace("/cliente")}>
          Ir a mi proyecto
        </button>
      </div>
    );

  const sizesTotal = sizes.reduce((s, r) => s + (Number(r.cantidad) || 0), 0);
  const peopleCount = names.length;
  const nameTallaCount = names.reduce<Record<string, number>>((acc, n) => {
    const t = (n.talla || "?").toUpperCase();
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});

  // piezas por tipo (para la tabla de personas)
  const hasNamePiece = elements.some((e) => e.kind === "nombre");
  const hasNumeroPiece = elements.some((e) => e.kind === "numero");
  const personImgPieces = elements.filter((e) => e.kind === "imagen" && e.imageMode === "porPersona");
  const comunImgPieces = elements.filter((e) => e.kind === "imagen" && e.imageMode === "comun");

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
  const namesWithoutTalla = names.filter((n) => !n.talla).length;
  const missingPersonImg = personImgPieces.reduce((acc, p) => acc + names.filter((n) => !n.images?.[p.id]).length, 0);
  const nameWarnings: string[] = [];
  if (hasNamePiece && dupNames.length) nameWarnings.push(`Nombres repetidos: ${dupNames.join(", ")}`);
  if (namesWithoutTalla) nameWarnings.push(`${namesWithoutTalla} ${namesWithoutTalla === 1 ? "persona" : "personas"} sin talla`);
  if (missingPersonImg) nameWarnings.push(`${missingPersonImg} ${missingPersonImg === 1 ? "imagen" : "imágenes"} por persona sin subir`);

  const previewPerson = names[Math.min(person, Math.max(0, names.length - 1))];
  const needsCommonImage = comunImgPieces.some((e) => !e.commonImage);

  // caras con piezas (para el selector de cara en vistas previas)
  const sidesWithPieces = (["front", "back"] as const).filter((sd) => elements.some((e) => e.side === sd) && (sd === "front" ? frontBase : backBase));
  const shownPreviewSide = sidesWithPieces.includes(previewSide) ? previewSide : sidesWithPieces[0] ?? "front";
  const previewBase = shownPreviewSide === "front" ? frontBase : backBase;
  const otherSidePieces = elements.filter((e) => e.side !== side).length;

  return (
    <div className="mx-auto min-h-screen max-w-lg px-4 pb-28 pt-5">
      {/* Cabecera + progreso */}
      <div className="mb-4 flex items-center gap-3">
        <button onClick={() => router.replace("/cliente")} className="btn-soft px-2.5 py-2">
          <ArrowLeft size={16} />
        </button>
        <div className="flex-1">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Paso {step + 1} de {STEPS.length}</span>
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

      {/* ---------- 1: Prenda + color + personalización ---------- */}
      {step === 1 && (
        <Section title="Elige la prenda" hint="Color y si cada una lleva algo distinto.">
          <div className="grid grid-cols-4 gap-2">
            {GARMENTS.map((g) => (
              <button
                key={g.id}
                onClick={() => { setGarmentId(g.id); if (!findColor(g.id, color)) setColor(g.colors[0].color); }}
                className={`rounded-xl border p-2.5 text-xs font-medium transition ${garmentId === g.id ? "border-accent bg-accent/10 text-accent" : "border-line/10 text-muted hover:bg-white/[0.04]"}`}
              >
                <Shirt size={19} className="mx-auto mb-1.5" />
                {g.short}
              </button>
            ))}
            <button onClick={() => setGarmentId("otra")} className={`rounded-xl border p-2.5 text-xs font-medium transition ${isOtra ? "border-accent bg-accent/10 text-accent" : "border-line/10 text-muted hover:bg-white/[0.04]"}`}>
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
                  <button key={c.color} onClick={() => setColor(c.color)} title={c.label} className={`h-10 w-10 overflow-hidden rounded-lg border-2 ${color === c.color ? "border-accent" : "border-line/10"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.front} alt={c.label} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </>
          )}
          {isOtra && (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-muted">Sube una foto de tu prenda (p. ej. una chaqueta). Delante obligatorio, detrás opcional.</p>
              <div className="grid grid-cols-2 gap-3">
                {(["front", "back"] as const).map((w) => {
                  const cur = w === "front" ? customFront : customBack;
                  return (
                    <label key={w} className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-line/15 bg-white text-faint hover:border-accent/50">
                      {cur ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cur.url} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <>
                          <Upload size={20} />
                          <span className="text-xs">{w === "front" ? "Delante" : "Detrás"}</span>
                        </>
                      )}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => { addCustomGarment(e.target.files?.[0], w); e.target.value = ""; }} />
                    </label>
                  );
                })}
              </div>
              <div>
                <label className="label flex items-center gap-1.5"><Palette size={13} /> Color que quieres</label>
                <input className="input" placeholder="Ej. verde botella, negro, Pantone 7484…" value={colorNote} onChange={(e) => setColorNote(e.target.value)} />
                <p className="mt-1 text-xs text-faint">En fotos propias no cambiamos el color automáticamente; lo apuntamos como nota.</p>
              </div>
            </div>
          )}

          {/* Personalización por prenda */}
          <div className="mt-5 rounded-xl border border-line/10 bg-white/[0.03] p-4">
            <p className="mb-2.5 text-sm font-medium">¿Cómo son las prendas?</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                onClick={() => setPersonalization(false)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${!personalized ? "border-accent bg-accent/10" : "border-line/10 hover:bg-white/[0.04]"}`}
              >
                <Shirt size={18} className={!personalized ? "text-accent" : "text-muted"} />
                <span>
                  <b className="block text-sm">Todas iguales</b>
                  <span className="text-xs text-muted">El mismo diseño en todas</span>
                </span>
              </button>
              <button
                onClick={() => setPersonalization(true)}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${personalized ? "border-accent bg-accent/10" : "border-line/10 hover:bg-white/[0.04]"}`}
              >
                <Users size={18} className={personalized ? "text-accent" : "text-muted"} />
                <span>
                  <b className="block text-sm">Personalizada por persona</b>
                  <span className="text-xs text-muted">Nombre, número o imágenes que cambian por persona</span>
                </span>
              </button>
            </div>
            {personalized && (
              <p className="mt-2.5 text-xs text-accent">
                En el <b>Boceto</b> añades piezas (nombre, número, imagen), las colocas y editas por separado; en <b>Personas</b> rellenas los datos de cada una.
              </p>
            )}
          </div>
        </Section>
      )}

      {/* ---------- 2: Editor de boceto ---------- */}
      {step === 2 && (
        <Section title="Coloca tus diseños" hint={personalized ? "Mueve los diseños y toca cada pieza para moverla o editarla." : "Arrastra para mover. Toca un elemento para escalar o girar."}>
          {/* Interruptor de personalización */}
          <button
            onClick={() => setPersonalization(!personalized)}
            className={`mb-3 flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${personalized ? "border-accent bg-accent/10" : "border-line/10 bg-white/[0.03] hover:bg-white/[0.05]"}`}
          >
            <span className="flex items-center gap-2.5">
              <Tag size={17} className={personalized ? "text-accent" : "text-muted"} />
              <span>
                <b className="block text-sm">Personalización por persona</b>
                <span className="text-xs text-muted">
                  {personalized ? "Activado · añade nombre, número o imágenes" : "Desactivado · todas las prendas iguales"}
                </span>
              </span>
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${personalized ? "bg-accent" : "bg-white/15"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${personalized ? "left-[22px]" : "left-0.5"}`} />
            </span>
          </button>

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
            className="cq relative mx-auto aspect-square w-full max-w-[340px] touch-none select-none overflow-hidden rounded-2xl border border-line/10 bg-white"
            onPointerDown={() => setSel(null)}
          >
            {sideImg ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sideImg} alt="" className="pointer-events-none h-full w-full object-contain" />
            ) : (
              <div className="grid h-full place-items-center text-sm text-faint">Esta cara no tiene foto</div>
            )}
            {placements.filter((p) => p.side === side).map((p) => {
              const d = designOf(p.designPath);
              if (!d) return null;
              return (
                <div
                  key={p.id}
                  onPointerDown={(e) => { e.stopPropagation(); dragKind.current = "design"; setSel(p.id); dragRef.current = p.id; }}
                  className={`absolute cursor-grab ${sel === p.id ? "outline outline-2 outline-accent" : ""}`}
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${BASE * 100 * p.scale}%`, transform: `translate(-50%,-50%) rotate(${p.rot}deg)` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={d.url} alt="" className="pointer-events-none w-full" draggable={false} />
                </div>
              );
            })}
            {personalized && elements.filter((e) => e.side === side).map((e) => (
              <div
                key={e.id}
                onPointerDown={(ev) => { ev.stopPropagation(); dragKind.current = "piece"; setSel(e.id); dragRef.current = e.id; }}
                className={`absolute cursor-grab rounded ${sel === e.id ? "outline outline-2 outline-accent" : "outline-dashed outline-1 outline-accent/40"}`}
                style={{ left: `${e.zone.x * 100}%`, top: `${e.zone.y * 100}%`, transform: `translate(-50%,-50%) rotate(${e.zone.rot}deg)`, padding: "1.5cqw" }}
              >
                <PieceView piece={e} placeholder imageUrl={e.kind === "imagen" ? pieceImageUrl(e) : undefined} />
              </div>
            ))}
          </div>

          {personalized && otherSidePieces > 0 && (
            <p className="mt-2 text-center text-xs text-faint">La otra cara tiene {otherSidePieces} {otherSidePieces === 1 ? "pieza" : "piezas"}.</p>
          )}

          {/* añadir piezas personalizadas */}
          {personalized && (
            <div className="mt-3 rounded-xl border border-accent/20 bg-accent/[0.04] p-3">
              <p className="mb-1.5 text-xs font-medium text-accent">Piezas personalizadas (cambian por persona):</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => addElement("nombre")} className="btn-soft text-xs"><Type size={14} /> Nombre</button>
                <button onClick={() => addElement("numero")} className="btn-soft text-xs"><Hash size={14} /> Número</button>
                <button onClick={() => addElement("imagen")} className="btn-soft text-xs"><ImagePlus size={14} /> Imagen</button>
              </div>
              <p className="mt-1.5 text-xs text-faint">Toca una pieza en la prenda para moverla, cambiar de cara, tamaño o contenido.</p>
            </div>
          )}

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
            <Controls title="Diseño seleccionado" onDelete={removeSel} scale={selPl.scale} rot={selPl.rot} onScale={(v) => updateSel({ scale: v })} onRot={(v) => updateSel({ rot: v })} />
          )}

          {/* controles de la pieza seleccionada */}
          {selPiece && (
            <div className="mt-4 space-y-3 rounded-xl border border-accent/30 bg-accent/[0.05] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-accent">Pieza: {PIECE_LABEL[selPiece.kind]}</span>
                <button onClick={() => removeElement(selPiece.id)} className="text-bad"><Trash2 size={15} /></button>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted">
                <span>Cara:</span>
                {(["front", "back"] as const)
                  .filter((sd) => (sd === "front" ? frontBase : backBase))
                  .map((sd) => (
                    <button
                      key={sd}
                      onClick={() => { updateElement(selPiece.id, { side: sd }); setSide(sd); }}
                      className={`rounded-lg px-2.5 py-1 font-medium transition ${selPiece.side === sd ? "bg-accent/15 text-accent" : "bg-white/5 text-muted hover:text-ink"}`}
                    >
                      {sd === "front" ? "Delante" : "Detrás"}
                    </button>
                  ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-muted">
                <Maximize2 size={14} />
                <input type="range" min={0.3} max={2.4} step={0.01} value={selPiece.zone.scale} onChange={(e) => updateElement(selPiece.id, { zone: { ...selPiece.zone, scale: Number(e.target.value) } })} className="flex-1 accent-[color:var(--accent)]" />
              </label>
              <label className="flex items-center gap-2 text-xs text-muted">
                <RotateCcw size={14} />
                <input type="range" min={-180} max={180} step={1} value={selPiece.zone.rot} onChange={(e) => updateElement(selPiece.id, { zone: { ...selPiece.zone, rot: Number(e.target.value) } })} className="flex-1 accent-[color:var(--accent)]" />
              </label>
              {selPiece.kind !== "imagen" ? (
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                  <label className="flex items-center gap-1.5">
                    Letra
                    <select className="input py-1" value={selPiece.font ?? "sans"} onChange={(e) => updateElement(selPiece.id, { font: e.target.value as PersoElement["font"] })}>
                      <option value="sans">Moderna</option>
                      <option value="serif">Clásica</option>
                      <option value="mono">Técnica</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    Color
                    <input type="color" value={selPiece.color ?? "#ffffff"} onChange={(e) => updateElement(selPiece.id, { color: e.target.value })} className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0" />
                  </label>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs text-muted">
                    Imagen
                    <select className="input py-1" value={selPiece.imageMode ?? "porPersona"} onChange={(e) => updateElement(selPiece.id, { imageMode: e.target.value as "comun" | "porPersona" })}>
                      <option value="comun">La misma para todas</option>
                      <option value="porPersona">Una por persona</option>
                    </select>
                  </label>
                  {selPiece.imageMode === "comun" ? (
                    <div className="flex items-center gap-3">
                      <label className="flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-line/15 bg-white text-faint hover:border-accent/50">
                        {selPiece.commonImage && personImgUrls[selPiece.commonImage] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={personImgUrls[selPiece.commonImage]} alt="" className="h-full w-full object-contain" />
                        ) : (
                          <Upload size={16} />
                        )}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => { addCommonImage(selPiece.id, e.target.files?.[0]); e.target.value = ""; }} />
                      </label>
                      <span className="text-xs text-muted">Imagen común: la misma en todas las prendas.</span>
                    </div>
                  ) : (
                    <p className="text-xs text-faint">Cada persona sube su imagen en el paso Personas.</p>
                  )}
                </div>
              )}
            </div>
          )}
        </Section>
      )}

      {/* ---------- 3a: Tallas (si NO es personalizada) ---------- */}
      {step === 3 && !personalized && (
        <Section title="Tallas y cantidades" hint="¿Tienes claro qué tallas y cuántas?">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setHasSizes(true)} className={`rounded-xl border p-4 text-sm font-medium ${hasSizes === true ? "border-accent bg-accent/10 text-accent" : "border-line/10 text-muted"}`}>Sí, las sé</button>
            <button onClick={() => setHasSizes(false)} className={`rounded-xl border p-4 text-sm font-medium ${hasSizes === false ? "border-warn bg-warn/10 text-warn" : "border-line/10 text-muted"}`}>No, necesito tabla de medidas</button>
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
            <p className="mt-4 rounded-xl bg-warn/10 p-3 text-sm text-warn">Perfecto. Vilgoa te preparará una tabla de medidas de esta prenda y te la hará llegar.</p>
          )}
        </Section>
      )}

      {/* ---------- 3b: Personas (si es personalizada) ---------- */}
      {step === 3 && personalized && (
        <Section title="Personas" hint="Rellena todo tú aquí. Cada fila es una prenda; las tallas salen de esta lista.">
          {/* Resumen de piezas */}
          <div className="rounded-xl border border-line/10 bg-white/[0.03] p-3 text-xs">
            <p className="text-muted">Cada prenda lleva: <b className="text-ink">{describeElements(elements)}</b>.</p>
            <p className="mt-1 text-faint">Para añadir, quitar o mover piezas, vuelve al paso <b>Boceto</b>.</p>
            {needsCommonImage && <p className="mt-1 flex items-center gap-1 text-warn"><AlertTriangle size={12} /> Falta subir la imagen común (en el Boceto).</p>}
            {elements.length === 0 && <p className="mt-1 flex items-center gap-1 text-warn"><AlertTriangle size={12} /> No has añadido ninguna pieza en el Boceto.</p>}
          </div>

          {/* Entrada de personas */}
          <div className="mt-4 mb-3 flex gap-1 rounded-xl bg-white/[0.05] p-1">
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
              <p className="text-xs text-faint">Una persona por línea (nombre, número, talla). Las imágenes por persona se suben en la tabla.</p>
            </div>
          )}
          <div className="mt-3 space-y-2">
            {names.map((n, i) => (
              <div key={i} className="flex items-center gap-2">
                {hasNamePiece && (
                  <input className="input min-w-0 flex-1" placeholder="Nombre" value={n.nombre} onChange={(e) => setNames((x) => x.map((r, j) => (j === i ? { ...r, nombre: e.target.value } : r)))} />
                )}
                {hasNumeroPiece && (
                  <input className="input w-14 text-center" placeholder="Nº" value={n.numero ?? ""} onChange={(e) => setNames((x) => x.map((r, j) => (j === i ? { ...r, numero: e.target.value } : r)))} />
                )}
                {personImgPieces.map((piece) => {
                  const pth = n.images?.[piece.id];
                  return (
                    <label key={piece.id} title="Imagen por persona" className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-line/10 bg-white text-faint hover:border-accent/50">
                      {pth && personImgUrls[pth] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={personImgUrls[pth]} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <ImagePlus size={15} />
                      )}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => { addPersonImage(i, piece.id, e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                  );
                })}
                <select className="input w-[72px]" value={n.talla ?? ""} onChange={(e) => setNames((x) => x.map((r, j) => (j === i ? { ...r, talla: e.target.value } : r)))}>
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
                    <p key={i} className="flex items-center gap-1.5"><AlertTriangle size={13} /> {w}</p>
                  ))}
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted">{names.length} prendas ·</span>
                {Object.entries(nameTallaCount).map(([t, n]) => (
                  <span key={t} className="chip bg-white/5 text-muted">{t}: <b className="text-ink">{n}</b></span>
                ))}
              </div>

              {previewBase && sidesWithPieces.length > 0 && (
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-medium text-muted">Vista previa</p>
                      {sidesWithPieces.length > 1 && (
                        <div className="flex gap-1 rounded-lg bg-white/[0.05] p-0.5">
                          {sidesWithPieces.map((sd) => (
                            <button key={sd} onClick={() => setPreviewSide(sd)} className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${shownPreviewSide === sd ? "bg-card text-ink" : "text-muted"}`}>
                              {sd === "front" ? "Delante" : "Detrás"}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <button onClick={() => setPerson((p) => (p - 1 + names.length) % names.length)} className="rounded-lg bg-white/5 p-1"><ChevronLeft size={15} /></button>
                      <span className="flex items-center gap-1"><User size={12} /> {Math.min(person, names.length - 1) + 1}/{names.length}</span>
                      <button onClick={() => setPerson((p) => (p + 1) % names.length)} className="rounded-lg bg-white/5 p-1"><ChevronRight size={15} /></button>
                    </div>
                  </div>
                  <div className="cq relative mx-auto mt-2 aspect-square w-full max-w-[280px] overflow-hidden rounded-2xl border border-line/10 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={previewBase} alt="" className="h-full w-full object-contain" />
                    {placements.filter((p) => p.side === shownPreviewSide).map((p) => {
                      const d = designOf(p.designPath);
                      if (!d) return null;
                      return (
                        <div key={p.id} className="absolute" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${BASE * 100 * p.scale}%`, transform: `translate(-50%,-50%) rotate(${p.rot}deg)` }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={d.url} alt="" className="w-full" />
                        </div>
                      );
                    })}
                    {previewPerson && elements.filter((e) => e.side === shownPreviewSide).map((e) => (
                      <div key={e.id} className="absolute" style={{ left: `${e.zone.x * 100}%`, top: `${e.zone.y * 100}%`, transform: `translate(-50%,-50%) rotate(${e.zone.rot}deg)` }}>
                        <PieceView piece={e} name={previewPerson.nombre} number={previewPerson.numero} imageUrl={pieceImageUrl(e, previewPerson)} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </Section>
      )}

      {/* ---------- 4: Resumen ---------- */}
      {step === 4 && (
        <Section title="Revisa y envía" hint="Comprueba que todo está bien.">
          <div className="grid grid-cols-2 gap-2">
            {(["front", "back"] as const).map((s) => {
              const img = s === "front" ? frontBase : backBase;
              if (!img) return null;
              const sideEls = personalized ? elements.filter((e) => e.side === s) : [];
              return (
                <div key={s} className="cq relative aspect-square overflow-hidden rounded-xl border border-line/10 bg-white">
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
                  {sideEls.map((e) => (
                    <div key={e.id} className="absolute" style={{ left: `${e.zone.x * 100}%`, top: `${e.zone.y * 100}%`, transform: `translate(-50%,-50%) rotate(${e.zone.rot}deg)` }}>
                      <PieceView piece={e} placeholder name={names[0]?.nombre} number={names[0]?.numero} imageUrl={pieceImageUrl(e, names[0])} />
                    </div>
                  ))}
                  <span className="absolute bottom-1 left-1 rounded bg-black/50 px-1.5 text-[10px] text-white">{s === "front" ? "Delante" : "Detrás"}</span>
                </div>
              );
            })}
          </div>
          <dl className="mt-4 space-y-1.5 text-sm">
            <Row k="Prenda" v={isOtra ? `Prenda propia${colorNote ? ` · ${colorNote}` : ""}` : `${garment?.short} · ${col?.label}`} />
            <Row k="Tipo" v={personalized ? describeElements(elements) : "Todas iguales"} />
            {personalized ? (
              <Row k="Prendas" v={`${peopleCount} ${peopleCount === 1 ? "persona" : "personas"} (1 prenda c/u)`} />
            ) : (
              <Row k="Tallas" v={hasSizes === false ? "Necesita tabla de medidas" : `${sizesTotal} prendas`} />
            )}
            <Row k="Diseños" v={`${designs.length}`} />
          </dl>
          {personalized && names.length === 0 && (
            <p className="mt-3 rounded-xl bg-warn/10 p-3 text-xs text-warn">
              <AlertTriangle size={13} className="mb-0.5 mr-1 inline" /> Aún no has añadido ninguna persona en el paso de Personas.
            </p>
          )}
          {personalized && needsCommonImage && (
            <p className="mt-3 rounded-xl bg-warn/10 p-3 text-xs text-warn">
              <AlertTriangle size={13} className="mb-0.5 mr-1 inline" /> Has añadido una imagen común pero no has subido ninguna imagen.
            </p>
          )}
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
            <button onClick={next} disabled={busy} className="btn-primary ml-auto">{busy ? <Spinner /> : <>Siguiente <ChevronRight size={16} /></>}</button>
          ) : (
            <button onClick={submit} disabled={busy} className="btn-primary ml-auto">{busy ? <Spinner /> : <>Enviar pedido <Send size={16} /></>}</button>
          )}
        </div>
      </div>
    </div>
  );
}

function PieceView({
  piece,
  name,
  number,
  imageUrl,
  placeholder,
}: {
  piece: PersoElement;
  name?: string;
  number?: string;
  imageUrl?: string;
  placeholder?: boolean;
}) {
  const scale = piece.zone.scale;
  const color = piece.color ?? "#ffffff";
  const fam = FONT_FAMILY[piece.font ?? "sans"];

  if (piece.kind === "nombre") {
    const t = name && name.trim() ? name : placeholder ? "NOMBRE" : "";
    if (!t) return null;
    return (
      <div style={{ color, fontFamily: fam, fontSize: `${NAME_CQW * scale}cqw`, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", lineHeight: 1.05, whiteSpace: "nowrap", textAlign: "center" }}>
        {t}
      </div>
    );
  }
  if (piece.kind === "numero") {
    const t = number && String(number).trim() ? String(number) : placeholder ? "00" : "";
    if (!t) return null;
    return (
      <div style={{ color, fontFamily: fam, fontSize: `${NUM_CQW * scale}cqw`, fontWeight: 900, lineHeight: 1, whiteSpace: "nowrap", textAlign: "center" }}>
        {t}
      </div>
    );
  }
  // imagen
  if (imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" style={{ width: `${IMG_CQW * scale}cqw`, display: "block" }} />;
  }
  if (placeholder) {
    return (
      <div
        style={{
          width: `${IMG_CQW * scale}cqw`,
          aspectRatio: "1",
          border: `0.4cqw dashed ${color}`,
          borderRadius: "1.2cqw",
          display: "grid",
          placeItems: "center",
          opacity: 0.8,
        }}
      >
        <ImageIcon style={{ width: `${IMG_CQW * scale * 0.4}cqw`, height: `${IMG_CQW * scale * 0.4}cqw`, color }} />
      </div>
    );
  }
  return null;
}

function Controls({
  title,
  accent,
  scale,
  rot,
  onScale,
  onRot,
  onDelete,
}: {
  title: string;
  accent?: boolean;
  scale: number;
  rot: number;
  onScale: (v: number) => void;
  onRot: (v: number) => void;
  onDelete?: () => void;
}) {
  return (
    <div className={`mt-4 space-y-3 rounded-xl border p-3 ${accent ? "border-accent/30 bg-accent/[0.05]" : "border-line/10 bg-white/[0.03]"}`}>
      <div className="flex items-center justify-between">
        <span className={`text-xs font-medium ${accent ? "text-accent" : "text-muted"}`}>{title}</span>
        {onDelete && (
          <button onClick={onDelete} className="text-bad"><Trash2 size={15} /></button>
        )}
      </div>
      <label className="flex items-center gap-2 text-xs text-muted">
        <Maximize2 size={14} />
        <input type="range" min={0.3} max={2.4} step={0.01} value={scale} onChange={(e) => onScale(Number(e.target.value))} className="flex-1 accent-[color:var(--accent)]" />
      </label>
      <label className="flex items-center gap-2 text-xs text-muted">
        <RotateCcw size={14} />
        <input type="range" min={-180} max={180} step={1} value={rot} onChange={(e) => onRot(Number(e.target.value))} className="flex-1 accent-[color:var(--accent)]" />
      </label>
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
