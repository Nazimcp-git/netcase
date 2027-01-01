import type {
  AlertItem,
  AppSummary,
  CaptureCounters,
  CounterReason,
  DecryptState,
  ExportFormat,
  ExportResult,
  FlowStatus,
  HexChunk,
  HttpMethod,
  HttpTransactionDetail,
  HttpTransactionSummary,
  InsightsSnapshot,
  PageCursor,
  Protocol,
  SessionInfo,
  ThroughputPoint,
  TransactionPage,
  WsFrame,
} from '../types/capture';
import type {CaptureFilters} from '../types/filters';

interface AppTemplate {
  uid: number;
  packageName: string;
  name: string;
  color: string;
  initials: string;
  isSystem: boolean;
  hosts: string[];
}

const APP_TEMPLATES: AppTemplate[] = [
  {
    uid: 10241,
    packageName: 'com.acme.debugshop',
    name: 'Acme Shop (Debug)',
    color: '#14B8A6',
    initials: 'AS',
    isSystem: false,
    hosts: ['api.acmeshop.dev', 'cdn.acmeshop.dev', 'ws.acmeshop.dev', 'auth.acmeshop.dev'],
  },
  {
    uid: 10188,
    packageName: 'com.android.chrome',
    name: 'Chrome',
    color: '#3B82F6',
    initials: 'CH',
    isSystem: false,
    hosts: ['example.org', 'api.github.com', 'httpbin.org', 'static.cloudflareinsights.com'],
  },
  {
    uid: 10277,
    packageName: 'com.northstar.bank',
    name: 'NorthStar Bank',
    color: '#6366F1',
    initials: 'NB',
    isSystem: false,
    hosts: ['m.northstarbank.example', 'pin.northstarbank.example'],
  },
  {
    uid: 10253,
    packageName: 'com.streamwave.media',
    name: 'StreamWave',
    color: '#0EA5E9',
    initials: 'SW',
    isSystem: false,
    hosts: ['media.streamwave.example', 'events.streamwave.example', 'edge-quic.streamwave.example'],
  },
  {
    uid: 10194,
    packageName: 'com.chatloop.messenger',
    name: 'ChatLoop',
    color: '#8B5CF6',
    initials: 'CL',
    isSystem: false,
    hosts: ['sync.chatloop.example', 'wss.chatloop.example', 'uploads.chatloop.example'],
  },
  {
    uid: 10112,
    packageName: 'com.weather.local',
    name: 'ClearCast',
    color: '#22C55E',
    initials: 'CC',
    isSystem: false,
    hosts: ['forecast.clearcast.example', 'legacy.clearcast.example'],
  },
  {
    uid: 1000,
    packageName: 'android.net.dns',
    name: 'System Resolver',
    color: '#64748B',
    initials: 'SY',
    isSystem: true,
    hosts: ['dns.google', '1.1.1.1', 'connectivitycheck.gstatic.com'],
  },
];

const PATH_TEMPLATES = [
  '/v2/catalog/featured?page=1&limit=20',
  '/v1/auth/token/refresh',
  '/api/orders/checkout',
  '/v1/profile/me?access_token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3JfOTkifQ.sig98765',
  '/assets/hero-banner.svg',
  '/stream/events?channel=orders',
  '/v3/telemetry/batch',
  '/upload/diagnostics-archive.bin',
  '/v2/search?q=usb-c+analyzer',
  '/ws/live-ticker',
  '/healthz',
  '/api/v2/large-export/dataset.json',
];

const SAMPLE_SVG_IMAGE_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160" viewBox="0 0 320 160">' +
      '<rect width="320" height="160" fill="#0D1729"/>' +
      '<circle cx="96" cy="80" r="42" fill="#14B8A6" fill-opacity="0.25" stroke="#14B8A6" stroke-width="3"/>' +
      '<path d="M160 112 L195 62 L225 94 L256 46 L292 112 Z" fill="none" stroke="#2DD4BF" stroke-width="3" stroke-linejoin="round"/>' +
      '<text x="20" y="28" fill="#EEF4FC" font-family="sans-serif" font-size="14" font-weight="600">NetScope Image Preview (Decoded)</text>' +
      '</svg>',
  );

function hash32(x: number): number {
  let h = (x ^ 61) ^ (x >>> 16);
  h = h + (h << 3);
  h = h ^ (h >>> 4);
  h = Math.imul(h, 0x27d4eb2d);
  h = h ^ (h >>> 15);
  return h >>> 0;
}

function fakeSha256(seed: number): string {
  const chars: string[] = [];
  for (let i = 0; i < 8; i++) {
    chars.push(hash32(seed * 31 + i * 97).toString(16).padStart(8, '0'));
  }
  return chars.join('');
}

function statusPhrase(code: number | null): string {
  switch (code) {
    case 101:
      return 'Switching Protocols';
    case 200:
      return 'OK';
    case 201:
      return 'Created';
    case 204:
      return 'No Content';
    case 206:
      return 'Partial Content';
    case 301:
      return 'Moved Permanently';
    case 304:
      return 'Not Modified';
    case 400:
      return 'Bad Request';
    case 401:
      return 'Unauthorized';
    case 403:
      return 'Forbidden';
    case 404:
      return 'Not Found';
    case 429:
      return 'Too Many Requests';
    case 500:
      return 'Internal Server Error';
    case 502:
      return 'Bad Gateway';
    case 503:
      return 'Service Unavailable';
    case null:
      return '';
    default:
      return 'Unknown';
  }
}

export class MockCaptureEngine {
  private totalCount = 2500;
  private baseTimeMs = Date.now();
  private session: SessionInfo;
  private acknowledgedAlerts = new Set<string>();
  private liveAddedCount = 0;
  private caEnabled = true;

  constructor(initialCount = 2500) {
    this.totalCount = initialCount;
    this.session = {
      id: 'sess-20270101-phase1',
      state: 'running',
      startedAtMs: this.baseTimeMs - 1000 * 60 * 14,
      endedAtMs: null,
      stopReason: null,
      networkType: 'Wi-Fi',
      caEnabled: true,
      ipv6Enabled: true,
      http3Enabled: true,
      modeLabel: 'MOCK ENGINE (PHASE 1)',
    };
  }

  getDatasetSize(): number {
    return this.totalCount + this.liveAddedCount;
  }

  setDatasetSize(size: number): void {
    this.totalCount = Math.max(0, Math.floor(size));
    this.liveAddedCount = 0;
  }

  setCaEnabled(enabled: boolean): void {
    this.caEnabled = enabled;
    this.session = {...this.session, caEnabled: enabled};
  }

  getSession(): SessionInfo {
    return {...this.session};
  }

  startSession(): SessionInfo {
    const now = Date.now();
    this.session = {
      ...this.session,
      id: `sess-${now}`,
      state: 'running',
      startedAtMs: now,
      endedAtMs: null,
      stopReason: null,
    };
    return {...this.session};
  }

  stopSession(reason = 'Stopped by user'): SessionInfo {
    this.session = {
      ...this.session,
      state: 'stopped',
      endedAtMs: Date.now(),
      stopReason: reason,
    };
    return {...this.session};
  }

  simulateOsKill(): SessionInfo {
    this.session = {
      ...this.session,
      state: 'interrupted_by_os',
      endedAtMs: Date.now(),
      stopReason: 'Foreground service killed by Android LMK; WAL recovered',
    };
    return {...this.session};
  }

  simulateDiskFull(): SessionInfo {
    this.session = {
      ...this.session,
      state: 'stopped_disk_full',
      endedAtMs: Date.now(),
      stopReason: 'Disk free space reached safety floor (200 MB); capture paused cleanly',
    };
    return {...this.session};
  }

  tickLive(): ThroughputPoint {
    if (this.session.state === 'running') {
      this.liveAddedCount += 2;
    }
    const now = Date.now();
    const r = hash32(Math.floor(now / 250));
    const isRunning = this.session.state === 'running';
    return {
      tsMs: now,
      rxBytesPerSec: isRunning ? 120_000 + (r % 2_400_000) : 0,
      txBytesPerSec: isRunning ? 28_000 + (hash32(r + 7) % 620_000) : 0,
    };
  }

  getInitialThroughputSeries(points = 36): ThroughputPoint[] {
    const now = Date.now();
    const arr: ThroughputPoint[] = [];
    for (let i = points - 1; i >= 0; i--) {
      const r = hash32(i * 131 + 19);
      const wave = 0.55 + 0.45 * Math.sin(i * 0.42);
      arr.push({
        tsMs: now - i * 1000,
        rxBytesPerSec: Math.round((250_000 + (r % 1_950_000)) * wave),
        txBytesPerSec: Math.round((65_000 + (hash32(r + 3) % 480_000)) * wave),
      });
    }
    return arr;
  }

  deleteAll(): void {
    this.totalCount = 0;
    this.liveAddedCount = 0;
    this.acknowledgedAlerts.clear();
    this.session = {
      ...this.session,
      state: 'idle',
      startedAtMs: null,
      endedAtMs: null,
      stopReason: 'All captures deleted by user',
    };
  }

  acknowledgeAlert(id: string): void {
    this.acknowledgedAlerts.add(id);
  }

  /**
   * Deterministically materializes a single entry by monotonic id (1..N)
   * without storing 100,000 objects in JS memory.
   */
  generateSummaryById(id: number): HttpTransactionSummary {
    const total = this.getDatasetSize();
    const h = hash32(id * 2654435761);
    const h2 = hash32(h + 1013904223);
    const h3 = hash32(h2 + 1664525);

    const app = APP_TEMPLATES[h % APP_TEMPLATES.length] ?? APP_TEMPLATES[0]!;
    const host = app.hosts[h2 % app.hosts.length] ?? 'api.acmeshop.dev';
    const isDns = app.uid === 1000 && h % 3 !== 0;
    const isBank = app.packageName === 'com.northstar.bank';
    const isQuic = !isDns && host.includes('quic');
    const isWs = !isDns && !isBank && host.startsWith('ws');
    const isLegacyHttp = !isDns && host.startsWith('legacy.');
    const isLargeUpload = !isDns && id % 37 === 0;
    const isSlow = !isDns && id % 29 === 0;
    const isImage = !isDns && id % 17 === 0;
    const isStreaming = !isDns && !isWs && id % 43 === 0;

    let protocol: Protocol = 'HTTP/2';
    if (isDns) protocol = 'DNS';
    else if (isWs) protocol = 'WSS';
    else if (isQuic) protocol = 'HTTP/3';
    else if (isLegacyHttp) protocol = 'HTTP/1.1';
    else if (isBank) protocol = 'HTTPS';
    else protocol = h % 3 === 0 ? 'HTTP/1.1' : 'HTTP/2';

    const scheme: HttpTransactionSummary['scheme'] = isDns
      ? 'dns'
      : isWs
        ? 'wss'
        : isLegacyHttp
          ? 'http'
          : 'https';

    let decryptState: DecryptState = 'decrypted_user_ca';
    if (isDns) decryptState = 'not_applicable';
    else if (isLegacyHttp) decryptState = 'plaintext';
    else if (isBank) decryptState = 'encrypted_untrusted_or_pinned';
    else if (isQuic && h % 2 === 0) decryptState = 'quic_encrypted_passthrough';
    else if (!this.caEnabled || h3 % 11 === 0) decryptState = 'encrypted_no_ca';

    const methods: HttpMethod[] = ['GET', 'GET', 'GET', 'POST', 'POST', 'PUT', 'PATCH', 'DELETE'];
    let method: HttpMethod = isDns
      ? 'QUERY'
      : isWs
        ? 'GET'
        : isLargeUpload
          ? 'POST'
          : methods[h2 % methods.length] ?? 'GET';

    let path = isDns
      ? `/dns-query/${app.hosts[0] ?? 'example.org'}`
      : isWs
        ? '/ws/live-ticker'
        : isImage
          ? '/assets/hero-banner.svg'
          : isLargeUpload
            ? '/upload/diagnostics-archive.bin'
            : isStreaming
              ? '/stream/events?channel=orders'
              : PATH_TEMPLATES[h3 % PATH_TEMPLATES.length] ?? '/v2/catalog/featured';

    let statusCode: number | null = 200;
    let flowStatus: FlowStatus = 'complete';
    let errorReason: string | null = null;

    if (isDns) {
      statusCode = null;
      if (h3 % 25 === 0) {
        flowStatus = 'failed';
        errorReason = 'NXDOMAIN';
      }
    } else if (decryptState === 'encrypted_untrusted_or_pinned') {
      statusCode = null;
      flowStatus = 'failed';
      errorReason = 'TLS alert: certificate_unknown (client rejected user CA / pinned)';
    } else if (decryptState === 'encrypted_no_ca' || decryptState === 'quic_encrypted_passthrough') {
      statusCode = null;
      flowStatus = 'complete';
    } else if (isWs) {
      statusCode = 101;
      flowStatus = 'streaming';
    } else if (isStreaming) {
      statusCode = 200;
      flowStatus = 'streaming';
    } else if (h3 % 41 === 0) {
      statusCode = 502;
      flowStatus = 'failed';
      errorReason = 'Upstream reset before response complete';
    } else if (h3 % 31 === 0) {
      statusCode = 500;
      flowStatus = 'complete';
    } else if (h3 % 19 === 0) {
      statusCode = 404;
      flowStatus = 'complete';
    } else if (h3 % 23 === 0) {
      statusCode = 401;
      flowStatus = 'complete';
    } else if (h3 % 13 === 0) {
      statusCode = 304;
      flowStatus = 'complete';
    } else if (method === 'POST' && h3 % 4 === 0) {
      statusCode = 201;
    }

    const isHttpError = statusCode !== null && statusCode >= 400;
    const isTlsReject = decryptState === 'encrypted_untrusted_or_pinned';
    const hasError = flowStatus === 'failed' || isTlsReject || (statusCode !== null && statusCode >= 500);
    const hasWarning =
      !hasError &&
      (isLegacyHttp ||
        isLargeUpload ||
        isSlow ||
        decryptState === 'encrypted_no_ca' ||
        decryptState === 'quic_encrypted_passthrough' ||
        (statusCode !== null && statusCode >= 400));

    const ipVersion = h % 5 === 0 ? 6 : 4;
    const srcIp = ipVersion === 6 ? 'fd00:4e53::2' : '10.215.173.2';
    const dstIp =
      ipVersion === 6
        ? `2606:4700:${((h >> 8) & 0xffff).toString(16)}::${(h & 0xff).toString(16)}`
        : `${40 + (h % 160)}.${(h >> 4) % 255}.${(h >> 12) % 255}.${1 + (h2 % 250)}`;

    const bytesTx = isLargeUpload
      ? 104_857_600 // 100 MB test transfer representation
      : isDns
        ? 64 + (h % 90)
        : 320 + (h % 4800);
    const bytesRx = isDns
      ? 96 + (h2 % 180)
      : statusCode === 304
        ? 210
        : isImage
          ? 24_800 + (h2 % 12_000)
          : 480 + (h2 % 62_000);

    const packetsTx = Math.max(1, Math.ceil(bytesTx / 1380));
    const packetsRx = Math.max(1, Math.ceil(bytesRx / 1380));

    const durationMs = isSlow
      ? 2400 + (h3 % 4800)
      : isDns
        ? 8 + (h % 55)
        : isLargeUpload
          ? 14_200 + (h % 9000)
          : 18 + (h % 620);

    // Monotonically descending by id from total -> 1
    const offsetFromNewest = Math.max(0, total - id);
    const startedAtMs = this.baseTimeMs - offsetFromNewest * 420;
    const endedAtMs = flowStatus === 'streaming' ? null : startedAtMs + durationMs;

    const encodings: HttpTransactionSummary['contentEncoding'][] = [
      'gzip',
      'br',
      'identity',
      'zstd',
      'deflate',
    ];
    const contentEncoding =
      isDns || decryptState === 'encrypted_no_ca' || isBank
        ? 'identity'
        : isImage
          ? 'identity'
          : encodings[h % encodings.length] ?? 'gzip';

    const contentType = isDns
      ? 'application/dns-message'
      : isImage
        ? 'image/svg+xml'
        : isLargeUpload
          ? 'application/octet-stream'
          : isStreaming
            ? 'text/event-stream'
            : decryptState === 'encrypted_no_ca' || isBank
              ? 'application/octet-stream'
              : 'application/json; charset=utf-8';

    const url = isDns ? `dns://${host}` : `${scheme}://${host}${path}`;

    return {
      id,
      flowId: `fl-${(id % 9000) + 1000}`,
      sessionId: this.session.id,
      uid: app.uid,
      appName: app.name,
      appPackage: app.packageName,
      appColor: app.color,
      appInitials: app.initials,
      ipVersion,
      srcIp,
      srcPort: 38000 + (id % 25000),
      dstIp,
      dstPort: isDns ? 53 : isLegacyHttp ? 80 : 443,
      protocol,
      scheme,
      method,
      host,
      path,
      url,
      tlsSni: isDns || isLegacyHttp ? null : host,
      tlsVersion: isDns || isLegacyHttp ? null : isQuic ? 'TLS 1.3 (QUIC)' : 'TLS 1.3',
      tlsCipher: isDns || isLegacyHttp ? null : 'TLS_AES_256_GCM_SHA384',
      alpn: isDns || isLegacyHttp ? null : isQuic ? 'h3' : protocol === 'HTTP/2' ? 'h2' : 'http/1.1',
      statusCode,
      reasonPhrase: statusPhrase(statusCode),
      bytesTx,
      bytesRx,
      packetsTx,
      packetsRx,
      durationMs,
      startedAtMs,
      endedAtMs,
      flowStatus,
      decryptState,
      errorReason,
      isWebSocket: isWs,
      isStreaming,
      isChunked: !isDns && (isStreaming || h % 4 === 0),
      contentEncoding,
      contentType,
      hasWarning: isHttpError ? hasWarning : hasWarning,
      hasError,
    };
  }

  private matchesFilters(item: HttpTransactionSummary, filters: CaptureFilters, nowMs: number): boolean {
    if (filters.appUid !== null && item.uid !== filters.appUid) return false;
    if (filters.host !== null && item.host !== filters.host) return false;
    if (filters.method !== 'ALL' && item.method !== filters.method) return false;
    if (filters.protocol !== 'ALL' && item.protocol !== filters.protocol) return false;
    if (filters.decryptState !== 'ALL' && item.decryptState !== filters.decryptState) return false;
    if (filters.onlyWarningsOrErrors && !item.hasWarning && !item.hasError) return false;

    if (filters.statusClass !== 'ALL') {
      if (filters.statusClass === 'ERR') {
        if (!item.hasError) return false;
      } else {
        const s = item.statusCode;
        if (s === null) return false;
        if (filters.statusClass === '2xx' && (s < 200 || s >= 300)) return false;
        if (filters.statusClass === '3xx' && (s < 300 || s >= 400)) return false;
        if (filters.statusClass === '4xx' && (s < 400 || s >= 500)) return false;
        if (filters.statusClass === '5xx' && (s < 500 || s >= 600)) return false;
      }
    }

    if (filters.timeRange !== 'ALL') {
      const rangeMs =
        filters.timeRange === '1m'
          ? 60_000
          : filters.timeRange === '5m'
            ? 300_000
            : filters.timeRange === '15m'
              ? 900_000
              : filters.timeRange === '1h'
                ? 3_600_000
                : 86_400_000;
      if (nowMs - item.startedAtMs > rangeMs) return false;
    }

    const q = filters.search.trim().toLowerCase();
    if (q.length > 0) {
      const hit =
        item.host.toLowerCase().includes(q) ||
        item.path.toLowerCase().includes(q) ||
        item.appName.toLowerCase().includes(q) ||
        item.appPackage.toLowerCase().includes(q) ||
        item.dstIp.toLowerCase().includes(q) ||
        item.protocol.toLowerCase().includes(q) ||
        item.method.toLowerCase().includes(q) ||
        String(item.statusCode ?? '').includes(q);
      if (!hit) return false;
    }

    return true;
  }

  queryTransactions(
    filters: CaptureFilters,
    cursor: PageCursor | null,
    limit = 100,
  ): TransactionPage {
    const t0 = Date.now();
    const total = this.getDatasetSize();
    const startId = cursor ? Math.min(total, cursor.id - 1) : total;
    const items: HttpTransactionSummary[] = [];
    const nowMs = this.baseTimeMs;

    const hasNarrowFilter =
      filters.search.trim().length > 0 ||
      filters.appUid !== null ||
      filters.host !== null ||
      filters.method !== 'ALL' ||
      filters.statusClass !== 'ALL' ||
      filters.protocol !== 'ALL' ||
      filters.decryptState !== 'ALL' ||
      filters.timeRange !== 'ALL' ||
      filters.onlyWarningsOrErrors;

    // Keyset scan bounded cleanly to guarantee silky UI frame times even on 100k sets.
    const maxScan = hasNarrowFilter ? Math.min(startId, 12_000) : limit;
    let scanned = 0;
    let lastId = startId;

    for (let id = startId; id >= 1 && items.length < limit && scanned < maxScan; id--) {
      scanned++;
      lastId = id;
      const summary = this.generateSummaryById(id);
      if (this.matchesFilters(summary, filters, nowMs)) {
        items.push(summary);
      }
    }

    const moreAvailable = lastId > 1 && items.length === limit;
    const tail = items[items.length - 1];
    return {
      items,
      nextCursor: moreAvailable && tail ? {startedAtMs: tail.startedAtMs, id: tail.id} : null,
      totalMatching: hasNarrowFilter ? items.length + (lastId > 1 ? Math.round((lastId / Math.max(scanned, 1)) * items.length) : 0) : total,
      queryDurationMs: Math.max(0.4, Date.now() - t0),
    };
  }

  getTransactionDetail(id: number): HttpTransactionDetail {
    const summary = this.generateSummaryById(id);
    const isEncryptedOpaque =
      summary.decryptState === 'encrypted_no_ca' ||
      summary.decryptState === 'encrypted_untrusted_or_pinned' ||
      summary.decryptState === 'quic_encrypted_passthrough';

    const requestHeaders = isEncryptedOpaque
      ? []
      : [
          {name: 'Host', value: summary.host},
          {name: 'User-Agent', value: `${summary.appPackage}/4.12.0 (Android 15; NetScope-Test)`},
          {name: 'Accept', value: summary.contentType.includes('image') ? 'image/svg+xml,image/webp,*/*' : 'application/json'},
          {name: 'Accept-Encoding', value: 'gzip, deflate, br, zstd'},
          {
            name: 'Authorization',
            value: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3JfODQyMSIsInJvbGUiOiJkZXYifQ.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
          },
          {name: 'Cookie', value: 'session_id=ns_9f8a7b6c5d4e3f2a; csrf_token=77ab91cd22ef'},
          {name: 'X-API-Key', value: 'nsk_live_9821f04a6c2e48b7a91d'},
          {name: 'X-Request-Id', value: `req-${summary.id}-${summary.flowId}`},
        ];

    const responseHeaders = isEncryptedOpaque
      ? []
      : [
          {name: 'Content-Type', value: summary.contentType},
          {name: 'Content-Encoding', value: summary.contentEncoding},
          ...(summary.isChunked ? [{name: 'Transfer-Encoding', value: 'chunked'}] : [{name: 'Content-Length', value: String(summary.bytesRx)}]),
          {name: 'Set-Cookie', value: 'refresh_token=rt_0048ab19cd2233ff; HttpOnly; Secure; SameSite=Lax'},
          {name: 'Cache-Control', value: 'private, max-age=60'},
          {name: 'Server', value: 'nginx/1.27.2'},
          {name: 'X-NetScope-Stream', value: summary.flowId},
        ];

    const reqJsonObj = {
      event: summary.method === 'POST' ? 'checkout_submit' : 'fetch',
      client: {app: summary.appPackage, ipVersion: `IPv${summary.ipVersion}`},
      credentials: {
        password: 'CorrectHorseBatteryStaple!2027',
        access_token: 'tok_live_84821923aa44bb55',
      },
      metadata: {
        requestId: summary.id,
        chunked: summary.isChunked,
        retries: 0,
      },
    };

    const resJsonObj = {
      ok: !summary.hasError,
      status: summary.statusCode,
      flowId: summary.flowId,
      data: {
        items: [
          {id: 'item-101', name: 'Packet Tap Engine', sizeBytes: summary.bytesRx, verified: true},
          {id: 'item-102', name: 'SQLCipher Metadata Ledger', mode: 'WAL', encrypted: true},
        ],
        pagination: {cursor: `cur_${summary.id}`, hasMore: true},
      },
      auth: {
        session_id: 'sess_8812f0ab91cc',
        api_key: 'ak_9128ab39dd41',
      },
      integrity: {
        rawSha256: fakeSha256(summary.id + 1),
        decodedSha256: fakeSha256(summary.id + 2),
      },
    };

    const isImage = summary.contentType.startsWith('image/');
    const isBinaryReq = summary.path.includes('.bin');
    const decodedReqText =
      summary.scheme === 'dns' || isEncryptedOpaque || isBinaryReq
        ? null
        : summary.method === 'GET' || summary.method === 'HEAD' || summary.method === 'DELETE'
          ? null
          : JSON.stringify(reqJsonObj, null, 2);

    const decodedResText =
      summary.scheme === 'dns' || isEncryptedOpaque
        ? null
        : summary.isStreaming
          ? `data: {"seq":1,"status":"connected","flow":"${summary.flowId}"}\n\ndata: {"seq":2,"bytesRx":${summary.bytesRx}}\n\n`
          : isImage
            ? '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160">...</svg>'
            : JSON.stringify(resJsonObj, null, 2);

    const dnsMs = summary.scheme === 'dns' ? summary.durationMs : 4 + (summary.id % 19);
    const tcpMs = summary.scheme === 'dns' ? 0 : 8 + (summary.id % 32);
    const tlsMs = summary.scheme === 'https' || summary.scheme === 'wss' ? 16 + (summary.id % 48) : 0;
    const ttfbMs = summary.scheme === 'dns' ? 0 : Math.max(8, Math.round(summary.durationMs * 0.42));
    const downloadMs = Math.max(1, summary.durationMs - Math.min(summary.durationMs - 1, dnsMs + tcpMs + tlsMs + ttfbMs));

    const wsFrames: WsFrame[] = summary.isWebSocket
      ? [
          {seq: 1, direction: 'tx', opcode: 'text', fin: true, masked: true, payloadSize: 64, timestampMs: summary.startedAtMs + 42, preview: '{"op":"subscribe","channel":"orders"}', sha256: fakeSha256(id + 10)},
          {seq: 2, direction: 'rx', opcode: 'text', fin: true, masked: false, payloadSize: 96, timestampMs: summary.startedAtMs + 78, preview: '{"op":"subscribed","seq":1,"ok":true}', sha256: fakeSha256(id + 11)},
          {seq: 3, direction: 'rx', opcode: 'binary', fin: true, masked: false, payloadSize: 128, timestampMs: summary.startedAtMs + 220, preview: '<128 bytes binary frame>', sha256: fakeSha256(id + 12)},
          {seq: 4, direction: 'tx', opcode: 'ping', fin: true, masked: true, payloadSize: 4, timestampMs: summary.startedAtMs + 500, preview: 'PING', sha256: fakeSha256(id + 13)},
          {seq: 5, direction: 'rx', opcode: 'pong', fin: true, masked: false, payloadSize: 4, timestampMs: summary.startedAtMs + 528, preview: 'PONG', sha256: fakeSha256(id + 14)},
        ]
      : [];

    const rawRequestHead = isEncryptedOpaque
      ? `[TLS ciphertext — ${summary.decryptState}]\nSNI: ${summary.tlsSni ?? 'n/a'}\nALPN: ${summary.alpn ?? 'n/a'}\nCipher: ${summary.tlsCipher ?? 'n/a'}`
      : `${summary.method} ${summary.path} ${summary.protocol}\r\n` +
        requestHeaders.map(h => `${h.name}: ${h.value}`).join('\r\n');

    const rawResponseHead = isEncryptedOpaque
      ? `[TLS ciphertext — ${summary.errorReason ?? 'raw packets preserved in PCAPNG'}]`
      : `${summary.protocol} ${summary.statusCode ?? ''} ${summary.reasonPhrase}\r\n` +
        responseHeaders.map(h => `${h.name}: ${h.value}`).join('\r\n');

    return {
      ...summary,
      requestHeaders,
      responseHeaders,
      rawRequestHead,
      rawResponseHead,
      requestBody: {
        contentType: isBinaryReq ? 'application/octet-stream' : 'application/json',
        contentEncoding: 'identity',
        isChunked: isBinaryReq,
        isStreaming: false,
        rawSizeBytes: summary.bytesTx,
        decodedSizeBytes: isBinaryReq ? summary.bytesTx : decodedReqText ? decodedReqText.length : 0,
        rawSha256: fakeSha256(summary.id * 3 + 1),
        decodedSha256: fakeSha256(summary.id * 3 + 2),
        blobRef: `blobs/${summary.sessionId}/tx_${summary.id}.raw.enc`,
        isBinary: isBinaryReq || isEncryptedOpaque,
        isImage: false,
        isJson: !isBinaryReq && !isEncryptedOpaque && decodedReqText !== null,
        previewText: decodedReqText,
        rawPreviewText: decodedReqText,
      },
      responseBody: {
        contentType: summary.contentType,
        contentEncoding: summary.contentEncoding,
        isChunked: summary.isChunked,
        isStreaming: summary.isStreaming,
        rawSizeBytes: summary.bytesRx,
        decodedSizeBytes: isEncryptedOpaque
          ? summary.bytesRx
          : summary.contentEncoding === 'identity'
            ? summary.bytesRx
            : Math.round(summary.bytesRx * 2.4),
        rawSha256: fakeSha256(summary.id * 5 + 1),
        decodedSha256: fakeSha256(summary.id * 5 + 2),
        blobRef: `blobs/${summary.sessionId}/rx_${summary.id}.raw.enc`,
        isBinary: isEncryptedOpaque || summary.scheme === 'dns',
        isImage,
        isJson: !isEncryptedOpaque && !isImage && !summary.isStreaming && summary.scheme !== 'dns',
        previewText: decodedResText,
        rawPreviewText:
          summary.contentEncoding === 'identity'
            ? decodedResText
            : `[${summary.contentEncoding} compressed wire bytes: ${summary.bytesRx} B — switch to Hex view or Decoded mode]`,
        imageDataUri: isImage ? SAMPLE_SVG_IMAGE_URI : null,
      },
      timing: {
        dnsMs,
        tcpMs,
        tlsMs,
        ttfbMs,
        downloadMs,
        totalMs: summary.durationMs,
      },
      wsFrames,
      dns:
        summary.scheme === 'dns'
          ? {
              queryName: summary.host,
              qtype: summary.id % 2 === 0 ? 'A' : 'AAAA',
              rcode: summary.flowStatus === 'failed' ? 'NXDOMAIN' : 'NOERROR',
              answers: summary.flowStatus === 'failed' ? [] : [summary.dstIp],
              ttlSec: 120,
              rttMs: summary.durationMs,
            }
          : null,
      pcapSegmentId: `seg-${String(Math.floor(summary.id / 500) + 1).padStart(4, '0')}.pcapng.enc`,
      pcapOffset: (summary.id % 500) * 1840,
      pcapPacketCount: summary.packetsTx + summary.packetsRx,
      rawPacketNote:
        'Phase 1 mock metadata. In Phase 3, every raw IPv4/IPv6 packet is stored verbatim in segmented AES-256-GCM PCAPNG files.',
    };
  }

  getHexChunk(transactionId: number, side: 'tx' | 'rx', offset: number, length = 256): HexChunk {
    const detail = this.getTransactionDetail(transactionId);
    const totalBytes = side === 'tx' ? detail.requestBody.rawSizeBytes : detail.responseBody.rawSizeBytes;
    const clampedOffset = Math.max(0, Math.min(offset, Math.max(0, totalBytes - 1)));
    const count = Math.max(0, Math.min(length, totalBytes - clampedOffset));
    const bytes: number[] = [];

    const source = side === 'tx' ? detail.requestBody.previewText : detail.responseBody.previewText;
    for (let i = 0; i < count; i++) {
      const idx = clampedOffset + i;
      if (source && idx < source.length && detail.responseBody.contentEncoding === 'identity') {
        bytes.push(source.charCodeAt(idx) & 0xff);
      } else {
        // Deterministic pseudo-wire bytes
        bytes.push(hash32(transactionId * 71 + idx + (side === 'tx' ? 11 : 29)) & 0xff);
      }
    }

    return {
      offset: clampedOffset,
      totalBytes,
      bytes,
      isEncryptedOnDisk: true,
    };
  }

  getApps(): AppSummary[] {
    const total = this.getDatasetSize();
    const scale = total === 0 ? 0 : total / 2500;
    return APP_TEMPLATES.map((app, i) => {
      const baseReqs = Math.round((total / APP_TEMPLATES.length) * (0.7 + ((i * 19) % 7) * 0.1));
      const tx = Math.round((12_400_000 + i * 21_500_000) * Math.max(scale, 0.01));
      const rx = Math.round((28_200_000 + i * 44_000_000) * Math.max(scale, 0.01));
      return {
        uid: app.uid,
        packageName: app.packageName,
        name: app.name,
        color: app.color,
        initials: app.initials,
        isSystem: app.isSystem,
        bytesTx: total === 0 ? 0 : tx,
        bytesRx: total === 0 ? 0 : rx,
        packetCount: total === 0 ? 0 : Math.ceil((tx + rx) / 1380),
        requestCount: total === 0 ? 0 : baseReqs,
        errorCount: total === 0 ? 0 : app.packageName === 'com.northstar.bank' ? Math.round(baseReqs * 0.9) : Math.round(baseReqs * 0.04),
        decryptedCount: total === 0 ? 0 : app.packageName === 'com.northstar.bank' || app.uid === 1000 ? 0 : Math.round(baseReqs * 0.85),
        pinnedOrRejectedCount: total === 0 ? 0 : app.packageName === 'com.northstar.bank' ? baseReqs : 0,
        encryptedNoCaCount: total === 0 ? 0 : app.uid === 1000 ? 0 : this.caEnabled ? Math.round(baseReqs * 0.08) : baseReqs,
        lastActiveMs: this.baseTimeMs - i * 4800,
      };
    }).sort((a, b) => b.bytesRx + b.bytesTx - (a.bytesRx + a.bytesTx));
  }

  getCounters(): CaptureCounters {
    const total = this.getDatasetSize();
    const isDiskFull = this.session.state === 'stopped_disk_full';
    const isOsKilled = this.session.state === 'interrupted_by_os';
    const reasons: CounterReason[] = [
      {
        key: 'encrypted_no_ca',
        label: 'Encrypted (User CA disabled)',
        severity: 'warning',
        count: this.caEnabled ? Math.round(total * 0.06) : Math.round(total * 0.82),
        bytes: Math.round(total * 1820),
        detail: 'TLS traffic recorded as raw PCAPNG + SNI; decryption skipped because CA is off or disabled for flow.',
      },
      {
        key: 'encrypted_untrusted_or_pinned',
        label: 'TLS rejected / cert pinning',
        severity: 'error',
        count: Math.round(total * 0.14),
        bytes: Math.round(total * 340),
        detail: 'Client rejected user CA (e.g. certificate pinning or Android 7+ default trust). Never bypassed.',
      },
      {
        key: 'quic_encrypted_passthrough',
        label: 'QUIC / HTTP/3 passthrough',
        severity: 'warning',
        count: Math.round(total * 0.04),
        bytes: Math.round(total * 940),
        detail: 'UDP/443 QUIC packets captured raw; payload not decrypted.',
      },
      {
        key: 'unsupported_protocol',
        label: 'Unsupported protocol',
        severity: 'info',
        count: Math.round(total * 0.004),
        bytes: Math.round(total * 36),
        detail: 'Non-HTTP binary TCP/UDP or ICMPv6 edge packets preserved in raw PCAPNG only.',
      },
      {
        key: 'http_decode_error',
        label: 'HTTP decode error',
        severity: 'error',
        count: Math.round(total * 0.002),
        bytes: Math.round(total * 18),
        detail: 'Malformed framing or unknown Content-Encoding; raw wire bytes preserved untouched.',
      },
      {
        key: 'flow_interrupted',
        label: 'Flow interrupted',
        severity: isOsKilled ? 'error' : 'warning',
        count: Math.round(total * 0.012) + (isOsKilled ? 14 : 0),
        bytes: Math.round(total * 120),
        detail: isOsKilled
          ? 'Session ended by Android OS kill; open streams flushed to disk as partial.'
          : 'Connection closed early by client, server, or network switch.',
      },
      {
        key: 'disk_full_paused',
        label: 'Disk full pause',
        severity: isDiskFull ? 'error' : 'info',
        count: isDiskFull ? 1 : 0,
        bytes: 0,
        detail: 'Clean pause when free storage hits the configured safety floor (no silent truncation).',
      },
      {
        key: 'tun_read_error',
        label: 'TUN read errors',
        severity: 'info',
        count: 0,
        bytes: 0,
        detail: 'Zero kernel TUN read errors reported.',
      },
      {
        key: 'socket_protect_failed',
        label: 'Socket protect failures',
        severity: 'info',
        count: 0,
        bytes: 0,
        detail: 'All outbound sockets protected from VPN routing loop.',
      },
      {
        key: 'queue_overflow',
        label: 'Buffer drops (backpressure)',
        severity: 'info',
        count: 0,
        bytes: 0,
        detail: 'Backpressure prevents silent packet drops in memory.',
      },
      {
        key: 'disk_write_error',
        label: 'Disk write errors',
        severity: 'info',
        count: 0,
        bytes: 0,
        detail: 'All raw PCAPNG segments and body blobs persisted cleanly.',
      },
    ];

    const droppedPackets = 0;
    return {
      tunPacketsRead: Math.round(total * 18.4),
      tunBytesRead: Math.round(total * 19_400),
      flowsTotal: Math.round(total * 0.62),
      transactionsTotal: total,
      droppedPackets,
      diskFreeBytes: isDiskFull ? 198 * 1024 * 1024 : 28.4 * 1024 * 1024 * 1024,
      diskUsedByCapturesBytes: Math.round(total * 42_500),
      diskFloorBytes: 200 * 1024 * 1024,
      reasons,
    };
  }

  getAlerts(): AlertItem[] {
    const total = this.getDatasetSize();
    if (total === 0) return [];
    const items: AlertItem[] = [
      {
        id: 'alert-unenc-1',
        transactionId: Math.max(1, total - 12),
        severity: 'warning',
        kind: 'unencrypted_http',
        title: 'Unencrypted HTTP request detected',
        message: 'ClearCast sent plaintext HTTP/1.1 traffic to legacy.clearcast.example:80.',
        appName: 'ClearCast',
        host: 'legacy.clearcast.example',
        createdAtMs: this.baseTimeMs - 18_000,
        acknowledged: this.acknowledgedAlerts.has('alert-unenc-1'),
      },
      {
        id: 'alert-upload-1',
        transactionId: Math.max(1, total - 37),
        severity: 'warning',
        kind: 'large_upload',
        title: 'Large upload (100.0 MB)',
        message: 'Acme Shop (Debug) streamed 100 MB to /upload/diagnostics-archive.bin.',
        appName: 'Acme Shop (Debug)',
        host: 'api.acmeshop.dev',
        createdAtMs: this.baseTimeMs - 45_000,
        acknowledged: this.acknowledgedAlerts.has('alert-upload-1'),
      },
      {
        id: 'alert-pinned-1',
        transactionId: Math.max(1, total - 9),
        severity: 'error',
        kind: 'capture_error',
        title: 'TLS handshake rejected (pinned)',
        message: 'NorthStar Bank rejected the user CA certificate. Traffic was not bypassed.',
        appName: 'NorthStar Bank',
        host: 'pin.northstarbank.example',
        createdAtMs: this.baseTimeMs - 72_000,
        acknowledged: this.acknowledgedAlerts.has('alert-pinned-1'),
      },
      {
        id: 'alert-slow-1',
        transactionId: Math.max(1, total - 29),
        severity: 'warning',
        kind: 'slow_request',
        title: 'Slow request (4.8 s)',
        message: 'StreamWave /v2/search exceeded slow threshold (2,000 ms).',
        appName: 'StreamWave',
        host: 'media.streamwave.example',
        createdAtMs: this.baseTimeMs - 110_000,
        acknowledged: this.acknowledgedAlerts.has('alert-slow-1'),
      },
      {
        id: 'alert-fail-1',
        transactionId: Math.max(1, total - 41),
        severity: 'error',
        kind: 'failed_request',
        title: 'HTTP 502 Bad Gateway',
        message: 'Upstream reset connection before response completed.',
        appName: 'Chrome',
        host: 'api.github.com',
        createdAtMs: this.baseTimeMs - 140_000,
        acknowledged: this.acknowledgedAlerts.has('alert-fail-1'),
      },
    ];
    if (this.session.state === 'stopped_disk_full') {
      items.unshift({
        id: 'alert-disk-full',
        transactionId: null,
        severity: 'error',
        kind: 'disk_warning',
        title: 'Capture paused: disk safety floor reached',
        message: 'Free storage fell below 200 MB. Existing captures are intact and verified.',
        appName: 'NetScope Engine',
        host: 'local-storage',
        createdAtMs: Date.now(),
        acknowledged: false,
      });
    }
    return items;
  }

  getInsights(): InsightsSnapshot {
    const apps = this.getApps();
    const total = this.getDatasetSize();
    const totalErrors = Math.round(total * 0.082);
    const totalWarnings = Math.round(total * 0.145);

    return {
      topApps: apps.slice(0, 6).map(a => ({
        name: a.name,
        packageName: a.packageName,
        bytesTx: a.bytesTx,
        bytesRx: a.bytesRx,
        color: a.color,
      })),
      topDomains: [
        {host: 'api.acmeshop.dev', requests: Math.round(total * 0.24), bytes: Math.round(total * 12_400), errors: Math.round(total * 0.01)},
        {host: 'media.streamwave.example', requests: Math.round(total * 0.19), bytes: Math.round(total * 28_900), errors: Math.round(total * 0.008)},
        {host: 'api.github.com', requests: Math.round(total * 0.13), bytes: Math.round(total * 4_200), errors: Math.round(total * 0.009)},
        {host: 'pin.northstarbank.example', requests: Math.round(total * 0.11), bytes: Math.round(total * 1_650), errors: Math.round(total * 0.04)},
        {host: 'sync.chatloop.example', requests: Math.round(total * 0.09), bytes: Math.round(total * 3_100), errors: Math.round(total * 0.004)},
      ],
      errorRatePercent: total === 0 ? 0 : 8.2,
      totalRequests: total,
      totalErrors,
      totalWarnings,
      protocolBreakdown: [
        {protocol: 'HTTP/2', count: Math.round(total * 0.48), bytes: Math.round(total * 22_000)},
        {protocol: 'HTTP/1.1', count: Math.round(total * 0.22), bytes: Math.round(total * 8_100)},
        {protocol: 'HTTPS', count: Math.round(total * 0.11), bytes: Math.round(total * 2_400)},
        {protocol: 'HTTP/3', count: Math.round(total * 0.07), bytes: Math.round(total * 6_300)},
        {protocol: 'WSS', count: Math.round(total * 0.05), bytes: Math.round(total * 1_800)},
        {protocol: 'DNS', count: Math.round(total * 0.07), bytes: Math.round(total * 140)},
      ],
      statusBuckets: [
        {label: '2xx', count: Math.round(total * 0.62), isError: false, isWarning: false},
        {label: '3xx', count: Math.round(total * 0.09), isError: false, isWarning: false},
        {label: '4xx', count: Math.round(total * 0.07), isError: false, isWarning: true},
        {label: '5xx', count: Math.round(total * 0.03), isError: true, isWarning: false},
        {label: 'TLS/Fail', count: Math.round(total * 0.12), isError: true, isWarning: false},
      ],
    };
  }

  exportMock(format: ExportFormat): ExportResult {
    const records = this.getDatasetSize();
    const ext = format.toLowerCase();
    const bytes =
      format === 'PCAPNG' || format === 'PCAP'
        ? Math.round(records * 18_400)
        : format === 'HAR'
          ? Math.round(records * 3_800)
          : Math.round(records * 290);
    return {
      format,
      path: `/storage/emulated/0/Android/data/com.netscope/files/exports/netscope_${this.session.id}.${ext}`,
      bytes,
      records,
      sha256: fakeSha256(records + format.length * 100),
      isMockPreview: true,
    };
  }

  getPcapSegments() {
    const total = this.getDatasetSize();
    if (total === 0) return [];
    const segCount = Math.max(1, Math.min(4, Math.ceil(total / 25000)));
    return Array.from({length: segCount}, (_, i) => ({
      segmentId: `${this.session.id}-seg-${String(i + 1).padStart(4, '0')}`,
      sessionId: this.session.id,
      relPath: `pcap/${this.session.id}_seg-${String(i + 1).padStart(4, '0')}.pcapng.enc`,
      firstTsUs: (this.baseTimeMs - (segCount - i) * 60_000) * 1000,
      lastTsUs: (this.baseTimeMs - (segCount - i - 1) * 60_000) * 1000,
      packetCount: Math.round((total * 18.4) / segCount),
      sizeBytes: Math.round((total * 19_400) / segCount),
      sha256: fakeSha256(8000 + i),
      isEncrypted: true,
    }));
  }
}

export const mockEngine = new MockCaptureEngine(2500);
