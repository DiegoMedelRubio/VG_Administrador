import manifest from "./mockups-manifest.json";

export interface GarmentColor {
  color: string; // id kebab (wordans)
  label: string;
  front: string; // ruta pública
  back: string | null;
}
export interface Garment {
  id: string;
  name: string;
  short: string;
  colors: GarmentColor[];
}

const SHORT: Record<string, string> = {
  "camiseta-gildan-gn200": "Camiseta",
  "sudadera-gildan-gnsf50": "Sudadera",
  "peto-valento-ptvapre": "Peto",
  "tirantes-jhk-jk421": "Tirantes",
};
const ORDER = [
  "camiseta-gildan-gn200",
  "sudadera-gildan-gnsf50",
  "peto-valento-ptvapre",
  "tirantes-jhk-jk421",
];

function labelize(c: string): string {
  return c.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

type ManifestColor = { color: string; delante: string; detras: string | null };
type ManifestGarment = { nombre: string; colores: ManifestColor[] };

export const GARMENTS: Garment[] = Object.entries(
  manifest as unknown as Record<string, ManifestGarment>,
)
  .map(([id, g]) => ({
    id,
    name: g.nombre,
    short: SHORT[id] ?? id,
    colors: g.colores.map((c) => ({
      color: c.color,
      label: labelize(c.color),
      front: `/mockups/${c.delante}`,
      back: c.detras ? `/mockups/${c.detras}` : null,
    })),
  }))
  .sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

export function findGarment(id: string | null | undefined): Garment | undefined {
  return GARMENTS.find((g) => g.id === id);
}
export function findColor(garmentId: string, color: string): GarmentColor | undefined {
  return findGarment(garmentId)?.colors.find((c) => c.color === color);
}
