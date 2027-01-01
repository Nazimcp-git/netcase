package engine

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"testing"
)

func TestChunkedAesGcmRoundTripAndRange(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "sample.bin.enc")
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}

	// 150 KB across 3 chunks (64 KB chunk size)
	plain := make([]byte, 150*1024)
	for i := range plain {
		plain[i] = byte((i*31 + 7) & 0xff)
	}
	wantSum := sha256.Sum256(plain)

	w, err := NewChunkedWriter(path, key, DefaultChunkSz)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := w.Write(plain[:50000]); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Write(plain[50000:]); err != nil {
		t.Fatal(err)
	}
	gotHash, gotLen, err := w.closeWithMeta()
	if err != nil {
		t.Fatal(err)
	}
	if gotLen != int64(len(plain)) {
		t.Fatalf("expected length %d, got %d", len(plain), gotLen)
	}
	if gotHash != hex.EncodeToString(wantSum[:]) {
		t.Fatalf("sha256 mismatch: want %s got %s", hex.EncodeToString(wantSum[:]), gotHash)
	}

	// Cross-chunk random-access read
	slice, err := ReadChunkedRange(path, key, 65000, 4096)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(slice, plain[65000:65000+4096]) {
		t.Fatal("cross-chunk random-access range mismatch")
	}

	// Tamper detection on the last chunk (proves random-access chunk auth + final tag check)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	raw[len(raw)-10] ^= 0xff
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	// Chunk 0 is still untampered and readable via random access
	if _, err := ReadChunkedRange(path, key, 0, 128); err != nil {
		t.Fatalf("expected untampered chunk 0 to succeed, got: %v", err)
	}
	// Reading the tampered final chunk MUST fail GCM authentication
	if _, err := ReadChunkedRange(path, key, 140*1024, 128); err == nil {
		t.Fatal("expected GCM authentication failure on tampered final chunk")
	}
}
