#!/bin/sh
# Builds public/wasm/aero.wasm: the C++ backend compiled to WebAssembly,
# so the website can run on static hosting (Vercel) without a server.
# Needs wasi-sdk: https://github.com/WebAssembly/wasi-sdk/releases
# Usage:  WASI_SDK=/path/to/wasi-sdk ./build-wasm.sh
set -e
W=${WASI_SDK:-/opt/wasi-sdk}
mkdir -p public/wasm
"$W/bin/clang++" --target=wasm32-wasip1 --sysroot="$W/share/wasi-sysroot" \
  -std=c++17 -Oz -fno-exceptions -mexec-model=reactor -Wl,--strip-all \
  src/wasm_main.cpp src/api.cpp src/store.cpp src/utils.cpp src/sha256.cpp \
  -o public/wasm/aero.wasm
echo "Built public/wasm/aero.wasm"
