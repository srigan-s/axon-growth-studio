import { auth } from "@clerk/nextjs/server";
import { Building2, Compass, FileText, Inbox, LayoutGrid, Search } from "lucide-react";
import Link from "next/link";
import { HexField } from "./_components/HexField";
import { localAuth } from "./_lib/authMode";
import styles from "./landing.module.css";

const workflow = [
  ["Discover", "Build a directory from publications, NIH grants and clinical trials."],
  ["Research", "Collect source passages and check that each one supports its finding."],
  ["Qualify", "Score fit across six dimensions. Missing evidence stays unknown."],
  ["Engage", "Propose a pilot and draft outreach that a person approves."],
] as const;

const navigation = [
  [LayoutGrid, "Overview"],
  [Building2, "Organizations"],
  [Search, "Discovery"],
  [FileText, "Research"],
  [Inbox, "Outreach"],
] as const;

const dimensions = [
  ["Scientific alignment", 90],
  ["Workflow compatibility", 75],
  ["Technical readiness", 60],
  ["Commercial timing", null],
] as const;

const evidence = [
  ["Trial registry", "Small-molecule program in phase 1"],
  ["Publication", "Docking used to rank a compound series"],
  ["Grant", "Funding for structure-based design"],
] as const;

function ProductPreview() {
  return (
    <figure className={styles.window} aria-label="Illustrative product preview with sample values">
      <div className={styles.side}>
        <span className={styles.dots} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <ul>
          {navigation.map(([Icon, label]) => (
            <li key={label} className={label === "Organizations" ? styles.sideOn : undefined}>
              <Icon size={14} aria-hidden="true" />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.main}>
        <div className={styles.titleBar}>
          <span>Example organization</span>
        </div>
        <div className={styles.panes}>
          <div className={styles.pane}>
            <p className={styles.paneTitle}>Qualification</p>
            <dl className={styles.totals}>
              <div>
                <dt>Observed fit</dt>
                <dd>
                  79<small>/100</small>
                </dd>
              </div>
              <div>
                <dt>Evidence coverage</dt>
                <dd>
                  60<small>%</small>
                </dd>
              </div>
            </dl>
            <ul className={styles.dimensions}>
              {dimensions.map(([label, value]) => (
                <li key={label}>
                  <span>{label}</span>
                  {value === null ? (
                    <em>Unknown</em>
                  ) : (
                    <>
                      <b aria-hidden="true">
                        <i style={{ width: `${value}%` }} />
                      </b>
                      <span className={styles.score}>{value}</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div className={`${styles.pane} ${styles.evidence}`}>
            <p className={styles.paneTitle}>Evidence</p>
            <ul>
              {evidence.map(([source, finding]) => (
                <li key={source}>
                  <span>{source}</span>
                  {finding}
                </li>
              ))}
            </ul>
            <p className={styles.question}>
              Ask first: which docking tools does the team use today, and who maintains them?
            </p>
          </div>
        </div>
      </div>
    </figure>
  );
}

export default async function HomePage() {
  const signedIn = localAuth || Boolean((await auth()).userId);
  const destination = signedIn ? "/overview" : "/sign-in?redirect_url=%2Foverview";
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <Compass size={18} />
          </span>
          Axon Growth Studio
        </span>
        <Link className={styles.signIn} href={destination}>
          {signedIn ? "Open" : "Sign in"}
        </Link>
      </header>
      <main>
        <section className={styles.hero} aria-labelledby="landing-title">
          <div className={styles.heroCopy}>
            <h1 id="landing-title" className={styles.title}>
              Growth begins with knowing
            </h1>
            <p className={styles.lede}>
              Find the research teams that Axon could help, see the public evidence behind every
              score, and turn it into a pilot worth discussing.
            </p>
            <div className={styles.actions}>
              <a className={styles.secondary} href="#workflow">
                How it works
              </a>
              <Link className={styles.cta} href={destination}>
                Open the studio
              </Link>
            </div>
            <p className={styles.notice}>
              An independent engineering demonstration. Not a Mirror Physics product.
            </p>
          </div>
          <HexField className={styles.art} />
        </section>
        <ProductPreview />
        <section id="workflow" className={styles.workflow} aria-labelledby="workflow-title">
          <h2 id="workflow-title">
            From public data to a pilot. <span>Every step keeps its sources.</span>
          </h2>
          <ol>
            {workflow.map(([stage, detail], index) => (
              <li key={stage}>
                <span className={styles.number}>{String(index + 1).padStart(2, "0")}</span>
                <h3>{stage}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className={styles.footer}>
        <p>Built on the Growth Studio design by Praveena Chenthooran</p>
        <p>Independent demonstration · Not affiliated with Mirror Physics or Beacon Health</p>
      </footer>
    </div>
  );
}
