import { FILM_SECONDS, type Film } from "@/domain/film";

const RATE = 48_000;
/** How loud the music is on its own, and while someone is speaking. */
const MUSIC = 0.26;
const UNDER = 0.075;
/** The loudest any moment may be, so the track never distorts. */
const PEAK = 0.89;

const files = new Map<string, Promise<ArrayBuffer>>();
/** Workflows share many sentences, so each recording is fetched once. A failed one is asked for again next time. */
function recording(id: string): Promise<ArrayBuffer> {
  let file = files.get(id);
  if (!file) {
    file = fetch(`/film/${id}.mp3`).then((r) => {
      if (!r.ok) throw new Error(`The recording ${id} didn't load.`);
      return r.arrayBuffer();
    });
    file.catch(() => files.delete(id));
    files.set(id, file);
  }
  return file;
}

/** Mixes the voice and the music into one two-minute track. Playing and downloading use the same one. */
export async function mixSound(film: Film): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, FILM_SECONDS * RATE, RATE);
  const lines = film.scenes.flatMap((s) => s.lines);
  // Decoding empties the buffer it is given, so it gets a copy.
  const load = async (id: string) => ctx.decodeAudioData((await recording(id)).slice(0));
  const [music, ...voices] = await Promise.all(["music", ...lines.map((l) => l.id)].map(load));

  // Evens out the voice and makes it a little louder, then stops the few remaining peaks.
  const voice = new DynamicsCompressorNode(ctx, { threshold: -26, ratio: 3, release: 0.2 });
  const limit = new DynamicsCompressorNode(ctx, { threshold: -4, knee: 0, ratio: 20 });
  voice.connect(limit).connect(ctx.destination);
  for (const [i, l] of lines.entries()) {
    const said = new AudioBufferSourceNode(ctx, { buffer: voices[i] ?? null });
    said.connect(voice);
    said.start(l.start);
  }

  const { gain } = startMusic(ctx, music, limit);
  gain.setValueAtTime(0, 0);
  let level = 0;
  for (const [i, l] of lines.entries()) {
    // Short pauses keep the music down, so it doesn't pump between sentences.
    if (level !== UNDER) {
      gain.setValueAtTime(level, Math.max(0, l.start - 0.4));
      gain.linearRampToValueAtTime(UNDER, l.start);
      level = UNDER;
    }
    const next = lines[i + 1];
    if (next && next.start - l.end < 1.4) continue;
    gain.setValueAtTime(UNDER, l.end);
    gain.linearRampToValueAtTime(MUSIC, l.end + 0.7);
    level = MUSIC;
  }
  gain.setValueAtTime(MUSIC, FILM_SECONDS - 3);
  gain.linearRampToValueAtTime(0, FILM_SECONDS - 0.05);

  const mix = await ctx.startRendering();
  const sides = [mix.getChannelData(0), mix.getChannelData(1)];
  let peak = 0;
  for (const side of sides) for (const v of side) peak = Math.max(peak, Math.abs(v));
  if (peak > PEAK)
    for (const side of sides)
      for (let i = 0; i < side.length; i++) side[i] = (side[i] ?? 0) * (PEAK / peak);
  return mix;
}

/** The music, behind a volume control. */
function startMusic(ctx: BaseAudioContext, music: AudioBuffer | undefined, to: AudioNode) {
  const volume = new GainNode(ctx, { gain: 0 });
  const source = new AudioBufferSourceNode(ctx, { buffer: music ?? null });
  source.connect(volume).connect(to);
  source.start();
  return volume;
}

export interface Clock {
  /** Seconds into the video. */
  time(): number;
  play(sound: AudioBuffer | null, from: number): void;
  stop(): void;
  setVolume(on: boolean): void;
  close(): void;
}

/**
 * The clock the picture follows. With sound it is the sound card's, so the picture can't drift away from the
 * voice. Without sound it is the computer's. Make it inside a click, or browsers keep it silent.
 */
export function createClock(): Clock {
  // On an iPhone, sound must start inside the tap, and the silent switch would mute anything but "playback".
  const phone = (navigator as { audioSession?: { type: string } }).audioSession;
  if (phone) phone.type = "playback";
  const ctx = new AudioContext({ sampleRate: RATE });
  void ctx.resume();
  const volume = new GainNode(ctx);
  volume.connect(ctx.destination);
  let source: AudioBufferSourceNode | null = null;
  let zero = 0;
  let silent = true;
  const now = () => (silent ? performance.now() / 1000 : ctx.currentTime);
  const stop = () => {
    source?.stop();
    source?.disconnect();
    source = null;
  };
  return {
    time: () => now() - zero,
    play(sound, from) {
      stop();
      silent = sound === null;
      if (sound) {
        void ctx.resume();
        source = new AudioBufferSourceNode(ctx, { buffer: sound });
        source.connect(volume);
        source.start(0, from);
      }
      zero = now() - from;
    },
    stop,
    setVolume(on) {
      volume.gain.value = on ? 1 : 0;
    },
    close() {
      stop();
      void ctx.close();
    },
  };
}
