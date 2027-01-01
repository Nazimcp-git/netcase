package engine

import (
	"encoding/binary"
	"testing"
)

func TestParseDNSPacketAResponse(t *testing.T) {
	// Synthetic DNS response: example.com A -> 93.184.216.34
	msg := []byte{
		0x12, 0x34, // ID
		0x81, 0x80, // Response, NOERROR
		0x00, 0x01, // QDCOUNT=1
		0x00, 0x01, // ANCOUNT=1
		0x00, 0x00, // NSCOUNT=0
		0x00, 0x00, // ARCOUNT=0
		// QNAME: example.com
		7, 'e', 'x', 'a', 'm', 'p', 'l', 'e',
		3, 'c', 'o', 'm', 0,
		0x00, 0x01, // QTYPE=A
		0x00, 0x01, // QCLASS=IN
		// Answer: ptr to offset 12
		0xC0, 0x0C,
		0x00, 0x01, // TYPE=A
		0x00, 0x01, // CLASS=IN
		0x00, 0x00, 0x00, 0x78, // TTL=120
		0x00, 0x04, // RDLEN=4
		93, 184, 216, 34,
	}

	ev, err := ParseDNSPacket("fl-1", msg, 14.5)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if ev.QueryName != "example.com" || ev.QType != "A" || ev.RCode != "NOERROR" {
		t.Fatalf("unexpected DNS event: %+v", ev)
	}
	if len(ev.Answers) != 1 || ev.Answers[0] != "93.184.216.34" || ev.TTLSec != 120 {
		t.Fatalf("unexpected answers: %+v", ev)
	}
	_ = binary.BigEndian
}
