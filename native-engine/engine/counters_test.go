package engine

import (
	"encoding/json"
	"testing"
)

func TestLedgerZeroSilentDrops(t *testing.T) {
	l := NewLedger()
	l.AddTunRead(1420)
	l.AddTunRead(512)
	l.AddFlow()
	l.AddReason(ReasonEncryptedUntrustedPinned, 1, 340)
	l.AddDropped(ReasonUnsupportedProtocol, 64)

	raw := l.ToJSON()
	var snap CountersSnapshot
	if err := json.Unmarshal([]byte(raw), &snap); err != nil {
		t.Fatalf("failed to decode ledger json: %v", err)
	}

	if snap.TunPacketsRead != 2 {
		t.Fatalf("expected 2 tun packets, got %d", snap.TunPacketsRead)
	}
	if snap.TunBytesRead != 1932 {
		t.Fatalf("expected 1932 tun bytes, got %d", snap.TunBytesRead)
	}
	if snap.DroppedPackets != 1 {
		t.Fatalf("expected 1 explicit dropped packet, got %d", snap.DroppedPackets)
	}

	var foundPinned bool
	for _, r := range snap.Reasons {
		if r.Key == ReasonEncryptedUntrustedPinned && r.Count == 1 && r.Bytes == 340 {
			foundPinned = true
		}
	}
	if !foundPinned {
		t.Fatalf("pinned rejection counter missing from snapshot: %s", raw)
	}
}
