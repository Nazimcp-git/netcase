#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "Fetching gVisor netstack (Apache-2.0) and protocol decoders (MIT/BSD)..."
go get gvisor.dev/gvisor@go
go get golang.org/x/net@latest
go get github.com/andybalholm/brotli@latest
go get github.com/klauspost/compress@latest
go get -tool golang.org/x/mobile/cmd/gobind
go mod tidy

echo "Running Go unit tests..."
go test -v ./engine/...

OUT_DIR="$SCRIPT_DIR/../android/app/libs"
mkdir -p "$OUT_DIR"

echo "Binding Android AAR (minSdk 29)..."
gomobile bind -v -target=android -androidapi 29 -o "$OUT_DIR/netscope-engine.aar" ./engine

echo "Built: $OUT_DIR/netscope-engine.aar"
