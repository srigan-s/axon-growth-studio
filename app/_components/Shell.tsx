"use client";

import {
  Activity,
  Compass,
  Database,
  FlaskConical,
  LayoutDashboard,
  Send,
  Star,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useLayoutEffect } from "react";
import { accountsRoutes } from "../_lib/accountsRoutes";
import { playIntroOnce } from "../_lib/intro";

/** App chrome: grouped sidebar on desktop, wrapping top bar when narrow (see design.css). */
export function Shell({
  base,
  workspaceName,
  userSlot,
  banner,
  children,
}: {
  /** "" for the live app, "/dev-preview" for the fixture preview. */
  base: string;
  workspaceName: string | null;
  userSlot: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  useLayoutEffect(playIntroOnce, []);
  const { discoveryHref, prospectsHref } = accountsRoutes(base);
  const isProspectRoute = pathname === prospectsHref || pathname.startsWith(`${prospectsHref}/`);
  const groups = [
    {
      label: "Workspace",
      items: [
        { href: `${base}/overview`, label: "Overview", Icon: LayoutDashboard },
        { href: discoveryHref, label: "Accounts", Icon: Users },
        { href: `${base}/shortlist`, label: "Shortlist", Icon: Star },
        { href: `${base}/research`, label: "Research", Icon: FlaskConical },
        { href: `${base}/outreach`, label: "Outreach", Icon: Send },
      ],
    },
    {
      label: "Operations",
      items: [
        { href: `${base}/sources`, label: "Data sources", Icon: Database },
        { href: `${base}/activity`, label: "Agent activity", Icon: Activity },
      ],
    },
  ];
  const sub =
    workspaceName && workspaceName !== "Growth Studio" ? workspaceName : "Healthcare acquisition";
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
            <span className="brand-name">Growth Studio</span>
            <span className="brand-sub">{sub}</span>
          </span>
        </div>
        <nav aria-label="Primary" className="nav">
          {groups.map((g) => (
            <div key={g.label} className="nav-group">
              <span className="nav-label" aria-hidden>
                {g.label}
              </span>
              {g.items.map(({ href, label, Icon }) => {
                const active =
                  pathname === href ||
                  pathname.startsWith(`${href}/`) ||
                  (href === discoveryHref && isProspectRoute);
                return (
                  <Link key={href} href={href} aria-current={active ? "page" : undefined}>
                    <Icon size={17} aria-hidden />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          {userSlot}
          <p className="disclaimer">Independent prototype. Not affiliated with Beacon Health.</p>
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
