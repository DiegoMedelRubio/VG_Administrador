"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Package,
  Timer,
  ListChecks,
  Receipt,
  FileText,
  Shirt,
  Users,
  ArrowLeftRight,
  Settings,
  Scissors,
  Share2,
  LogOut,
  Menu,
  X,
} from "lucide-react";

const NAV = [
  { href: "/panel", label: "Panel", icon: LayoutDashboard },
  { href: "/pedidos", label: "Pedidos", icon: Package },
  { href: "/taller", label: "Taller", icon: Timer },
  { href: "/tareas", label: "Tareas", icon: ListChecks },
  { href: "/gastos", label: "Gastos", icon: Receipt },
  { href: "/facturas", label: "Facturas", icon: FileText },
  { href: "/modelos", label: "Modelos", icon: Shirt },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/clientes-pedidos", label: "Portal cliente", icon: Share2 },
  { href: "/importar", label: "Importar / Exportar", icon: ArrowLeftRight },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
];

const PRIMARY = ["/panel", "/pedidos", "/taller", "/facturas"];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const Brand = (
    <div className="flex items-center gap-2.5 px-2">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent2 shadow-glow">
        <Scissors size={18} className="text-white" />
      </div>
      <span className="text-lg font-semibold tracking-tight text-gradient">
        Vilgoa
      </span>
    </div>
  );

  return (
    <>
      {/* ===== Sidebar escritorio ===== */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line/[0.08] bg-surface/60 backdrop-blur-xl lg:flex">
        <div className="flex h-16 items-center">{Brand}</div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn("nav-item", isActive(pathname, href) && "nav-item-active")}
            >
              <Icon size={18} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-line/[0.08] p-3">
          <button onClick={logout} className="nav-item w-full">
            <LogOut size={18} />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* ===== Top bar móvil ===== */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line/[0.08] bg-surface/70 px-4 backdrop-blur-xl lg:hidden">
        {Brand}
        <button
          onClick={() => setOpen(true)}
          className="rounded-lg p-2 text-muted hover:bg-white/5 hover:text-ink"
        >
          <Menu size={20} />
        </button>
      </header>

      {/* ===== Bottom bar móvil ===== */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-line/[0.08] bg-surface/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        {NAV.filter((n) => PRIMARY.includes(n.href)).map(
          ({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-col items-center gap-0.5 px-3 text-[10px] font-medium transition",
                isActive(pathname, href) ? "text-accent" : "text-muted",
              )}
            >
              <Icon size={20} />
              {label}
            </Link>
          ),
        )}
        <button
          onClick={() => setOpen(true)}
          className="flex flex-col items-center gap-0.5 px-3 text-[10px] font-medium text-muted"
        >
          <Menu size={20} />
          Más
        </button>
      </nav>

      {/* ===== Drawer móvil ===== */}
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />
            <motion.div
              className="absolute inset-y-0 right-0 flex w-72 flex-col border-l border-line/[0.08] bg-surface"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
            >
              <div className="flex h-14 items-center justify-between px-4">
                {Brand}
                <button
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-2 text-muted hover:bg-white/5"
                >
                  <X size={20} />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
                {NAV.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "nav-item",
                      isActive(pathname, href) && "nav-item-active",
                    )}
                  >
                    <Icon size={18} />
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="border-t border-line/[0.08] p-3">
                <button onClick={logout} className="nav-item w-full">
                  <LogOut size={18} />
                  Cerrar sesión
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
