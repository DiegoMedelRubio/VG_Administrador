"use client";

// Plantilla DETERMINISTA de la hoja de cobros — sin ninguna llamada a IA.
// Diseño A4 limpio, pensado para enviar por WhatsApp. Una fila por persona
// (nombre · prenda · importe · casilla "Pagado" vacía) y una sección de
// Extras opcional. Sin ninguna mención al IVA.

import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  pdf,
  Image,
  Font,
} from "@react-pdf/renderer";

// Misma tipografía del logotipo que el PDF con IA.
Font.register({
  family: "Playfair Display",
  src: "/fonts/playfair-display-v40-latin-700.ttf",
});

const ACCENT = "#6b5cf6";

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica", color: "#1a1a22" },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 24,
  },
  logo: { width: 48, height: 48, marginBottom: 6, objectFit: "contain" },
  brand: { fontSize: 26, fontFamily: "Playfair Display", color: ACCENT },
  contact: { fontSize: 9, color: "#666", lineHeight: 1.5, marginTop: 2 },
  docTitle: { fontSize: 18, fontFamily: "Helvetica-Bold", textAlign: "right" },
  docMeta: { fontSize: 9, color: "#555", textAlign: "right", marginTop: 4, lineHeight: 1.5 },
  orderLine: { fontSize: 11, marginBottom: 14 },
  orderLabel: { color: "#888" },

  th: {
    flexDirection: "row",
    backgroundColor: "#f4f3fb",
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  thText: { fontSize: 8, fontFamily: "Helvetica-Bold", color: "#555", textTransform: "uppercase" },
  tr: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  cName: { width: "34%" },
  cGarment: { width: "40%", color: "#444" },
  cAmount: { width: "16%", textAlign: "right" },
  cPaid: { width: "10%", flexDirection: "row", justifyContent: "center" },
  nameText: { fontFamily: "Helvetica-Bold" },
  checkbox: { width: 12, height: 12, borderWidth: 1, borderColor: "#999", borderRadius: 2 },

  sectionTitle: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: "#555",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginTop: 18,
    marginBottom: 2,
  },
  exRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f1f4",
  },
  exConcept: { width: "84%" },
  exAmount: { width: "16%", textAlign: "right" },

  totals: { marginTop: 18, alignSelf: "flex-end", width: "45%" },
  subRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  subLabel: { color: "#777", fontSize: 9 },
  subValue: { fontSize: 9, color: "#555" },
  grandTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 2,
    borderTopColor: ACCENT,
  },
  grandLabel: { fontSize: 14, fontFamily: "Helvetica-Bold" },
  grandValue: { fontSize: 14, fontFamily: "Helvetica-Bold", color: ACCENT },

  footer: {
    position: "absolute",
    bottom: 30,
    left: 40,
    right: 40,
    textAlign: "center",
    fontSize: 8,
    color: "#aaa",
    borderTopWidth: 1,
    borderTopColor: "#eee",
    paddingTop: 8,
  },
});

function money(n: number) {
  return (
    new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
      n || 0,
    ) + " €"
  );
}
function dt(d: string | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(d));
}

export interface TemplatePerson {
  name: string;
  garment: string;
  price: number;
}
export interface TemplateExtra {
  concept: string;
  qty: number;
  amount: number;
}
export interface InvoiceTemplateData {
  number: string | null;
  orderTitle: string | null;
  deliveryDate: string | null;
  businessName: string;
  logoUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  people: TemplatePerson[];
  extras: TemplateExtra[];
}

export function templateTotals(data: {
  people: { price: number }[];
  extras: { amount: number }[];
}) {
  const peopleTotal = data.people.reduce((s, p) => s + (Number(p.price) || 0), 0);
  const extrasTotal = data.extras.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    peopleTotal: round(peopleTotal),
    extrasTotal: round(extrasTotal),
    total: round(peopleTotal + extrasTotal),
  };
}

export function InvoiceTemplateDocument(data: InvoiceTemplateData) {
  const { peopleTotal, extrasTotal, total } = templateTotals(data);
  const hasExtras = data.extras.length > 0;
  const contact = [data.phone, data.email].filter(Boolean).join(" · ");

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View style={{ maxWidth: "58%" }}>
            {data.logoUrl ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={data.logoUrl} style={styles.logo} />
            ) : null}
            <Text style={styles.brand}>{data.businessName || "Vilgoa"}</Text>
            {contact ? <Text style={styles.contact}>{contact}</Text> : null}
          </View>
          <View>
            <Text style={styles.docTitle}>HOJA DE COBROS</Text>
            <Text style={styles.docMeta}>
              Nº {data.number || "—"}
              {"\n"}Entrega: {dt(data.deliveryDate)}
            </Text>
          </View>
        </View>

        {data.orderTitle ? (
          <Text style={styles.orderLine}>
            <Text style={styles.orderLabel}>Pedido: </Text>
            {data.orderTitle}
          </Text>
        ) : null}

        {/* Tabla por persona */}
        <View>
          <View style={styles.th}>
            <Text style={[styles.thText, styles.cName]}>Nombre</Text>
            <Text style={[styles.thText, styles.cGarment]}>Prenda</Text>
            <Text style={[styles.thText, styles.cAmount]}>Importe</Text>
            <Text style={[styles.thText, styles.cPaid]}>Pagado</Text>
          </View>
          {data.people.map((p, i) => (
            <View style={styles.tr} key={i} wrap={false}>
              <Text style={[styles.cName, styles.nameText]}>{p.name || "—"}</Text>
              <Text style={styles.cGarment}>{p.garment || "—"}</Text>
              <Text style={styles.cAmount}>{money(p.price)}</Text>
              <View style={styles.cPaid}>
                <View style={styles.checkbox} />
              </View>
            </View>
          ))}
        </View>

        {/* Extras */}
        {hasExtras ? (
          <View>
            <Text style={styles.sectionTitle}>Extras</Text>
            {data.extras.map((e, i) => (
              <View style={styles.exRow} key={i} wrap={false}>
                <Text style={styles.exConcept}>
                  {e.concept || "—"}
                  {e.qty && e.qty !== 1 ? `  ×${e.qty}` : ""}
                </Text>
                <Text style={styles.exAmount}>{money(e.amount)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Totales */}
        <View style={styles.totals}>
          <View style={styles.subRow}>
            <Text style={styles.subLabel}>Personas ({data.people.length})</Text>
            <Text style={styles.subValue}>{money(peopleTotal)}</Text>
          </View>
          {hasExtras ? (
            <View style={styles.subRow}>
              <Text style={styles.subLabel}>Extras</Text>
              <Text style={styles.subValue}>{money(extrasTotal)}</Text>
            </View>
          ) : null}
          <View style={styles.grandTotal}>
            <Text style={styles.grandLabel}>TOTAL</Text>
            <Text style={styles.grandValue}>{money(total)}</Text>
          </View>
        </View>

        <Text style={styles.footer}>
          {data.businessName || "Vilgoa"} · Gracias por tu confianza
        </Text>
      </Page>
    </Document>
  );
}

export async function downloadInvoiceTemplatePdf(data: InvoiceTemplateData) {
  const blob = await pdf(<InvoiceTemplateDocument {...data} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hoja-de-cobros-${data.number || "vilgoa"}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
