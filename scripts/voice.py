# /// script
# requires-python = ">=3.12"
# dependencies = ["kokoro-onnx==0.7.0", "numpy==2.6.0"]
# ///
"""Records each sentence of the demo video with Kokoro (Apache-2.0), an open voice model that runs on this computer.

Reads {id: sentence} as JSON on stdin, writes <folder>/<id>.mp3 and prints {id: seconds}. Needs ffmpeg.
"""

import hashlib
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

VOICE, SPEED = "af_heart", 1.08
RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
FILES = {
    "kokoro-v1.0.onnx": "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
# Words the voice gets wrong, as it says them and as they should sound.
SOUNDS = {
    "ɡɹˈɑːmæks": "ɡɹˈoʊmæks",
    "mˈɛnʃənz dʒˌiːpˌiːsˌiːˈɑːɹ,": "mˈɛnʃənz dʒˌiːpˌiːsˌiːˈɑːɹz,",
    "ˈæpteɪmɚ": "ˈæptəmɚ",
    "kˈɑːndʒuːɡˌeɪt": "kˈɑːndʒʊɡət",
    "nuːklˈɪɪk": "nuːklˈiːɪk",
}


def model_file(name: str) -> str:
    folder = Path(os.environ.get("AXON_VOICE_DIR", Path.home() / ".cache" / "axon-voice"))
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    if not path.exists():
        print(f"Downloading {name}", file=sys.stderr)
        urllib.request.urlretrieve(RELEASE + name, path)
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != FILES[name]:
            sys.exit(f"{path} is not the expected file. Delete it and try again.")
    return str(path)


def tidy(audio: np.ndarray, rate: int) -> np.ndarray:
    """Trims silence at both ends and brings every sentence to the same loudness."""
    loud = np.flatnonzero(np.abs(audio) > 0.006)
    pad = int(rate * 0.03)
    audio = audio[max(0, loud[0] - pad) : loud[-1] + pad].astype(np.float32)
    frame = rate // 50
    power = np.sqrt([np.mean(audio[i : i + frame] ** 2) for i in range(0, len(audio), frame)])
    audio = audio * (0.1 / np.sqrt(np.mean(power[power > 0.01] ** 2)))
    audio = audio * min(1.0, 0.9 / np.abs(audio).max())
    fade = np.linspace(0, 1, int(rate * 0.008), dtype=np.float32)
    audio[: len(fade)] *= fade
    audio[-len(fade) :] *= fade[::-1]
    return audio


def main() -> None:
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    voice = Kokoro(model_file("kokoro-v1.0.onnx"), model_file("voices-v1.0.bin"))
    lengths = {}
    for clip, text in json.load(sys.stdin).items():
        sounds = voice.tokenizer.phonemize(text, "en-us")
        for wrong, right in SOUNDS.items():
            sounds = sounds.replace(wrong, right)
        audio, rate = voice.create(sounds, voice=VOICE, speed=SPEED, is_phonemes=True)
        audio = tidy(audio, rate)
        lengths[clip] = round(len(audio) / rate, 3)
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-"]
            + ["-c:a", "libmp3lame", "-b:a", "48k", str(folder / f"{clip}.mp3")],
            input=audio.astype("<f4").tobytes(),
            check=True,
        )
        print(f"{lengths[clip]:6.2f} s  {text}", file=sys.stderr)
    json.dump(lengths, sys.stdout)


main()
