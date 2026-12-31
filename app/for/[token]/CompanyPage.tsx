"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ExternalLink, Eye } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import { buildFilm } from "../../../domain/film";
import { progress } from "../../../domain/plans";
import { PRICING } from "../../../domain/published";
import { CustomerShell, Foot, NotOpen, Opening } from "../../_components/CustomerShell";
import { Player } from "../../_components/film/Player";
import { Picture, Section } from "../../_components/kit";
import { PlanSteps } from "../../_components/PlanSteps";
import { External } from "../../_components/ui";
import { formatDay } from "../../_lib/format";
import { Answer } from "./Answer";
import { Helper } from "./Helper";
import { usePreview, useVisit, type Visit } from "./visit";

type Page = NonNullable<FunctionReturnType<typeof api.pages.read>>;
type Shown = Page & { about: Page["about"] & { plan: ReturnType<typeof progress> } };

function Content({ page, visit }: { page: Shown; visit: Visit }) {
  const { about } = page;
  // A film is rebuilt only when what it shows changes, so an answer or a question never restarts it.
  const inputs = JSON.stringify(page.film);
  const film = useMemo(() => buildFilm(JSON.parse(inputs) as Page["film"]), [inputs]);
  const picture = film.demo?.demo.image;
  return (
    <>
      <div className="for-main">
        <header>
          <h1>Axon for {film.company}</h1>
          <p className="told-lead">
            Here is a two-minute video about your work, made from what you have published.
          </p>
        </header>
        <section className="for-film" aria-label="Video">
          <Player
            key={inputs}
            yours
            film={film}
            note={
              film.own
                ? "Time and money use the numbers entered for your team."
                : "Time and money are examples, not your real numbers."
            }
          />
          <p className="sub for-turn">Turn your phone sideways for a bigger picture.</p>
        </section>
        {about.demo ? (
          <Section title="An Axon demo that fits your work" id="demo">
            <div className="for-demo">
              {picture ? <Picture src={picture} /> : null}
              <div>
                <h3>{about.demo.title}</h3>
                <p>{about.demo.shows}</p>
                {about.demo.reason ? (
                  <p>
                    <strong>Why this one:</strong> {about.demo.reason}
                  </p>
                ) : null}
                <a
                  className="btn btn-primary"
                  href={about.demo.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Open the demo <ExternalLink size={15} aria-hidden />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
            </div>
          </Section>
        ) : null}
        <Answer visit={visit} />
        <Section title={about.plan ? "Where you are" : "What happens if you say yes"} id="steps">
          <PlanSteps now={about.plan} />
          <p className="sub">
            You can stop after any step. Mirror Physics doesn't publish what the paid ones cost. See{" "}
            <External href={PRICING.url}>its pricing page</External>.
          </p>
        </Section>
      </div>
      <Helper starts={page.starts} visit={visit} />
      <Foot>It closes {formatDay(page.closesAt)}.</Foot>
    </>
  );
}

const Theirs = ({ token, page }: { token: string; page: Shown }) => (
  <Content page={page} visit={useVisit(token)} />
);

function Preview({ page }: { page: Shown }) {
  const visit = usePreview(page.about);
  return (
    <>
      <p className="for-preview">
        <Eye size={16} aria-hidden /> Preview. Nothing here is saved or counted.
      </p>
      <Content page={page} visit={visit} />
    </>
  );
}

function Loaded({ token, preview }: { token: string; preview: boolean }) {
  const found = useQuery(api.pages.read, { token });
  const [now] = useState(() => Date.now());
  if (found === undefined) return <Opening />;
  if (!found) return <NotOpen />;
  const page = { ...found, about: { ...found.about, plan: progress(found.dates, now) } };
  return preview ? <Preview page={page} /> : <Theirs token={token} page={page} />;
}

/** What the company we want to work with sees. No account, and nothing about how we score companies. */
export function CompanyPage({ token, preview }: { token: string; preview: boolean }) {
  return (
    <CustomerShell className="for-page">
      <Loaded token={token} preview={preview} />
    </CustomerShell>
  );
}
