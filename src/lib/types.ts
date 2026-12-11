// Tipos de dominio de Vilgoa (coinciden con el esquema de Supabase)

export type OrderStatus =
  | "presupuesto"
  | "en_proceso"
  | "terminado"
  | "entregado"
  | "cancelado";

export type ExpenseCategory =
  | "prendas"
  | "dtf"
  | "envio"
  | "material"
  | "software"
  | "otros";

export type Priority = "baja" | "media" | "alta";
export type InvoiceType = "factura" | "presupuesto";
export type InvoiceStatus = "borrador" | "emitida" | "pagada";
export type FileKind = "diseno" | "dtf" | "factura_proveedor" | "otro";

export interface Settings {
  user_id: string;
  business_name: string | null;
  nif: string | null;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  phone: string | null;
  email: string | null;
  logo_url: string | null;
  default_iva: number;
  dtf_roll_width_cm: number;
  dtf_price_per_meter: number | null;
  invoice_prefix: string;
  next_invoice_number: number;
  currency: string;
}

export interface Client {
  id: string;
  user_id: string;
  name: string;
  nif: string | null;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  created_at: string;
}

export interface Supplier {
  id: string;
  user_id: string;
  name: string;
  website: string | null;
  contact: string | null;
  notes: string | null;
  created_at: string;
}

export interface GarmentModel {
  id: string;
  user_id: string;
  name: string;
  type: string | null;
  description: string | null;
  image_url: string | null;
  last_supplier_id: string | null;
  last_supplier_name: string | null;
  last_price: number | null;
  last_ordered_at: string | null;
  default_cost: number | null;
  default_price: number | null;
  notes: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  user_id: string;
  client_id: string | null;
  reference: string | null;
  title: string;
  status: OrderStatus;
  order_date: string | null;
  due_date: string | null;
  delivery_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // joins opcionales
  client?: Client | null;
}

export interface OrderItem {
  id: string;
  user_id: string;
  order_id: string;
  garment_model_id: string | null;
  description: string;
  size: string | null;
  quantity: number;
  unit_cost: number;
  unit_price: number;
  position: number;
  created_at: string;
}

export interface Expense {
  id: string;
  user_id: string;
  order_id: string | null;
  category: ExpenseCategory;
  description: string | null;
  amount: number;
  expense_date: string | null;
  supplier_name: string | null;
  file_url: string | null;
  dtf_meters: number | null;
  created_at: string;
  order?: Order | null;
}

export interface Invoice {
  id: string;
  user_id: string;
  order_id: string | null;
  client_id: string | null;
  number: string | null;
  type: InvoiceType;
  issue_date: string | null;
  due_date: string | null;
  subtotal: number;
  iva_rate: number;
  iva_amount: number;
  total: number;
  notes: string | null;
  pdf_url: string | null;
  status: InvoiceStatus;
  created_at: string;
  updated_at: string;
  client?: Client | null;
  items?: InvoiceItem[];
}

// Tipo de línea de la hoja de cobro:
// - "linea": línea genérica (flujo IA / manual existente)
// - "persona": una persona con su prenda (plantilla determinista)
// - "extra": concepto extra (envío, descuento…) de la plantilla
export type InvoiceItemKind = "linea" | "persona" | "extra";

export interface InvoiceItem {
  id: string;
  user_id: string;
  invoice_id: string;
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
  position: number;
  kind: InvoiceItemKind;
  created_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  order_id: string | null;
  title: string;
  description: string | null;
  done: boolean;
  priority: Priority;
  due_date: string | null;
  position: number;
  created_at: string;
  completed_at: string | null;
}

export interface TimeEntry {
  id: string;
  user_id: string;
  order_id: string | null;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  note: string | null;
  created_at: string;
  order?: Order | null;
}

export interface OrderFile {
  id: string;
  user_id: string;
  order_id: string | null;
  kind: FileKind;
  file_url: string | null;
  file_name: string | null;
  meters: number | null;
  area_cm2: number | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}

// --- Portal del cliente ---
export type ProjectStatus =
  | "borrador"
  | "nuevo"
  | "en_revision"
  | "necesita_medidas"
  | "cambios_pedidos"
  | "aprobado"
  | "en_produccion"
  | "listo";

export interface Project {
  id: string;
  admin_user_id: string;
  client_user_id: string | null;
  client_id: string | null;
  username: string;
  name: string;
  status: ProjectStatus;
  needs_measurements: boolean;
  admin_note: string | null;
  order_id: string | null;
  created_at: string;
  updated_at: string;
  submission?: ClientSubmission | null;
}

export interface SizeRow {
  talla: string;
  cantidad: number;
}
export interface NameRow {
  nombre: string;
  numero?: string;
  talla?: string;
  imagen?: string; // compat: ruta de la imagen propia (modelo antiguo de una sola imagen)
  images?: Record<string, string>; // idPieza -> ruta de la imagen por persona (bucket privado)
}

// Pieza personalizada independiente (nombre, número o imagen) colocada en el boceto.
export interface PersoElement {
  id: string;
  kind: "nombre" | "numero" | "imagen";
  side: "front" | "back";
  zone: { x: number; y: number; scale: number; rot: number };
  // texto (nombre / numero):
  color?: string;
  font?: "sans" | "serif" | "mono";
  // imagen:
  imageMode?: "comun" | "porPersona";
  commonImage?: string | null; // ruta de la imagen común (solo imageMode === "comun")
}

export interface ClientSubmission {
  id: string;
  project_id: string;
  garment_type: string | null;
  garment_photo_url: string | null;
  garment_color: string | null;
  sizes: SizeRow[];
  names: NameRow[];
  has_sizes: boolean;
  notes: string | null;
  status: "borrador" | "enviado" | "en_revision" | "cambios_pedidos" | "aprobado";
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

// --- Resultado del análisis IA de DTF ---
export interface DtfPriceOption {
  label: string;
  unit_price: number;
  total_revenue: number;
  profit: number;
  margin_pct: number;
}

export interface DtfAnalysisResult {
  identified_designs: {
    name: string;
    belongs_to_order: boolean;
    estimated_area_fraction: number;
    notes?: string;
  }[];
  order_dtf_meters: number;
  order_dtf_cost: number;
  garments_cost: number;
  total_cost: number;
  price_options: DtfPriceOption[];
  reasoning: string;
  suggested_invoice_lines: {
    description: string;
    quantity: number;
    unit_price: number;
  }[];
}
