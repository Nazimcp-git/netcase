# Builds netscope-engine.aar for Android (API 29+) using gomobile.
# Prerequisites: Go 1.23+, Android SDK + NDK, gomobile (`go install golang.org/x/mobile/cmd/gomobile@latest && gomobile init`).

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

Write-Host "Fetching gVisor netstack (Apache-2.0) and protocol decoders (MIT/BSD)..."
go get gvisor.dev/gvisor@go
go get golang.org/x/net@latest
go get github.com/andybalholm/brotli@latest
go get github.com/klauspost/compress@latest
go get -tool golang.org/x/mobile/cmd/gobind
go mod tidy

Write-Host "Running Go unit tests..."
go test -v ./engine/...

$outDir = Join-Path $scriptDir "..\android\app\libs"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outAar = Join-Path $outDir "netscope-engine.aar"

Write-Host "Binding Android AAR (arm64-v8a,armeabi-v7a,x86_64)..."
gomobile bind -v -target=android -androidapi 29 -o $outAar ./engine

Write-Host "Built: $outAar"
