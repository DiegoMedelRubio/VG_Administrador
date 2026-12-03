import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { usernameToEmail, isValidUsername } from "@/lib/portal";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  // 1) Verificar que quien llama es el administrador (no un cliente)
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const role = (user.user_metadata as { role?: string })?.role;
  if (role === "client") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  let body: { username?: string; password?: string; projectName?: string; clientId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Petición inválida" }, { status: 400 });
  }

  const username = (body.username || "").trim().toLowerCase();
  const password = body.password || "";
  const projectName = (body.projectName || "").trim();

  if (!isValidUsername(username)) {
    return NextResponse.json(
      { error: "Usuario inválido (3-32 caracteres: letras, números, . _ -)." },
      { status: 400 },
    );
  }
  if (password.length < 6) {
    return NextResponse.json({ error: "El código debe tener al menos 6 caracteres." }, { status: 400 });
  }
  if (!projectName) {
    return NextResponse.json({ error: "Falta el nombre del proyecto." }, { status: 400 });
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

  // 2) Crear la cuenta de acceso del cliente
  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email: usernameToEmail(username),
    password,
    email_confirm: true,
    user_metadata: { role: "client", username },
  });
  if (cErr || !created?.user) {
    const msg = cErr?.message || "No se pudo crear el acceso";
    return NextResponse.json(
      { error: msg.includes("already") ? "Ese nombre de usuario ya existe." : msg },
      { status: 400 },
    );
  }

  // 3) Crear el proyecto asociado
  const { data: proj, error: pErr } = await admin
    .from("projects")
    .insert({
      admin_user_id: user.id,
      client_user_id: created.user.id,
      client_id: body.clientId || null,
      username,
      name: projectName,
      status: "borrador",
    })
    .select("id")
    .single();

  if (pErr) {
    // revertir el usuario creado si falla el proyecto
    await admin.auth.admin.deleteUser(created.user.id);
    return NextResponse.json({ error: pErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, projectId: proj.id, username });
}
