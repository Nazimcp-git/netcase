package engine

import (
	"bytes"
	"io"

	"golang.org/x/net/http2"
	"golang.org/x/net/http2/hpack"
)

// HTTP2StreamObserver passively parses HTTP/2 frames (HEADERS, CONTINUATION, DATA, RST_STREAM)
// using golang.org/x/net/http2 (BSD-3-Clause) and HPACK without interfering with flow control.
type HTTP2StreamObserver struct {
	flowID    string
	direction string
	hpackDec  *hpack.Decoder
	ledger    *Ledger
	onHeader  func(streamID uint32, name, value string)
	onData    func(streamID uint32, payload []byte, endStream bool)
	onReset   func(streamID uint32, errCode http2.ErrCode)
}

func newHTTP2StreamObserver(
	flowID string,
	direction string,
	ledger *Ledger,
	onHeader func(streamID uint32, name, value string),
	onData func(streamID uint32, payload []byte, endStream bool),
	onReset func(streamID uint32, errCode http2.ErrCode),
) *HTTP2StreamObserver {
	o := &HTTP2StreamObserver{
		flowID:    flowID,
		direction: direction,
		ledger:    ledger,
		onHeader:  onHeader,
		onData:    onData,
		onReset:   onReset,
	}
	o.hpackDec = hpack.NewDecoder(4096, nil)
	return o
}

// Consume reads HTTP/2 frames until EOF after skipping the optional client connection preface.
func (o *HTTP2StreamObserver) consume(r io.Reader) {
	framer := http2.NewFramer(io.Discard, r)
	for {
		frame, err := framer.ReadFrame()
		if err != nil {
			if err != io.EOF {
				o.ledger.AddReason(ReasonHttpDecodeError, 1, 0)
			}
			return
		}
		switch f := frame.(type) {
		case *http2.HeadersFrame:
			o.decodeBlock(f.StreamID, f.HeaderBlockFragment())
		case *http2.ContinuationFrame:
			o.decodeBlock(f.StreamID, f.HeaderBlockFragment())
		case *http2.DataFrame:
			if o.onData != nil {
				o.onData(f.StreamID, f.Data(), f.StreamEnded())
			}
		case *http2.RSTStreamFrame:
			if o.onReset != nil {
				o.onReset(f.StreamID, f.ErrCode)
			}
		}
	}
}

func (o *HTTP2StreamObserver) decodeBlock(streamID uint32, block []byte) {
	fields, err := o.hpackDec.DecodeFull(bytes.Clone(block))
	if err != nil {
		o.ledger.AddReason(ReasonHttpDecodeError, 1, 0)
		return
	}
	if o.onHeader != nil {
		for _, hf := range fields {
			o.onHeader(streamID, hf.Name, hf.Value)
		}
	}
}
