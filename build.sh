#!/bin/sh
set -eu
# Install wasm-bindgen-cli 0.2.130 on PATH or put its binary in .tools/.
export PATH="$PWD/.tools:$PATH"
if command -v cargo >/dev/null; then
  set -- cargo
else
  set -- toolbox run cargo
fi
"$@" build --locked --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir dist --out-name gb-player-wasm target/wasm32-unknown-unknown/release/gb_player_wasm.wasm
