# NetScope Architecture

## Design Priority
Completeness and reliability come first, above UI polish and secondary features.

## Stack (License-Verified)
- **UI**: React Native CLI + TypeScript + React Navigation + Zustand + `@shopify/flash-list` + `react-native-svg`
- **Native Android Capture Process (`:capture`)**: Kotlin `VpnService` foreground service (`FOREGROUND_SERVICE_TYPE_SPECIAL_USE`), completely independent from the JS thread
- **Userspace TCP/IP Stack**: Google gVisor `netstack` (Go, **Apache-2.0**) compiled to `.aar` via `gomobile`
  - Reference wiring patterns: `xjasonlyu/tun2socks` (**MIT**)
  - Explicitly rejected `zdtun` (**GPL-3.0**) to avoid strong copyleft requirements across the app
- **Metadata Database**: SQLite with SQLCipher Community Edition (**BSD-style**) in `WAL` mode
- **Large Bodies & Raw Packets**: Segmented encrypted files (`AES-256-GCM` in 64 KB authenticated chunks) with random-access decryption and SHA-256 integrity hashes

## Phase 1 Note
Phase 1 implements the full UI layer against `src/services/nativeBridge.ts` backed by `src/services/mockEngine.ts` (supporting keyset-paginated 100,000-entry testing). Phases 2–6 swap the bridge implementation to the native Kotlin + Go `.aar` engine without rewriting UI screens.

## Zero Silent Drops Guarantee
Every packet read from the TUN interface increments atomic counters before parsing. Any packet, flow, or body that cannot be captured, decrypted, decoded, or written increments a named counter with an explicit reason (`encrypted_no_ca`, `encrypted_untrusted_or_pinned`, `quic_encrypted_passthrough`, `unsupported_protocol`, `http_decode_error`, `flow_interrupted`, `disk_full_paused`, `tun_read_error`, `socket_protect_failed`).

## Strict Non-Bypass Policy
Optional HTTPS decryption uses only a CA certificate explicitly installed by the user. Certificate pinning is **never** bypassed. For your own apps, use a debug-only `network_security_config.xml` (see `docs/DEBUG_TRUST_USER_CA.md`).
