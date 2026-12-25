import { SignIn } from "@clerk/nextjs";
import { Compass } from "lucide-react";
import { redirect } from "next/navigation";
import { localAuth } from "../../../_lib/authMode";

export default function SignInPage() {
  if (localAuth) redirect("/overview");
  return (
    <div className="auth-card">
      <div className="brand auth-brand">
        <span className="brand-mark" aria-hidden>
          <Compass size={16} />
        </span>
        <span>
          <span className="brand-name">Axon Growth Studio</span>
          <span className="brand-sub">Preclinical customer discovery</span>
        </span>
      </div>
      <SignIn
        fallbackRedirectUrl="/overview"
        appearance={{
          variables: {
            colorPrimary: "#0a0a0a",
            colorBackground: "#ffffff",
            borderRadius: "12px",
            fontFamily: "var(--font-sans)",
          },
          elements: {
            rootBox: "auth-clerk-root",
            cardBox: "auth-clerk-card-box",
            card: "auth-clerk-card",
            headerTitle: "auth-clerk-title",
            headerSubtitle: "auth-clerk-subtitle",
            socialButtonsBlockButton: "auth-clerk-social-button",
            socialButtonsBlockButtonText: "auth-clerk-social-button-text",
            dividerLine: "auth-clerk-divider-line",
            dividerText: "auth-clerk-divider-text",
            formFieldLabel: "auth-clerk-field-label",
            formFieldInput: "auth-clerk-field-input",
            formFieldAction: "auth-clerk-field-action",
            formFieldInputShowPasswordButton: "auth-clerk-password-toggle",
            formButtonPrimary: "auth-clerk-button",
            footerActionLink: "auth-clerk-link",
            footer: "auth-clerk-footer",
          },
        }}
      />
      <p className="disclaimer">Independent demonstration. Not a Mirror Physics product.</p>
    </div>
  );
}
