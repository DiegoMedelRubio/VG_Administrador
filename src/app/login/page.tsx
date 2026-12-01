"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/misc";
import { Scissors, Mail, Lock, ArrowRight } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr(null);
    setMsg(null);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${location.origin}/auth/callback` },
        });
        if (error) throw error;
        if (data.session) {
          router.push("/panel");
          router.refresh();
        } else {
          setMsg(
            "Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.",
          );
          setMode("login");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        router.push("/panel");
        router.refresh();
      }
    } catch (e: unknown) {
      const m = e instanceof Error ? e.message : "Algo salió mal";
      setErr(
        m.includes("Invalid login")
          ? "Email o contraseña incorrectos."
          : m.includes("already registered")
            ? "Ese email ya está registrado. Inicia sesión."
            : m,
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent2 shadow-glow">
            <Scissors className="text-white" size={28} />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <span className="text-gradient">Vilgoa</span>
          </h1>
          <p className="mt-1 text-sm text-muted">
            Tu tiendita, perfectamente organizada.
          </p>
        </div>

        <div className="card p-6">
          <div className="mb-5 flex rounded-xl bg-white/[0.03] p-1">
            {(["login", "signup"] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setErr(null);
                  setMsg(null);
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-medium transition ${
                  mode === m
                    ? "bg-white/[0.07] text-ink"
                    : "text-muted hover:text-ink"
                }`}
              >
                {m === "login" ? "Entrar" : "Crear cuenta"}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmit} className="space-y-3">
            <div>
              <label className="label">Email</label>
              <div className="relative">
                <Mail
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@email.com"
                  className="input pl-9"
                />
              </div>
            </div>
            <div>
              <label className="label">Contraseña</label>
              <div className="relative">
                <Lock
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input pl-9"
                />
              </div>
            </div>

            {err && (
              <p className="rounded-lg bg-bad/10 px-3 py-2 text-xs text-bad">
                {err}
              </p>
            )}
            {msg && (
              <p className="rounded-lg bg-good/10 px-3 py-2 text-xs text-good">
                {msg}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full"
            >
              {loading ? (
                <Spinner />
              ) : (
                <>
                  {mode === "login" ? "Entrar" : "Crear cuenta"}
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>
        </div>
        <p className="mt-6 text-center text-xs text-faint">
          Vilgoa · ropa personalizada
        </p>
      </div>
    </div>
  );
}
