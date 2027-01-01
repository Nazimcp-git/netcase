jest.mock('react-native', () => ({
  Platform: {OS: 'android'},
  NativeModules: {},
}));

import {nativeBridge} from '../services/nativeBridge';

describe('nativeBridge (Phase 2 fallback & contract)', () => {
  it('falls back to mock engine when NetScopeModule is not linked', () => {
    expect(nativeBridge.isMockMode).toBe(true);
  });

  it('resolves prepareVpn cleanly in mock mode', async () => {
    await expect(nativeBridge.prepareVpn()).resolves.toBe(true);
  });

  it('returns structured counters matching Go Ledger schema', async () => {
    const counters = await nativeBridge.getCounters();
    expect(typeof counters.tunPacketsRead).toBe('number');
    expect(typeof counters.droppedPackets).toBe('number');
    expect(Array.isArray(counters.reasons)).toBe(true);
    expect(counters.reasons.some(r => r.key === 'encrypted_untrusted_or_pinned')).toBe(true);
    expect(counters.reasons.some(r => r.key === 'disk_full_paused')).toBe(true);
    expect(counters.reasons.some(r => r.key === 'disk_write_error')).toBe(true);
  });

  it('exposes encrypted PCAPNG segment metadata', async () => {
    const segs = await nativeBridge.getPcapSegments();
    expect(segs.length).toBeGreaterThan(0);
    expect(segs[0]!.isEncrypted).toBe(true);
    expect(segs[0]!.sha256).toHaveLength(64);
    expect(segs[0]!.relPath).toMatch(/\.pcapng\.enc$/);
  });

  it('supports on-device User CA and lock verification contract', async () => {
    const before = await nativeBridge.getUserCaStatus();
    expect(before.exists).toBe(false);
    const after = await nativeBridge.generateUserCa();
    expect(after.exists).toBe(true);
    expect(after.exportedPublicCertPath).toContain('NetScope_User_CA.crt');
    await expect(nativeBridge.verifyPin('1234')).resolves.toBe(true);
    await expect(nativeBridge.verifyPin('9999')).resolves.toBe(false);
    await expect(nativeBridge.authenticateBiometric()).resolves.toBe(true);
  });

  it('returns insights aggregates and export metadata', async () => {
    const insights = await nativeBridge.getInsights();
    expect(insights.topApps.length).toBeGreaterThan(0);
    expect(insights.statusBuckets.length).toBeGreaterThan(0);

    const exp = await nativeBridge.exportCapture('HAR');
    expect(exp.format).toBe('HAR');
    expect(exp.sha256).toHaveLength(64);
    expect(exp.path.endsWith('.har')).toBe(true);
  });
});
