module github.com/netscope/native-engine

go 1.27.4

// Run `go get gvisor.dev/gvisor@latest && go mod tidy` before running gomobile bind.
// gVisor uses pseudo-versions rather than semver tags.
// License: gVisor netstack is Apache-2.0.

require (
	github.com/andybalholm/brotli v1.3.0
	github.com/klauspost/compress v1.21.0
	golang.org/x/net v0.65.0
	gvisor.dev/gvisor v0.0.0-20261230075105-b7ef2534a0ae
)

require (
	github.com/google/btree v1.1.2 // indirect
	golang.org/x/exp v0.0.0-20250711185948-6ae5c78190dc // indirect
	golang.org/x/mobile v0.0.0-20261210021432-8278c22f72ca // indirect
	golang.org/x/mod v0.44.0 // indirect
	golang.org/x/sync v0.25.0 // indirect
	golang.org/x/sys v0.51.0 // indirect
	golang.org/x/text v0.45.0 // indirect
	golang.org/x/time v0.15.0 // indirect
	golang.org/x/tools v0.54.0 // indirect
)

tool golang.org/x/mobile/cmd/gobind
