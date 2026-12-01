"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import { Modal } from "./Modal";

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

const ConfirmCtx = createContext<{
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}>({ confirm: async () => false });

export function useConfirm() {
  return useContext(ConfirmCtx);
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<(v: boolean) => void>();

  const confirm = useCallback((o: ConfirmOptions) => {
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function close(result: boolean) {
    resolver.current?.(result);
    setOpts(null);
  }

  return (
    <ConfirmCtx.Provider value={{ confirm }}>
      {children}
      <Modal
        open={!!opts}
        onClose={() => close(false)}
        title={opts?.title ?? "¿Seguro?"}
      >
        <p className="text-sm text-muted">{opts?.message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn-soft" onClick={() => close(false)}>
            Cancelar
          </button>
          <button
            className={opts?.danger ? "btn-danger" : "btn-primary"}
            onClick={() => close(true)}
          >
            {opts?.confirmLabel ?? "Confirmar"}
          </button>
        </div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}
