package engine

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"hash"
	"io"
	"os"
	"path/filepath"
	"time"
)

// BlobMeta records integrity metadata for any streamed HTTP raw or decoded body file.
type BlobMeta struct {
	ID          string `json:"id"`
	SessionID   string `json:"sessionId"`
	Kind        string `json:"kind"` // req_raw | req_decoded | res_raw | res_decoded | ws_frame
	RelPath     string `json:"relPath"`
	SizeBytes   int64  `json:"sizeBytes"`
	SHA256      string `json:"sha256"`
	IsEncrypted bool   `json:"isEncrypted"`
	CreatedAtUs int64  `json:"createdAtUs"`
}

// BlobStreamWriter streams arbitrarily large bodies (100 MB+) directly to disk with constant RAM.
type BlobStreamWriter struct {
	meta      BlobMeta
	encWriter *ChunkedWriter
	plainFile *os.File
	plainHash hash.Hash
	out       io.Writer
	closed    bool
}

func NewBlobStreamWriter(baseDir, sessionID, blobID, kind string, encKey []byte) (*BlobStreamWriter, error) {
	if err := os.MkdirAll(baseDir, 0700); err != nil {
		return nil, err
	}
	isEnc := len(encKey) == 32
	if len(encKey) != 0 && !isEnc {
		return nil, fmt.Errorf("encKey must be empty or 32 bytes, got %d", len(encKey))
	}

	ext := ".bin"
	if isEnc {
		ext = ".bin.enc"
	}
	name := fmt.Sprintf("%s_%s_%s%s", sessionID, kind, blobID, ext)
	fullPath := filepath.Join(baseDir, name)

	meta := BlobMeta{
		ID:          blobID,
		SessionID:   sessionID,
		Kind:        kind,
		RelPath:     filepath.Join("blobs", name),
		IsEncrypted: isEnc,
		CreatedAtUs: time.Now().UnixMicro(),
	}

	bsw := &BlobStreamWriter{meta: meta}
	if isEnc {
		cw, err := NewChunkedWriter(fullPath, encKey, DefaultChunkSz)
		if err != nil {
			return nil, err
		}
		bsw.encWriter = cw
		bsw.out = cw
	} else {
		f, err := os.OpenFile(fullPath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0600)
		if err != nil {
			return nil, err
		}
		bsw.plainFile = f
		bsw.plainHash = sha256.New()
		bsw.out = io.MultiWriter(f, bsw.plainHash)
	}
	return bsw, nil
}

func (b *BlobStreamWriter) Write(p []byte) (int, error) {
	n, err := b.out.Write(p)
	b.meta.SizeBytes += int64(n)
	return n, err
}

func (b *BlobStreamWriter) Close() (BlobMeta, error) {
	if b.closed {
		return b.meta, nil
	}
	b.closed = true

	if b.encWriter != nil {
		shaHex, plainSize, err := b.encWriter.closeWithMeta()
		b.meta.SHA256 = shaHex
		b.meta.SizeBytes = plainSize
		return b.meta, err
	}
	if b.plainFile != nil {
		_ = b.plainFile.Sync()
		err := b.plainFile.Close()
		b.meta.SHA256 = hex.EncodeToString(b.plainHash.Sum(nil))
		return b.meta, err
	}
	return b.meta, nil
}
