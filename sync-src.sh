#!/usr/bin/env bash
# One source of truth: the app lives in ../boda-preview/src (that is what the hosted File builds
# from). This copies it here so the site folder is self-contained and buildable anywhere.
set -e
SRC="$(cd "$(dirname "$0")/../boda-preview/src" && pwd)"
DST="$(cd "$(dirname "$0")" && pwd)/src/app"
mkdir -p "$DST"
cp "$SRC/App.tsx" "$SRC/providers.ts" "$SRC/search.ts" "$SRC/memory.ts" "$SRC/bidi.ts" "$SRC/logo.ts" "$SRC/style.css" "$DST/"
echo "synced $(ls -1 "$DST" | wc -l) files into src/app"
