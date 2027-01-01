package engine

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"hash"
	"io"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	pcapngSHBType  uint32 = 0x0A0D0D0A
	pcapngByteOrd  uint32 = 0x1A2B3C4D
	pcapngIDBType  uint32 = 0x00000001
	pcapngEPBType  uint32 = 0x00000006
	linkTypeRaw    uint16 = 101 // LINKTYPE_RAW (raw IPv4/IPv6 without Ethernet header)
	optIfTSResol   uint16 = 9   // 6 = microseconds
	optEPBFlags    uint16 = 2   // bit 0..1: 1=inbound, 2=outbound
	optEndOfOpt    uint16 = 0
	defaultSegMax         = 64 * 1024 * 1024 // 64 MiB plaintext per segment
	fsyncInterval         = 256
)

type SegmentMeta struct {
	SegmentID   string `json:"segmentId"`
	SessionID   string `json:"sessionId"`
	RelPath     string `json:"relPath"`
	FirstTsUs   int64  `json:"firstTsUs"`
	LastTsUs    int64  `json:"lastTsUs"`
	PacketCount int64  `json:"packetCount"`
	SizeBytes   int64  `json:"sizeBytes"`
	SHA256      string `json:"sha256"`
	IsEncrypted bool   `json:"isEncrypted"`
}

type queuedPacket struct {
	data      []byte
	tsUs      int64
	isInbound bool
}

// PcapngWriter implements RawPacketTap with a single-writer goroutine,
// zero truncation (SnapLen=0), automatic segment rotation, periodic fsync,
// optional chunked AES-256-GCM encryption, and per-segment SHA-256 integrity.
type PcapngWriter struct {
	sessionID  string
	baseDir    string
	encKey     []byte // nil = plaintext .pcapng, 32 bytes = encrypted .pcapng.enc
	maxSegSize int64
	ledger     *Ledger
	sink       EventSink

	// Bounded channel applies backpressure to TunBridge rather than silently dropping packets.
	ch     chan queuedPacket
	stopCh chan struct{}
	wg     sync.WaitGroup

	segSeq     int
	curMeta    SegmentMeta
	plainFile  *os.File
	plainHash  hash.Hash
	encWriter  *ChunkedWriter
	outWriter  io.Writer
	pktsSinceF int
	closed     bool
	mu         sync.Mutex
}

func NewPcapngWriter(
	sessionID string,
	baseDir string,
	encKey []byte,
	maxSegBytes int64,
	ledger *Ledger,
	sink EventSink,
) (*PcapngWriter, error) {
	if err := os.MkdirAll(baseDir, 0700); err != nil {
		return nil, err
	}
	if maxSegBytes <= 0 {
		maxSegBytes = defaultSegMax
	}
	if len(encKey) != 0 && len(encKey) != 32 {
		return nil, fmt.Errorf("encKey must be empty or 32 bytes, got %d", len(encKey))
	}

	pw := &PcapngWriter{
		sessionID:  sessionID,
		baseDir:    baseDir,
		encKey:     encKey,
		maxSegSize: maxSegBytes,
		ledger:     ledger,
		sink:       sink,
		ch:         make(chan queuedPacket, 4096),
		stopCh:     make(chan struct{}),
	}

	if err := pw.openNextSegment(); err != nil {
		return nil, err
	}

	pw.wg.Add(1)
	go pw.writerLoop()
	return pw, nil
}

// OnPacket enqueues a pre-stack raw IP packet copy for disk persistence.
// Blocks under sustained disk stall (backpressure) instead of silently dropping.
func (pw *PcapngWriter) OnPacket(data []byte, isInbound bool) {
	if len(data) == 0 {
		return
	}
	cp := make([]byte, len(data))
	copy(cp, data)

	pkt := queuedPacket{
		data:      cp,
		tsUs:      time.Now().UnixMicro(),
		isInbound: isInbound,
	}

	select {
	case <-pw.stopCh:
		return
	case pw.ch <- pkt:
	}
}

func (pw *PcapngWriter) Close() error {
	pw.mu.Lock()
	if pw.closed {
		pw.mu.Unlock()
		return nil
	}
	pw.closed = true
	close(pw.stopCh)
	pw.mu.Unlock()

	pw.wg.Wait()
	return pw.closeCurrentSegment()
}

func (pw *PcapngWriter) writerLoop() {
	defer pw.wg.Done()
	for {
		select {
		case pkt := <-pw.ch:
			if err := pw.writeEPB(pkt); err != nil {
				pw.ledger.AddReason(ReasonDiskWriteError, 1, int64(len(pkt.data)))
				if pw.sink != nil {
					pw.sink.OnEngineError(ReasonDiskWriteError, err.Error())
				}
			}
		case <-pw.stopCh:
			// Drain remaining queued packets before exiting so nothing is lost on Stop().
			for {
				select {
				case pkt := <-pw.ch:
					if err := pw.writeEPB(pkt); err != nil {
						pw.ledger.AddReason(ReasonDiskWriteError, 1, int64(len(pkt.data)))
					}
				default:
					return
				}
			}
		}
	}
}

func (pw *PcapngWriter) openNextSegment() error {
	pw.segSeq++
	isEnc := len(pw.encKey) == 32
	ext := ".pcapng"
	if isEnc {
		ext = ".pcapng.enc"
	}
	segID := fmt.Sprintf("seg-%04d", pw.segSeq)
	filename := fmt.Sprintf("%s_%s%s", pw.sessionID, segID, ext)
	fullPath := filepath.Join(pw.baseDir, filename)

	pw.curMeta = SegmentMeta{
		SegmentID:   fmt.Sprintf("%s-%s", pw.sessionID, segID),
		SessionID:   pw.sessionID,
		RelPath:     filepath.Join("pcap", filename),
		IsEncrypted: isEnc,
	}

	if isEnc {
		cw, err := NewChunkedWriter(fullPath, pw.encKey, DefaultChunkSz)
		if err != nil {
			return err
		}
		pw.encWriter = cw
		pw.plainFile = nil
		pw.plainHash = nil
		pw.outWriter = cw
	} else {
		f, err := os.OpenFile(fullPath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		pw.plainFile = f
		pw.plainHash = sha256.New()
		pw.encWriter = nil
		pw.outWriter = io.MultiWriter(f, pw.plainHash)
	}

	if err := pw.writeSHB(); err != nil {
		return err
	}
	return pw.writeIDB()
}

func (pw *PcapngWriter) closeCurrentSegment() error {
	if pw.outWriter == nil {
		return nil
	}

	var shaHex string
	var plainSize int64
	var err error

	if pw.encWriter != nil {
		shaHex, plainSize, err = pw.encWriter.closeWithMeta()
		pw.encWriter = nil
	} else if pw.plainFile != nil {
		_ = pw.plainFile.Sync()
		err = pw.plainFile.Close()
		if pw.plainHash != nil {
			shaHex = hex.EncodeToString(pw.plainHash.Sum(nil))
		}
		plainSize = pw.curMeta.SizeBytes
		pw.plainFile = nil
	}
	pw.outWriter = nil

	pw.curMeta.SHA256 = shaHex
	pw.curMeta.SizeBytes = plainSize

	if pw.sink != nil && pw.curMeta.PacketCount > 0 {
		if b, mErr := json.Marshal(pw.curMeta); mErr == nil {
			pw.sink.OnSegmentUpdate(string(b))
		}
	}
	return err
}

func (pw *PcapngWriter) writeSHB() error {
	// Minimal SHB: 28 bytes total (type 4, len 4, byte-order 4, ver 2+2, section_len 8, len 4)
	var b [28]byte
	binary.LittleEndian.PutUint32(b[0:4], pcapngSHBType)
	binary.LittleEndian.PutUint32(b[4:8], 28)
	binary.LittleEndian.PutUint32(b[8:12], pcapngByteOrd)
	binary.LittleEndian.PutUint16(b[12:14], 1) // major
	binary.LittleEndian.PutUint16(b[14:16], 0) // minor
	binary.LittleEndian.PutUint64(b[16:24], 0xFFFFFFFFFFFFFFFF)
	binary.LittleEndian.PutUint32(b[24:28], 28)
	n, err := pw.outWriter.Write(b[:])
	pw.curMeta.SizeBytes += int64(n)
	return err
}

func (pw *PcapngWriter) writeIDB() error {
	// IDB (20 bytes header/trailer + 8 bytes if_tsresol option + 4 bytes endopt = 32 bytes)
	// SnapLen = 0 means unlimited (no truncation).
	var b [32]byte
	binary.LittleEndian.PutUint32(b[0:4], pcapngIDBType)
	binary.LittleEndian.PutUint32(b[4:8], 32)
	binary.LittleEndian.PutUint16(b[8:10], linkTypeRaw)
	binary.LittleEndian.PutUint16(b[10:12], 0) // reserved
	binary.LittleEndian.PutUint32(b[12:16], 0) // SnapLen = unlimited
	// Option: if_tsresol = 6 (microseconds)
	binary.LittleEndian.PutUint16(b[16:18], optIfTSResol)
	binary.LittleEndian.PutUint16(b[18:20], 1)
	b[20] = 6
	// 3 bytes padding already 0
	binary.LittleEndian.PutUint16(b[24:26], optEndOfOpt)
	binary.LittleEndian.PutUint16(b[26:28], 0)
	binary.LittleEndian.PutUint32(b[28:32], 32)
	n, err := pw.outWriter.Write(b[:])
	pw.curMeta.SizeBytes += int64(n)
	return err
}

func (pw *PcapngWriter) writeEPB(pkt queuedPacket) error {
	// Rotate segment cleanly before exceeding maxSegSize.
	if pw.curMeta.SizeBytes >= pw.maxSegSize && pw.curMeta.PacketCount > 0 {
		if err := pw.closeCurrentSegment(); err != nil {
			return err
		}
		if err := pw.openNextSegment(); err != nil {
			return err
		}
	}

	origLen := len(pkt.data)
	paddedLen := (origLen + 3) &^ 3
	// epb_flags option (8 bytes) + endopt (4 bytes) = 12 bytes
	blockLen := 32 + paddedLen + 12

	buf := make([]byte, blockLen)
	binary.LittleEndian.PutUint32(buf[0:4], pcapngEPBType)
	binary.LittleEndian.PutUint32(buf[4:8], uint32(blockLen))
	binary.LittleEndian.PutUint32(buf[8:12], 0) // interface_id = 0
	binary.LittleEndian.PutUint32(buf[12:16], uint32(pkt.tsUs>>32))
	binary.LittleEndian.PutUint32(buf[16:20], uint32(pkt.tsUs&0xFFFFFFFF))
	binary.LittleEndian.PutUint32(buf[20:24], uint32(origLen)) // captured length == original (no truncation)
	binary.LittleEndian.PutUint32(buf[24:28], uint32(origLen)) // original length
	copy(buf[28:28+origLen], pkt.data)

	optPos := 28 + paddedLen
	binary.LittleEndian.PutUint16(buf[optPos:optPos+2], optEPBFlags)
	binary.LittleEndian.PutUint16(buf[optPos+2:optPos+4], 4)
	var flags uint32 = 2 // outbound
	if pkt.isInbound {
		flags = 1 // inbound
	}
	binary.LittleEndian.PutUint32(buf[optPos+4:optPos+8], flags)
	binary.LittleEndian.PutUint16(buf[optPos+8:optPos+10], optEndOfOpt)
	binary.LittleEndian.PutUint16(buf[optPos+10:optPos+12], 0)

	binary.LittleEndian.PutUint32(buf[blockLen-4:blockLen], uint32(blockLen))

	n, err := pw.outWriter.Write(buf)
	if err != nil {
		return err
	}

	if pw.curMeta.FirstTsUs == 0 {
		pw.curMeta.FirstTsUs = pkt.tsUs
	}
	pw.curMeta.LastTsUs = pkt.tsUs
	pw.curMeta.PacketCount++
	pw.curMeta.SizeBytes += int64(n)

	pw.pktsSinceF++
	if pw.pktsSinceF >= fsyncInterval {
		pw.pktsSinceF = 0
		if pw.encWriter != nil {
			_ = pw.encWriter.Sync()
		} else if pw.plainFile != nil {
			_ = pw.plainFile.Sync()
		}
	}
	return nil
}
