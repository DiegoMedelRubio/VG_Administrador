// Configuración de Supabase (URL + anon key).
//
// La URL y la ANON KEY son PÚBLICAS por diseño (la seguridad real la da el RLS),
// por eso se incluyen como valor por defecto: así la app funciona aunque la
// variable de entorno falte o se haya pegado con algún carácter invisible.
//
// `clean()` elimina cualquier carácter fuera del ASCII imprimible, que es lo que
// rompe las cabeceras de fetch con el error "non ISO-8859-1 code point".

const DEFAULT_URL = "https://uqqjmdgmdcrdfhoehydp.supabase.co";
const DEFAULT_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVxcWptZGdtZGNyZGZob2VoeWRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMjQ1NTAsImV4cCI6MjExMTcwMDU1MH0.h_B-Lc1pjE2hAZHcC0t5YkHaa4kN_k2tgViVtaYUOGU";

function clean(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? "").trim();
  // Quita todo lo que no sea ASCII imprimible (0x21–0x7E): espacios raros,
  // comillas "inteligentes", caracteres de ancho cero, saltos de línea, etc.
  // eslint-disable-next-line no-control-regex
  const ascii = trimmed.replace(/[^\x21-\x7E]/g, "");
  return ascii || fallback;
}

export const SUPABASE_URL = clean(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  DEFAULT_URL,
);
export const SUPABASE_ANON_KEY = clean(
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  DEFAULT_ANON_KEY,
);
