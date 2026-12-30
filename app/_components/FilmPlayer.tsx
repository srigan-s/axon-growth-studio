"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  Captions,
  CaptionsOff,
  Download,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { DEMOS_READ, demoToSend } from "../../domain/examples";
import {
  buildFilm,
  captionAt,
  FILM_SECONDS,
  type Film,
  type FilmOpportunity,
  filmMatches,
} from "../../domain/film";
import { SCRIPTS, type SceneKey } from "../../domain/film-script";
import { PRICING, PUBLISHED } from "../../domain/published";
import { saveBlob, slug } from "../_lib/csv";
import { formatDate } from "../_lib/format";
import { hexagon } from "../_lib/hex";
import { forgetWidths, H, loadFont, W } from "./film/draw";
import { CannotExport, exportFilm } from "./film/export";
import { loadPicture } from "./film/picture";
import { drawFrame, FULL_TITLE } from "./film/scenes";
import { type Clock, createClock, mixSound } from "./film/sound";
import { Section } from "./kit";
import { External, Loading, orgHref, Select } from "./studio";
import { Notice, Spinner } from "./ui";
import { useWorkspace } from "./Workspace";

type Data = FunctionReturnType<typeof api.organizations.get>;

const CHAPTERS: readonly (readonly [SceneKey, string])[] = [
  ["evidence", "What they said"],
  ["today", "The work today"],
  ["axon", "The work with Axon"],
  ["demo", "A real Axon demo"],
  ["proof", "Published results"],
  ["time", "Time"],
  ["money", "Money"],
  ["pilot", "First pilot"],
];

const stamp = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** The two-minute video for this company, built from its own sources. It has nothing to show without a match. */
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
            score: match.score,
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
  if (!match) return null;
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
          <Player key={inputs} film={film} organizationId={data.org._id} />
        ) : reading ? (
          <p className="loading" role="status">
            <Spinner /> Reading their papers to pick the demo that fits.
          </p>
        ) : (
          <Loading what="video" />
        )}
      </Section>
    </div>
  );
}

function Player({ film, organizationId }: { film: Film; organizationId: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const at = useRef(0);
  const clock = useRef<Clock | null>(null);
  const mixing = useRef<Promise<AudioBuffer> | null>(null);
  const track = useRef<AudioBuffer | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "ended">("idle");
  const [scene, setScene] = useState<SceneKey>("open");
  const [caption, setCaption] = useState("");
  const [captions, setCaptions] = useState(true);
  const [loud, setLoud] = useState(true);
  const [silent, setSilent] = useState(false);
  /** Too small to read captions on the picture, so they go under it. */
  const [small, setSmall] = useState(false);

  const show = useCallback(
    (t: number) => {
      at.current = t;
      const ctx = canvas.current?.getContext("2d");
      const [first] = film.scenes;
      // The very first frame is empty, so the still picture before playing is the finished title.
      const frame = t === 0 && first ? first.end - 1 : t;
      if (ctx) drawFrame(ctx, film, frame, { captions: captions && !small });
      if (counter.current) counter.current.textContent = stamp(t);
      if (slider.current) {
        slider.current.value = String(t);
        slider.current.setAttribute("aria-valuetext", `${stamp(t)} of ${stamp(FILM_SECONDS)}`);
      }
      setScene(film.scenes.findLast((s) => t >= s.start)?.key ?? "open");
      setCaption(captionAt(film, t) ?? "");
    },
    [film, captions, small],
  );

  useEffect(() => {
    let current = true;
    const draw = () => {
      if (!current) return;
      forgetWidths();
      show(at.current);
    };
    loadFont().then(draw, draw);
    if (film.demo) void loadPicture(film.demo.demo.image).then(draw);
    return () => {
      current = false;
    };
  }, [film, show]);

  useEffect(() => {
    if (state !== "playing") return;
    let id = requestAnimationFrame(function tick() {
      const t = Math.min(clock.current?.time() ?? 0, FILM_SECONDS);
      show(t);
      if (t < FILM_SECONDS) {
        id = requestAnimationFrame(tick);
        return;
      }
      clock.current?.stop();
      setState("ended");
    });
    return () => cancelAnimationFrame(id);
  }, [state, show]);

  useEffect(() => {
    if (!canvas.current) return;
    const watch = new ResizeObserver(([e]) => setSmall((e?.contentRect.width ?? W) < 620));
    watch.observe(canvas.current);
    return () => watch.disconnect();
  }, []);

  useEffect(
    () => () => {
      clock.current?.close();
      clock.current = null;
    },
    [],
  );

  const sound = useCallback(() => {
    mixing.current ??= mixSound(film).catch((e) => {
      mixing.current = null;
      throw e;
    });
    return mixing.current;
  }, [film]);

  async function play() {
    clock.current ??= createClock();
    const running = clock.current;
    running.setVolume(loud);
    setState("loading");
    track.current = await sound().catch(() => null);
    if (clock.current !== running) return;
    setSilent(!track.current);
    if (!track.current) setCaptions(true);
    running.play(track.current, at.current < FILM_SECONDS ? at.current : 0);
    setState("playing");
  }
  function pause() {
    clock.current?.stop();
    setState("paused");
  }
  function seek(t: number) {
    const to = Math.min(FILM_SECONDS, Math.max(0, t));
    if (state === "playing") clock.current?.play(track.current, to);
    else if (state !== "loading") setState(to === 0 ? "idle" : "paused");
    show(to);
  }
  function jump(t: number) {
    seek(t);
    if (state !== "playing" && state !== "loading") void play();
  }

  const playing = state === "playing";
  const press = () => (playing ? pause() : void play());
  const order = film.scenes.map((s) => s.key);
  return (
    <>
      {silent ? (
        <Notice tone="warning" title="The sound didn't load." compact>
          The video plays with captions only.
        </Notice>
      ) : null}
      <div className="film">
        <div className="film-box" ref={box}>
          <div className="film-picture">
            <canvas
              ref={canvas}
              width={W}
              height={H}
              role="img"
              aria-label={`Video about ${film.script.spoken} at ${film.company}. The words are below.`}
            />
            {/* A bigger target for the mouse. The button in the bar does the same for everyone else. */}
            <button
              type="button"
              className="film-surface"
              tabIndex={-1}
              aria-hidden="true"
              disabled={state === "loading"}
              onClick={press}
            >
              {state === "idle" || state === "loading" ? (
                <span className="film-start">
                  <svg viewBox="0 0 80 80" aria-hidden="true">
                    <polygon points={hexagon(40, 40, 38)} />
                    {state === "idle" ? <path d="M33 26 55 40 33 54Z" /> : null}
                  </svg>
                  {state === "loading" ? <Spinner /> : null}
                  {/* White words, so only on the dark title. */}
                  {scene === "open" ? (
                    <span>{state === "loading" ? "Loading sound" : "Play, 2 minutes"}</span>
                  ) : null}
                </span>
              ) : null}
            </button>
          </div>
          {small && captions && state !== "idle" ? <p className="film-caption">{caption}</p> : null}
          <div className="film-bar">
            <button
              type="button"
              className="icon-btn"
              aria-label={playing ? "Pause" : state === "ended" ? "Play again" : "Play"}
              disabled={state === "loading"}
              onClick={press}
            >
              {playing ? (
                <Pause size={18} aria-hidden />
              ) : state === "ended" ? (
                <RotateCcw size={18} aria-hidden />
              ) : (
                <Play size={18} aria-hidden />
              )}
            </button>
            <span className="film-time num">
              <span ref={counter}>0:00</span> / {stamp(FILM_SECONDS)}
            </span>
            <input
              ref={slider}
              type="range"
              aria-label="Position in the video"
              min={0}
              max={FILM_SECONDS}
              step={0.1}
              defaultValue={0}
              onChange={(e) => seek(Number(e.target.value))}
              onKeyDown={(e) => {
                const by = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key];
                if (by === undefined) return;
                e.preventDefault();
                seek(at.current + by);
              }}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label="Captions"
              aria-pressed={captions}
              onClick={() => setCaptions(!captions)}
            >
              {captions ? (
                <Captions size={18} aria-hidden />
              ) : (
                <CaptionsOff size={18} aria-hidden />
              )}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Sound"
              aria-pressed={loud}
              onClick={() => {
                clock.current?.setVolume(!loud);
                setLoud(!loud);
              }}
            >
              {loud ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
            </button>
            {document.fullscreenEnabled ? (
              <button
                type="button"
                className="icon-btn"
                aria-label="Full screen"
                onClick={() =>
                  void (document.fullscreenElement
                    ? document.exitFullscreen()
                    : box.current?.requestFullscreen())
                }
              >
                <Maximize size={18} aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
        <ol className="film-chapters" aria-label="Parts of the video">
          {CHAPTERS.map(([key, name]) => {
            const start = film.scenes.find((s) => s.key === key)?.start;
            if (start === undefined) return null;
            const now = key === scene;
            const seen = order.indexOf(scene) > order.indexOf(key);
            return (
              <li key={key}>
                <button
                  type="button"
                  data-state={now ? "now" : seen ? "seen" : "next"}
                  aria-current={now ? "true" : undefined}
                  onClick={() => jump(start)}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <polygon points={hexagon(10, 10, 8.5)} />
                  </svg>
                  <span>{name}</span>
                  <span className="num">{stamp(start)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <SaveFilm film={film} captions={captions} sound={sound} />
      <p className="sub">
        {film.own ? (
          "Time and money use the numbers entered for this team."
        ) : (
          <>
            Time and money are examples.{" "}
            <Link className="link" href={orgHref(organizationId, "match")} scroll={false}>
              Enter this team's numbers
            </Link>{" "}
            to replace them.
          </>
        )}
      </p>
      <Words film={film} />
    </>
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

/** Everything that is said, and where each quote and result comes from. */
function Words({ film }: { film: Film }) {
  const results = [...new Set([film.script.proof, "agent_benchmark", "pay_for_use"] as const)];
  const shown = film.demo;
  const quotes = [...film.quotes, ...(shown?.quote ? [shown.quote] : [])];
  return (
    <details className="more">
      <summary>Words and sources</summary>
      <div className="film-words">
        <div>
          <h3>Words</h3>
          {film.scenes.map((s) =>
            s.lines.length ? <p key={s.key}>{s.lines.map((l) => l.text).join(" ")}</p> : null,
          )}
        </div>
        <div>
          <h3>Sources</h3>
          <ul className="plain-list">
            {quotes.map((q, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two parts can quote the same sentence.
              <li key={i}>
                “{q.text}”
                <span className="sub">
                  <External href={q.url}>{q.source}</External>
                  {q.date ? `, ${formatDate(q.date)}` : ""}
                </span>
              </li>
            ))}
            {shown ? (
              <li>
                {shown.demo.shows}
                <span className="sub">
                  <External href={shown.demo.url}>{shown.demo.title}</External>, a public Axon demo.
                  Checked {formatDate(DEMOS_READ)}.
                </span>
              </li>
            ) : null}
            {results.map((key) => (
              <li key={key}>
                “{PUBLISHED[key].quote}”
                <span className="sub">
                  <External href={PUBLISHED[key].url}>Mirror Physics</External>,{" "}
                  {formatDate(PUBLISHED[key].date)}. {PUBLISHED[key].caveat}.
                </span>
              </li>
            ))}
            <li>
              “{PRICING.quote}”
              <span className="sub">
                <External href={PRICING.url}>Mirror Physics pricing</External>
              </span>
            </li>
          </ul>
          <p className="sub">
            The voice is computer generated (Kokoro). Music by{" "}
            <External href="https://ende.app">Sascha Ende</External>, CC BY 4.0, shortened.
          </p>
        </div>
      </div>
    </details>
  );
}
