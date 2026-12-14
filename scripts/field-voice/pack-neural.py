"""Encode rendered coaching cues as a text to base64 MP3 lookup table."""
import argparse
from array import array
import base64
import json
from pathlib import Path
import re
import subprocess
import sys
import wave

RATE = 24000
MAX_SECONDS = 32
MAX_BYTES = 16 * 1024 * 1024
COUNTDOWN = {'Three.', 'Two.', 'One.', 'Go!'}


def read_manifest(directory):
    manifest = directory / 'manifest.json'
    if manifest.stat().st_size > 4 * 1024 * 1024:
        raise ValueError('Oversized manifest')
    rows = json.loads(manifest.read_text(encoding='utf-8'))
    if not isinstance(rows, list) or not 1 <= len(rows) <= 4096:
        raise ValueError('Expected 1 to 4096 clips')
    texts, files = set(), set()
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ValueError(f'Malformed clip at index {i}')
        text, name = row.get('text'), row.get('file')
        if (not isinstance(text, str) or not re.search('[a-zA-Z0-9]', text)
                or len(text.encode()) >= 512 or len(text.split()) > 60):
            raise ValueError(f'Invalid or oversized text at index {i}')
        if not isinstance(name, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}\.wav', name):
            raise ValueError(f'Invalid file at index {i}')
        if text in texts or name.lower() in files:
            raise ValueError(f'Duplicate text or file at index {i}')
        texts.add(text)
        files.add(name.lower())
    if not COUNTDOWN.issubset(texts):
        raise ValueError(f'Missing countdown cues: {sorted(COUNTDOWN - texts)}')
    return rows


def read_pcm(path, row):
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 2 * 1024 * 1024:
        raise ValueError(f'Invalid or oversized file: {path}')
    with wave.open(str(path), 'rb') as wav:
        count = wav.getnframes()
        if (wav.getframerate() != RATE or wav.getsampwidth() != 2 or wav.getnchannels() != 1
                or row.get('sampleRate') != RATE or count != row.get('samples')
                or not RATE * .1 <= count <= RATE * MAX_SECONDS):
            raise ValueError(f'Expected 24 kHz mono PCM16 with matching sample count: {path}')
        data = wav.readframes(count)
    samples = array('h', data)
    if sys.byteorder != 'little':
        samples.byteswap()
    if len(samples) != count or sum(x * x for x in samples) < count * 100 ** 2:
        raise ValueError(f'Silent or truncated clip: {path}')
    return data


def encode(data, text):
    result = subprocess.run([
        'ffmpeg', '-nostdin', '-v', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0',
        '-c:a', 'libmp3lame', '-b:a', '40k', '-ar', str(RATE), '-ac', '1', '-map_metadata', '-1',
        '-id3v2_version', '0', '-write_id3v1', '0', '-write_xing', '0', '-f', 'mp3', 'pipe:1',
    ], input=data, stdout=subprocess.PIPE, check=True, timeout=30)
    mp3 = result.stdout
    # MPEG-2 Layer III at 24 kHz and 40 kbps yields 120-byte frames lasting
    # 24 ms. Include encoder delay when checking the countdown spacing.
    if (not mp3 or len(mp3) % 120 or any(mp3[i:i + 3] != b'\xff\xf3\x54' or mp3[i + 3] & 0xc0 != 0xc0
                                        for i in range(0, len(mp3), 120))):
        raise ValueError('Expected headerless mono MP3 frames')
    duration = len(mp3) / 5000
    if duration > MAX_SECONDS or (text in COUNTDOWN and duration >= .90):
        raise ValueError(f'Encoded clip too long ({duration:.3f} s): {text}')
    return base64.b64encode(mp3).decode('ascii')


def pack(directory, output):
    clips = {}
    size = 0
    for row in read_manifest(directory):
        data = read_pcm(directory / row['file'], row)
        clip = encode(data, row['text'])
        size += len(clip)
        if size > MAX_BYTES:
            raise ValueError('Voice pack exceeds size limit')
        clips[row['text']] = clip
    payload = json.dumps(clips, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
    if len(payload) > MAX_BYTES:
        raise ValueError('Voice pack exceeds size limit')
    output.write_bytes(payload)
    print(f'Packed {len(clips)} cues into {len(payload):,} bytes.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='Directory from render-neural.py')
    parser.add_argument('output', type=Path, help='Destination JSON file')
    args = parser.parse_args()
    pack(args.directory, args.output)
