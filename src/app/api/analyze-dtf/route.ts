import { NextResponse, type NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";

export const runtime = "nodejs";
export const maxDuration = 120;

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

interface ImgIn {
  kind: "dtf" | "diseno" | "factura_dtf" | "factura_prendas";
  dataUrl: string;
  name?: string;
}

interface Body {
  orderTitle?: string;
  items?: { description: string; size?: string | null; quantity: number }[];
  rollWidthCm?: number;
  dtfTotalMeters?: number | null;
  dtfTotalCost?: number | null;
  garmentsCostKnown?: number | null;
  targetMargin?: number | null;
  extraNotes?: string;
  images: ImgIn[];
}

const KIND_LABEL: Record<string, string> = {
  dtf: "LÁMINA DTF COMPLETA (gang sheet del pedido al proveedor)",
  diseno: "DISEÑO de este pedido (debe localizarse dentro de la lámina DTF)",
  factura_dtf: "FACTURA del proveedor de DTF",
  factura_prendas: "FACTURA del proveedor de PRENDAS",
};

function parseDataUrl(dataUrl: string): { media_type: string; data: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/s);
  if (!m) return null;
  return { media_type: m[1], data: m[2] };
}

function extractJson(text: string): unknown {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fence ? fence[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Sin JSON en la respuesta");
  return JSON.parse(raw.slice(start, end + 1));
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Falta la clave de API de Anthropic. Añade ANTHROPIC_API_KEY en Vercel (o en .env.local) y vuelve a intentarlo.",
      },
      { status: 400 },
    );
  }

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Petición inválida" }, { status: 400 });
  }

  const images = (body.images || []).filter((i) => i?.dataUrl);
  if (images.length === 0) {
    return NextResponse.json(
      { error: "Sube al menos la lámina DTF y los diseños del pedido." },
      { status: 400 },
    );
  }

  const client = new Anthropic({ apiKey });

  const rollWidth = body.rollWidthCm ?? 60;
  const itemsTxt =
    (body.items || [])
      .map(
        (it) =>
          `- ${it.quantity}× ${it.description}${it.size ? ` (talla ${it.size})` : ""}`,
      )
      .join("\n") || "(no especificadas)";

  const system = `Eres el asistente de facturación de "Vilgoa", una tienda de ropa personalizada con impresión DTF (Direct To Film).

Tu tarea: a partir de las imágenes y los datos, calcular con el mayor rigor posible:
1) Qué parte de la LÁMINA DTF corresponde a ESTE pedido, identificando los diseños del pedido dentro de la lámina y midiendo el ESPACIO que ocupan.
2) Los METROS de DTF que le corresponden al pedido.
3) El COSTE total del pedido (prendas + DTF + extras).
4) Varias opciones de PRECIO de venta óptimas y el BENEFICIO con cada una.

CÓMO MEDIR EL DTF:
- El DTF se vende por metros lineales de un rollo de ancho fijo (${rollWidth} cm en este caso).
- La lámina DTF (gang sheet) tiene ese ancho y una longitud en metros.
- Identifica qué dibujos de la lámina coinciden con los DISEÑOS de este pedido.
- Estima la FRACCIÓN del área útil total de la lámina que ocupan los diseños de este pedido (incluye el espaciado proporcional entre diseños).
- Si te dan metros/coste totales de la factura de DTF, reparte: metros_pedido = fracción × metros_totales; coste_dtf_pedido = fracción × coste_total_dtf.
- Si NO te dan totales, estima la longitud en metros que ocuparían los diseños del pedido colocados a lo ancho de ${rollWidth} cm.

COSTE DE PRENDAS:
- Si hay factura de prendas, usa esos precios y la lista de tallas/cantidades del pedido para calcular el coste de prendas del pedido.
- Si te dan un coste de prendas conocido, úsalo.

PRECIOS SUGERIDOS:
- Propón 3 opciones (p. ej. margen ajustado, equilibrado y premium). Si hay un margen objetivo, inclúyelo como una de las opciones.
- Para cada una calcula ingreso total, beneficio (ingreso − coste total) y % de margen sobre el ingreso.

Responde ÚNICAMENTE con un objeto JSON válido (sin texto fuera del JSON) con esta forma exacta:
{
  "identified_designs": [{ "name": string, "belongs_to_order": boolean, "estimated_area_fraction": number, "notes": string }],
  "order_dtf_meters": number,
  "order_dtf_cost": number,
  "garments_cost": number,
  "total_cost": number,
  "price_options": [{ "label": string, "unit_price": number, "total_revenue": number, "profit": number, "margin_pct": number }],
  "reasoning": string,
  "suggested_invoice_lines": [{ "description": string, "quantity": number, "unit_price": number }]
}
Todos los importes en euros. Sé prudente y realista. En "reasoning" explica brevemente (2-4 frases) cómo has calculado los metros de DTF.`;

  const content: Anthropic.MessageParam["content"] = [];
  (content as unknown[]).push({
    type: "text",
    text: `PEDIDO: ${body.orderTitle || "(sin título)"}

PRENDAS DEL PEDIDO (lista de tallas):
${itemsTxt}

DATOS:
- Ancho del rollo DTF: ${rollWidth} cm
- Metros totales de la factura de DTF: ${body.dtfTotalMeters ?? "no indicado (dedúcelo de la factura si está)"}
- Coste total de la factura de DTF (€): ${body.dtfTotalCost ?? "no indicado (dedúcelo de la factura si está)"}
- Coste de prendas conocido (€): ${body.garmentsCostKnown ?? "no indicado (calcúlalo de la factura de prendas)"}
- Margen objetivo (%): ${body.targetMargin ?? "no indicado"}
- Notas extra: ${body.extraNotes || "ninguna"}

A continuación, las imágenes etiquetadas.`,
  });

  for (const img of images) {
    const parsed = parseDataUrl(img.dataUrl);
    if (!parsed) continue;
    (content as unknown[]).push({
      type: "text",
      text: `▼ ${KIND_LABEL[img.kind] || img.kind}${img.name ? ` — ${img.name}` : ""}`,
    });
    (content as unknown[]).push({
      type: "image",
      source: {
        type: "base64",
        media_type: parsed.media_type,
        data: parsed.data,
      },
    });
  }

  try {
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 4000,
      system,
      messages: [{ role: "user", content }],
    });
    const text = msg.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    const result = extractJson(text);
    return NextResponse.json({ result });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Error analizando con IA";
    return NextResponse.json(
      {
        error: message.includes("authentication")
          ? "La clave de API de Anthropic no es válida."
          : `No se pudo analizar: ${message}`,
      },
      { status: 500 },
    );
  }
}
