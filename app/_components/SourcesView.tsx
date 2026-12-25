"use client";

import {
  Building2,
  ChartNoAxesCombined,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  History,
  Users,
} from "lucide-react";
import { Fragment, type ReactNode, useId, useState } from "react";
import { formatTimestamp, safeHttpUrl } from "../_lib/format";
import type {
  DatasetSnapshotView,
  EnrichmentSourceView,
  SnapshotView,
  SourcesPageView,
} from "../_lib/view";
import { PageHeader } from "./kit";
import styles from "./SourcesView.module.css";
import { Badge, EmptyState, Notice, SnapshotStatusBadge } from "./ui";

const num = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US"));
type DatasetKey = "mssp_roster" | EnrichmentSourceView["datasetKey"];

const DATASETS = {
  mssp_roster: {
    name: "MSSP roster",
    icon: Building2,
    unit: "organizations",
    handling:
      "The 11 contact and address columns are discarded during parsing and never stored or logged.",
  },
  mssp_py2024_results: {
    name: "Financial and quality results",
    icon: ChartNoAxesCombined,
    unit: "ACO result records",
    handling: "The parser keeps only the allowed organization-level fields.",
  },
  mssp_participants: {
    name: "ACO participants",
    icon: Users,
    unit: "participant records",
    handling:
      "Only ACO IDs and participant legal names are read. Exact duplicates within each ACO are collapsed. Practice and site counts require separate verification.",
  },
} as const;

type DatasetRow = {
  key: DatasetKey;
  period: string;
  sourceUrl: string;
  pinnedSha256: string;
  snapshot: DatasetSnapshotView | null;
  latest: SnapshotView | null;
  count: number | null;
  organizationCount?: number | null;
  historicalCount?: number;
};

function failureLabel(s: SnapshotView): string {
  return s.failureKind === "validation" ? "Validation failed" : "Import failed";
}

function failureText(s: SnapshotView): string {
  return `${failureLabel(s)}${s.failureCode ? ` (${s.failureCode})` : ""}${s.failureMessage ? `. ${s.failureMessage}` : ""}`;
}

type MetadataField = { label: string; value: ReactNode };

function Metadata({ values }: { values: MetadataField[] }) {
  return (
    <dl className={styles.metadata}>
      {values.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SourceLink({ url }: { url: string }) {
  const href = safeHttpUrl(url);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" title={url}>
      View CMS source <ExternalLink size={12} aria-hidden />
    </a>
  ) : (
    url
  );
}

function SnapshotMetadata({
  snapshot,
  history,
}: {
  snapshot: DatasetSnapshotView;
  history?: boolean;
}) {
  const s = snapshot;
  const fields: MetadataField[] = [
    {
      label: "Provenance",
      value: s.provenanceKind === "original" ? "CMS file" : "Sanitized fixture",
    },
    { label: "Input SHA-256", value: <span className="mono">{s.inputSha256 ?? "—"}</span> },
  ];
  if (history) {
    fields.push(
      { label: "Expected SHA-256", value: <span className="mono">{s.expectedSha256}</span> },
      { label: "Activated", value: formatTimestamp(s.activatedAt) },
      { label: "Non-record rows", value: num(s.nonRecord) },
    );
  }
  if (s.provenanceKind === "original" && s.inputSha256 === s.expectedSha256) {
    fields.push({ label: "File integrity", value: "Checksum verified" });
  }
  if (s.originalSha256) {
    fields.push({
      label: "Original SHA-256",
      value: <span className="mono">{s.originalSha256}</span>,
    });
  }
  if (s.parserVersion) fields.push({ label: "Parser version", value: s.parserVersion });
  if (s.schemaHash)
    fields.push({ label: "Schema hash", value: <span className="mono">{s.schemaHash}</span> });
  if (s.bytes != null) fields.push({ label: "File size", value: `${num(s.bytes)} bytes` });
  if (s.retrievedAt != null)
    fields.push({ label: "Retrieved", value: formatTimestamp(s.retrievedAt) });
  return <Metadata values={fields} />;
}

function DatasetDetails({ dataset: d }: { dataset: DatasetRow }) {
  const snapshot = d.snapshot;
  const fields: MetadataField[] = [
    { label: "Source", value: <SourceLink url={d.sourceUrl} /> },
    { label: "Pinned CMS SHA-256", value: <span className="mono">{d.pinnedSha256}</span> },
  ];
  if (d.historicalCount !== undefined) {
    fields.push({ label: "Historical-only organizations", value: num(d.historicalCount) });
  }
  if (snapshot) {
    fields.push(
      { label: "Rows read", value: num(snapshot.rowsRead) },
      { label: "Accepted", value: num(snapshot.accepted) },
      { label: "Rejected", value: num(snapshot.rejected) },
      { label: "Exact duplicates", value: num(snapshot.duplicate) },
      { label: "Non-record rows", value: num(snapshot.nonRecord) },
    );
  }
  return (
    <div className={styles.detailGrid}>
      <div>
        <h3>{DATASETS[d.key].name} source and snapshot</h3>
        <Metadata values={fields} />
        {snapshot ? <SnapshotMetadata snapshot={snapshot} /> : null}
      </div>
      <div>
        <h3>Integrity and handling</h3>
        <ul className="plain">
          <li>Downloads are limited to approved hosts, with size and time limits.</li>
          <li>
            The pinned SHA-256 checks that the bytes match the expected file. Verification of its
            contents is a separate process.
          </li>
          <li>
            Invalid or conflicting records block activation. Any previous snapshot stays in use.
          </li>
          <li>{DATASETS[d.key].handling}</li>
        </ul>
        {d.latest?.status === "failed" ? (
          <p className={styles.failure}>{failureText(d.latest)}</p>
        ) : null}
      </div>
    </div>
  );
}

function DetailsButton({
  id,
  label,
  open,
  toggle,
}: {
  id: string;
  label: string;
  open: boolean;
  toggle: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.chevron}
      aria-label={label}
      aria-expanded={open}
      aria-controls={id}
      onClick={toggle}
    >
      <ChevronRight size={17} aria-hidden />
    </button>
  );
}

export function SourcesView({
  data,
  enrichment,
  canImport,
  importing,
  importError,
  onImport,
  busyDataset,
  onImportEnrichment,
}: {
  data: SourcesPageView | undefined;
  enrichment?: EnrichmentSourceView[] | undefined;
  canImport: boolean;
  importing: boolean;
  importError: string | null;
  onImport?: () => void;
  busyDataset?: string | null;
  onImportEnrichment?: (datasetKey: EnrichmentSourceView["datasetKey"]) => void;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const active = data?.activeSnapshot ?? null;
  const datasets: DatasetRow[] = [];
  if (data) {
    datasets.push({
      key: "mssp_roster",
      period: "PY2026",
      sourceUrl: data.sourceUrl,
      pinnedSha256: data.pinnedSha256,
      snapshot: active,
      latest: data.snapshots[0] ?? null,
      count: data.activeOrganizations,
      historicalCount: data.historicalOnlyOrganizations,
    });
  }
  for (const d of enrichment ?? []) {
    const s = d.activeSnapshot;
    const participants = d.datasetKey === "mssp_participants";
    datasets.push({
      key: d.datasetKey,
      period: d.period,
      sourceUrl: d.sourceUrl,
      pinnedSha256: d.pinnedSha256,
      snapshot: s,
      latest: d.latestSnapshot,
      count: participants ? (s?.accepted ?? null) : (s?.records ?? s?.accepted ?? null),
      organizationCount: participants ? (s?.records ?? null) : null,
    });
  }

  return (
    <div className={styles.page}>
      <PageHeader
        title="Data sources"
        eyebrow="Data infrastructure"
        actions={
          canImport && onImport ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={onImport}
              disabled={importing}
            >
              <Download size={14} aria-hidden />
              {importing
                ? "Starting import…"
                : active
                  ? "Re-check CMS roster"
                  : "Import CMS roster"}
            </button>
          ) : null
        }
      />
      {importError ? (
        <Notice tone="error" title="Import could not start">
          {importError}
        </Notice>
      ) : null}

      <section className={`card ${styles.card}`} aria-labelledby="active-datasets">
        <header className={styles.heading}>
          <h2 id="active-datasets">
            <Database size={22} aria-hidden /> Active datasets
          </h2>
        </header>
        <section
          className={`tbl-wrap ${styles.scroll}`}
          aria-label="Active datasets table"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the table horizontally.
          tabIndex={0}
        >
          <table
            className={`tbl ${styles.table} ${styles.datasets}`}
            aria-labelledby="active-datasets"
          >
            <thead>
              <tr>
                <th scope="col">Dataset</th>
                <th scope="col">Reporting period</th>
                <th scope="col">Records</th>
                <th scope="col">Status</th>
                <th scope="col">Activated</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {!data || !enrichment ? (
                <tr>
                  <td colSpan={6}>
                    <span className="skeleton" />
                    <span className="sr-only">Loading datasets</span>
                  </td>
                </tr>
              ) : null}
              {datasets.map((d) => {
                const { name, icon: Icon, unit } = DATASETS[d.key];
                const detailId = `${id}-${d.key}`;
                const open = expanded.has(detailId);
                const snapshot = d.snapshot;
                const status = snapshot?.status ?? d.latest?.status;
                const previewOnly =
                  snapshot?.provenanceKind === "sanitized_fixture" && snapshot.activatedAt === null;
                const key = d.key;
                const runImport =
                  key === "mssp_roster"
                    ? onImport
                    : onImportEnrichment && (() => onImportEnrichment(key));
                const busy = key === "mssp_roster" ? importing : busyDataset === key;
                const disabled = key === "mssp_roster" ? importing : busyDataset != null;
                return (
                  <Fragment key={key}>
                    <tr className={styles.row}>
                      <th scope="row">
                        <span className={styles.datasetName}>
                          <Icon size={28} strokeWidth={1.75} aria-hidden />
                          <span>{name}</span>
                        </span>
                      </th>
                      <td>{d.period}</td>
                      <td>
                        {d.count === null ? (
                          <span className="muted">—</span>
                        ) : (
                          <>
                            <span className="num">{num(d.count)}</span> {unit}
                          </>
                        )}
                        {d.organizationCount != null ? (
                          <span className="sub num">{num(d.organizationCount)} organizations</span>
                        ) : null}
                      </td>
                      <td>
                        {previewOnly ? (
                          <Badge tone="success">Fixture loaded</Badge>
                        ) : status ? (
                          <SnapshotStatusBadge status={status} />
                        ) : (
                          <Badge>No active snapshot</Badge>
                        )}
                        {d.latest?.status === "failed" && snapshot ? (
                          <span className={styles.failure}>Last import failed</span>
                        ) : null}
                      </td>
                      <td className="num">
                        {snapshot?.activatedAt != null ? (
                          formatTimestamp(snapshot.activatedAt)
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className={styles.actions}>
                          {canImport && runImport ? (
                            <button
                              type="button"
                              className={`btn btn-sm ${styles.recheck}`}
                              onClick={runImport}
                              disabled={disabled}
                              aria-label={`${snapshot ? "Re-check" : "Import"} ${name}`}
                            >
                              {busy ? "Starting…" : snapshot ? "Re-check" : "Import"}
                            </button>
                          ) : null}
                          <DetailsButton
                            id={detailId}
                            label={`Details for ${name}`}
                            open={open}
                            toggle={() => toggle(detailId)}
                          />
                        </div>
                      </td>
                    </tr>
                    <tr id={detailId} className={styles.detailRow} hidden={!open}>
                      <td colSpan={6}>{open ? <DatasetDetails dataset={d} /> : null}</td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </section>
      </section>

      <section className={`card ${styles.card}`} aria-labelledby="roster-history">
        <header className={styles.heading}>
          <h2 id="roster-history">
            <History size={22} aria-hidden /> Roster import history
          </h2>
        </header>
        <section
          className={`tbl-wrap ${styles.scroll}`}
          aria-label="Roster import history table"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the table horizontally.
          tabIndex={0}
        >
          <table
            className={`tbl ${styles.table} ${styles.history}`}
            aria-labelledby="roster-history"
          >
            <thead>
              <tr>
                <th scope="col">Started</th>
                <th scope="col">Status</th>
                <th scope="col" className="r">
                  Rows
                </th>
                <th scope="col" className="r">
                  Accepted
                </th>
                <th scope="col" className="r">
                  Rejected
                </th>
                <th scope="col" className="r">
                  Duplicates
                </th>
                <th scope="col">Source</th>
                <th scope="col">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data === undefined ? (
                <tr>
                  <td colSpan={8}>
                    <span className="skeleton" />
                    <span className="sr-only">Loading import history</span>
                  </td>
                </tr>
              ) : (
                data.snapshots.map((s) => {
                  const detailId = `${id}-snapshot-${s.key}`;
                  const open = expanded.has(detailId);
                  const started = formatTimestamp(s.createdAt);
                  return (
                    <Fragment key={s.key}>
                      <tr className={styles.row}>
                        <th scope="row" className="num">
                          {started}
                        </th>
                        <td>
                          <SnapshotStatusBadge status={s.status} />
                          {s.status === "failed" ? (
                            <span className={styles.failure}>{failureLabel(s)}</span>
                          ) : null}
                        </td>
                        <td className="r num">{num(s.rowsRead)}</td>
                        <td className="r num">{num(s.accepted)}</td>
                        <td className="r num">{num(s.rejected)}</td>
                        <td className="r num">{num(s.duplicate)}</td>
                        <td>
                          {s.provenanceKind === "original" ? "CMS file" : "Sanitized fixture"}
                        </td>
                        <td className="r">
                          <DetailsButton
                            id={detailId}
                            label={`Import details for ${started}`}
                            open={open}
                            toggle={() => toggle(detailId)}
                          />
                        </td>
                      </tr>
                      <tr id={detailId} className={styles.detailRow} hidden={!open}>
                        <td colSpan={8}>
                          {open ? (
                            <div className={styles.historyDetail}>
                              <h3>Snapshot details</h3>
                              {s.status === "failed" ? (
                                <p className={styles.failure}>{failureText(s)}</p>
                              ) : null}
                              <SnapshotMetadata snapshot={s} history />
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
        {data && data.snapshots.length === 0 ? (
          <EmptyState title="No imports yet">
            {canImport
              ? "Use “Import CMS roster” to load the current roster."
              : "An administrator needs to import the roster."}
          </EmptyState>
        ) : null}
      </section>
    </div>
  );
}
