import {NativeModules, Platform} from 'react-native';
import type {
  AlertItem,
  AppSummary,
  CaptureCounters,
  ExportFormat,
  ExportResult,
  HexChunk,
  HttpTransactionDetail,
  InsightsSnapshot,
  PageCursor,
  PcapSegment,
  SessionInfo,
  ThroughputPoint,
  TransactionPage,
} from '../types/capture';
import type {CaptureFilters} from '../types/filters';
import {mockEngine} from './mockEngine';

interface RawNetScopeNativeModule {
  prepareVpn(): Promise<boolean>;
  startCapture(options: {caEnabled: boolean; ipv6Enabled: boolean; http3Enabled: boolean}): Promise<string>;
  stopCapture(): Promise<string>;
  getSession(): Promise<string>;
  getCounters(): Promise<string>;
  getApps(): Promise<string>;
  getPcapSegments(): Promise<string>;
  getAlerts(): Promise<string>;
  acknowledgeAlert(id: string): Promise<boolean>;
  getHexChunk(relPath: string, offset: number, length: number): Promise<string>;
  getUserCaStatus(): Promise<string>;
  generateUserCa(): Promise<string>;
  setPin(pin: string): Promise<boolean>;
  verifyPin(pin: string): Promise<boolean>;
  authenticateBiometric(): Promise<boolean>;
  getInsights(): Promise<string>;
  exportCapture(format: string): Promise<string>;
  queryTransactions(filtersJson: string, cursorStartedMs: number, limit: number): Promise<string>;
  deleteAllCaptures(): Promise<boolean>;
}

const nativeMod =
  Platform.OS === 'android'
    ? (NativeModules.NetScopeModule as RawNetScopeNativeModule | undefined)
    : undefined;

const hasNative = Boolean(nativeMod && typeof nativeMod.prepareVpn === 'function');

let prevNativeBytes = 0;
let prevNativeSampleMs = 0;

/**
 * Contract matching the Android Kotlin `NetScopeModule` (`:capture` VpnService + SQLCipher).
 * Uses the native module automatically when built inside the Android APK, and falls back to
 * `mockEngine` in JS-only/Jest previews.
 */
export interface UserCaStatus {
  exists: boolean;
  certPath: string;
  exportedPublicCertPath: string | null;
}

export interface NetScopeNativeBridge {
  isMockMode: boolean;
  prepareVpn(): Promise<boolean>;
  getUserCaStatus(): Promise<UserCaStatus>;
  generateUserCa(): Promise<UserCaStatus>;
  setPin(pin: string): Promise<boolean>;
  verifyPin(pin: string): Promise<boolean>;
  authenticateBiometric(): Promise<boolean>;
  getSession(): Promise<SessionInfo>;
  startCapture(options: {caEnabled: boolean; ipv6Enabled: boolean; http3Enabled: boolean}): Promise<SessionInfo>;
  stopCapture(): Promise<SessionInfo>;
  simulateOsKill(): Promise<SessionInfo>;
  simulateDiskFull(): Promise<SessionInfo>;
  setDatasetSize(size: number): Promise<void>;
  queryTransactions(filters: CaptureFilters, cursor: PageCursor | null, limit?: number): Promise<TransactionPage>;
  getTransactionDetail(id: number): Promise<HttpTransactionDetail>;
  getHexChunk(transactionId: number, side: 'tx' | 'rx', offset: number, length?: number): Promise<HexChunk>;
  getApps(): Promise<AppSummary[]>;
  getPcapSegments(): Promise<PcapSegment[]>;
  getCounters(): Promise<CaptureCounters>;
  getAlerts(): Promise<AlertItem[]>;
  acknowledgeAlert(id: string): Promise<void>;
  getInsights(): Promise<InsightsSnapshot>;
  getInitialThroughput(): Promise<ThroughputPoint[]>;
  sampleThroughput(): Promise<ThroughputPoint>;
  exportCapture(format: ExportFormat): Promise<ExportResult>;
  deleteAllCaptures(): Promise<void>;
}

export const nativeBridge: NetScopeNativeBridge = {
  isMockMode: !hasNative,
  async prepareVpn() {
    if (hasNative && nativeMod) {
      return nativeMod.prepareVpn();
    }
    return true;
  },
  async getUserCaStatus() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.getUserCaStatus()) as UserCaStatus;
    }
    return {
      exists: false,
      certPath: '/data/user/0/com.netscope/files/ca/netscope-ca.crt',
      exportedPublicCertPath: null,
    };
  },
  async generateUserCa() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.generateUserCa()) as UserCaStatus;
    }
    return {
      exists: true,
      certPath: '/data/user/0/com.netscope/files/ca/netscope-ca.crt',
      exportedPublicCertPath: '/storage/emulated/0/Android/data/com.netscope/files/exports/NetScope_User_CA.crt',
    };
  },
  async setPin(pin) {
    if (hasNative && nativeMod) {
      return nativeMod.setPin(pin);
    }
    return true;
  },
  async verifyPin(pin) {
    if (hasNative && nativeMod) {
      return nativeMod.verifyPin(pin);
    }
    return pin === '1234';
  },
  async authenticateBiometric() {
    if (hasNative && nativeMod) {
      return nativeMod.authenticateBiometric();
    }
    return true;
  },
  async getSession() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.getSession()) as SessionInfo;
    }
    return mockEngine.getSession();
  },
  async startCapture(options) {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.startCapture(options)) as SessionInfo;
    }
    mockEngine.setCaEnabled(options.caEnabled);
    return mockEngine.startSession();
  },
  async stopCapture() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.stopCapture()) as SessionInfo;
    }
    return mockEngine.stopSession('Stopped by user');
  },
  async simulateOsKill() {
    return mockEngine.simulateOsKill();
  },
  async simulateDiskFull() {
    return mockEngine.simulateDiskFull();
  },
  async setDatasetSize(size) {
    mockEngine.setDatasetSize(size);
  },
  async queryTransactions(filters, cursor, limit = 100) {
    if (hasNative && nativeMod) {
      const raw = await nativeMod.queryTransactions(
        JSON.stringify(filters),
        cursor?.startedAtMs ?? 0,
        limit,
      );
      return JSON.parse(raw) as TransactionPage;
    }
    return mockEngine.queryTransactions(filters, cursor, limit);
  },
  async getTransactionDetail(id) {
    // Phase 4 wires full HTTP/header/body/WS detail from native DB & encrypted blob files.
    return mockEngine.getTransactionDetail(id);
  },
  async getHexChunk(transactionId, side, offset, length = 256) {
    // Phase 5 wires random-access chunked AES-256-GCM decryption from disk.
    return mockEngine.getHexChunk(transactionId, side, offset, length);
  },
  async getApps() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.getApps()) as AppSummary[];
    }
    return mockEngine.getApps();
  },
  async getPcapSegments() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.getPcapSegments()) as PcapSegment[];
    }
    return mockEngine.getPcapSegments();
  },
  async getCounters() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.getCounters()) as CaptureCounters;
    }
    return mockEngine.getCounters();
  },
  async getAlerts() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.getAlerts()) as AlertItem[];
    }
    return mockEngine.getAlerts();
  },
  async acknowledgeAlert(id) {
    if (hasNative && nativeMod) {
      await nativeMod.acknowledgeAlert(id);
      return;
    }
    mockEngine.acknowledgeAlert(id);
  },
  async getInsights() {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.getInsights()) as InsightsSnapshot;
    }
    return mockEngine.getInsights();
  },
  async getInitialThroughput() {
    if (hasNative && nativeMod) {
      const now = Date.now();
      prevNativeBytes = 0;
      prevNativeSampleMs = now;
      return Array.from({length: 36}, (_, i) => ({
        tsMs: now - (35 - i) * 1000,
        rxBytesPerSec: 0,
        txBytesPerSec: 0,
      }));
    }
    return mockEngine.getInitialThroughputSeries(36);
  },
  async sampleThroughput() {
    if (hasNative && nativeMod) {
      const now = Date.now();
      try {
        const counters = JSON.parse(await nativeMod.getCounters()) as CaptureCounters;
        const totalBytes = counters.tunBytesRead ?? 0;
        const dtSec = prevNativeSampleMs > 0 ? Math.max(0.25, (now - prevNativeSampleMs) / 1000) : 1;
        const delta = prevNativeSampleMs > 0 && totalBytes >= prevNativeBytes ? totalBytes - prevNativeBytes : 0;
        prevNativeBytes = totalBytes;
        prevNativeSampleMs = now;
        const rate = Math.round(delta / dtSec);
        return {tsMs: now, rxBytesPerSec: rate, txBytesPerSec: 0};
      } catch {
        return {tsMs: now, rxBytesPerSec: 0, txBytesPerSec: 0};
      }
    }
    return mockEngine.tickLive();
  },
  async exportCapture(format) {
    if (hasNative && nativeMod) {
      return JSON.parse(await nativeMod.exportCapture(format)) as ExportResult;
    }
    return mockEngine.exportMock(format);
  },
  async deleteAllCaptures() {
    if (hasNative && nativeMod) {
      await nativeMod.deleteAllCaptures();
      return;
    }
    mockEngine.deleteAll();
  },
};
