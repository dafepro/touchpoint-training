# KittenTTS 2 Nano English

The player uses the English int8 model, vocabulary, and voice styles published by [KittenML](https://huggingface.co/KittenML/kitten-tts-2-nano/tree/0843ae614780b04e4260c91b601e374c4b81250d) under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). The model and vocabulary are unchanged. This app extracts the Max, Danny and Serena arrays from the English voice archive as separate raw little-endian float32 files. Each style has 510 rows of 256 values. The voice files contain no user recordings.

The browser generates 24 kHz mono speech locally with ONNX Runtime Web. It converts English text to Kitten's phoneme alphabet using phonemizer.js and an English mapping. The model needs no microphone, network inference or external text service. See the [upstream input and duration conventions](https://github.com/KittenML/KittenTTS/blob/main/kittenml/kittentts2_tiny/model.py).

The speech worker uses [ONNX Runtime Web 1.31.1](https://github.com/microsoft/onnxruntime/tree/v1.31.1/js/web) and [phonemizer.js 1.2.1](https://github.com/xenova/phonemizer.js) with [eSpeak NG](https://github.com/espeak-ng/espeak-ng). The dependency versions and npm archive hashes are in package-lock.json. See [license notices](NOTICE.txt). Run `npm ci` and `npm run build` from the app root to bundle the runtime.

The five optional binary downloads are pinned in `kitten-assets.json`. Keep the corresponding allowlist in dafepro/deploy in sync before publishing an updated model or runtime. The Max, Danny and Serena voice options share the same pack. The browser caches only those verified files. Each session generates instructions and countdowns locally, then drops the audio when the player closes.

## Rebuild the model assets

Normal builds use the checked-in files. To reproduce them from the pinned revision, run the following from the app root in a Python environment with NumPy installed. The script checks the source and output SHA-256 digests and rejects mismatches.

```sh
scratch="$(mktemp -d)"
repo=https://huggingface.co/KittenML/kitten-tts-2-nano/resolve/0843ae614780b04e4260c91b601e374c4b81250d
for asset in kitten_tts_2_nano_en.onnx vocab.json voices_en.npz; do
  curl -fLsS "$repo/$asset" -o "$scratch/$asset"
done
python3 scripts/field-voice/kitten-model.py "$scratch" --destination "$scratch/rebuilt"
diff -r src/lib/voice/kitten "$scratch/rebuilt/kitten"
cmp src/lib/voice/kitten-vocab.json "$scratch/rebuilt/kitten-vocab.json"
```

Omit the destination flag to populate the app directory. For a new revision, verify the upstream license and artifact digests again. Check every voice with real inference in a silent worker. Verify the full instruction, all four count-in words, an active foot, a prescribed hold and several rep counts. The longest count-in word must finish within 900 ms.
