"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Network } from "lucide-react";
import { useRouter } from "next/navigation";
import { type CSSProperties, Fragment, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { Verdict } from "../../domain/feedback";
import { inSentence } from "../../domain/taxonomy";
import {
  axonFor,
  type Intro,
  MAX_READ,
  nextTeams,
  type Team,
  teamNames,
  workName,
} from "../../domain/teams";
import { formatDate, formatInt, formatTimestamp } from "../_lib/format";
import { hexagon, honeycomb } from "../_lib/hex";
import { Section } from "./kit";
import { External, Loading, orgHref, Select, useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

type Found = NonNullable<NonNullable<FunctionReturnType<typeof api.teams.get>["row"]>["found"]>;

const SHOWN = 3;
const count = (n: number, one: string, many: string) => `${formatInt(n)} ${n === 1 ? one : many}`;
const people = (n: number) => count(n, "person", "people");

/** One cell per person. Gold cells are the people who could introduce you. */
function People({ n, gold = 0 }: { n: number; gold?: number }) {
  const cells = honeycomb(n);
  const xs = cells.map((c) => c.x);
  const ys = cells.map((c) => c.y);
  const [x, y] = [Math.min(...xs) - 9, Math.min(...ys) - 9];
  const [width, height] = [Math.max(...xs) + 9 - x, Math.max(...ys) + 9 - y];
  return (
    <svg
      className="team-cells"
      width={width}
      height={height}
      viewBox={`${x} ${y} ${width} ${height}`}
      aria-hidden="true"
    >
      {cells.map((c, i) => (
        <polygon
          key={`${c.x} ${c.y}`}
          data-gold={i < gold ? "" : undefined}
          style={{ "--i": i } as CSSProperties}
          points={hexagon(c.x, c.y, 8)}
        />
      ))}
    </svg>
  );
}

function Introducers({ intros }: { intros: Intro[] }) {
  const more = intros.length - SHOWN;
  return (
    <p className="team-intro">
      <strong>{people(intros.length)}</strong> on your first team{" "}
      {intros.length === 1 ? "has" : "have"} published with them:{" "}
      {intros.slice(0, SHOWN).map((i, n) => (
        <Fragment key={`${i.name} ${i.url}`}>
          {n ? ", " : ""}
          <External href={i.url}>{i.name}</External>
        </Fragment>
      ))}
      {more > 0 ? ` and ${more} more` : ""}.
    </p>
  );
}

const liked = (v: Verdict) => `${v.yes} of ${v.total} on the first team would keep using it. `;

const size = (t: Team) =>
  `${people(t.people)}${t.latest ? `, latest paper ${formatDate(t.latest)}` : ""}`;

function TeamMap({
  found,
  heard,
  busy,
  onWrite,
}: {
  found: Found;
  /** What the first team said, once its pilot worked and it wants to keep going. */
  heard: Verdict | null;
  busy: boolean;
  onWrite: ((first: number, next: number) => void) | null;
}) {
  const [chosen, setChosen] = useState(0);
  const [all, setAll] = useState(false);
  const { teams } = found;
  const at = chosen < teams.length ? chosen : 0;
  const first = teams[at];
  if (!first) return null;
  const names = teamNames(teams);
  const next = nextTeams(teams, at);
  const reach = next.reduce((n, t) => n + t.team.people, 0);
  return (
    <>
      <p>
        {heard ? liked(heard) : "This opens up once the first team has tried Axon and likes it. "}
        {next.length
          ? `People on that team have already published with ${count(next.length, "other team", "other teams")} here, ${people(reach)} in all, so they could introduce you.`
          : "That team hasn't published with another one we can see."}
      </p>
      <div className="team-map">
        <div className="team-first">
          <Select
            name={heard ? "The team that tried it" : "Your first team"}
            value={String(at)}
            onChange={(v) => setChosen(Number(v))}
            options={names.map((name, i) => ({
              value: String(i),
              label: `${name} (knows ${count(nextTeams(teams, i).length, "team", "teams")})`,
            }))}
          />
          <People
            key={at}
            n={first.people}
            gold={new Set(next.flatMap((t) => t.intros.map((i) => i.name))).size}
          />
          <p className="sub">{size(first)}</p>
          {next.length ? (
            <p className="team-key">
              <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
                <polygon points={hexagon(8, 9, 7)} />
              </svg>
              Could introduce you
            </p>
          ) : null}
        </div>
        {next.length ? (
          <div>
            <ol className="team-next" key={at}>
              {next.slice(0, all ? undefined : SHOWN).map(({ team, at: i, intros }, n) => {
                const [top] = team.work;
                const axon = top && axonFor(top.key);
                return (
                  <li key={names[i]} style={{ "--i": n } as CSSProperties}>
                    <People n={team.people} />
                    <div>
                      <h3>
                        {n + 1}. {names[i]}
                      </h3>
                      <p className="sub">{size(team)}</p>
                      <Introducers intros={intros} />
                      <p>
                        <strong>Why them:</strong> {team.matching} of their {team.papers} papers{" "}
                        {team.matching === 1 ? "mentions" : "mention"} work Axon covers, including{" "}
                        {team.work
                          .slice(0, 2)
                          .map((w) => `${inSentence(workName(w.key))} (${w.papers})`)
                          .join(" and ")}
                        . <External href={team.url}>Newest one</External>
                      </p>
                      {top && axon ? (
                        <>
                          <p>
                            <strong>How Axon fits:</strong> {inSentence(workName(top.key))}, with{" "}
                            {axon.integrations.slice(0, 2).join(" and ")}.
                          </p>
                          <p>
                            <strong>Their first pilot:</strong> {axon.pilot.task}.
                          </p>
                        </>
                      ) : null}
                      {onWrite && axon ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => onWrite(at, i)}
                        >
                          Write to this team
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
            {next.length > SHOWN && !all ? (
              <button type="button" className="btn show-all" onClick={() => setAll(true)}>
                Show all {next.length} teams
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

/** Who to show next once the first team likes Axon, from who publishes together. */
export function Teams({
  organizationId,
  heard,
}: {
  organizationId: Id<"organizations">;
  heard: Verdict | null;
}) {
  const { workspaceId, roles } = useWorkspace();
  const router = useRouter();
  const d = useQuery(api.teams.get, { workspaceId, organizationId });
  const check = useMutation(api.teams.check);
  const write = useMutation(api.outreach.createForTeam);
  const { busy, run, feedback } = useTask();
  if (!d) return <Loading what="teams" />;
  const { row } = d;
  const found = row?.found;
  return (
    <Section
      title="Other teams"
      id="teams"
      icon={<Network size={18} aria-hidden />}
      action={
        d.known ? (
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy !== null || row?.running}
            onClick={() => run("check", () => check({ workspaceId, organizationId }))}
          >
            {row?.running ? "Reading papers…" : found ? "Check again" : "Find its teams"}
          </button>
        ) : null
      }
    >
      {feedback}
      {row?.error ? (
        <Notice
          tone={found ? "warning" : "error"}
          title={found ? "The last check failed" : "The check failed"}
          compact
        >
          {row.error}
          {found ? " These are the teams from the check before." : ""}
        </Notice>
      ) : null}
      {!d.known ? (
        <p className="muted">
          Unknown. We have no paper record for this organization, so we can't tell who works
          together.
        </p>
      ) : !found ? (
        <p className="muted">
          {heard ? liked(heard) : "Once the first team likes it, who is next? "}This reads the
          organization's public papers from the last three years, works out its teams, and shows how
          Axon fits each one and who could introduce you.
        </p>
      ) : found.teams.length ? (
        <TeamMap
          found={found}
          heard={heard}
          busy={busy !== null}
          onWrite={
            heard && (roles.includes("admin") || roles.includes("analyst"))
              ? (first, next) =>
                  void run("write", async () => {
                    await write({ workspaceId, organizationId, first, next });
                    router.push(orgHref(organizationId, "outreach#drafts"));
                  })
              : null
          }
        />
      ) : (
        <p>No team here has a recent paper that names work Axon covers.</p>
      )}
      {found ? (
        <p className="muted small">
          {found.teams.length && found.others
            ? `${count(found.others, "more team has", "more teams have")} no paper that names work Axon covers. `
            : ""}
          Teams are worked out from who publishes together, so this is a good guess, not an org
          chart. People also move, so check before you call. Read from{" "}
          {found.total > MAX_READ
            ? `the newest ${formatInt(found.papers)} of ${formatInt(found.total)} papers`
            : count(found.papers, "paper", "papers")}{" "}
          since {formatDate(found.since)} in OpenAlex, {formatTimestamp(row?.readAt ?? null)}.
        </p>
      ) : null}
    </Section>
  );
}
