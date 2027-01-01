package engine

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"io"
	"os"
)

// Binary file format: "NSGC" v1 (NetScope GCM Chunked)
// Header (24 bytes):
//   [0..3]   magic "NSGC"
//   [4]      version = 1
//   [5..7]   reserved (0)
//   [8..11]  chunkSize uint32 BE (default 65536)
//   [12..23] baseNonce 12 bytes (chunk nonce = baseNonce[0..7] || (uint32(baseNonce[8..11]) ^ chunkIndex))
// Repeated frames:
//   [0..3]   plainLen uint32 BE
//   [4..end] ciphertext || 16-byte GCM tag (AAD = version(1) || chunkIndex(4 BE) || isFinal(1))
const (
	nsgcMagic      = "NSGC"
	nsgcVersion    = 1
	nsgcHeaderSize = 24
	nsgcTagSize    = 16
	DefaultChunkSz = 64 * 1024
)

type ChunkedWriter struct {
	file       *os.File
	aead       cipher.AEAD
	baseNonce  [12]byte
	chunkSize  int
	chunkIndex uint32
	buf        []byte
	plainTotal int64
	plainHash  hash.Hash
	closed     bool
}

func NewChunkedWriter(path string, key []byte, chunkSize int) (*ChunkedWriter, error) {
	if len(key) != 32 {
		return nil, fmt.Errorf("chunked AES-256-GCM requires 32-byte key, got %d", len(key))
	}
	if chunkSize <= 0 {
		chunkSize = DefaultChunkSz
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}

	f, err := os.OpenFile(path, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0600)
	if err != nil {
		return nil, err
	}

	var baseNonce [12]byte
	if _, err := rand.Read(baseNonce[:]); err != nil {
		_ = f.Close()
		return nil, err
	}

	var hdr [nsgcHeaderSize]byte
	copy(hdr[0:4], nsgcMagic)
	hdr[4] = nsgcVersion
	binary.BigEndian.PutUint32(hdr[8:12], uint32(chunkSize))
	copy(hdr[12:24], baseNonce[:])

	if _, err := f.Write(hdr[:]); err != nil {
		_ = f.Close()
		return nil, err
	}

	return &ChunkedWriter{
		file:      f,
		aead:      aead,
		baseNonce: baseNonce,
		chunkSize: chunkSize,
		buf:       make([]byte, 0, chunkSize),
		plainHash: sha256.New(),
	}, nil
}

func (w *ChunkedWriter) Write(p []byte) (int, error) {
	if w.closed {
		return 0, errors.New("chunked writer closed")
	}
	written := 0
	for len(p) > 0 {
		space := w.chunkSize - len(w.buf)
		take := len(p)
		if take > space {
			take = space
		}
		w.buf = append(w.buf, p[:take]...)
		w.plainHash.Write(p[:take])
		w.plainTotal += int64(take)
		p = p[take:]
		written += take

		if len(w.buf) == w.chunkSize {
			if err := w.flushChunk(false); err != nil {
				return written, err
			}
		}
	}
	return written, nil
}

func (w *ChunkedWriter) Sync() error {
	if w.closed {
		return nil
	}
	return w.file.Sync()
}

func (w *ChunkedWriter) PlainBytes() int64 {
	return w.plainTotal
}

func (w *ChunkedWriter) closeWithMeta() (sha256Hex string, plainBytes int64, err error) {
	if w.closed {
		return "", w.plainTotal, nil
	}
	w.closed = true
	if flushErr := w.flushChunk(true); flushErr != nil {
		_ = w.file.Close()
		return "", w.plainTotal, flushErr
	}
	if syncErr := w.file.Sync(); syncErr != nil {
		_ = w.file.Close()
		return "", w.plainTotal, syncErr
	}
	if closeErr := w.file.Close(); closeErr != nil {
		return "", w.plainTotal, closeErr
	}
	return hex.EncodeToString(w.plainHash.Sum(nil)), w.plainTotal, nil
}

func (w *ChunkedWriter) flushChunk(isFinal bool) error {
	if len(w.buf) == 0 && !isFinal {
		return nil
	}
	nonce := deriveChunkNonce(w.baseNonce, w.chunkIndex)
	aad := buildChunkAAD(w.chunkIndex, isFinal)

	ct := w.aead.Seal(nil, nonce[:], w.buf, aad[:])
	var lenBuf [4]byte
	binary.BigEndian.PutUint32(lenBuf[:], uint32(len(w.buf)))

	if _, err := w.file.Write(lenBuf[:]); err != nil {
		return err
	}
	if _, err := w.file.Write(ct); err != nil {
		return err
	}
	w.chunkIndex++
	w.buf = w.buf[:0]
	return nil
}

func deriveChunkNonce(base [12]byte, idx uint32) [12]byte {
	var out [12]byte
	copy(out[:], base[:])
	tail := binary.BigEndian.Uint32(base[8:12]) ^ idx
	binary.BigEndian.PutUint32(out[8:12], tail)
	return out
}

func buildChunkAAD(idx uint32, isFinal bool) [6]byte {
	var aad [6]byte
	aad[0] = nsgcVersion
	binary.BigEndian.PutUint32(aad[1:5], idx)
	if isFinal {
		aad[5] = 1
	}
	return aad
}

// ReadChunkedRange decrypts only the chunks covering [offset, offset+length).
func ReadChunkedRange(path string, key []byte, offset int64, length int64) ([]byte, error) {
	if len(key) != 32 {
		return nil, fmt.Errorf("expected 32-byte key, got %d", len(key))
	}
	if offset < 0 || length < 0 {
		return nil, errors.New("negative offset or length")
	}

	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	var hdr [nsgcHeaderSize]byte
	if _, err := io.ReadFull(f, hdr[:]); err != nil {
		return nil, err
	}
	if string(hdr[0:4]) != nsgcMagic || hdr[4] != nsgcVersion {
		return nil, errors.New("invalid NSGC header")
	}
	var baseNonce [12]byte
	copy(baseNonce[:], hdr[12:24])

	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}

	// Sequential seek through frame headers (O(chunks), constant memory).
	var pos int64 = nsgcHeaderSize
	var plainOffset int64
	var chunkIdx uint32
	out := make([]byte, 0, length)
	wantEnd := offset + length
	stat, err := f.Stat()
	if err != nil {
		return nil, err
	}
	fileSize := stat.Size()

	var lenBuf [4]byte
	for pos < fileSize {
		if _, err := f.ReadAt(lenBuf[:], pos); err != nil {
			return nil, err
		}
		plainLen := int64(binary.BigEndian.Uint32(lenBuf[:]))
		frameSize := 4 + plainLen + nsgcTagSize
		isFinal := pos+frameSize >= fileSize
		chunkEnd := plainOffset + plainLen

		if chunkEnd > offset && (length == 0 || plainOffset < wantEnd) {
			ct := make([]byte, plainLen+nsgcTagSize)
			if _, err := f.ReadAt(ct, pos+4); err != nil {
				return nil, err
			}
			nonce := deriveChunkNonce(baseNonce, chunkIdx)
			aad := buildChunkAAD(chunkIdx, isFinal)
			pt, err := aead.Open(nil, nonce[:], ct, aad[:])
			if err != nil {
				return nil, fmt.Errorf("chunk %d authentication failed: %w", chunkIdx, err)
			}
			start := int64(0)
			if offset > plainOffset {
				start = offset - plainOffset
			}
			end := plainLen
			if length > 0 && wantEnd < chunkEnd {
				end = wantEnd - plainOffset
			}
			out = append(out, pt[start:end]...)
		}

		pos += frameSize
		plainOffset = chunkEnd
		chunkIdx++
		if length > 0 && plainOffset >= wantEnd {
			break
		}
	}
	return out, nil
}
