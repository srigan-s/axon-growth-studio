import type { ReactNode } from "react";
import { AuthProvider } from "../_components/AuthProvider";
import { ClientGate } from "../_components/ClientGate";

export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ClientGate>{children}</ClientGate>
    </AuthProvider>
  );
}
