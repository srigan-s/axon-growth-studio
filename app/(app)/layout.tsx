import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";
import { ClientGate } from "../_components/ClientGate";

export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider signInUrl="/sign-in" signInFallbackRedirectUrl="/overview">
      <ClientGate>{children}</ClientGate>
    </ClerkProvider>
  );
}
