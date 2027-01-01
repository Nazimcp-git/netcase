package engine

import (
	"bytes"
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"path/filepath"
	"sync"
	"testing"
)

type captureSink struct {
	mu       sync.Mutex
	segments []SegmentMeta
}

func (s *captureSink) OnFlowUpdate(string)          {}
func (s *captureSink) OnHttpTransaction(string)     {}
func (s *captureSink) OnWsFrame(string)             {}
func (s *captureSink) OnDnsRecord(string)           {}
func (s *captureSink) OnAlert(string)               {}
func (s *captureSink) OnCountersUpdate(string)      {}
func (s *captureSink) OnEngineError(string, string) {}
func (s *captureSink) OnSegmentUpdate(segJSON string) {
	var m SegmentMeta
	if err := json.Unmarshal([]byte(segJSON), &m); err == nil {
		s.mu.Lock()
		s.segments = append(s.segments, m)
		s.mu.Unlock()
	}
}

func TestPcapngWriterEncryptedAndRotation(t *testing.T) {
	dir := t.TempDir()
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	sink := &captureSink{}
	ledger := NewLedger()

	// Small max segment size to force rotation across packets
	pw, err := NewPcapngWriter("sess-t1", dir, key, 256, ledger, sink)
	if err != nil {
		t.Fatal(err)
	}

	pkt1 := make([]byte, 120)
	pkt1[0] = 0x45 // IPv4 header start
	copy(pkt1[20:], []byte("HELLO-NETSCOPE-V4"))

	pkt2 := make([]byte, 140)
	pkt2[0] = 0x60 // IPv6 header start
	copy(pkt2[40:], []byte("HELLO-NETSCOPE-V6"))

	for i := 0; i < 6; i++ {
		if i%2 == 0 {
			pw.OnPacket(pkt1, true)
		} else {
			pw.OnPacket(pkt2, false)
		}
	}

	if err := pw.Close(); err != nil {
		t.Fatal(err)
	}

	sink.mu.Lock()
	segs := append([]SegmentMeta(nil), sink.segments...)
	sink.mu.Unlock()

	if len(segs) < 2 {
		t.Fatalf("expected segment rotation (>=2 segments), got %d", len(segs))
	}

	totalPkts := int64(0)
	for _, s := range segs {
		totalPkts += s.PacketCount
		if !s.IsEncrypted || len(s.SHA256) != 64 {
			t.Fatalf("invalid segment meta: %+v", s)
		}
		fullPath := filepath.Join(dir, filepath.Base(s.RelPath))
		plain, err := ReadChunkedRange(fullPath, key, 0, s.SizeBytes)
		if err != nil {
			t.Fatalf("decrypt segment failed: %v", err)
		}
		// Verify PCAPNG SHB magic (0x0A0D0D0A) and IDB linktype (101 = LINKTYPE_RAW)
		if binary.LittleEndian.Uint32(plain[0:4]) != pcapngSHBType {
			t.Fatalf("invalid SHB magic in %s", s.SegmentID)
		}
		if binary.LittleEndian.Uint32(plain[28:32]) != pcapngIDBType {
			t.Fatalf("invalid IDB block type in %s", s.SegmentID)
		}
		if binary.LittleEndian.Uint16(plain[36:38]) != linkTypeRaw {
			t.Fatalf("expected LINKTYPE_RAW (101), got %d", binary.LittleEndian.Uint16(plain[36:38]))
		}
		if !bytes.Contains(plain, []byte("HELLO-NETSCOPE-V4")) && !bytes.Contains(plain, []byte("HELLO-NETSCOPE-V6")) {
			t.Fatalf("expected raw packet payload preserved verbatim in %s", s.SegmentID)
		}
	}
	if totalPkts != 6 {
		t.Fatalf("expected 6 total packets across segments, got %d", totalPkts)
	}
}
