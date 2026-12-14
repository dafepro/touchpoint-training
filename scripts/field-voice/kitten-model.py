"""Reproduce the offline KittenTTS English model and voice style files."""
import argparse
import hashlib
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2] / 'src/lib/voice'
INPUTS = {
    'kitten_tts_2_nano_en.onnx': '3a63a18b3f5cb1dbd99d7f53cb60fdb995e23a21e98d21f9f32d378668dab98e',
    'vocab.json': 'f96ba7baac25095152c28d9d23bca33685cd7411aad802f9fb1c9a3d2b06d046',
    'voices_en.npz': '8dd673489b0130f23dd32d8c8b7cd49cf454cad029eaa6f0cd8c0f386c374e3e',
}
STYLES = {
    'max': 'bc735873cbb9eacd8d32bedf639c2839077470a4dc2e6398f961c39c901249d2',
    'danny': '4ec3c5860bf04c2e690797fe1b93e8a483c791d9577d6de9fcffb7d17f094da8',
    'serena': 'd4d68aeecbd9d126cd9b426e1f5bdf72cba00b5e6671568c0a7f1f20ce3e488d',
}


def rebuild(source, destination):
    for name, expected in INPUTS.items():
        if hashlib.sha256((source / name).read_bytes()).hexdigest() != expected:
            raise ValueError(f'Unexpected SHA-256 digest for {name}')
    assets = {
        'kitten/english.onnx': (source / 'kitten_tts_2_nano_en.onnx').read_bytes(),
        'kitten-vocab.json': (source / 'vocab.json').read_bytes(),
    }
    with np.load(source / 'voices_en.npz', allow_pickle=False) as pack:
        for name, expected in STYLES.items():
            array = pack[name]
            data = array.astype('<f4').tobytes()
            if array.shape != (510, 256) or hashlib.sha256(data).hexdigest() != expected:
                raise ValueError(f'Unexpected voice data for {name}')
            assets[f'kitten/{name}.bin'] = data
    (destination / 'kitten').mkdir(parents=True, exist_ok=True)
    for name, data in assets.items():
        (destination / name).write_bytes(data)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='Directory containing the pinned model downloads')
    parser.add_argument('--destination', type=Path, default=ROOT)
    args = parser.parse_args()
    rebuild(args.source, args.destination)
