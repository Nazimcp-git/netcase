# Open-Source Licenses & Attribution

This file tracks every major native and JS component planned/used by NetScope.

| Component | Purpose | License | Notes |
|---|---|---|---|
| Google gVisor (`netstack`) | Userspace IPv4/IPv6 TCP/UDP stack (Phases 2–6) | Apache-2.0 | Permissive; include copyright & NOTICE in app |
| `xjasonlyu/tun2socks` | Reference TUN-to-netstack integration patterns | MIT | Permissive |
| `quic-go` | Optional HTTP/3 (QUIC) parsing & MITM (Phases 4–5) | MIT | Permissive |
| `golang.org/x/net` (`http2` / `hpack`) | HTTP/2 frame & HPACK observer (Phase 4) | BSD-3-Clause | Permissive |
| `github.com/andybalholm/brotli` | Streaming Brotli (`br`) decoder (Phase 4) | MIT | Permissive |
| `github.com/klauspost/compress` | Streaming Zstandard (`zstd`) decoder (Phase 4) | BSD-3-Clause / Apache-2.0 | Permissive |
| SQLCipher Community Edition | Encrypted SQLite metadata DB (Phases 2–6) | BSD-style | Attribution required in app "About / Licenses" |
| React Native | Mobile UI framework | MIT | Permissive |
| React Navigation | Navigation & bottom tabs | MIT | Permissive |
| Zustand | State management | MIT | Permissive |
| `@shopify/flash-list` | High-performance virtualized list | MIT | Permissive |
| `react-native-svg` | Vector icons & charts | MIT | Permissive |

## Rejected Alternatives
- **`zdtun` / PCAPdroid core** — GPL-3.0 (strong copyleft); not used.
