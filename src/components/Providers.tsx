"use client";

import { Toaster } from "@/components/ui/Toaster";
import { ConfirmProvider } from "@/components/ui/Confirm";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Toaster>
      <ConfirmProvider>{children}</ConfirmProvider>
    </Toaster>
  );
}
