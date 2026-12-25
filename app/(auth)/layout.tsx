import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";

export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider signInUrl="/sign-in" signInFallbackRedirectUrl="/overview">
      <main className="auth-page auth-page-light">{children}</main>
    </ClerkProvider>
  );
}
