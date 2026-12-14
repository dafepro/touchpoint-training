"""Render a JSON array of approved English cues to individual WAV files offline."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import time

import numpy as np
import onnxruntime as rt
import soundfile as sf
from kokoro_onnx import Kokoro

MODEL_SHA256 = '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5'
VOICES_SHA256 = 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d'


def verify(path, expected):
    with path.open('rb') as source:
        digest = hashlib.file_digest(source, 'sha256').hexdigest()
    if digest != expected:
        raise ValueError(f'Unexpected SHA-256 for {path}')


def load(model, voices, threads):
    verify(model, MODEL_SHA256)
    verify(voices, VOICES_SHA256)
    rt.disable_telemetry_events()
    opts = rt.SessionOptions()
    opts.intra_op_num_threads = threads
    opts.inter_op_num_threads = 1
    opts.add_session_config_entry('session.intra_op.allow_spinning', '0')
    opts.add_session_config_entry('session.inter_op.allow_spinning', '0')
    session = rt.InferenceSession(str(model), sess_options=opts, providers=['CPUExecutionProvider'])
    return Kokoro.from_session(session, str(voices))


def level(samples, rate):
    # Trim only at the edges. Preserve the model's pauses between sentences.
    if samples.ndim != 1 or not np.all(np.isfinite(samples)):
        raise ValueError('Invalid wave')
    edges = np.flatnonzero(np.abs(samples) >= .002)
    if len(edges) < 100:
        raise ValueError('No speech')
    samples = samples[max(0, edges[0] - round(rate * .025)):edges[-1] + round(rate * .055)].copy()
    fade = np.linspace(0., 1., round(.006 * rate))
    samples[:len(fade)] *= fade
    samples[-len(fade):] *= fade[::-1]
    peak = float(np.abs(samples).max())
    rms = float(np.mean(samples ** 2) ** .5)
    samples *= min(.85 / peak, .138 / rms)
    return samples


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path, help='UTF-8 JSON array of unique lines')
    parser.add_argument('output', type=Path, help='Directory for WAVs and manifest.json')
    parser.add_argument('--voice', default='af_heart')
    parser.add_argument('--speed', type=float, default=1.02)
    parser.add_argument('--threads', type=int, default=4)
    parser.add_argument('--model', type=Path, default=Path('kokoro-v1.0.onnx'))
    parser.add_argument('--voices', type=Path, default=Path('voices-v1.0.bin'))
    args = parser.parse_args()
    lines = json.loads(args.input.read_text(encoding='utf-8'))
    if not isinstance(lines, list) or not 1 <= len(lines) <= 4096:
        parser.error('Expected a list of 1 to 4096 lines')
    for i, text in enumerate(lines):
        if (not isinstance(text, str) or not re.search('[a-zA-Z0-9]', text)
                or len(text.encode()) >= 512 or len(text.split()) > 60):
            parser.error(f'Invalid or oversized line at index {i}')
    if len(set(lines)) != len(lines):
        parser.error('Duplicate lines')

    started = time.monotonic()
    kokoro = load(args.model, args.voices, args.threads)
    voice = kokoro.get_voice_style(args.voice)
    args.output.mkdir(parents=True, exist_ok=True)
    manifest = args.output / 'manifest.json'
    if manifest.exists():
        parser.error('Use a fresh directory to avoid mixing renders')
    items = []
    for i, text in enumerate(lines):
        path = args.output / f'{i:04d}.wav'
        spoken = text.strip().replace('’', "'").replace('–', ' ').replace('—', ', ')
        pcm, rate = kokoro.create(spoken, voice, speed=args.speed, lang='en-us')
        pcm = level(pcm, rate)
        sf.write(path, pcm, rate, subtype='PCM_16')
        items.append(dict(file=path.name, text=text, sampleRate=rate, samples=len(pcm), duration=len(pcm) / rate))
        if i % 25 == 0:
            print(f'{i + 1}/{len(lines)}', flush=True)
    manifest.write_text(json.dumps(items, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    elapsed = time.monotonic() - started
    seconds = sum(row['duration'] for row in items)
    print(f'{args.voice} at {args.speed:.2f}x, {len(lines)} lines, {seconds:.2f} s audio in {elapsed:.2f} s.')


if __name__ == '__main__':
    main()
