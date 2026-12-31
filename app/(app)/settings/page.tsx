"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { ROLES } from "../../../domain/authz";
import { RESEARCH_MODEL_NAME } from "../../../domain/budget";
import { CATALOG_VERSION } from "../../../domain/capabilities";
import { human } from "../../../domain/stages";
import { Evaluation } from "../../_components/Evaluation";
import { PageHeader, Section } from "../../_components/kit";
import { DOC_LABEL } from "../../_components/Opportunity";
import {
  External,
  Loading,
  OrgLink,
  Segments,
  Select,
  useTask,
  useUrlState,
} from "../../_components/studio";
import { Badge, EmptyState, Notice } from "../../_components/ui";
import { useWorkspace } from "../../_components/Workspace";
import { formatInt, formatTimestamp, formatUsd } from "../../_lib/format";

const VIEWS = [
  { value: "catalog", label: "Axon capabilities" },
  { value: "data", label: "Data" },
  { value: "budget", label: "AI budget" },
  { value: "accuracy", label: "Accuracy" },
  { value: "log", label: "Activity log" },
  { value: "members", label: "Members" },
] as const;

function Catalog() {
  const { workspaceId, isAdmin } = useWorkspace();
  const rows = useQuery(api.settings.capabilities, { workspaceId });
  const set = useMutation(api.settings.setCapability);
  const { busy, run, feedback } = useTask();
  if (!rows) return <Loading what="capabilities" />;
  return (
    <>
      {feedback}
      <p className="muted">
        Written from Mirror Physics' public pages. Catalog version {CATALOG_VERSION}. A capability
        that is switched off is not used in new matches.
      </p>
      <h2 className="sr-only">Capability catalog</h2>
      <ul className="catalog">
        {rows.map((c) => (
          <li key={c._id}>
            <header>
              <h3>{c.name}</h3>
              <Badge tone={c.verificationStatus === "documented" ? "success" : "warning"}>
                {DOC_LABEL[c.verificationStatus] ?? c.verificationStatus}
              </Badge>
              <label className="check push">
                <input
                  type="checkbox"
                  checked={c.enabled}
                  disabled={!isAdmin || busy !== null}
                  aria-label={`Use ${c.name} in matching`}
                  onChange={(e) =>
                    run(c._id, () =>
                      set({ workspaceId, capabilityId: c._id, enabled: e.target.checked }),
                    )
                  }
                />{" "}
                In use
              </label>
            </header>
            <p>{c.description}</p>
            <details className="more">
              <summary>Inputs, outputs and limits</summary>
              <dl className="profile">
                <div>
                  <dt>Inputs</dt>
                  <dd>{c.inputs.join(", ")}</dd>
                </div>
                <div>
                  <dt>Outputs</dt>
                  <dd>{c.outputs.join(", ")}</dd>
                </div>
                <div>
                  <dt>Limits</dt>
                  <dd>{[c.limitations].flat().join(" ")}</dd>
                </div>
              </dl>
              <External href={c.documentationUrl}>Public source</External>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}

function Data() {
  const { workspaceId } = useWorkspace();
  const load = useMutation(api.ingest.loadSnapshot);
  const registry = useMutation(api.ingest.searchRegistry);
  const decide = useMutation(api.organizations.decideMerge);
  const candidates = useQuery(api.organizations.mergeCandidates, { workspaceId });
  const totals = useQuery(api.dashboard.overview, { workspaceId });
  const { busy, run, feedback } = useTask();
  const [type, setType] = useState("company");
  const [limit, setLimit] = useState(10);
  return (
    <>
      {feedback}
      <div className="grid-2">
        <Section id="snap" title="Public snapshot" tone="panel">
          <p>
            Organizations with publications, trials and grants from OpenAlex, ClinicalTrials.gov,
            Europe PMC and NIH RePORTER.{" "}
            {totals
              ? `${formatInt(totals.organizations)} organizations and ${formatInt(totals.sources)} sources are loaded.`
              : ""}
          </p>
          <button
            type="button"
            className="btn"
            disabled={busy !== null}
            onClick={() =>
              run(
                "load",
                () => load({ workspaceId }),
                "Snapshot load started. See Discover for progress.",
              )
            }
          >
            {busy === "load" ? "Starting…" : "Load or refresh snapshot"}
          </button>
          <p className="muted small">Loading again updates records and never adds duplicates.</p>
        </Section>
        <Section id="reg" title="Search OpenAlex for more" tone="panel">
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                "reg",
                () => registry({ workspaceId, type: type as "company", limit }),
                "Search started. See Discover for progress.",
              );
            }}
          >
            <Select
              name="Institution type"
              value={type}
              onChange={setType}
              options={["company", "education", "facility", "nonprofit"].map((v) => ({
                value: v,
                label: human(v),
              }))}
            />
            <label className="field">
              <span>How many to check</span>
              <input
                type="number"
                min={1}
                max={25}
                value={limit}
                onChange={(e) => setLimit(Math.min(25, Math.max(1, Number(e.target.value))))}
              />
            </label>
            <button type="submit" className="btn" disabled={busy !== null}>
              {busy === "reg" ? "Starting…" : "Search live"}
            </button>
          </form>
        </Section>
      </div>
      <Section id="dups" title="Possible duplicates">
        {!candidates ? (
          <Loading what="duplicates" />
        ) : candidates.length ? (
          <ul className="sources">
            {candidates.map((c) => (
              <li key={c._id}>
                <header>
                  <h3>
                    <OrgLink id={c.a.id} name={c.a.name} /> and{" "}
                    <OrgLink id={c.b.id} name={c.b.name} />
                  </h3>
                  <p className="sub">
                    {c.reason}.{" "}
                    {[c.a, c.b]
                      .map(
                        (o) =>
                          `${o.name}: ${o.country ?? "country unknown"}, ${o.domain ?? "no website"}, ${o.sourceCount} sources`,
                      )
                      .join(". ")}
                    .
                  </p>
                </header>
                <div className="row">
                  {[c.a, c.b].map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className="btn btn-sm"
                      disabled={busy !== null}
                      onClick={() => {
                        if (confirm(`Merge both records into ${o.name}?`))
                          void run(
                            c._id,
                            () => decide({ workspaceId, candidateId: c._id, keep: o.id }),
                            "Records merged",
                          );
                      }}
                    >
                      Merge into {o.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy !== null}
                    onClick={() =>
                      run(
                        c._id,
                        () => decide({ workspaceId, candidateId: c._id, keep: null }),
                        "Kept as separate organizations",
                      )
                    }
                  >
                    They are different
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No duplicates are waiting for a decision.</p>
        )}
      </Section>
    </>
  );
}

function Budget() {
  const { workspaceId, isAdmin } = useWorkspace();
  const s = useQuery(api.settings.get, { workspaceId });
  const save = useMutation(api.settings.setBudget);
  const { busy, run, feedback } = useTask();
  if (!s) return <Loading what="budget" />;
  const b = s.budget;
  return (
    <div className="grid-2">
      <Section id="use" title="Usage" tone="panel">
        <dl className="counts">
          <div>
            <dt>Spent</dt>
            <dd className="num">{formatUsd(b.spentMicros)}</dd>
          </div>
          <div>
            <dt>Held for running calls</dt>
            <dd className="num">{formatUsd(b.reservedMicros)}</dd>
          </div>
          <div>
            <dt>Limit</dt>
            <dd className="num">{formatUsd(b.limitMicros)}</dd>
          </div>
          <div>
            <dt>AI runs</dt>
            <dd className="num">
              {b.realRunsStarted} of {b.realRunsLimit}
            </dd>
          </div>
        </dl>
        <Notice
          compact
          title={
            !s.modelAvailable
              ? "No OpenAI key is set. Research uses rules only and costs nothing."
              : s.aiLimit
                ? `${s.aiLimit}. Research uses rules only until you raise it.`
                : `The seven research agents use ${RESEARCH_MODEL_NAME}. A run costs a few cents.`
          }
        />
      </Section>
      <Section id="lim" title="Limits" tone="panel">
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(
              "save",
              () =>
                save({
                  workspaceId,
                  limitUsd: Number(f.get("usd")),
                  runLimit: Number(f.get("runs")),
                }),
              "Limits saved",
            );
          }}
        >
          {feedback}
          <label className="field">
            <span>Spending limit (USD)</span>
            <input
              name="usd"
              type="number"
              min={0}
              step="0.5"
              defaultValue={b.limitMicros / 1e6}
              disabled={!isAdmin}
            />
          </label>
          <label className="field">
            <span>AI run limit</span>
            <input
              name="runs"
              type="number"
              min={0}
              defaultValue={b.realRunsLimit}
              disabled={!isAdmin}
            />
          </label>
          {isAdmin ? (
            <button type="submit" className="btn btn-primary" disabled={busy !== null}>
              Save limits
            </button>
          ) : (
            <p className="muted">Only an admin can change limits.</p>
          )}
        </form>
      </Section>
    </div>
  );
}

function Members() {
  const { workspaceId } = useWorkspace();
  const rows = useQuery(api.memberships.list, { workspaceId });
  const save = useMutation(api.memberships.setRoles);
  const { busy, run, feedback } = useTask();
  const [subject, setSubject] = useState("");
  type Role = (typeof ROLES)[number];
  if (!rows) return <Loading what="members" />;
  return (
    <>
      {feedback}
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Member</th>
              {ROLES.map((r) => (
                <th key={r}>{human(r)}</th>
              ))}
              <th>Active</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.subject}>
                <td className="wrap-any">{m.subject.split("|").at(-1)}</td>
                {ROLES.map((r) => (
                  <td key={r}>
                    <input
                      type="checkbox"
                      aria-label={`${human(r)} role for ${m.subject.split("|").at(-1)}`}
                      checked={m.roles.includes(r)}
                      disabled={busy !== null}
                      onChange={(e) =>
                        run(
                          m.subject,
                          () =>
                            save({
                              workspaceId,
                              subject: m.subject,
                              active: m.active,
                              roles: (e.target.checked
                                ? [...m.roles, r]
                                : m.roles.filter((x) => x !== r)) as Role[],
                            }),
                          "Roles saved",
                        )
                      }
                    />
                  </td>
                ))}
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Active: ${m.subject.split("|").at(-1)}`}
                    checked={m.active}
                    disabled={busy !== null}
                    onChange={(e) =>
                      run(
                        m.subject,
                        () =>
                          save({
                            workspaceId,
                            subject: m.subject,
                            active: e.target.checked,
                            roles: m.roles as Role[],
                          }),
                        "Saved",
                      )
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="launch"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            "add",
            async () => {
              await save({
                workspaceId,
                subject: subject.trim(),
                active: true,
                roles: ["analyst"],
              });
              setSubject("");
            },
            "Member added as analyst",
          );
        }}
      >
        <label className="field grow">
          <span>Add a member by sign-in identifier</span>
          <input required value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <button type="submit" className="btn" disabled={busy !== null}>
          Add member
        </button>
      </form>
      <p className="muted small">
        A new user sees their identifier after signing in for the first time.
      </p>
    </>
  );
}

function Log() {
  const { workspaceId } = useWorkspace();
  const rows = useQuery(api.dashboard.activity, { workspaceId });
  if (!rows) return <Loading what="activity log" />;
  if (!rows.length)
    return (
      <EmptyState title="Nothing recorded yet">
        Changes, approvals and runs are listed here.
      </EmptyState>
    );
  return (
    <>
      <h2 className="sr-only">Activity log</h2>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>When</th>
              <th>What</th>
              <th>On</th>
              <th>Details</th>
              <th>Who</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r._id}>
                <td className="nowrap">{formatTimestamp(r.at)}</td>
                <td>{human(r.action.replace(/[._]/g, " "))}</td>
                <td className="wrap-anywhere">{r.target}</td>
                <td className="wrap-anywhere">{r.details}</td>
                <td>{r.actor}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function SettingsPage() {
  const { isAdmin } = useWorkspace();
  const { get, set } = useUrlState();
  const view = VIEWS.find((v) => v.value === get("tab"))?.value ?? "catalog";
  return (
    <>
      <PageHeader
        title="Settings"
        sub="What the app knows about Axon, where its data comes from, and what it did."
      />
      <Segments
        label="Settings section"
        value={view}
        onChange={(v) => set({ tab: v })}
        options={VIEWS.filter((v) => isAdmin || v.value !== "members")}
      />
      <div className="tab-body">
        {view === "catalog" ? (
          <Catalog />
        ) : view === "data" ? (
          <Data />
        ) : view === "budget" ? (
          <Budget />
        ) : view === "accuracy" ? (
          <Evaluation />
        ) : view === "log" ? (
          <Log />
        ) : isAdmin ? (
          <Members />
        ) : (
          <EmptyState title="Admins only">Ask an admin to manage members.</EmptyState>
        )}
      </div>
    </>
  );
}
