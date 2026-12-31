"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Download } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { demoToSend } from "../../domain/examples";
import { buildFilm, type Film, type FilmOpportunity, filmMatches } from "../../domain/film";
import { SCRIPTS } from "../../domain/film-script";
import { saveBlob, slug } from "../_lib/csv";
import { CannotExport, exportFilm } from "./film/export";
import { Player } from "./film/Player";
import { Section } from "./kit";
import { Loading, orgHref, Select } from "./studio";
import { TheirPage } from "./TheirPage";
import { Notice, Spinner } from "./ui";
import { useWorkspace } from "./Workspace";

type Data = FunctionReturnType<typeof api.organizations.get>;

/** The two-minute video for this company, built from its own sources, and the page it goes on. No match, no video. */
export function FilmPlayer({ data }: { data: Data }) {
  const { workspaceId } = useWorkspace();
  const demos = useQuery(api.demos.get, { workspaceId, organizationId: data.org._id });
  const [picked, setPicked] = useState("");
  const matches = filmMatches(data.org.disposition, data.opportunities);
  const match = matches.find((o) => o.capabilityKey === picked) ?? matches[0];
  // The demo can change once their papers are read, and that would restart a video that is playing.
  const reading = Boolean(demos?.check?.running);
  // The page gets new objects whenever anything changes. Only a real change may restart the video.
  const inputs =
    match && demos && !reading
      ? JSON.stringify({
          company: data.org.name,
          opportunity: {
            capabilityKey: match.capabilityKey,
            observed: match.observed.map(({ excerpt, sourceKey }) => ({ excerpt, sourceKey })),
            value: match.value,
          } satisfies FilmOpportunity,
          sources: data.sources.map(({ key, title, url, sourceType, publishedAt }) => ({
            key,
            title,
            url,
            sourceType,
            publishedAt,
          })),
          demo: demoToSend(match.capabilityKey, demos.matches),
        })
      : null;
  const film = useMemo(() => (inputs ? buildFilm(JSON.parse(inputs)) : null), [inputs]);
  if (!match) return <TheirPage organizationId={data.org._id} capabilityKey={null} />;
  return (
    <div className="film-card no-print">
      <Section
        id="film"
        title="Demo video"
        action={
          matches.length > 1 ? (
            <Select
              name="Workflow"
              value={match.capabilityKey}
              onChange={setPicked}
              options={matches.map((o) => {
                const spoken = SCRIPTS[o.capabilityKey]?.spoken ?? o.title;
                return {
                  value: o.capabilityKey,
                  label: spoken.charAt(0).toUpperCase() + spoken.slice(1),
                };
              })}
            />
          ) : null
        }
      >
        {film ? (
          <Player
            key={inputs}
            film={film}
            tools={(captions, sound) => <SaveFilm film={film} captions={captions} sound={sound} />}
            note={
              film.own ? (
                "Time and money use the numbers entered for this team."
              ) : (
                <>
                  Time and money are examples.{" "}
                  <Link className="link" href={orgHref(data.org._id, "match")} scroll={false}>
                    Enter this team's numbers
                  </Link>{" "}
                  to replace them.
                </>
              )
            }
          />
        ) : reading ? (
          <p className="loading" role="status">
            <Spinner /> Reading their papers to pick the demo that fits.
          </p>
        ) : (
          <Loading what="video" />
        )}
      </Section>
      <TheirPage organizationId={data.org._id} capabilityKey={match.capabilityKey} />
    </div>
  );
}

/** Makes the file on this computer. Nothing is uploaded or sent. */
function SaveFilm({
  film,
  captions,
  sound,
}: {
  film: Film;
  captions: boolean;
  sound: () => Promise<AudioBuffer>;
}) {
  const making = useRef<AbortController | null>(null);
  const [share, setShare] = useState<number | null>(null);
  const [saved, setSaved] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => () => making.current?.abort(), []);

  async function save() {
    const abort = new AbortController();
    making.current = abort;
    setSaved("");
    setProblem("");
    setShare(0);
    try {
      const { blob, extension } = await exportFilm(film, await sound(), {
        captions,
        signal: abort.signal,
        onProgress: setShare,
      });
      saveBlob(`${slug(film.company)}-${slug(film.script.spoken)}-axon-demo${extension}`, blob);
      setSaved(`Video saved, ${Math.max(1, Math.round(blob.size / 1e6))} MB.`);
    } catch (e) {
      if (!abort.signal.aborted)
        setProblem(
          e instanceof CannotExport
            ? e.message
            : "The video file couldn't be made. Check your connection, then try again.",
        );
    }
    setShare(null);
  }

  const percent = Math.round((share ?? 0) * 100);
  return (
    <div className="film-save">
      {share === null ? (
        <button type="button" className="btn btn-primary" onClick={() => void save()}>
          <Download size={14} aria-hidden /> Download video
        </button>
      ) : (
        <>
          <span
            className="film-progress"
            role="progressbar"
            aria-label="Making the video"
            aria-valuenow={percent}
          >
            <span style={{ transform: `scaleX(${share})` }} />
          </span>
          <span className="num">{percent}%</span>
          <button type="button" className="btn btn-sm" onClick={() => making.current?.abort()}>
            Cancel
          </button>
        </>
      )}
      <span className="sub" role="status">
        {share !== null
          ? "Making the video. Keep this page open."
          : saved || "Attach it to the message below. Check the quotes first."}
      </span>
      {problem ? <Notice tone="error" title={problem} compact /> : null}
    </div>
  );
}
