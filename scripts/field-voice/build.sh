#!/bin/sh
# Rebuild only when changing the bundled model or synthesizer. Normal app
# builds use the checked-in module and never download a toolchain or model.
set -eu

: "${WASI_SDK_PATH:?Set WASI_SDK_PATH to the absolute directory of WASI SDK 25.0}"
if [ "$(head -n 1 "$WASI_SDK_PATH/VERSION")" != "25.0" ]; then
  echo "Expected WASI SDK 25.0" >&2
  exit 1
fi

here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
revision=6c9f20dc915b17f5619340069889db0aa007fcdc
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
archive="$work/flite.tar.gz"
if [ -n "${FLITE_SOURCE_ARCHIVE:-}" ]; then
  cp "$FLITE_SOURCE_ARCHIVE" "$archive"
else
  curl --fail --location --silent --show-error \
    "https://codeload.github.com/festvox/flite/tar.gz/$revision" --output "$archive"
fi
python3 - "$archive" <<'PY'
import hashlib
import pathlib
import sys
if hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest() != '5d23a2c6248568708aff4996015baed49f02ccc2ec4de17de3b9e13b95491ce6':
    sys.exit("Unexpected Flite source archive")
PY
tar -xzf "$archive" -C "$work"
cd "$work/flite-$revision"
cc="$WASI_SDK_PATH/bin/clang"
./configure --host=wasm32-wasi --with-audio=none CC="$cc" \
  AR="$WASI_SDK_PATH/bin/llvm-ar" RANLIB="$WASI_SDK_PATH/bin/llvm-ranlib" \
  CFLAGS='-Oz -fno-ident -ffunction-sections -fdata-sections -Wno-incompatible-function-pointer-types'
for unit in src lang/usenglish lang/cmulex lang/cmu_us_slt; do
  make -j4 -C "$unit"
done
"$cc" -Oz -DDIE_ON_ERROR -DWASM32_WASI -ffunction-sections -fdata-sections \
  -mexec-model=reactor -Iinclude "$here/field-voice.c" -Lbuild/wasm32-wasi/lib \
  -lflite_cmu_us_slt -lflite_usenglish -lflite_cmulex -lflite -lm \
  -Wl,--gc-sections,--strip-all,--max-memory=33554432 \
  -Wl,--export=cue_init,--export=cue_input,--export=cue_synthesize \
  -Wl,--export=cue_rate,--export=cue_samples,--export=cue_release \
  -o "$work/field-voice.wasm"
install -m 644 "$work/field-voice.wasm" "$here/../../src/lib/voice/field-voice.wasm"
