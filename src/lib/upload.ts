import type { SupabaseClient } from "@supabase/supabase-js";

/** Sube una imagen al bucket público y devuelve su URL pública. */
export async function uploadPublicImage(
  supabase: SupabaseClient,
  file: File,
  folder: string,
): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("No autenticado");
  const ext = file.name.split(".").pop() || "png";
  const path = `${user.id}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("vg-public").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from("vg-public").getPublicUrl(path);
  return data.publicUrl;
}

/** Sube un documento (factura, DTF) al bucket privado. Devuelve el path. */
export async function uploadPrivateFile(
  supabase: SupabaseClient,
  file: File,
  folder: string,
): Promise<{ path: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("No autenticado");
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${user.id}/${folder}/${crypto.randomUUID()}-${safe}`;
  const { error } = await supabase.storage.from("vg-files").upload(path, file);
  if (error) throw error;
  return { path };
}

/** Obtiene una URL firmada temporal para un archivo privado. */
export async function signedUrl(
  supabase: SupabaseClient,
  path: string,
  seconds = 3600,
): Promise<string | null> {
  const { data } = await supabase.storage
    .from("vg-files")
    .createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

/** Sube un archivo del portal del cliente bajo portal/{projectId}/... (bucket privado). */
export async function uploadPortalFile(
  supabase: SupabaseClient,
  file: File | Blob,
  projectId: string,
  folder: string,
  name?: string,
): Promise<{ path: string }> {
  const safe = (name || (file instanceof File ? file.name : "archivo")).replace(
    /[^a-zA-Z0-9._-]/g,
    "_",
  );
  const path = `portal/${projectId}/${folder}/${crypto.randomUUID()}-${safe}`;
  const { error } = await supabase.storage.from("vg-files").upload(path, file, {
    contentType: file instanceof File ? file.type : "image/png",
    upsert: false,
  });
  if (error) throw error;
  return { path };
}

/** Descarga un archivo privado como blob URL (sin problemas de CORS/caducidad). */
export async function downloadBlobUrl(
  supabase: SupabaseClient,
  path: string,
): Promise<string | null> {
  const { data } = await supabase.storage.from("vg-files").download(path);
  return data ? URL.createObjectURL(data) : null;
}
