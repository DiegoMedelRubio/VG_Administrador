"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { usernameToEmail, PROJECT_STATUS } from "@/lib/portal";
import { findGarment } from "@/lib/mockups";
import { Spinner, PageLoader } from "@/components/ui/misc";
import type { Project, ClientSubmission } from "@/lib/types";
import { Scissors, Lock, User, ArrowRight, LogOut, Shirt, Package, Pencil } from "lucide-react";

export default function ClientePortal() {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [submission, setSubmission] = useState<ClientSubmission | null>(null);
  const [msgs, setMsgs] = useState<{ id: string; sender: string; body: string }[]>([]);

  const load = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const role = (user?.user_metadata as { role?: string })?.role;
    if (!user || role !== "client") {
      setUsername(null);
      setLoading(false);
      return;
    }
    setUsername((user.user_metadata as { username?: string })?.username ?? "cliente");
    const { data } = await supabase
      .from("projects")
      .select("*, client_submissions(*), project_messages(*)")
      .eq("client_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const p = data as
      | (Project & {
          client_submissions: ClientSubmission[];
          project_messages: { id: string; sender: string; body: string; created_at: string }[];
        })
      | null;
    setProject(p);
    setSubmission(p?.client_submissions?.[0] ?? null);
    setMsgs(
      (p?.project_messages ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    );
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  async function logout() {
    await supabase.auth.signOut();
    setUsername(null);
    setProject(null);
    window.location.reload();
  }

  if (loading) return <PageLoader />;
  if (!username) return <LoginForm onDone={load} />;

  const st = project ? PROJECT_STATUS[project.status] : null;
  const units = submission?.sizes?.reduce((s, r) => s + (r.cantidad || 0), 0) ?? 0;

  return (
    <div className="mx-auto min-h-screen max-w-lg px-4 py-6">
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent2 text-white">
            <Scissors size={18} />
          </div>
          <div>
            <p className="brand text-base leading-tight text-gradient">Vilgoa</p>
            <p className="text-xs text-muted">Hola, {username} 👋</p>
          </div>
        </div>
        <button onClick={logout} className="btn-soft px-3 py-2 text-xs">
          <LogOut size={14} /> Salir
        </button>
      </header>

      {!project ? (
        <div className="card p-6 text-center text-muted">
          Aún no tienes ningún proyecto asignado. Pídele acceso a Vilgoa.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-muted">Tu proyecto</p>
                <h1 className="text-xl font-semibold">{project.name}</h1>
              </div>
              {st && <span className={`chip ${st.cls}`}>{st.client}</span>}
            </div>
          </div>

          {msgs.length > 0 && (
            <div className="card p-5">
              <h2 className="mb-3 text-sm font-semibold text-muted">Mensajes de Vilgoa</h2>
              <div className="flex flex-col gap-2">
                {msgs.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                      m.sender === "admin"
                        ? "self-start rounded-bl-md bg-white/[0.05]"
                        : "self-end rounded-br-md bg-accent text-white"
                    }`}
                  >
                    {m.body}
                  </div>
                ))}
              </div>
            </div>
          )}

          {project.status === "cambios_pedidos" && (
            <Link href="/cliente/pedido" className="btn-primary w-full justify-center py-3.5 text-base">
              <Pencil size={18} /> Vilgoa pidió cambios — editar mi pedido
            </Link>
          )}

          {submission && submission.status !== "borrador" ? (
            <div className="card p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Package size={16} className="text-muted" /> Tu pedido enviado
              </h2>
              <div className="space-y-2 text-sm">
                {submission.garment_type && (
                  <div className="flex items-center gap-2">
                    <Shirt size={15} className="text-faint" />
                    <span className="capitalize">{findGarment(submission.garment_type)?.short ?? submission.garment_type}</span>
                    {submission.garment_color && (
                      <span className="h-4 w-4 rounded-full border border-line/20" style={{ background: submission.garment_color }} />
                    )}
                  </div>
                )}
                {units > 0 && <p className="text-muted">{units} prendas en total</p>}
                {submission.notes && <p className="text-muted">“{submission.notes}”</p>}
              </div>
            </div>
          ) : (
            <Link href="/cliente/pedido" className="btn-primary w-full justify-center py-3.5 text-base">
              <Pencil size={18} /> {submission ? "Continuar mi pedido" : "Crear mi pedido"}
            </Link>
          )}

          <div className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-muted">Estado</h2>
            <ol className="space-y-3">
              {["Enviado", "En revisión", "Boceto aprobado", "En producción", "Listo para recoger"].map(
                (label, i) => {
                  const order = ["nuevo", "en_revision", "aprobado", "en_produccion", "listo"];
                  const idx = order.indexOf(project.status);
                  const done = idx >= i && idx !== -1;
                  const current = idx === i;
                  return (
                    <li key={label} className="flex items-center gap-3 text-sm">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                          done ? "bg-accent text-white" : "bg-white/5 text-faint"
                        } ${current ? "ring-2 ring-accent/40" : ""}`}
                      >
                        {i + 1}
                      </span>
                      <span className={done ? "text-ink" : "text-faint"}>{label}</span>
                    </li>
                  );
                },
              )}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}

function LoginForm({ onDone }: { onDone: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(username),
      password,
    });
    setLoading(false);
    if (error) {
      setErr("Usuario o código incorrectos.");
      return;
    }
    onDone();
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent2 shadow-glow">
            <Scissors className="text-white" size={28} />
          </div>
          <h1 className="text-3xl">
            <span className="brand text-gradient">Vilgoa</span>
          </h1>
          <p className="mt-1 text-sm text-muted">Tu proyecto de ropa personalizada</p>
        </div>
        <form onSubmit={submit} className="card space-y-3 p-6">
          <div>
            <label className="label">Usuario</label>
            <div className="relative">
              <User size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input className="input pl-9" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="el que te dio Vilgoa" />
            </div>
          </div>
          <div>
            <label className="label">Código de acceso</label>
            <div className="relative">
              <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input type="password" className="input pl-9" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </div>
          </div>
          {err && <p className="rounded-lg bg-bad/10 px-3 py-2 text-xs text-bad">{err}</p>}
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? <Spinner /> : <>Entrar <ArrowRight size={16} /></>}
          </button>
        </form>
        <p className="mt-6 text-center text-xs text-faint">Acceso solo para clientes de Vilgoa</p>
      </div>
    </div>
  );
}
