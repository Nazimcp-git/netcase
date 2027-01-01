export type Protocol =
  | 'HTTP/1.1'
  | 'HTTP/2'
  | 'HTTP/3'
  | 'HTTPS'
  | 'WS'
  | 'WSS'
  | 'DNS'
  | 'TCP'
  | 'UDP';

export type IpVersion = 4 | 6;

export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS'
  | 'CONNECT'
  | 'QUERY'
  | 'STREAM'
  | 'NONE';

export type SessionState =
  | 'idle'
  | 'running'
  | 'stopped'
  | 'interrupted_by_os'
  | 'stopped_disk_full'
  | 'vpn_revoked';

export type DecryptState =
  | 'plaintext'
  | 'decrypted_user_ca'
  | 'encrypted_no_ca'
  | 'encrypted_untrusted_or_pinned'
  | 'quic_encrypted_passthrough'
  | 'not_applicable';

export type FlowStatus =
  | 'complete'
  | 'streaming'
  | 'failed'
  | 'interrupted'
  | 'timeout'
  | 'reset';

export type DropReasonKey =
  | 'encrypted_no_ca'
  | 'encrypted_untrusted_or_pinned'
  | 'quic_encrypted_passthrough'
  | 'unsupported_protocol'
  | 'http_decode_error'
  | 'flow_interrupted'
  | 'disk_full_paused'
  | 'tun_read_error'
  | 'socket_protect_failed'
  | 'queue_overflow'
  | 'disk_write_error';

export interface CounterReason {
  key: DropReasonKey;
  label: string;
  severity: 'info' | 'warning' | 'error';
  count: number;
  bytes: number;
  detail: string;
}

export interface CaptureCounters {
  tunPacketsRead: number;
  tunBytesRead: number;
  flowsTotal: number;
  transactionsTotal: number;
  droppedPackets: number;
  diskFreeBytes: number;
  diskUsedByCapturesBytes: number;
  diskFloorBytes: number;
  reasons: CounterReason[];
}

export interface SessionInfo {
  id: string;
  state: SessionState;
  startedAtMs: number | null;
  endedAtMs: number | null;
  stopReason: string | null;
  networkType: 'Wi-Fi' | 'Cellular' | 'Offline' | 'Ethernet';
  caEnabled: boolean;
  ipv6Enabled: boolean;
  http3Enabled: boolean;
  modeLabel: 'MOCK ENGINE (PHASE 1)' | 'NATIVE VPN CAPTURE';
}

export interface HeaderEntry {
  name: string;
  value: string;
}

export interface TimingBreakdown {
  dnsMs: number;
  tcpMs: number;
  tlsMs: number;
  ttfbMs: number;
  downloadMs: number;
  totalMs: number;
}

export interface BodyMeta {
  contentType: string;
  contentEncoding: 'identity' | 'gzip' | 'br' | 'deflate' | 'zstd';
  isChunked: boolean;
  isStreaming: boolean;
  rawSizeBytes: number;
  decodedSizeBytes: number;
  rawSha256: string;
  decodedSha256: string;
  blobRef: string | null;
  isBinary: boolean;
  isImage: boolean;
  isJson: boolean;
  previewText: string | null;
  rawPreviewText: string | null;
  imageDataUri?: string | null;
}

export interface WsFrame {
  seq: number;
  direction: 'tx' | 'rx';
  opcode: 'text' | 'binary' | 'ping' | 'pong' | 'close';
  fin: boolean;
  masked: boolean;
  payloadSize: number;
  timestampMs: number;
  preview: string;
  sha256: string;
}

export interface DnsInfo {
  queryName: string;
  qtype: 'A' | 'AAAA' | 'CNAME' | 'HTTPS' | 'SVCB' | 'TXT' | 'MX';
  rcode: 'NOERROR' | 'NXDOMAIN' | 'SERVFAIL' | 'REFUSED';
  answers: string[];
  ttlSec: number;
  rttMs: number;
}

export interface AppSummary {
  uid: number;
  packageName: string;
  name: string;
  iconUri?: string | null;
  color: string;
  initials: string;
  isSystem: boolean;
  bytesTx: number;
  bytesRx: number;
  packetCount: number;
  requestCount: number;
  errorCount: number;
  decryptedCount: number;
  pinnedOrRejectedCount: number;
  encryptedNoCaCount: number;
  lastActiveMs: number;
}

export interface HttpTransactionSummary {
  id: number;
  flowId: string;
  sessionId: string;
  uid: number;
  appName: string;
  appPackage: string;
  appIconUri?: string | null;
  appColor: string;
  appInitials: string;
  ipVersion: IpVersion;
  srcIp: string;
  srcPort: number;
  dstIp: string;
  dstPort: number;
  protocol: Protocol;
  scheme: 'http' | 'https' | 'ws' | 'wss' | 'dns' | 'tcp' | 'udp';
  method: HttpMethod;
  host: string;
  path: string;
  url: string;
  tlsSni: string | null;
  tlsVersion: string | null;
  tlsCipher: string | null;
  alpn: string | null;
  statusCode: number | null;
  reasonPhrase: string;
  bytesTx: number;
  bytesRx: number;
  packetsTx: number;
  packetsRx: number;
  durationMs: number;
  startedAtMs: number;
  endedAtMs: number | null;
  flowStatus: FlowStatus;
  decryptState: DecryptState;
  errorReason: string | null;
  isWebSocket: boolean;
  isStreaming: boolean;
  isChunked: boolean;
  contentEncoding: 'identity' | 'gzip' | 'br' | 'deflate' | 'zstd';
  contentType: string;
  hasWarning: boolean;
  hasError: boolean;
}

export interface HttpTransactionDetail extends HttpTransactionSummary {
  requestHeaders: HeaderEntry[];
  responseHeaders: HeaderEntry[];
  rawRequestHead: string;
  rawResponseHead: string;
  requestBody: BodyMeta;
  responseBody: BodyMeta;
  timing: TimingBreakdown;
  wsFrames: WsFrame[];
  dns: DnsInfo | null;
  pcapSegmentId: string;
  pcapOffset: number;
  pcapPacketCount: number;
  rawPacketNote: string;
}

export interface HexChunk {
  offset: number;
  totalBytes: number;
  bytes: number[];
  isEncryptedOnDisk: boolean;
}

export interface ThroughputPoint {
  tsMs: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
}

export type AlertKind =
  | 'unencrypted_http'
  | 'large_upload'
  | 'slow_request'
  | 'failed_request'
  | 'disk_warning'
  | 'capture_error';

export interface AlertItem {
  id: string;
  transactionId: number | null;
  severity: 'warning' | 'error';
  kind: AlertKind;
  title: string;
  message: string;
  appName: string;
  host: string;
  createdAtMs: number;
  acknowledged: boolean;
}

export interface InsightsSnapshot {
  topApps: Array<{name: string; packageName: string; bytesTx: number; bytesRx: number; color: string}>;
  topDomains: Array<{host: string; requests: number; bytes: number; errors: number}>;
  errorRatePercent: number;
  totalRequests: number;
  totalErrors: number;
  totalWarnings: number;
  protocolBreakdown: Array<{protocol: Protocol; count: number; bytes: number}>;
  statusBuckets: Array<{label: string; count: number; isError: boolean; isWarning: boolean}>;
}

export interface PageCursor {
  startedAtMs: number;
  id: number;
}

export interface TransactionPage {
  items: HttpTransactionSummary[];
  nextCursor: PageCursor | null;
  totalMatching: number;
  queryDurationMs: number;
}

export type ExportFormat = 'HAR' | 'PCAP' | 'PCAPNG' | 'CSV';

export interface ExportResult {
  format: ExportFormat;
  path: string;
  bytes: number;
  records: number;
  sha256: string;
  isMockPreview: boolean;
}

export interface PcapSegment {
  segmentId: string;
  sessionId: string;
  relPath: string;
  firstTsUs: number;
  lastTsUs: number;
  packetCount: number;
  sizeBytes: number;
  sha256: string;
  isEncrypted: boolean;
}
