"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import type { TimeEntry } from "@/lib/types";

interface TimerState {
  active: TimeEntry | null;
  elapsed: number; // segundos
  loading: boolean;
  start: (orderId: string | null, note?: string) => Promise<void>;
  stop: () => Promise<TimeEntry | null>;
  switchOrder: (orderId: string | null) => Promise<void>;
  refresh: () => Promise<void>;
}

const TimerCtx = createContext<TimerState>({
  active: null,
  elapsed: 0,
  loading: true,
  start: async () => {},
  stop: async () => null,
  switchOrder: async () => {},
  refresh: async () => {},
});

export function useTimer() {
  return useContext(TimerCtx);
}

function secondsSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
}

export function TimerProvider({ children }: { children: React.ReactNode }) {
  const supabase = useRef(createClient());
  const [active, setActive] = useState<TimeEntry | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data } = await supabase.current
      .from("time_entries")
      .select("*, order:orders(id,title,reference)")
      .is("end_time", null)
      .order("start_time", { ascending: false })
      .limit(1)
      .maybeSingle();
    setActive((data as TimeEntry) ?? null);
    setElapsed(data ? secondsSince((data as TimeEntry).start_time) : 0);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Tick: recalcula desde start_time (robusto si la pestaña estuvo en segundo plano)
  useEffect(() => {
    if (!active) return;
    const tick = () => setElapsed(secondsSince(active.start_time));
    tick();
    const id = setInterval(tick, 1000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [active]);

  const start = useCallback(
    async (orderId: string | null, note?: string) => {
      const {
        data: { user },
      } = await supabase.current.auth.getUser();
      if (!user) return;
      // cierra cualquier activo por seguridad
      await supabase.current
        .from("time_entries")
        .update({
          end_time: new Date().toISOString(),
        })
        .is("end_time", null);
      const { data } = await supabase.current
        .from("time_entries")
        .insert({
          order_id: orderId,
          note: note ?? null,
          start_time: new Date().toISOString(),
          user_id: user.id,
        })
        .select("*, order:orders(id,title,reference)")
        .single();
      setActive((data as TimeEntry) ?? null);
      setElapsed(0);
    },
    [],
  );

  const stop = useCallback(async () => {
    if (!active) return null;
    const end = new Date().toISOString();
    const dur = secondsSince(active.start_time);
    const { data } = await supabase.current
      .from("time_entries")
      .update({ end_time: end, duration_seconds: dur })
      .eq("id", active.id)
      .select("*, order:orders(id,title,reference)")
      .single();
    setActive(null);
    setElapsed(0);
    return (data as TimeEntry) ?? null;
  }, [active]);

  const switchOrder = useCallback(
    async (orderId: string | null) => {
      await stop();
      await start(orderId);
    },
    [start, stop],
  );

  return (
    <TimerCtx.Provider
      value={{ active, elapsed, loading, start, stop, switchOrder, refresh }}
    >
      {children}
    </TimerCtx.Provider>
  );
}
