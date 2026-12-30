"use client";

import { useMutation, useQuery } from "convex/react";
import { ExternalLink, MonitorPlay } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  DEMOS_READ,
  type Demo,
  type DemoMatch,
  demoFor,
  demoOf,
  demoToSend,
  type Proof,
  SUBJECTS,
  suggest,
  termOf,
  why,
} from "../../domain/examples";
import { formatDate, formatTimestamp } from "../_lib/format";
import { Section } from "./kit";
import { External, Loading, useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

/** Loaded from Mirror Physics' site rather than copied. It gives way to the text when it can't load. */
function Picture({ src }: { src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? null : (
    <span className="demo-picture">
      {/* biome-ignore lint/performance/noImgElement: resizing it here would mean storing a copy. */}
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    </span>
  );
}

/** The words that made the match stand out, so anyone can check it at a glance. */
function Marked({ text, term }: { text: string; term: string }) {
  const hit = termOf(term)?.exec(text);
  if (!hit) return text;
  const end = hit.index + hit[0].length;
  return (
    <>
      {text.slice(0, hit.index)}
      <mark>{text.slice(hit.index, end)}</mark>
      {text.slice(end)}
    </>
  );
}

function Source({ proof: { title, url, date, quote, names } }: { proof: Proof }) {
  const inTitle = quote === title;
  return (
    <li>
      {inTitle ? null : (
        <blockquote>
          <Marked text={quote} term={names} />
        </blockquote>
      )}
      <External href={url}>{inTitle ? <Marked text={title} term={names} /> : title}</External>
      {date ? <span className="sub">{formatDate(date)}</span> : null}
    </li>
  );
}

const Tools = ({ demo }: { demo: Demo }) =>
  demo.tools.length ? (
    <p className="demo-tools">
      <strong>Axon tools to show them</strong>
      <span className="chips">
        {demo.tools.map((t) => (
          <span className="chip" key={t}>
            {t}
          </span>
        ))}
      </span>
    </p>
  ) : null;

function Best({ match, demo }: { match: DemoMatch; demo: Demo }) {
  return (
    <article className="demo-best">
      <h3>{demo.title}</h3>
      <a className="demo-open" href={demo.url} target="_blank" rel="noreferrer noopener">
        <Picture src={demo.image} />
        <span className="btn btn-primary">
          Open the demo <ExternalLink size={15} aria-hidden />
        </span>
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      <div>
        <p>{demo.shows}</p>
        <Tools demo={demo} />
        <p>
          <strong>Why this one:</strong> {why(match)}
        </p>
        <ul className="evidence">
          <Source proof={match.proof} />
          {match.also ? <Source proof={match.also} /> : null}
        </ul>
      </div>
    </article>
  );
}

function Other({ match, demo, i }: { match: DemoMatch; demo: Demo; i: number }) {
  return (
    <li style={{ "--i": i } as CSSProperties}>
      <Picture src={demo.image} />
      <div>
        <h4>
          <External href={demo.url}>{demo.title}</External>
        </h4>
        <p>{why(match)}</p>
        {demo.tools.length ? <p className="sub">Axon runs {demo.tools.join(", ")}</p> : null}
      </div>
    </li>
  );
}

/** Mirror Physics' own public demos that fit what this organization publishes. */
export function Demos({ organizationId }: { organizationId: Id<"organizations"> }) {
  const { workspaceId, roles } = useWorkspace();
  const args = { workspaceId, organizationId };
  const d = useQuery(api.demos.get, args);
  const check = useMutation(api.demos.check);
  const { busy, run, feedback } = useTask();
  const read = d?.check;
  const [best, ...others] = suggest(d?.matches ?? []).flatMap((match) => {
    const demo = demoOf(match.key);
    return demo ? [{ match, demo }] : [];
  });
  return (
    <Section
      id="demo"
      title="Demo to show them"
      icon={<MonitorPlay size={18} aria-hidden />}
      action={
        d?.known && (roles.includes("admin") || roles.includes("analyst")) ? (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy !== null || read?.running}
            onClick={() => run("check", () => check(args))}
          >
            {read?.running ? "Reading papers…" : read?.since ? "Check again" : "Check their papers"}
          </button>
        ) : null
      }
    >
      {feedback}
      {read?.error ? (
        <Notice tone="warning" title="The last check of their papers failed" compact>
          {read.error}
          {best ? " This is what we had before." : ""}
        </Notice>
      ) : null}
      {!d ? (
        <Loading what="demos" />
      ) : best ? (
        <>
          <Best key={best.demo.key} {...best} />
          {others.length ? (
            <>
              <h3 className="demo-also">Also fits</h3>
              <ul className="demo-more">
                {others.map((o, i) => (
                  <Other key={o.demo.key} i={i} {...o} />
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : (
        <p>
          {read?.since || !d.known
            ? "None of their public sources names a kind of drug or work that a public Axon demo covers."
            : "The sources stored so far don't point to a demo. Check their papers to look further."}{" "}
          <External href="https://www.mirrorphysics.com/use-case-examples">See every demo</External>
        </p>
      )}
      {d && (best || read?.since || !d.known) ? (
        <p className="demo-note muted small">
          {read?.since
            ? `Based on their papers since ${formatDate(read.since)} in OpenAlex, read ${formatTimestamp(read.readAt)}, and the sources stored here. `
            : d.known
              ? "Based on the few sources stored here. Check their papers and a closer one may come up. "
              : "Based only on the sources stored here, because we have no paper record for this organization. "}
          {best
            ? `It goes by the words they use, so it's a good guess, not a fact about their plans. The demos and pictures are Mirror Physics' own, last checked ${formatDate(DEMOS_READ)}.`
            : null}
        </p>
      ) : null}
    </Section>
  );
}

/** For one tool Axon has. `matches` is undefined while it loads. */
export function DemoLink({
  capabilityKey,
  matches,
}: {
  capabilityKey: string;
  matches: DemoMatch[] | undefined;
}) {
  if (!matches) return null;
  const shown = demoFor(capabilityKey, matches);
  if (!shown) return <span className="muted">No public demo yet</span>;
  const on = shown.match ? ` on ${SUBJECTS[shown.demo.subject].one}` : "";
  return <External href={shown.demo.url}>See Axon do this{on}</External>;
}

/** Says which demo a new message will link to. */
export function DemoInMessage({
  organizationId,
  capabilityKey,
}: {
  organizationId: Id<"organizations">;
  capabilityKey: string;
}) {
  const { workspaceId } = useWorkspace();
  const d = useQuery(api.demos.get, { workspaceId, organizationId });
  const sent = d && demoToSend(capabilityKey, d.matches);
  return sent ? (
    <p className="muted small">
      A new message also links to this demo:{" "}
      <External href={sent.demo.url}>{sent.demo.title}</External>
    </p>
  ) : null;
}
