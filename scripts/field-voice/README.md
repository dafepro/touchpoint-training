# Field voice

The [neural coaching pack](NEURAL.md) handles public workouts and common cues. The offline fallback for new or customized instructions uses CMU Flite 2.3 and the `cmu_us_slt` statistical voice. The voice, US-English pronunciation lexicon, and synthesizer fit in one 3,284,252-byte WebAssembly module. The page fetches it only when the coach needs speech unavailable from the pack. A dedicated worker turns each cue into mono 16 kHz PCM. Synthesis needs no microphone, GPU, OS voice, cloud API, or filesystem.

## Rebuild

Use [WASI SDK 25.0](https://github.com/WebAssembly/wasi-sdk/releases/tag/wasi-sdk-25), GNU Make, Python 3, curl and tar. From the app root, run

```sh
WASI_SDK_PATH=/absolute/path/to/wasi-sdk-25.0 scripts/field-voice/build.sh
node --test scripts/field-voice/flite.test.mjs
```

The build script downloads the pinned [Flite source and voice](https://github.com/festvox/flite/tree/6c9f20dc915b17f5619340069889db0aa007fcdc) and verifies the archive hash. Set `FLITE_SOURCE_ARCHIVE` to the archive's absolute path to rebuild offline. Normal application builds use the checked-in module.

The SHA-256 of `src/lib/voice/field-voice.wasm` is `67ae16908ab3b0dd37e2976642a48cd8e196dc69c6b63da6881af0ac1eeed0d8`. If changing the artifact, update its integrity metadata in the application and the licenses in [NOTICE.txt](NOTICE.txt). The published application's source notice includes those licenses.
