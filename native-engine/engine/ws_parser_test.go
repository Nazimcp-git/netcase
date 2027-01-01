package engine

import (
	"bytes"
	"testing"
)

func TestParseWSFrameMaskedText(t *testing.T) {
	payload := []byte(`{"ping":1}`)
	mask := []byte{0x11, 0x22, 0x33, 0x44}
	masked := make([]byte, len(payload))
	for i := range payload {
		masked[i] = payload[i] ^ mask[i&3]
	}

	var wire bytes.Buffer
	wire.WriteByte(0x81) // FIN=1, text opcode
	wire.WriteByte(0x80 | byte(len(payload)))
	wire.Write(mask)
	wire.Write(masked)

	var relayed bytes.Buffer
	ev, err := parseWSFrame("tx-1", 1, "tx", &wire, &relayed)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if ev.Opcode != "text" || !ev.Masked || !ev.Fin || ev.Preview != string(payload) {
		t.Fatalf("unexpected WS frame event: %+v", ev)
	}
	if relayed.Len() != 2+4+len(payload) {
		t.Fatalf("raw masked frame not preserved verbatim: got %d bytes", relayed.Len())
	}
}
