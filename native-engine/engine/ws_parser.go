package engine

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"time"
)

type WsFrameEvent struct {
	TransactionID string `json:"transactionId"`
	Seq           int64  `json:"seq"`
	Direction     string `json:"direction"` // tx | rx
	Opcode        string `json:"opcode"`    // text | binary | ping | pong | close | cont
	Fin           bool   `json:"fin"`
	Masked        bool   `json:"masked"`
	PayloadSize   int64  `json:"payloadSize"`
	TimestampUs   int64  `json:"timestampUs"`
	Preview       string `json:"preview"`
	SHA256        string `json:"sha256"`
}

// ParseWSFrame reads one RFC 6455 WebSocket frame from src, preserving its raw bytes to dst
// (if non-nil) and returning the unmasked decoded metadata event.
func parseWSFrame(txID string, seq int64, direction string, src io.Reader, dst io.Writer) (*WsFrameEvent, error) {
	var hdr [2]byte
	if _, err := io.ReadFull(src, hdr[:]); err != nil {
		return nil, err
	}
	if dst != nil {
		_, _ = dst.Write(hdr[:])
	}

	fin := (hdr[0] & 0x80) != 0
	opcodeByte := hdr[0] & 0x0F
	masked := (hdr[1] & 0x80) != 0
	payloadLen := int64(hdr[1] & 0x7F)

	switch payloadLen {
	case 126:
		var ext [2]byte
		if _, err := io.ReadFull(src, ext[:]); err != nil {
			return nil, err
		}
		if dst != nil {
			_, _ = dst.Write(ext[:])
		}
		payloadLen = int64(binary.BigEndian.Uint16(ext[:]))
	case 127:
		var ext [8]byte
		if _, err := io.ReadFull(src, ext[:]); err != nil {
			return nil, err
		}
		if dst != nil {
			_, _ = dst.Write(ext[:])
		}
		payloadLen = int64(binary.BigEndian.Uint64(ext[:]))
	}

	var maskKey [4]byte
	if masked {
		if _, err := io.ReadFull(src, maskKey[:]); err != nil {
			return nil, err
		}
		if dst != nil {
			_, _ = dst.Write(maskKey[:])
		}
	}

	h := sha256.New()
	var previewBuf []byte
	const maxPreview = 256
	buf := make([]byte, 32*1024)
	var copied int64

	for copied < payloadLen {
		want := int64(len(buf))
		if rem := payloadLen - copied; rem < want {
			want = rem
		}
		n, err := src.Read(buf[:want])
		if n > 0 {
			if dst != nil {
				_, _ = dst.Write(buf[:n])
			}
			for i := 0; i < n; i++ {
				if masked {
					buf[i] ^= maskKey[int(copied+int64(i))&3]
				}
			}
			h.Write(buf[:n])
			if len(previewBuf) < maxPreview {
				take := maxPreview - len(previewBuf)
				if take > n {
					take = n
				}
				previewBuf = append(previewBuf, buf[:take]...)
			}
			copied += int64(n)
		}
		if err != nil {
			return nil, err
		}
	}

	opcode := wsOpcodeLabel(opcodeByte)
	preview := string(previewBuf)
	if opcode == "binary" {
		preview = "<binary frame>"
	}

	return &WsFrameEvent{
		TransactionID: txID,
		Seq:           seq,
		Direction:     direction,
		Opcode:        opcode,
		Fin:           fin,
		Masked:        masked,
		PayloadSize:   payloadLen,
		TimestampUs:   time.Now().UnixMicro(),
		Preview:       preview,
		SHA256:        hex.EncodeToString(h.Sum(nil)),
	}, nil
}

func (e *WsFrameEvent) ToJSON() string {
	b, err := json.Marshal(e)
	if err != nil {
		return "{}"
	}
	return string(b)
}

func wsOpcodeLabel(op byte) string {
	switch op {
	case 0x0:
		return "cont"
	case 0x1:
		return "text"
	case 0x2:
		return "binary"
	case 0x8:
		return "close"
	case 0x9:
		return "ping"
	case 0xA:
		return "pong"
	default:
		return "binary"
	}
}
