import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";

/**
 * Cliente de Supabase con la clave de servicio (service_role).
 * SOLO para rutas de servidor (API routes). Omite RLS, así que
 * cada ruta DEBE verificar antes que quien llama es el administrador.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "Falta SUPABASE_SERVICE_ROLE_KEY. Añádela en Vercel (Settings → Environment Variables).",
    );
  }
  return createClient(SUPABASE_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
