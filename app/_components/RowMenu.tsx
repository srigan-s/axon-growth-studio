"use client";

import { MoreHorizontal } from "lucide-react";
import styles from "./RowMenu.module.css";

/**
 * A compact "More" menu for one row's secondary actions. A native details element keeps it keyboard and
 * screen-reader friendly without a new dependency. Primary actions stay visible outside the menu.
 */
export function RowMenu({
  label,
  items,
}: {
  label: string;
  items: { label: string; onSelect: () => void; disabled?: boolean }[];
}) {
  if (items.length === 0) return null;
  return (
    <details className={styles.menu}>
      <summary aria-label={label} className="btn btn-sm">
        <MoreHorizontal size={16} aria-hidden />
      </summary>
      <ul className={styles.list}>
        {items.map((i) => (
          <li key={i.label}>
            <button
              type="button"
              disabled={i.disabled === true}
              onClick={(ev) => {
                ev.currentTarget.closest("details")?.removeAttribute("open");
                i.onSelect();
              }}
            >
              {i.label}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
