import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";
import { localAuth } from "../_lib/authMode";

export function AuthProvider({ children }: { children: ReactNode }) {
  if (localAuth) return children;
  return (
    <ClerkProvider signInUrl="/sign-in" signInFallbackRedirectUrl="/overview">
      {children}
    </ClerkProvider>
  );
}
