# Neural coaching voice

The optional pack contains complete, pre-rendered English sentences. Only the public lines in [phrases.mjs](phrases.mjs) belong here. Keep player input, private practice requests and contact details out of the pack. The browser receives audio clips. The model and rendering tools stay on the build machine.

## Rebuild

Run from the app root with Python 3.13, Node.js and FFmpeg with libmp3lame (tested with 8.0.1). Use an empty scratch directory outside the repository. The first four commands set up the local tools. Download the two files from the [Kokoro v1.0 ONNX release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) into the scratch directory. The renderer checks the SHA-256 digests before loading either file.

```sh
lab="$(mktemp -d)"
python3.13 -m venv "$lab/venv"
py="$lab/venv/bin/python"
"$py" -m pip install kokoro-onnx==0.6.1 onnxruntime==1.32.0 numpy==2.5.5 soundfile==0.14.0 espeakng-loader==0.2.4 phonemizer==3.6.0

release=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
curl -fL "$release/kokoro-v1.0.onnx" -o "$lab/kokoro-v1.0.onnx"
curl -fL "$release/voices-v1.0.bin" -o "$lab/voices-v1.0.bin"
```

| File | SHA-256 |
| --- | --- |
| kokoro-v1.0.onnx | `7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5` |
| voices-v1.0.bin | `bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d` |

The remaining steps run offline. Review the lines before rendering. A fresh output directory prevents accidentally mixing voices between runs.

```sh
node scripts/field-voice/phrases.mjs > "$lab/lines.json"
"$py" scripts/field-voice/render-neural.py "$lab/lines.json" "$lab/wav" \
  --model "$lab/kokoro-v1.0.onnx" --voices "$lab/voices-v1.0.bin" --voice af_heart --speed 1.02
"$py" scripts/field-voice/pack-neural.py "$lab/wav" src/lib/voice/neural-phrases.json
```

Each clip is a mono 24 kHz MP3 at 40 kbps, encoded as base64 under its exact phrase. The packer rejects duplicates, silent or oversized files, and missing countdown calls. Each of “Three.”, “Two.”, “One.” and “Go!” must fit under 900 ms including encoder padding. Check playback on a phone and confirm the work clock starts on “Go!”.

## Credits

[Hexgrad Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) provides the Apache-2.0 weights and [US English voice](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md). See the model card for training data credits. The [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) export and inference tools are MIT-licensed, copyright 2025 github.com/thewh1teagle. The local renderer uses ONNX Runtime and the eSpeak NG phonemizer. The application ships the synthesized audio only.
