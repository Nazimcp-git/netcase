# NetScope End-to-End Verification & Device Test Plan

## Automated Verification (Runs Without Android SDK)
```powershell
npm run typecheck
npm test
node test-harness/run-verification.mjs
```

## Full Android Device Test Matrix (Requires JDK 17, Android SDK/NDK, Go 1.23+, `gomobile`)
1. **Byte-for-byte comparison vs local server**
   - Run `node test-harness/server.mjs` on your LAN machine (`HOST=0.0.0.0 PORT=8787`).
   - Hit `/json`, `/encoded?type=gzip|br|deflate|zstd`, `/chunked`, `/sse`, `/ws` from your debug Android app.
   - Export HAR from NetScope and compare against expected SHA-256s with `node test-harness/verify-capture.mjs`.
2. **100 MB transfers**
   - Stream `/download-100mb` and POST 100 MB to `/upload`.
   - Confirm constant RAM footprint, multiple rotated 64 MiB `.pcapng.enc` segments, and exact SHA-256 match between server and NetScope `blobs/`.
3. **1,000 parallel requests**
   - Issue 1,000 concurrent HTTP requests; verify `droppedPackets == 0` in Capture Health Ledger and smooth scrolling in `Live` screen.
4. **Network switching**
   - Start a long download, switch Wi-Fi → Cellular → Wi-Fi.
   - Confirm open flows are marked `interrupted` with `Network switched:` reason and partial streamed bodies remain intact.
5. **Screen off / Doze**
   - Leave capture running with screen off for 15+ minutes; confirm `:capture` foreground service persists and notification counters continue updating.
6. **App restart / OS kill recovery**
   - Force-stop or kill `:capture` process, reopen NetScope.
   - Confirm prior `running` session reconciles to `interrupted_by_os` and prior packets/bodies remain readable.
7. **Certificate pinning & privacy**
   - Verify pinned apps report `encrypted_untrusted_or_pinned` with **no** bypass.
   - Verify `Delete all` wipes SQLCipher DB, `captures/`, `app_icons/`, and `ca/`.
