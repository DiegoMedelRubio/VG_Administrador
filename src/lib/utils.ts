import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const ORDER_STATUS_META: Record<
  string,
  { label: string; cls: string }
> = {
  presupuesto: { label: "Presupuesto", cls: "bg-faint/15 text-muted" },
  en_proceso: { label: "En proceso", cls: "bg-accent/15 text-accent" },
  terminado: { label: "Terminado", cls: "bg-good/15 text-good" },
  entregado: { label: "Entregado", cls: "bg-good/20 text-good" },
  cancelado: { label: "Cancelado", cls: "bg-bad/15 text-bad" },
};

export const EXPENSE_CAT_META: Record<string, { label: string; cls: string }> = {
  prendas: { label: "Prendas", cls: "bg-accent/15 text-accent" },
  dtf: { label: "DTF", cls: "bg-accent2/15 text-accent2" },
  envio: { label: "Envío", cls: "bg-warn/15 text-warn" },
  material: { label: "Material", cls: "bg-good/15 text-good" },
  software: { label: "Software", cls: "bg-faint/15 text-muted" },
  otros: { label: "Otros", cls: "bg-faint/15 text-muted" },
};

export const PRIORITY_META: Record<string, { label: string; cls: string }> = {
  baja: { label: "Baja", cls: "bg-faint/15 text-muted" },
  media: { label: "Media", cls: "bg-warn/15 text-warn" },
  alta: { label: "Alta", cls: "bg-bad/15 text-bad" },
};

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}

/** Lee un File como data URL base64 */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Descarga un blob/texto como archivo */
export function downloadFile(filename: string, content: string, type = "application/json") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
