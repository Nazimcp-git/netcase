package engine

import (
	"compress/flate"
	"compress/gzip"
	"compress/zlib"
	"fmt"
	"io"
	"strings"

	"github.com/andybalholm/brotli"
	"github.com/klauspost/compress/zstd"
)

// OpenDecodedReader returns a streaming decoder for gzip, deflate, br (Brotli), or zstd.
// The caller MUST always preserve the raw wire bytes separately via BlobStreamWriter.
func openDecodedReader(contentEncoding string, raw io.Reader) (io.ReadCloser, string, error) {
	enc := strings.ToLower(strings.TrimSpace(contentEncoding))
	switch enc {
	case "", "identity":
		return io.NopCloser(raw), "identity", nil
	case "gzip":
		gr, err := gzip.NewReader(raw)
		if err != nil {
			return nil, "gzip", err
		}
		return gr, "gzip", nil
	case "deflate":
		zr, err := zlib.NewReader(raw)
		if err == nil {
			return zr, "deflate", nil
		}
		return flate.NewReader(raw), "deflate", nil
	case "br":
		return io.NopCloser(brotli.NewReader(raw)), "br", nil
	case "zstd":
		dec, err := zstd.NewReader(raw)
		if err != nil {
			return nil, "zstd", err
		}
		return zstdReadCloser{dec}, "zstd", nil
	default:
		return nil, enc, fmt.Errorf("unsupported content-encoding: %s", enc)
	}
}

type zstdReadCloser struct {
	*zstd.Decoder
}

func (z zstdReadCloser) Close() error {
	z.Decoder.Close()
	return nil
}
