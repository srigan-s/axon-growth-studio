"use client";

import { Check, Copy } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { copyText } from "../_lib/copy";

/** A private link to pass on by hand. The app never sends one. */
export function LinkBox({
  label,
  url,
  actions,
  children,
}: {
  label: string;
  url: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(id);
  }, [copied]);
  return (
    <div className="said-link">
      <label className="field">
        <span>{label}</span>
        <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void copyText(url).then(setCopied)}
        >
          {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
          {copied ? "Link copied" : "Copy link"}
        </button>
        {actions}
      </div>
      {copied === false ? (
        <p className="sub" role="status">
          That didn't copy. Select the link and copy it yourself.
        </p>
      ) : null}
      {children}
    </div>
  );
}
