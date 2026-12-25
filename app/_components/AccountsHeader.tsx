import Link from "next/link";
import { accountsRoutes } from "../_lib/accountsRoutes";
import styles from "./AccountsHeader.module.css";
import { PageHeader } from "./kit";

export function AccountsHeader({
  base,
  active,
}: {
  base: string;
  active: "discovery" | "prospects";
}) {
  const { discoveryHref, prospectsHref } = accountsRoutes(base);
  return (
    <>
      <PageHeader title="Accounts" eyebrow="Account intelligence" />
      <nav className={`tabs ${styles.navigation}`} aria-label="Accounts sections">
        <ul>
          <li>
            {active === "discovery" ? (
              <span className="tab tab-on" aria-current="page">
                Discovery
              </span>
            ) : (
              <Link href={discoveryHref} className="tab">
                Discovery
              </Link>
            )}
          </li>
          <li>
            {active === "prospects" ? (
              <span className="tab tab-on" aria-current="page">
                All prospects
              </span>
            ) : (
              <Link href={prospectsHref} className="tab">
                All prospects
              </Link>
            )}
          </li>
        </ul>
      </nav>
      <p className={styles.description}>
        {active === "discovery"
          ? "Surface promising accounts based on your acquisition strategy."
          : "Explore and filter the complete directory of healthcare organizations."}
      </p>
    </>
  );
}
