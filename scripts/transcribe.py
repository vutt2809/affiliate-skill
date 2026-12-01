"""Chép lời một file WAV (mono 16 kHz, 16 bit) bằng faster-whisper, in JSON ra stdout.

Gọi bởi scripts/lib/speech.mjs qua `uv run --with faster-whisper`, không chạy tay:
    python transcribe.py <file.wav> [model] [language]

Kết quả: {"model", "words": [{"word", "start", "end"}], "text"}
"""
import json
import sys
import wave

import numpy as np
from faster_whisper import WhisperModel


def load_wav(path):
    # Read with the standard library: faster-whisper's own decoder needs a matching PyAV build.
    with wave.open(path, "rb") as w:
        if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (16000, 1, 2):
            raise SystemExit("WAV phải là mono 16 kHz 16 bit")
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0


def main():
    path = sys.argv[1]
    model_name = sys.argv[2] if len(sys.argv) > 2 else "small"
    language = sys.argv[3] if len(sys.argv) > 3 else "vi"
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    # condition_on_previous_text=False: otherwise Whisper itself may loop on a phrase, which would
    # look like the character repeating it.
    segments, _ = model.transcribe(
        load_wav(path), language=language, word_timestamps=True, vad_filter=False,
        beam_size=5, condition_on_previous_text=False,
    )
    words, text = [], []
    for seg in segments:
        text.append(seg.text.strip())
        for w in seg.words or []:
            words.append({"word": w.word.strip(), "start": round(w.start, 2), "end": round(w.end, 2)})
    json.dump({"model": model_name, "words": words, "text": " ".join(text)}, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
