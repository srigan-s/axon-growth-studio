import { FILM_SECONDS, type Film } from "@/domain/film";
import { H, W } from "./draw";
import { loadPicture } from "./picture";
import { drawFrame } from "./scenes";

const FPS = 30;
/** Enough for flat colors and text to stay sharp, and small enough to attach to an email. */
const VIDEO_BITS = 1_300_000;
const AUDIO_BITS = 128_000;

export class CannotExport extends Error {}

/**
 * Turns the video into a file, in the browser. It is an MP4 where the browser can make one, and a WebM
 * where it can't. Nothing is uploaded.
 */
export async function exportFilm(
  film: Film,
  sound: AudioBuffer,
  o: { captions: boolean; signal: AbortSignal; onProgress: (share: number) => void },
): Promise<{ blob: Blob; extension: string }> {
  // Loaded only now, because few visitors make a file.
  const m = await import("mediabunny");
  const quality = new m.Quality({ bitrate: VIDEO_BITS });
  const audio = new m.Quality({ bitrate: AUDIO_BITS });
  const size = { width: W, height: H, quality, frameRate: FPS };
  const mp4 = (await m.canEncodeVideo("avc", size)) && (await m.canEncodeAudio("aac"));
  const webm = mp4 ? null : await m.getFirstEncodableVideoCodec(["vp9", "vp8"], size);
  if (!mp4 && !(webm && (await m.canEncodeAudio("opus"))))
    throw new CannotExport("This browser can't make video files. Try Chrome, Edge or Safari.");

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new CannotExport("This browser can't draw the video.");
  const picture = new m.CanvasSource(canvas, {
    codec: webm ?? "avc",
    quality,
    keyFrameInterval: 5,
  });
  const track = new m.AudioBufferSource({ codec: mp4 ? "aac" : "opus", quality: audio });
  const target = new m.BufferTarget();
  const output = new m.Output({
    format: mp4 ? new m.Mp4OutputFormat({ fastStart: "in-memory" }) : new m.WebMOutputFormat(),
    target,
  });
  output.addVideoTrack(picture, { frameRate: FPS });
  output.addAudioTrack(track);
  output.setMetadataTags({
    title: `Where Axon could fit at ${film.company}`,
    comment: "Independent demo, not a Mirror Physics product",
  });
  try {
    if (film.demo) await loadPicture(film.demo.demo.image);
    await output.start();
    await track.add(sound);
    const frames = FILM_SECONDS * FPS;
    for (let i = 0; i < frames; i++) {
      o.signal.throwIfAborted();
      drawFrame(ctx, film, i / FPS, { captions: o.captions });
      await picture.add(i / FPS, 1 / FPS);
      if (i % FPS === 0) o.onProgress(i / frames);
    }
    await output.finalize();
  } catch (e) {
    await output.cancel();
    throw e;
  }
  if (!target.buffer) throw new Error("The video file came out empty.");
  return {
    blob: new Blob([target.buffer], { type: output.format.mimeType }),
    extension: output.format.fileExtension,
  };
}
