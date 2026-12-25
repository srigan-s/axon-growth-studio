import type { Restriction } from "../../domain/research/availability";

/** Every active research restriction, each with its own cause. Nothing is summarised away. */
export function RestrictionList({ restrictions }: { restrictions: Restriction[] }) {
  return (
    <ul className="restrictions">
      {restrictions.map((r) => (
        <li key={r.code}>
          <strong>{r.title}.</strong> <span className="sub">{r.detail}</span>
        </li>
      ))}
    </ul>
  );
}
