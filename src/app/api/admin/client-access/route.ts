import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if ((user.user_metadata as { role?: string })?.role === "client") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  let body: { projectId?: string; action?: "reset" | "disable" | "enable" | "delete" };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Petición inválida" }, { status: 400 });
  }
  if (!body.projectId || !body.action) {
    return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Configuración incompleta" },
      { status: 500 },
    );
  }

  // El proyecto debe ser del administrador que llama (RLS en la lectura)
  const { data: proj } = await supabase
    .from("projects")
    .select("id, client_user_id, username")
    .eq("id", body.projectId)
    .maybeSingle();
  if (!proj?.client_user_id) {
    return NextResponse.json({ error: "Proyecto o cliente no encontrado" }, { status: 404 });
  }

  if (body.action === "reset") {
    const code = Math.random().toString(36).slice(2, 8) + Math.floor(10 + Math.random() * 89);
    const { error } = await admin.auth.admin.updateUserById(proj.client_user_id, { password: code });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, username: proj.username, code });
  }

  if (body.action === "disable" || body.action === "enable") {
    const ban_duration = body.action === "disable" ? "876000h" : "none";
    const { error } = await admin.auth.admin.updateUserById(proj.client_user_id, {
      ban_duration,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, disabled: body.action === "disable" });
  }

  if (body.action === "delete") {
    // 1) Borrar los archivos del portal (bucket privado) bajo portal/{projectId}/...
    const base = `portal/${proj.id}`;
    const toRemove: string[] = [];
    const { data: folders } = await admin.storage.from("vg-files").list(base);
    for (const f of folders ?? []) {
      // Las subcarpetas (designs, garment, personas, mockups) no tienen id
      if (f.id === null) {
        const { data: files } = await admin.storage.from("vg-files").list(`${base}/${f.name}`);
        for (const file of files ?? []) toRemove.push(`${base}/${f.name}/${file.name}`);
      } else {
        toRemove.push(`${base}/${f.name}`);
      }
    }
    if (toRemove.length) await admin.storage.from("vg-files").remove(toRemove);

    // 2) Borrar la cuenta de acceso del cliente
    await admin.auth.admin.deleteUser(proj.client_user_id);

    // 3) Borrar el proyecto (submissions, mockups, diseños y mensajes caen en cascada)
    const { error } = await admin.from("projects").delete().eq("id", proj.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, deleted: true });
  }

  return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
}
