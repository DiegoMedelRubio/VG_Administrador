// Configuración de Supabase (URL + anon key).
//
// La URL y la ANON KEY son PÚBLICAS por diseño (la seguridad real la da el RLS
// de Postgres, no estas claves). Por eso van fijas aquí: así la app funciona
// siempre, sin depender de que las variables de entorno se peguen sin ningún
// carácter invisible (que rompen las cabeceras o invalidan el JWT).
//
// Si algún día cambias de proyecto de Supabase, edita estos dos valores.

export const SUPABASE_URL = "https://uqqjmdgmdcrdfhoehydp.supabase.co";

export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVxcWptZGdtZGNyZGZob2VoeWRwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMjQ1NTAsImV4cCI6MjExMTcwMDU1MH0.h_B-Lc1pjE2hAZHcC0t5YkHaa4kN_k2tgViVtaYUOGU";
