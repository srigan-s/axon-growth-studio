"use client";

import {
  BookOpen,
  Building2,
  Compass,
  FlaskConical,
  LayoutDashboard,
  Radar,
  Send,
  Settings,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { playIntroOnce } from "../_lib/intro";

const NAV = [
  { href: "/overview", label: "Overview", Icon: LayoutDashboard },
  { href: "/discovery", label: "Discover", Icon: Radar },
  { href: "/organizations", label: "Organizations", Icon: Building2 },
  { href: "/research", label: "Research", Icon: FlaskConical },
  { href: "/outreach", label: "Outreach", Icon: Send },
  { href: "/settings", label: "Settings", Icon: Settings },
];

/** App chrome: sidebar on desktop, one scrolling row of links when narrow (see studio.css). */
export function Shell({
  workspaceName,
  userSlot,
  banner,
  children,
}: {
  workspaceName: string | null;
  userSlot: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(playIntroOnce, []);
  // On a phone the links are one scrolling row, so bring the current page's link into view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path decides which link is current
  useEffect(() => {
    const row = nav.current;
    const link = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && link) row.scrollLeft = link.offsetLeft - 16;
  }, [pathname]);
  return (
    <div className="shell">
      <a className="skip-link" href="#content">
        Skip to content
      </a>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            <Compass size={18} />
          </span>
          <span>
            <span className="brand-name">Axon Growth Studio</span>
            <span className="brand-sub">
              {workspaceName && workspaceName !== "Axon Growth Studio"
                ? workspaceName
                : "Preclinical customer discovery"}
            </span>
          </span>
        </div>
        <nav ref={nav} aria-label="Primary" className="nav">
          {NAV.map(({ href, label, Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}>
                <Icon size={17} aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <Link
            className="guide-link"
            href="/guide"
            aria-current={pathname === "/guide" ? "page" : undefined}
          >
            <BookOpen size={15} aria-hidden /> How it works
          </Link>
          {userSlot}
          <p className="disclaimer">Independent demonstration. Not a Mirror Physics product.</p>
        </div>
      </aside>
      <div className="main-col">
        {banner}
        <main id="content" className="content">
          {children}
        </main>
      </div>
    </div>
  );
}
