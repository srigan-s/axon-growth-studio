import type { ReactNode } from "react";
import { safeHttpUrl } from "../_lib/format";

/**
 * Renders the discovery brief (a small, fixed Markdown subset produced by assembleBrief) as a formatted
 * report. No HTML is ever injected: text becomes React nodes, and links pass through safeHttpUrl.
 */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|_[^_]+_|https?:\/\/[^\s)]+)/g;
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const tok = m[0];
    const key = `${keyBase}-${n++}`;
    if (tok.startsWith("**")) out.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("_")) out.push(<em key={key}>{tok.slice(1, -1)}</em>);
    else {
      const href = safeHttpUrl(tok);
      out.push(
        href ? (
          <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow">
            {new URL(href).hostname.replace(/^www\./, "")}
          </a>
        ) : (
          tok
        ),
      );
    }
    last = idx + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { kind: "h"; level: 1 | 2 | 3; text: string }
  | { kind: "quote"; text: string }
  | { kind: "ul"; id: string; items: { id: string; text: string }[] }
  | { kind: "ol"; id: string; items: { id: string; text: string }[] }
  | { kind: "p"; text: string };

export function parseBrief(md: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    if (line.trim() === "") continue;
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (h) {
      blocks.push({ kind: "h", level: (h[1]?.length ?? 1) as 1 | 2 | 3, text: h[2] ?? "" });
    } else if (line.startsWith("> ")) {
      blocks.push({ kind: "quote", text: line.slice(2) });
    } else if (line.startsWith("- ")) {
      const prev = blocks[blocks.length - 1];
      if (prev?.kind === "ul")
        prev.items.push({ id: `${prev.id}-${prev.items.length}`, text: line.slice(2) });
      else
        blocks.push({
          kind: "ul",
          id: `b${blocks.length}`,
          items: [{ id: `b${blocks.length}-0`, text: line.slice(2) }],
        });
    } else if (/^\d+\. /.test(line)) {
      const item = line.replace(/^\d+\. /, "");
      const prev = blocks[blocks.length - 1];
      if (prev?.kind === "ol")
        prev.items.push({ id: `${prev.id}-${prev.items.length}`, text: item });
      else
        blocks.push({
          kind: "ol",
          id: `b${blocks.length}`,
          items: [{ id: `b${blocks.length}-0`, text: item }],
        });
    } else {
      blocks.push({ kind: "p", text: line });
    }
  }
  return blocks;
}

export function BriefReport({ markdown }: { markdown: string }) {
  const blocks = parseBrief(markdown);
  return (
    <article className="brief-doc report" aria-label="Discovery brief report">
      {blocks.map((b, i) => {
        const key = `b${i}`;
        if (b.kind === "h") {
          const Tag = b.level === 1 ? "h3" : "h4";
          return <Tag key={key}>{inline(b.text, key)}</Tag>;
        }
        if (b.kind === "quote") return <blockquote key={key}>{inline(b.text, key)}</blockquote>;
        if (b.kind === "ul")
          return (
            <ul key={key}>
              {b.items.map((it) => (
                <li key={it.id}>{inline(it.text, it.id)}</li>
              ))}
            </ul>
          );
        if (b.kind === "ol")
          return (
            <ol key={key}>
              {b.items.map((it) => (
                <li key={it.id}>{inline(it.text, it.id)}</li>
              ))}
            </ol>
          );
        return <p key={key}>{inline(b.text, key)}</p>;
      })}
    </article>
  );
}
