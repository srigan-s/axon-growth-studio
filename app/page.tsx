import { auth } from "@clerk/nextjs/server";
import { ArrowRight, Building2, Check, Compass, FileText, Target } from "lucide-react";
import Link from "next/link";
import { localAuth } from "./_lib/authMode";
import styles from "./landing.module.css";

const workflow = ["Discover", "Research", "Qualify", "Engage"];

function Brand() {
  return (
    <span className={styles.brand}>
      <span className={styles.brandMark} aria-hidden="true">
        <Compass size={24} strokeWidth={2.2} />
      </span>
      <span>
        <span className={styles.brandName}>Axon Growth Studio</span>
        <span className={styles.brandSub}>Preclinical customer discovery</span>
      </span>
    </span>
  );
}

function ProductPreview() {
  return (
    <figure className={styles.preview} aria-label="Illustrative product preview">
      <div className={styles.glow} aria-hidden="true" />
      <div className={`${styles.productCard} ${styles.researchCard}`}>
        <div className={styles.cardHeading}>
          <span className={styles.iconTile}>
            <FileText size={23} />
          </span>
          <strong>Research findings</strong>
        </div>
        {["one", "two"].map((row) => (
          <div className={styles.findingRow} key={row}>
            <span className={styles.verified}>
              <Check size={15} strokeWidth={3} />
            </span>
            <span
              className={`${styles.findingLine} ${row === "two" ? styles.findingLineShort : ""}`}
            />
          </div>
        ))}
      </div>
      <div className={`${styles.productCard} ${styles.profileCard}`}>
        <div className={styles.cardHeading}>
          <span className={styles.iconTile}>
            <Building2 size={24} />
          </span>
          <strong>Organization profile</strong>
        </div>
        <div className={styles.profileMetrics}>
          <div
            className={styles.donut}
            role="img"
            aria-label="Illustrative observed fit: 70 out of 100"
          >
            <svg className={styles.donutSvg} viewBox="0 0 120 120" aria-hidden="true">
              <circle className={styles.donutTrack} cx="60" cy="60" r="48" />
              <circle className={styles.donutValue} cx="60" cy="60" r="48" pathLength="100" />
            </svg>
            <span className={styles.donutText}>
              <strong>70</strong>
              <small>Observed fit</small>
            </span>
          </div>
          <div className={styles.metricDivider} />
          <div className={styles.coverage}>
            <span>Evidence coverage</span>
            <strong>60%</strong>
            <span className={styles.coverageTrack} aria-hidden="true">
              <span className={styles.coverageValue} />
            </span>
          </div>
        </div>
      </div>
      <div className={`${styles.productCard} ${styles.opportunitiesCard}`}>
        <div className={styles.cardHeading}>
          <span className={styles.iconTile}>
            <Target size={23} />
          </span>
          <strong>Opportunities</strong>
        </div>
        {["one", "two"].map((row) => (
          <div className={styles.opportunityRow} key={row}>
            <span />
            <i className={row === "two" ? styles.opportunityShort : undefined} />
          </div>
        ))}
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
        <Brand />
        <Link className={styles.signIn} href={destination}>
          {signedIn ? "Open" : "Sign in"}
        </Link>
      </header>
      <main>
        <section className={styles.hero} aria-labelledby="landing-title">
          <div className={styles.heroCopy}>
            <p className={`${styles.eyebrow} ${styles.enterOne}`}>
              <span aria-hidden="true" />
              Customer discovery for preclinical research
            </p>
            <h1 id="landing-title" className={`${styles.title} ${styles.enterTwo}`}>
              Growth begins
              <br />
              with <em>knowing.</em>
            </h1>
            <p className={`${styles.lede} ${styles.enterThree}`}>
              Find the research teams that Axon could help, see the public evidence behind every
              score, and turn it into a pilot worth discussing.
            </p>
            <div className={`${styles.actions} ${styles.enterFour}`}>
              <Link className={styles.cta} href={destination}>
                Open the studio <ArrowRight size={21} aria-hidden="true" />
              </Link>
              <p className={styles.attribution}>
                <span>An independent engineering demonstration.</span>
                <strong>Not a Mirror Physics product.</strong>
              </p>
            </div>
          </div>
          <ProductPreview />
        </section>
        <section className={styles.workflow} aria-label="Axon Growth Studio workflow">
          <ol>
            {workflow.map((stage, index) => (
              <li key={stage}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <strong>{stage}</strong>
                {index < workflow.length - 1 ? <i aria-hidden="true" /> : null}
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
