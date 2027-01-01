package engine

import (
	"encoding/binary"
	"testing"
)

func TestParseTLSClientHelloSNIAndALPN(t *testing.T) {
	host := "api.acmeshop.dev"
	sniExt := make([]byte, 0, 9+len(host))
	sniExt = append(sniExt, 0x00, 0x00) // server_name
	sniExt = binary.BigEndian.AppendUint16(sniExt, uint16(5+len(host)))
	sniExt = binary.BigEndian.AppendUint16(sniExt, uint16(3+len(host)))
	sniExt = append(sniExt, 0x00) // host_name
	sniExt = binary.BigEndian.AppendUint16(sniExt, uint16(len(host)))
	sniExt = append(sniExt, host...)

	alpnPayload := []byte{2, 'h', '2'}
	alpnExt := make([]byte, 0, 6+len(alpnPayload))
	alpnExt = append(alpnExt, 0x00, 0x10)
	alpnExt = binary.BigEndian.AppendUint16(alpnExt, uint16(2+len(alpnPayload)))
	alpnExt = binary.BigEndian.AppendUint16(alpnExt, uint16(len(alpnPayload)))
	alpnExt = append(alpnExt, alpnPayload...)

	exts := append(sniExt, alpnExt...)
	ch := make([]byte, 0, 128)
	ch = append(ch, 0x03, 0x03) // legacy TLS 1.2
	ch = append(ch, make([]byte, 32)...) // random
	ch = append(ch, 0) // session id len
	ch = append(ch, 0, 2, 0x13, 0x02) // cipher suites
	ch = append(ch, 1, 0) // compression
	ch = binary.BigEndian.AppendUint16(ch, uint16(len(exts)))
	ch = append(ch, exts...)

	hs := make([]byte, 0, 4+len(ch))
	hs = append(hs, 0x01, byte(len(ch)>>16), byte(len(ch)>>8), byte(len(ch)))
	hs = append(hs, ch...)

	rec := make([]byte, 0, 5+len(hs))
	rec = append(rec, 0x16, 0x03, 0x01)
	rec = binary.BigEndian.AppendUint16(rec, uint16(len(hs)))
	rec = append(rec, hs...)

	info := ParseTLSClientHello(rec)
	if info == nil {
		t.Fatal("expected parsed ClientHello")
	}
	if info.SNI != host {
		t.Fatalf("expected SNI %s, got %s", host, info.SNI)
	}
	if len(info.ALPN) != 1 || info.ALPN[0] != "h2" {
		t.Fatalf("expected ALPN [h2], got %+v", info.ALPN)
	}
}
