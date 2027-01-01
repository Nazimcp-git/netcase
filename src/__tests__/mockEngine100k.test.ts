import {MockCaptureEngine} from '../services/mockEngine';
import {DEFAULT_FILTERS} from '../types/filters';

describe('MockCaptureEngine (100,000 entries + keyset pagination)', () => {
  it('pages across 100,000 entries without duplicates or gaps', () => {
    const engine = new MockCaptureEngine(100_000);
    const p1 = engine.queryTransactions(DEFAULT_FILTERS, null, 200);
    expect(p1.items).toHaveLength(200);
    expect(p1.totalMatching).toBe(100_000);
    expect(p1.nextCursor).not.toBeNull();
    expect(p1.items[0]!.id).toBe(100_000);

    const p2 = engine.queryTransactions(DEFAULT_FILTERS, p1.nextCursor, 200);
    expect(p2.items).toHaveLength(200);
    expect(p2.items[0]!.id).toBe(99_800);

    const ids = new Set([...p1.items.map(i => i.id), ...p2.items.map(i => i.id)]);
    expect(ids.size).toBe(400);
  });

  it('returns deterministic chunked hex reads for 100 MB transfers', () => {
    const engine = new MockCaptureEngine(500);
    const a = engine.getHexChunk(37, 'tx', 0, 256);
    const b = engine.getHexChunk(37, 'tx', 0, 256);
    expect(a.bytes).toHaveLength(256);
    expect(a.bytes).toEqual(b.bytes);
    expect(a.isEncryptedOnDisk).toBe(true);
  });

  it('surfaces explicit non-zero counters for encrypted/pinned traffic and zero silent drops', () => {
    const engine = new MockCaptureEngine(1000);
    const counters = engine.getCounters();
    expect(counters.droppedPackets).toBe(0);
    expect(counters.tunPacketsRead).toBeGreaterThan(0);
    const pinned = counters.reasons.find(r => r.key === 'encrypted_untrusted_or_pinned');
    expect(pinned?.count).toBeGreaterThan(0);
  });

  it('records OS kill and disk-full states cleanly', () => {
    const engine = new MockCaptureEngine(100);
    const killed = engine.simulateOsKill();
    expect(killed.state).toBe('interrupted_by_os');
    const disk = engine.simulateDiskFull();
    expect(disk.state).toBe('stopped_disk_full');
    expect(engine.getCounters().reasons.find(r => r.key === 'disk_full_paused')?.count).toBe(1);
  });

  it('clears all data on deleteAll()', () => {
    const engine = new MockCaptureEngine(1000);
    engine.deleteAll();
    expect(engine.getDatasetSize()).toBe(0);
    expect(engine.queryTransactions(DEFAULT_FILTERS, null, 50).items).toHaveLength(0);
  });
});
