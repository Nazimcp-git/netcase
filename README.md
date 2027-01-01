# NetScope

An on-device Android network analyzer built with **React Native (CLI + TypeScript)**, a **Kotlin `VpnService` foreground service**, and **Google gVisor `netstack` (Go, Apache-2.0)** — designed with **completeness and reliability** ahead of extra features.

> **Privacy & Non-Bypass Guarantee:** All captured traffic stays strictly encrypted on your device (zero analytics, zero cloud upload). Optional HTTPS decryption uses only a CA certificate you install yourself. Certificate pinning is **never** bypassed.

---

## Key Features

- **Isolated Native Capture (`:capture` process):** Runs in an Android `VpnService` foreground service (`FOREGROUND_SERVICE_TYPE_SPECIAL_USE`) independent of the React Native JS thread, with a persistent notification and Stop button.
- **Per-App Attribution & Real App Icons:** Uses `ConnectivityManager.getConnectionOwnerUid()` (API 29+) and caches app launcher PNGs locally to display real icons on every request row and in the Apps tab.
- **Live Capture UX:** Deep navy + teal dark/light themes, real-time throughput chart, auto-scroll-to-top with glowing `NEW` highlight (3.2 s) when pinned at the top, and a floating **`↑ N new requests · Top`** pill when scrolled down.
- **Zero Silent Drops:** Atomic ledger tracking `tunPacketsRead`, `tunBytesRead`, `droppedPackets`, `encrypted_no_ca`, `encrypted_untrusted_or_pinned`, `quic_encrypted_passthrough`, `unsupported_protocol`, `http_decode_error`, `flow_interrupted`, `disk_full_paused`, `disk_write_error`, `tun_read_error`, `socket_protect_failed`, and `queue_overflow`.
- **Full Raw Packet Storage:** Pre-stack `RawPacketTap` writes segmented **PCAPNG** files (`LINKTYPE_RAW = 101`, unlimited `SnapLen = 0`, 64 MiB rotation, periodic `fsync`, per-segment SHA-256) encrypted with **`NSGC` v1 chunked AES-256-GCM** (64 KB authenticated chunks for constant-RAM random-access reads).
- **Protocols & Streaming:**
  - Dual-stack **IPv4 + IPv6**, **TCP**, **UDP**
  - **DNS** wire parser (`A`, `AAAA`, `CNAME`, `TXT`, `MX`, `SVCB`, `HTTPS`, pointer-loop guard, RTT)
  - **TLS ClientHello** `SNI` / `ALPN` / TLS 1.3 inspection
  - Streaming **HTTP/1.1** + **WebSocket** (RFC 6455) frame capture + **HTTP/2** frame/HPACK observer
  - Dual raw + decoded streaming bodies supporting `identity`, `gzip`, `deflate`, `br` (Brotli), and `zstd`
- **Encrypted Storage & Security:**
  - **SQLCipher Community Edition (`4.21.0`)** in `WAL` mode with Android Keystore-wrapped 256-bit key
  - **PBKDF2-HMAC-SHA256** (100,000 iterations) + **`BiometricPrompt`** app lock
  - Secret masking for `Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, and sensitive JSON/query keys (tap to reveal)
  - Dedicated VPN permission disclosure before calling `VpnService.prepare()`
  - **Delete all** recursively wipes DB, blobs, PCAPNG segments, cached icons, CA pair, and rotates the Keystore key
- **Analysis & Export:**
  - Search & multi-filter chips (app, host, method, status, protocol, TLS state, time range)
  - Detail tabs: `Overview`, `Headers`, `Sent`, `Received`, `Timing`, `Raw` (JSON tree, paginated hex viewer, image preview, Copy as cURL)
  - **Insights** SQL aggregates + alerts (unencrypted HTTP, large uploads, slow/failed requests)
  - Constant-memory streaming exporters for **PCAPNG**, classic **PCAP**, **HAR 1.2**, and **CSV** with SHA-256 checksums

---

## Architecture

```mermaid
flowchart TD
    Apps["Android Apps (IPv4/IPv6, TCP/UDP)"] --> Tun["VpnService TUN fd (10.215.173.2 / fd00:4e53::2)"]
    Tun --> Bridge["Go TunBridge (gVisor netstack, Apache-2.0)"]
    Bridge --> RawTap["Pre-stack RawPacketTap -> Segmented PCAPNG (NSGC AES-256-GCM)"]
    Bridge --> Protocols["DNS · TLS SNI · HTTP/1.1 · HTTP/2 · WebSocket · Optional User-CA MITM"]
    Protocols --> Protected["Protected Outbound Sockets (VpnService.protect)"]
    Protocols --> DB["SQLCipher (WAL mode) + Streamed Raw/Decoded Blobs"]
    DB --> RN["React Native 0.89.1 UI (Zustand + FlashList + Keyset Pagination)"]
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/LICENSES.md](docs/LICENSES.md), [docs/DEBUG_TRUST_USER_CA.md](docs/DEBUG_TRUST_USER_CA.md), and [docs/TEST_PLAN.md](docs/TEST_PLAN.md) for full details.

---

## Verified Status

| Check | Status |
|---|---|
| `npm run typecheck` (`tsc --noEmit`, strict) | Passed (0 errors) |
| `npm test` (Jest) | Passed (5/5 suites, 22/22 tests) |
| `go test ./engine/...` | Passed (7/7 tests) |
| `gomobile bind` (`netscope-engine.aar`) | Built (`31.01 MB`, 4 ABIs) |
| `node test-harness/run-verification.mjs` | Passed (`gzip`/`br`/`deflate`/`zstd`, chunked, 100 MB DL/UL SHA-256, 1,000 parallel requests, WS echo) |
| `gradlew.bat assembleRelease` | Built (`126.48 MB` universal APK, standalone Hermes bundle) |
| Live Android device test (`CPH2823`, Android 16 / SDK 36, `arm64-v8a`) | Installed, `com.netscope:capture` & `tun0` active, 2,415+ flows / 6,040+ packets / 0 drops, real Chrome & WhatsApp icons verified, zero crashes |

---

## Project Structure

```text
├── src/                    # React Native TypeScript UI, Zustand stores, viewers, Jest tests
├── native-engine/          # Go gVisor netstack engine + PCAPNG/AES-GCM/protocol parsers
├── android/                # Kotlin VpnService, SQLCipher DB, Keystore, exporters, Gradle shell
├── test-harness/           # Zero-dependency Node.js test server & SHA-256 verifier
├── docs/                   # Architecture, licenses, debug CA trust guide, test plan
└── .github/workflows/      # Cloud APK build workflow (build-apk.yml)
```

---

## Build & Run Commands

### Prerequisites (Local Build)
- Node.js `>= 20`
- JDK `21` (Eclipse Temurin)
- Go `1.27+` + `gomobile` / `gobind`
- Android SDK (`platform-tools`, `platforms;android-37.0`, `build-tools;37.0.0`, `ndk;28.2.13676358`, `cmake;3.22.1`)

### 1. Verify TypeScript, Jest & Local Test Harness
```powershell
npm install
npm run typecheck
npm test
node test-harness/run-verification.mjs
```

### 2. Test & Build the Go Native Engine (`.aar`)
```powershell
cd native-engine
go test -v ./engine/...
.\build-aar.ps1    # or ./build-aar.sh on Linux/macOS
cd ..
```

### 3. Build the Standalone Android APK
```powershell
cd android
.\gradlew.bat assembleRelease --no-daemon
```
Output: `android/app/build/outputs/apk/release/app-release.apk`

Install on an Android 10+ (API 29+) device via USB:
```powershell
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

### Cloud Build (GitHub Actions)
Push to `main` or manually trigger **Actions → Build NetScope Android APK**. Download the `netscope-android-apk` artifact once the workflow completes.

---

## Trusting the User CA in Your Own Apps (Debug Only)
Since Android 7.0 (API 24+), apps ignore user-installed CAs by default. Place a debug-only `network_security_config.xml` under **`src/debug/res/xml/`** (never `src/main/` or `src/release/`). Full guide: [docs/DEBUG_TRUST_USER_CA.md](docs/DEBUG_TRUST_USER_CA.md).

---

## Known Limitations
- **Certificate pinning is never bypassed:** Apps pinning certificates or using default Android 7+ trust fail the TLS handshake honestly and are logged under `encrypted_untrusted_or_pinned`.
- **Android 14+ system CA store** is read-only without root.
- **HTTP/3 (QUIC UDP/443)** is captured as raw PCAPNG packets and labeled `quic_encrypted_passthrough`.
- **Non-IP / local-only traffic** (other apps' loopback `127.0.0.1`, Bluetooth, NFC, Wi-Fi Direct) bypasses `VpnService`.
- **In-flight live detail & byte updates:** Open flows currently emit final byte/duration counts on close, and `RequestDetail` detail loading is being migrated from mock preview to live SQLCipher/blob queries.

---

## Open-Source Licenses
See [docs/LICENSES.md](docs/LICENSES.md) for full notices:
- **Google gVisor `netstack`:** Apache-2.0
- **`golang.org/x/net` (`http2`/`hpack`), `klauspost/compress`:** BSD-3-Clause
- **`andybalholm/brotli`:** MIT
- **SQLCipher Community Edition:** BSD-style
- **React Native, React Navigation, Zustand, FlashList, `react-native-svg`:** MIT
