import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Compass } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./design.css";
import "./motion.css";

export const metadata: Metadata = {
  title: "Growth Studio",
  description:
    "Independent healthcare prospect intelligence prototype. Not affiliated with Beacon Health.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <div className="intro" aria-hidden="true">
          <div className="intro-lockup">
            <span className="intro-mark">
              <Compass size={30} />
            </span>
            <span className="intro-word">Growth Studio</span>
          </div>
        </div>
        {children}
      </body>
    </html>
  );
}
