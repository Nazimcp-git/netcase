package engine

import "encoding/binary"

type TLSClientHelloInfo struct {
	SNI        string
	ALPN       []string
	TLSVersion string
}

// ParseTLSClientHello inspects a raw TLS handshake record without modifying or decrypting it.
// Returns nil if the slice is not a complete TLS ClientHello.
func ParseTLSClientHello(record []byte) *TLSClientHelloInfo {
	// TLS record header (5 bytes): ContentType(0x16=Handshake), LegacyVer(2), Length(2)
	if len(record) < 9 || record[0] != 0x16 {
		return nil
	}
	recLen := int(binary.BigEndian.Uint16(record[3:5]))
	if len(record) < 5+recLen {
		return nil
	}
	payload := record[5 : 5+recLen]
	// Handshake header: MsgType(0x01=ClientHello), Length(3)
	if len(payload) < 4 || payload[0] != 0x01 {
		return nil
	}
	hsLen := int(payload[1])<<16 | int(payload[2])<<8 | int(payload[3])
	if len(payload) < 4+hsLen {
		return nil
	}
	ch := payload[4 : 4+hsLen]
	// LegacyVersion(2) + Random(32)
	if len(ch) < 35 {
		return nil
	}
	info := &TLSClientHelloInfo{
		TLSVersion: tlsVersionString(binary.BigEndian.Uint16(ch[0:2])),
	}
	off := 34

	// SessionID
	if off >= len(ch) {
		return info
	}
	sessLen := int(ch[off])
	off += 1 + sessLen

	// CipherSuites
	if off+2 > len(ch) {
		return info
	}
	csLen := int(binary.BigEndian.Uint16(ch[off : off+2]))
	off += 2 + csLen

	// CompressionMethods
	if off >= len(ch) {
		return info
	}
	compLen := int(ch[off])
	off += 1 + compLen

	// Extensions
	if off+2 > len(ch) {
		return info
	}
	extTotal := int(binary.BigEndian.Uint16(ch[off : off+2]))
	off += 2
	extEnd := off + extTotal
	if extEnd > len(ch) {
		extEnd = len(ch)
	}

	for off+4 <= extEnd {
		extType := binary.BigEndian.Uint16(ch[off : off+2])
		extLen := int(binary.BigEndian.Uint16(ch[off+2 : off+4]))
		off += 4
		if off+extLen > extEnd {
			break
		}
		extData := ch[off : off+extLen]
		switch extType {
		case 0x0000: // server_name (SNI)
			if len(extData) >= 5 {
				listLen := int(binary.BigEndian.Uint16(extData[0:2]))
				p := 2
				for p+3 <= len(extData) && p < 2+listLen {
					nameType := extData[p]
					nameLen := int(binary.BigEndian.Uint16(extData[p+1 : p+3]))
					p += 3
					if p+nameLen > len(extData) {
						break
					}
					if nameType == 0x00 {
						info.SNI = string(extData[p : p+nameLen])
						break
					}
					p += nameLen
				}
			}
		case 0x0010: // application_layer_protocol_negotiation (ALPN)
			if len(extData) >= 2 {
				listLen := int(binary.BigEndian.Uint16(extData[0:2]))
				p := 2
				for p < len(extData) && p < 2+listLen {
					protoLen := int(extData[p])
					p++
					if p+protoLen > len(extData) {
						break
					}
					info.ALPN = append(info.ALPN, string(extData[p:p+protoLen]))
					p += protoLen
				}
			}
		case 0x002b: // supported_versions (TLS 1.3 detection)
			if len(extData) >= 1 {
				listLen := int(extData[0])
				for p := 1; p+1 < len(extData) && p < 1+listLen; p += 2 {
					if binary.BigEndian.Uint16(extData[p:p+2]) == 0x0304 {
						info.TLSVersion = "TLS 1.3"
						break
					}
				}
			}
		}
		off += extLen
	}
	return info
}

func tlsVersionString(v uint16) string {
	switch v {
	case 0x0304:
		return "TLS 1.3"
	case 0x0303:
		return "TLS 1.2"
	case 0x0302:
		return "TLS 1.1"
	case 0x0301:
		return "TLS 1.0"
	default:
		return "TLS"
	}
}
