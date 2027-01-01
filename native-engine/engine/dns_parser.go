package engine

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"strings"
	"time"
)

type DnsRecordEvent struct {
	FlowID      string   `json:"flowId"`
	QueryName   string   `json:"queryName"`
	QType       string   `json:"qtype"`
	RCode       string   `json:"rcode"`
	Answers     []string `json:"answers"`
	TTLSec      uint32   `json:"ttlSec"`
	RTTMs       float64  `json:"rttMs"`
	TimestampUs int64    `json:"timestampUs"`
}

// ParseDNSPacket safely parses a DNS wire message (query or response) with pointer loop protection.
func ParseDNSPacket(flowID string, msg []byte, rttMs float64) (*DnsRecordEvent, error) {
	if len(msg) < 12 {
		return nil, errors.New("dns packet shorter than 12-byte header")
	}

	flags := binary.BigEndian.Uint16(msg[2:4])
	isResp := (flags & 0x8000) != 0
	rcodeVal := flags & 0x000F
	qdCount := int(binary.BigEndian.Uint16(msg[4:6]))
	anCount := int(binary.BigEndian.Uint16(msg[6:8]))

	if qdCount == 0 {
		return nil, errors.New("dns packet has zero questions")
	}

	off := 12
	qname, nextOff, err := readDNSName(msg, off)
	if err != nil {
		return nil, err
	}
	off = nextOff
	if off+4 > len(msg) {
		return nil, errors.New("dns question truncated")
	}
	qtypeVal := binary.BigEndian.Uint16(msg[off : off+2])
	off += 4

	// Skip any additional questions safely
	for i := 1; i < qdCount; i++ {
		_, nOff, err := readDNSName(msg, off)
		if err != nil || nOff+4 > len(msg) {
			return nil, errors.New("dns extra question truncated")
		}
		off = nOff + 4
	}

	answers := make([]string, 0, anCount)
	var minTTL uint32

	if isResp {
		for i := 0; i < anCount && off < len(msg); i++ {
			_, nOff, err := readDNSName(msg, off)
			if err != nil || nOff+10 > len(msg) {
				break
			}
			off = nOff
			atype := binary.BigEndian.Uint16(msg[off : off+2])
			ttl := binary.BigEndian.Uint32(msg[off+4 : off+8])
			rdlen := int(binary.BigEndian.Uint16(msg[off+8 : off+10]))
			off += 10
			if off+rdlen > len(msg) {
				break
			}
			rdata := msg[off : off+rdlen]
			if minTTL == 0 || ttl < minTTL {
				minTTL = ttl
			}

			switch atype {
			case 1: // A
				if rdlen == 4 {
					answers = append(answers, net.IP(rdata).String())
				}
			case 28: // AAAA
				if rdlen == 16 {
					answers = append(answers, net.IP(rdata).String())
				}
			case 5: // CNAME
				if cname, _, cErr := readDNSName(msg, off); cErr == nil {
					answers = append(answers, cname)
				}
			case 16: // TXT
				if rdlen > 1 {
					txtLen := int(rdata[0])
					if txtLen+1 <= rdlen {
						answers = append(answers, string(rdata[1:1+txtLen]))
					}
				}
			default:
				answers = append(answers, fmt.Sprintf("%s(%dB)", dnsTypeLabel(atype), rdlen))
			}
			off += rdlen
		}
	}

	return &DnsRecordEvent{
		FlowID:      flowID,
		QueryName:   strings.TrimSuffix(qname, "."),
		QType:       dnsTypeLabel(qtypeVal),
		RCode:       dnsRCodeLabel(rcodeVal),
		Answers:     answers,
		TTLSec:      minTTL,
		RTTMs:       rttMs,
		TimestampUs: time.Now().UnixMicro(),
	}, nil
}

func (e *DnsRecordEvent) ToJSON() string {
	b, err := json.Marshal(e)
	if err != nil {
		return "{}"
	}
	return string(b)
}

func readDNSName(msg []byte, offset int) (string, int, error) {
	var labels []string
	origNext := -1
	jumps := 0

	for {
		if offset >= len(msg) {
			return "", 0, errors.New("dns name out of bounds")
		}
		length := int(msg[offset])
		if length == 0 {
			offset++
			break
		}
		if (length & 0xC0) == 0xC0 {
			if offset+1 >= len(msg) {
				return "", 0, errors.New("dns compression pointer truncated")
			}
			ptr := int(binary.BigEndian.Uint16(msg[offset:offset+2]) & 0x3FFF)
			if origNext == -1 {
				origNext = offset + 2
			}
			offset = ptr
			jumps++
			if jumps > 16 {
				return "", 0, errors.New("dns compression pointer loop")
			}
			continue
		}
		offset++
		if offset+length > len(msg) {
			return "", 0, errors.New("dns label truncated")
		}
		labels = append(labels, string(msg[offset:offset+length]))
		offset += length
	}

	if origNext != -1 {
		return strings.Join(labels, "."), origNext, nil
	}
	return strings.Join(labels, "."), offset, nil
}

func dnsTypeLabel(t uint16) string {
	switch t {
	case 1:
		return "A"
	case 5:
		return "CNAME"
	case 15:
		return "MX"
	case 16:
		return "TXT"
	case 28:
		return "AAAA"
	case 64:
		return "SVCB"
	case 65:
		return "HTTPS"
	default:
		return fmt.Sprintf("TYPE%d", t)
	}
}

func dnsRCodeLabel(c uint16) string {
	switch c {
	case 0:
		return "NOERROR"
	case 2:
		return "SERVFAIL"
	case 3:
		return "NXDOMAIN"
	case 5:
		return "REFUSED"
	default:
		return fmt.Sprintf("RCODE%d", c)
	}
}
