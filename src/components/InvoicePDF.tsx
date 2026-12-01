"use client";

import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  pdf,
  Image,
} from "@react-pdf/renderer";
import type { Invoice, InvoiceItem, Settings, Client } from "@/lib/types";

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#1a1a22",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 28,
  },
  brand: { fontSize: 22, fontFamily: "Helvetica-Bold", color: "#6b5cf6" },
  biz: { fontSize: 9, color: "#555", lineHeight: 1.5 },
  docTitle: { fontSize: 20, fontFamily: "Helvetica-Bold", textAlign: "right" },
  docMeta: { fontSize: 9, color: "#555", textAlign: "right", marginTop: 4, lineHeight: 1.5 },
  twoCols: { flexDirection: "row", justifyContent: "space-between", marginBottom: 26 },
  box: { width: "48%" },
  boxLabel: {
    fontSize: 8,
    color: "#888",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 4,
  },
  strong: { fontFamily: "Helvetica-Bold" },
  table: { marginTop: 4 },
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
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  cDesc: { width: "52%" },
  cQty: { width: "12%", textAlign: "right" },
  cPrice: { width: "18%", textAlign: "right" },
  cAmount: { width: "18%", textAlign: "right" },
  totals: { marginTop: 16, alignSelf: "flex-end", width: "45%" },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  totalLabel: { color: "#555" },
  grandTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 2,
    borderTopColor: "#6b5cf6",
  },
  grandLabel: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  grandValue: { fontSize: 13, fontFamily: "Helvetica-Bold", color: "#6b5cf6" },
  notes: { marginTop: 30, fontSize: 9, color: "#666", lineHeight: 1.5 },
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
  logo: { width: 48, height: 48, marginBottom: 6, objectFit: "contain" },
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
  return new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(d),
  );
}

export interface InvoicePdfData {
  invoice: Invoice;
  items: InvoiceItem[];
  settings: Settings | null;
  client: Client | null;
}

export function InvoiceDocument({ invoice, items, settings, client }: InvoicePdfData) {
  const title = invoice.type === "presupuesto" ? "PRESUPUESTO" : "FACTURA";
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View style={{ maxWidth: "55%" }}>
            {settings?.logo_url ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={settings.logo_url} style={styles.logo} />
            ) : null}
            <Text style={styles.brand}>{settings?.business_name || "Vilgoa"}</Text>
            <Text style={styles.biz}>
              {settings?.nif ? `NIF: ${settings.nif}\n` : ""}
              {settings?.address ? `${settings.address}\n` : ""}
              {[settings?.postal_code, settings?.city].filter(Boolean).join(" ")}
              {settings?.phone ? `\nTel: ${settings.phone}` : ""}
              {settings?.email ? `\n${settings.email}` : ""}
            </Text>
          </View>
          <View>
            <Text style={styles.docTitle}>{title}</Text>
            <Text style={styles.docMeta}>
              Nº {invoice.number || "—"}
              {"\n"}Fecha: {dt(invoice.issue_date)}
              {invoice.due_date ? `\nVence: ${dt(invoice.due_date)}` : ""}
            </Text>
          </View>
        </View>

        <View style={styles.twoCols}>
          <View style={styles.box}>
            <Text style={styles.boxLabel}>Facturar a</Text>
            <Text style={styles.strong}>{client?.name || "Cliente"}</Text>
            <Text style={styles.biz}>
              {client?.nif ? `NIF: ${client.nif}\n` : ""}
              {client?.address ? `${client.address}\n` : ""}
              {[client?.postal_code, client?.city].filter(Boolean).join(" ")}
              {client?.email ? `\n${client.email}` : ""}
            </Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.th}>
            <Text style={[styles.thText, styles.cDesc]}>Concepto</Text>
            <Text style={[styles.thText, styles.cQty]}>Uds</Text>
            <Text style={[styles.thText, styles.cPrice]}>Precio</Text>
            <Text style={[styles.thText, styles.cAmount]}>Importe</Text>
          </View>
          {items.map((it) => (
            <View style={styles.tr} key={it.id}>
              <Text style={styles.cDesc}>{it.description}</Text>
              <Text style={styles.cQty}>{it.quantity}</Text>
              <Text style={styles.cPrice}>{money(it.unit_price)}</Text>
              <Text style={styles.cAmount}>{money(it.amount)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.totals}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text>{money(invoice.subtotal)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>IVA ({invoice.iva_rate}%)</Text>
            <Text>{money(invoice.iva_amount)}</Text>
          </View>
          <View style={styles.grandTotal}>
            <Text style={styles.grandLabel}>TOTAL</Text>
            <Text style={styles.grandValue}>{money(invoice.total)}</Text>
          </View>
        </View>

        {invoice.notes ? <Text style={styles.notes}>{invoice.notes}</Text> : null}

        <Text style={styles.footer}>
          {settings?.business_name || "Vilgoa"} · Gracias por tu confianza
        </Text>
      </Page>
    </Document>
  );
}

export async function downloadInvoicePdf(data: InvoicePdfData) {
  const blob = await pdf(<InvoiceDocument {...data} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const label = data.invoice.type === "presupuesto" ? "presupuesto" : "factura";
  a.download = `${label}-${data.invoice.number || "vilgoa"}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
