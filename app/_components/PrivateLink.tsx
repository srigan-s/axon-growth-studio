"use client";

import { type ReactNode, useEffect, useState } from "react";
import { encode } from "uqr";
import { onlyHere } from "../_lib/address";
import { LinkBox } from "./LinkBox";
import { Notice } from "./ui";

/** Where a phone on this Wi-Fi reaches the app. Undefined while looking, null when it can't. */
function useWifi(here: boolean) {
  const [url, setUrl] = useState<string | null>();
  useEffect(() => {
    if (!here) return;
    // The address changes when this computer joins another Wi-Fi.
    const look = () =>
      fetch("/api/phone", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ url: string | null }>) : null))
        .then(
          (found) => setUrl(found?.url ?? null),
          () => setUrl(null),
        );
    void look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [here]);
  return url;
}

/** The link as a code a phone's camera reads. Always dark on white, with the empty edge it needs. */
function Code({ url }: { url: string }) {
  const { size, data } = encode(url, { ecc: "M", border: 4 });
  const squares = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")));
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Code of the link, for a phone">
      <path d={squares.join("")} />
    </svg>
  );
}

/** A private link to a customer's page, and a code to open it on a phone in the room. We never send either. */
export function PrivateLink({
  label,
  path,
  ours,
  scan,
  children,
}: {
  label: string;
  path: string;
  /** How we look at the page ourselves. */
  ours: ReactNode;
  /** What to know before scanning. */
  scan: string;
  children: ReactNode;
}) {
  const here = onlyHere();
  const wifi = useWifi(here);
  const url = (wifi ?? window.location.origin) + path;
  const opensElsewhere = !here || Boolean(wifi);
  return (
    <div className="private">
      <LinkBox label={label} url={url} actions={ours}>
        <p className="sub">{children}</p>
        {here && wifi !== undefined ? (
          <Notice
            compact
            tone="warning"
            title={`This link works ${wifi ? "on your Wi-Fi only" : "only on this computer"}`}
          >
            Put the app online before you send it.
          </Notice>
        ) : null}
      </LinkBox>
      {wifi !== null ? (
        <figure className="private-code" data-ready={opensElsewhere ? "" : undefined}>
          {opensElsewhere ? <Code url={url} /> : null}
          <figcaption>{scan}</figcaption>
        </figure>
      ) : null}
    </div>
  );
}
