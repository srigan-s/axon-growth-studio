"use client";

import { useMutation, useQuery } from "convex/react";
import { Check, ExternalLink, FileText, MonitorPlay, Search, X } from "lucide-react";
import type { CSSProperties } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { Entry } from "../../domain/demoAgent";
import {
  DEMOS_READ,
  type Demo,
  type DemoMatch,
  demoFor,
  demoOf,
  demoToSend,
  type Proof,
  SUBJECTS,
  spot,
  suggest,
  why,
} from "../../domain/examples";
import { formatDate, formatInt, formatTimestamp } from "../_lib/format";
import { Picture, Section } from "./kit";
import { External, Loading, useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

/** The words that made the match stand out, so anyone can check it at a glance. */
function Marked({ text, proof }: { text: string; proof: Proof }) {
  const hit = spot(proof, text);
  if (!hit) return text;
  const end = hit.at + hit.length;
  return (
    <>
      {text.slice(0, hit.at)}
      <mark>{text.slice(hit.at, end)}</mark>
      {text.slice(end)}
    </>
  );
}

function Source({ proof }: { proof: Proof }) {
  const { title, url, date, quote } = proof;
  const inTitle = quote === title;
  return (
    <li>
      {inTitle ? null : (
        <blockquote>
          <Marked text={quote} proof={proof} />
        </blockquote>
      )}
      <External href={url}>{inTitle ? <Marked text={title} proof={proof} /> : title}</External>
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

const count = (n: number, one: string, many = `${one}s`) =>
  `${formatInt(n)} ${n === 1 ? one : many}`;
const papersOf = (trail: Entry[]) => trail.filter((e) => e.kind === "paper");
const searchesOf = (trail: Entry[]) =>
  trail.reduce((n, e) => n + (e.kind === "search" ? e.queries.length : 0), 0);
/** A team with few papers has all of them read, without a search. */
const didSoFar = (trail: Entry[]) => {
  const searches = searchesOf(trail);
  const papers = `${count(papersOf(trail).length, "paper")} opened`;
  return searches ? `${count(searches, "search", "searches")}, ${papers}` : papers;
};

type PaperEntry = Extract<Entry, { kind: "paper" }>;
function Verdict({ about, words, no }: PaperEntry["checks"][number]) {
  return (
    <li className={no ? "no" : "yes"}>
      {no ? <X size={14} aria-hidden /> : <Check size={14} aria-hidden />}
      <span>
        {no === "other" ? "Not about " : no ? "Only mentions " : "About "}
        {about}: “{words}”
      </span>
    </li>
  );
}

/** What the agent searched for and opened, and what the second check said about each match. */
const Trail = ({ entries }: { entries: Entry[] }) => (
  <ol className="demo-trail">
    {entries.map((e) =>
      e.kind === "search" ? (
        <li key={e.queries[0]?.query}>
          <Search size={15} aria-hidden />
          <p>
            Searched for{" "}
            {e.queries.map(({ query, found }, i) => (
              <span key={query}>
                {i ? ", " : ""}“{query}” <span className="muted">({formatInt(found)})</span>
              </span>
            ))}
          </p>
        </li>
      ) : (
        <li key={e.url}>
          <FileText size={15} aria-hidden />
          <div>
            Opened <External href={e.url}>{e.title}</External>
            {e.checks.length ? (
              <ul>
                {e.checks.map((c) => (
                  <Verdict key={c.about} {...c} />
                ))}
              </ul>
            ) : null}
          </div>
        </li>
      ),
    )}
  </ol>
);

/** How many of the latest steps to show while it works. */
const LATEST = 5;

/** The agent at work, newest step first. */
function Looking({ organizationId }: { organizationId: Id<"organizations"> }) {
  const { workspaceId } = useWorkspace();
  const t = useQuery(api.demos.trail, { workspaceId, organizationId });
  return (
    <div className="demo-looking">
      <p role="status">
        <span className="spinner" aria-hidden />
        {t
          ? `${t.model} is looking through ${count(t.papers, "paper or page", "papers and pages")} of theirs.`
          : "Getting their papers from the last five years. If others are being read, it waits its turn."}
      </p>
      {t?.trail.length ? (
        <>
          <p className="sub">{didSoFar(t.trail)} so far</p>
          <Trail entries={t.trail.slice(-LATEST).reverse()} />
        </>
      ) : null}
    </div>
  );
}

function HowItLooked({ trail }: { trail: Entry[] }) {
  const no = papersOf(trail).reduce((n, p) => n + p.checks.filter((c) => c.no).length, 0);
  return (
    <details className="more">
      <summary>
        How it looked: {didSoFar(trail)}, {count(no, "match", "matches")} turned down
      </summary>
      {searchesOf(trail) ? (
        <p className="sub">
          In brackets: how many of their papers and pages have all of those words.
        </p>
      ) : null}
      <Trail entries={trail} />
    </details>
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
  const agent = d?.agent;
  const cost = d?.model === "claude" ? "Checking uses the AI budget in Settings. " : "";
  const next = read?.running
    ? ""
    : d?.model
      ? `${read?.since ? "Check again" : "Check their papers"} and an AI agent reads them instead. `
      : d?.known && !read?.since
        ? "Check their papers and a closer one may come up. "
        : "";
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
        d &&
        (d.model || (d.known && !agent)) &&
        (roles.includes("admin") || roles.includes("analyst")) ? (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy !== null || read?.running}
            onClick={() => run("check", () => check(args))}
          >
            {read?.running
              ? "Reading papers…"
              : agent || read?.since
                ? "Check again"
                : "Check their papers"}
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
      {read?.running && d?.model ? <Looking organizationId={organizationId} /> : null}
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
          {agent
            ? `The AI agent opened ${formatInt(agent.read)} of ${count(agent.papers, "paper or page", "papers and pages")} and found none about something that a public Axon demo covers.`
            : read?.since || !d.known
              ? "None of their public sources names a kind of drug or work that a public Axon demo covers."
              : `The sources stored so far don't point to a demo.${read?.running ? "" : " Check their papers to look further."}`}{" "}
          <External href="https://www.mirrorphysics.com/use-case-examples">See every demo</External>
        </p>
      )}
      {agent ? (
        <>
          <p className="demo-note muted small">
            {best
              ? `An AI agent picked ${others.length ? "these" : "this"}: ${agent.model}, ${agent.local ? "running on this computer" : "from Anthropic"}, on ${formatTimestamp(agent.at)}. It opened ${formatInt(agent.read)} of ${count(agent.papers, "paper or page", "papers and pages")}. The words it goes by are copied from them exactly, but it can still misjudge one, so read it before you show the demo. ${cost}The demos and pictures are Mirror Physics' own, last checked ${formatDate(DEMOS_READ)}.`
              : `${agent.model} looked on ${formatTimestamp(agent.at)}${agent.local ? ", running on this computer" : ""}.`}
          </p>
          <HowItLooked trail={agent.trail} />
        </>
      ) : d && (best || read?.since || !d.known) ? (
        <p className="demo-note muted small">
          {read?.since
            ? `Based on their papers since ${formatDate(read.since)} in OpenAlex, read ${formatTimestamp(read.readAt)}, and the sources stored here. `
            : d.known
              ? "Based on the few sources stored here. "
              : "Based only on the sources stored here, because we have no paper record for this organization. "}
          {best
            ? `It goes by the words they use, so it's a good guess, not a fact about their plans. ${next}${cost}The demos and pictures are Mirror Physics' own, last checked ${formatDate(DEMOS_READ)}.`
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
