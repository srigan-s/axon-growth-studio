"use client";

import { Check, Copy, Download, Printer } from "lucide-react";
import { useState } from "react";

/** Copy and export only. Nothing in this app sends email or messages. */
export function BriefActions({ markdown, filename }: { markdown: string; filename: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="actions">
      <button type="button" className="btn" onClick={copy}>
        {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        {copied ? "Copied" : "Copy brief"}
      </button>
      <button type="button" className="btn" onClick={download}>
        <Download size={14} aria-hidden /> Download .md
      </button>
      <button type="button" className="btn" onClick={() => window.print()}>
        <Printer size={14} aria-hidden /> Print or save as PDF
      </button>
      <span className="sr-only" role="status">
        {copied ? "Brief copied to clipboard" : ""}
      </span>
    </div>
  );
}
