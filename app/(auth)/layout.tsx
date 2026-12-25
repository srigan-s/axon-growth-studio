import type { ReactNode } from "react";
import { AuthProvider } from "../_components/AuthProvider";

export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <main className="auth-page auth-page-light">{children}</main>
    </AuthProvider>
  );
}
