"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Square, Timer as TimerIcon } from "lucide-react";
import Link from "next/link";
import { useTimer } from "./TimerProvider";
import { clock } from "@/lib/format";
import { useToast } from "@/components/ui/Toaster";

export function TimerBar() {
  const { active, elapsed, stop } = useTimer();
  const { toast } = useToast();

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ y: 60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 60, opacity: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 28 }}
          className="fixed bottom-20 right-4 z-40 lg:bottom-6 lg:right-6"
        >
          <div className="flex items-center gap-3 rounded-2xl border border-accent/30 bg-card/90 p-2 pl-3.5 shadow-glow backdrop-blur-xl">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent" />
            </span>
            <Link href="/taller" className="min-w-0">
              <div className="flex items-center gap-2">
                <TimerIcon size={14} className="text-accent" />
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {clock(elapsed)}
                </span>
              </div>
              <p className="max-w-[9rem] truncate text-[11px] text-muted">
                {active.order?.title ?? "Sin pedido"}
              </p>
            </Link>
            <button
              onClick={async () => {
                await stop();
                toast("Tiempo guardado");
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-bad/15 text-bad transition hover:bg-bad/25"
              title="Parar"
            >
              <Square size={15} fill="currentColor" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
