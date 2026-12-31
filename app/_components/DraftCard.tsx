"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, Copy, Download } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { api } from "../../convex/_generated/api";
import { RESEARCH_MODEL_NAME } from "../../domain/budget";
import { human } from "../../domain/stages";
import { download, slug } from "../_lib/csv";
import { formatTimestamp } from "../_lib/format";
import { StatusBadge, useTask } from "./studio";
import { Notice } from "./ui";
import { useWorkspace } from "./Workspace";

type Row = FunctionReturnType<typeof api.outreach.list>[number];
type Issue = { rule: string; message: string };

/** One outreach draft with its review controls. Nothing here sends a message. */
export function DraftCard({
  draft: d,
  orgName,
  title,
  href,
  issues,
  first,
}: {
  draft: Omit<Row, "orgName">;
  orgName: string;
  title: string;
  href?: string;
  issues?: Issue[];
  first: boolean;
}) {
  const { workspaceId, roles } = useWorkspace();
  const can = {
    edit: roles.includes("analyst") || roles.includes("admin"),
    review: roles.includes("reviewer"),
  };
  const edit = useMutation(api.outreach.edit);
  const submit = useMutation(api.outreach.submit);
  const decide = useMutation(api.outreach.decide);
  const exported = useMutation(api.outreach.markExported);
  const { busy, run, feedback } = useTask();
  const [form, setForm] = useState<{ subject: string; body: string } | null>(null);
  const [note, setNote] = useState("");
  const head = useId();
  const args = { workspaceId, draftId: d._id };
  const text = `To: ${d.recipient ?? "[choose a recipient]"}\nSubject: ${d.subject}\n\n${d.body}\n`;
  const ready = d.status === "approved" || d.status === "exported";
  const judge = (decision: "approved" | "rejected") =>
    run(
      decision,
      () => decide({ ...args, decision, contentHash: d.contentHash, note: note.trim() || null }),
      decision === "approved" ? "Approved. Nothing was sent." : "Rejected",
    );
  return (
    <article className="panel draft" aria-labelledby={head}>
      <details name="drafts" open={first}>
        <summary>
          <h3 id={head}>{title}</h3>
          <span className="sub">{d.subject}</span>
          <StatusBadge status={d.status} />
        </summary>
        {feedback}
        {form ? (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                "save",
                async () => {
                  await edit({ ...args, ...form });
                  setForm(null);
                },
                "Draft saved. It needs review again.",
              );
            }}
          >
            <label className="field">
              <span>Subject</span>
              <input
                required
                maxLength={400}
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Message</span>
              <textarea
                required
                rows={14}
                maxLength={8000}
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
              />
            </label>
            <div className="row">
              <button type="submit" className="btn btn-primary" disabled={busy !== null}>
                Save draft
              </button>
              <button type="button" className="btn" onClick={() => setForm(null)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="letter">
            <p className="sub">To: {d.recipient ?? "No recipient chosen"}</p>
            <p className="letter-subject">{d.subject}</p>
            <div className="letter-body">{d.body}</div>
          </div>
        )}
        {d.origin === "model" && !form ? (
          <p className="muted small">
            Written by {RESEARCH_MODEL_NAME} from their own work, and checked by code. You decide if
            it goes out.
          </p>
        ) : null}
        {issues?.length && !ready ? (
          <Notice tone="warning" title="Fix before review">
            <ul>
              {issues.map((i) => (
                <li key={i.rule + i.message}>{i.message}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {d.reviewNote ? <Notice compact title={`Note: ${d.reviewNote}`} /> : null}
        {form ? null : (
          <div className="row draft-foot">
            {(d.status === "draft" || d.status === "rejected") && can.edit ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy !== null || Boolean(issues?.length)}
                onClick={() => run("submit", () => submit(args), "Sent for review")}
              >
                Submit for review
              </button>
            ) : null}
            {d.status === "pending_review" ? (
              can.review ? (
                <>
                  <label className="field grow">
                    <span>Review note (required to reject)</span>
                    <input
                      value={note}
                      maxLength={1000}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy !== null}
                    onClick={() => judge("approved")}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy !== null || !note.trim()}
                    onClick={() => judge("rejected")}
                  >
                    Reject
                  </button>
                </>
              ) : (
                <span className="muted">Waiting for someone with the reviewer role.</span>
              )
            ) : null}
            {ready ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy !== null}
                  onClick={() =>
                    run(
                      "copy",
                      async () => {
                        await navigator.clipboard.writeText(text);
                        await exported(args);
                      },
                      "Copied. Send it yourself from your own account.",
                    )
                  }
                >
                  {d.status === "exported" ? (
                    <Check size={14} aria-hidden />
                  ) : (
                    <Copy size={14} aria-hidden />
                  )}{" "}
                  Copy message
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy !== null}
                  onClick={() =>
                    run("download", async () => {
                      download(`${slug(orgName)}-${slug(d.kind)}.txt`, text, "text/plain");
                      await exported(args);
                    })
                  }
                >
                  <Download size={14} aria-hidden /> Download
                </button>
              </>
            ) : null}
            {can.edit ? (
              <button
                type="button"
                className="btn"
                disabled={busy !== null}
                onClick={() => setForm({ subject: d.subject, body: d.body })}
              >
                Edit
              </button>
            ) : null}
            <span className="sub push">
              {href ? (
                <>
                  <Link href={href}>Open organization</Link>
                  {" · "}
                </>
              ) : null}
              Updated {formatTimestamp(d.updatedAt)}
            </span>
          </div>
        )}
      </details>
    </article>
  );
}
