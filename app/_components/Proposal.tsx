"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, Copy, Download, FileText, Pencil, Printer, RefreshCw } from "lucide-react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { DISCLAIMER, proposalMarkdown } from "../../domain/architect";
import { download, slug } from "../_lib/csv";
import { formatTimestamp } from "../_lib/format";
import { Prose, useTask } from "./studio";
import { EmptyState } from "./ui";
import { useWorkspace } from "./Workspace";

type Data = FunctionReturnType<typeof api.organizations.get>;

export function Proposal({ data }: { data: Data }) {
  const { workspaceId } = useWorkspace();
  const generate = useMutation(api.outreach.generateProposal);
  const save = useMutation(api.outreach.editProposalSection);
  const { busy, run, feedback } = useTask();
  const [edit, setEdit] = useState<{ key: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const p = data.proposal;
  const organizationId = data.org._id;
  const make = () =>
    run("make", () => generate({ workspaceId, organizationId }), "Proposal written");
  if (!p)
    return (
      <>
        {feedback}
        <EmptyState
          title="No pilot proposal yet"
          icon={<FileText size={22} aria-hidden />}
          action={
            data.opportunities.length ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy !== null}
                onClick={make}
              >
                Write proposal
              </button>
            ) : null
          }
        >
          {data.opportunities.length
            ? "Build one from the evidence and opportunities already collected."
            : "Run research first. A proposal needs at least one opportunity backed by evidence."}
        </EmptyState>
      </>
    );
  const md = proposalMarkdown(p, new Date(p.at).toISOString().slice(0, 10));
  return (
    <>
      {feedback}
      <div className="row no-print">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => download(`${slug(data.org.name)}-axon-pilot.md`, md, "text/markdown")}
        >
          <Download size={14} aria-hidden /> Download Markdown
        </button>
        <button type="button" className="btn" onClick={() => window.print()}>
          <Printer size={14} aria-hidden /> Print or save as PDF
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            run("copy", async () => {
              await navigator.clipboard.writeText(md);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}{" "}
          {copied ? "Copied" : "Copy"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy !== null}
          onClick={() => {
            if (
              p.origin !== "edited" ||
              confirm(
                "Write a new version from current evidence? Your edited version is kept in the history.",
              )
            )
              void make();
          }}
        >
          <RefreshCw size={14} aria-hidden /> Regenerate
        </button>
        <span className="sub push">
          Version {p.version}, {p.origin}, {formatTimestamp(p.at)}
        </span>
      </div>
      <article className="brief-doc paper">
        <h2>{p.title}</h2>
        <p className="paper-note">{DISCLAIMER}</p>
        {p.sections.map((s, i) => (
          <section key={s.key}>
            <h3>
              {i + 1}. {s.title}
              {edit?.key === s.key ? null : (
                <button
                  type="button"
                  className="icon-btn no-print"
                  aria-label={`Edit ${s.title}`}
                  onClick={() => setEdit({ key: s.key, body: s.body })}
                >
                  <Pencil size={14} aria-hidden />
                </button>
              )}
            </h3>
            {edit?.key === s.key ? (
              <form
                className="form no-print"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    "save",
                    async () => {
                      await save({ workspaceId, organizationId, version: p.version, ...edit });
                      setEdit(null);
                    },
                    "Saved as a new version",
                  );
                }}
              >
                <label className="field">
                  <span className="sr-only">{s.title}</span>
                  <textarea
                    rows={10}
                    maxLength={12000}
                    required
                    value={edit.body}
                    onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                  />
                </label>
                <div className="row">
                  <button type="submit" className="btn btn-primary" disabled={busy !== null}>
                    Save
                  </button>
                  <button type="button" className="btn" onClick={() => setEdit(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <Prose text={s.body} />
            )}
          </section>
        ))}
      </article>
    </>
  );
}
