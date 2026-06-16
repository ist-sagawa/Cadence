#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/native/fetch-calendar-events.swift"
OUT="$ROOT/native/fetch-calendar-events"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Mac カレンダー連携は macOS でのみビルドできます" >&2
  exit 1
fi

if ! command -v swiftc >/dev/null 2>&1; then
  echo "swiftc が見つかりません。Xcode Command Line Tools をインストールしてください。" >&2
  exit 1
fi

swiftc -O -o "$OUT" "$SRC"
chmod +x "$OUT"
echo "Built $OUT"
