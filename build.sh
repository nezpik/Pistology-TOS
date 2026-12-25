#!/bin/sh
# Builds dist/pistology.html, one file that opens in a browser with no server.
# Needs Blood 0.0.19 and, for WebAssembly, Clang and wasm-ld 19 or newer.
set -eu
cd "$(dirname "$0")"
if [ -z "${BLOOD_CC:-}" ] && command -v clang-19 >/dev/null; then export BLOOD_CC=clang-19; fi
if [ -z "${BLOOD_WASM_LD:-}" ] && command -v wasm-ld-19 >/dev/null; then export BLOOD_WASM_LD=wasm-ld-19; fi
mkdir -p dist
blood build pistology.web.main --target wasm32-unknown-unknown --emit cdylib -o dist/core.wasm
blood build pistology.cli.main -o dist/pistology
dist/pistology bundle dist/core.wasm web dist/pistology.html
echo "dist/pistology.html"
