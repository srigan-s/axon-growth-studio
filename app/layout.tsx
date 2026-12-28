import { GeistMono } from "geist/font/mono";
import { Compass } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/figtree/wght.css";
import "./globals.css";
import "./design.css";
import "./motion.css";
import "./studio.css";
import "./color.css";
import "./visual.css";

export const metadata: Metadata = {
  title: "Axon Growth Studio",
  description:
    "Evidence-driven customer discovery for preclinical research software. An independent demonstration, not a Mirror Physics product.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={GeistMono.variable}>
      <body>
        <div className="intro" aria-hidden="true">
          <div className="intro-lockup">
            <span className="intro-mark">
              <Compass size={30} />
            </span>
            <span className="intro-word">Axon Growth Studio</span>
          </div>
        </div>
        {children}
      </body>
    </html>
  );
}
