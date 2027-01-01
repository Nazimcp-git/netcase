package engine

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type HttpHeaderKV struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

type HttpTransactionEvent struct {
	ID              string         `json:"id"`
	FlowID          string         `json:"flowId"`
	SessionID       string         `json:"sessionId"`
	UID             int            `json:"uid"`
	Scheme          string         `json:"scheme"`
	HTTPVersion     string         `json:"httpVersion"`
	Method          string         `json:"method"`
	Host            string         `json:"host"`
	Path            string         `json:"path"`
	URL             string         `json:"url"`
	StatusCode      int            `json:"statusCode"`
	ReasonPhrase    string         `json:"reasonPhrase"`
	IsWebSocket     bool           `json:"isWebSocket"`
	IsStreaming     bool           `json:"isStreaming"`
	IsChunked       bool           `json:"isChunked"`
	ReqHeaders      []HttpHeaderKV `json:"reqHeaders"`
	ResHeaders      []HttpHeaderKV `json:"resHeaders"`
	ReqRawBlob      string         `json:"reqRawBlob,omitempty"`
	ReqDecodedBlob  string         `json:"reqDecodedBlob,omitempty"`
	ReqBodySizeRaw  int64          `json:"reqBodySizeRaw"`
	ReqBodySizeDec  int64          `json:"reqBodySizeDec"`
	ReqEncoding     string         `json:"reqEncoding"`
	ReqSHA256Raw    string         `json:"reqSha256Raw"`
	ReqSHA256Dec    string         `json:"reqSha256Dec"`
	ResRawBlob      string         `json:"resRawBlob,omitempty"`
	ResDecodedBlob  string         `json:"resDecodedBlob,omitempty"`
	ResBodySizeRaw  int64          `json:"resBodySizeRaw"`
	ResBodySizeDec  int64          `json:"resBodySizeDec"`
	ResEncoding     string         `json:"resEncoding"`
	ResSHA256Raw    string         `json:"resSha256Raw"`
	ResSHA256Dec    string         `json:"resSha256Dec"`
	ResContentType  string         `json:"resContentType"`
	TTFBMs          float64        `json:"ttfbMs"`
	TotalMs         float64        `json:"totalMs"`
	DecryptState    string         `json:"decryptState"` // plaintext | decrypted_user_ca
	ErrorReason     string         `json:"errorReason,omitempty"`
	StartedAtUs     int64          `json:"startedAtUs"`
	EndedAtUs       int64          `json:"endedAtUs"`
}

var httpTxSeq atomic.Int64

// ProxyHTTP1Stream captures HTTP/1.1 requests, responses, chunked/compressed bodies
// (streaming both raw wire and decoded bytes to disk), and RFC 6455 WebSocket frames.
func ProxyHTTP1Stream(
	client net.Conn,
	upstream net.Conn,
	flow *FlowRecord,
	scheme string,
	decryptState string,
	blobDir string,
	encKey []byte,
	thresholds AlertThresholds,
	ledger *Ledger,
	sink EventSink,
) {
	defer client.Close()
	defer upstream.Close()

	clientReader := bufio.NewReaderSize(client, 64*1024)
	upReader := bufio.NewReaderSize(upstream, 64*1024)

	for {
		start := time.Now()
		req, err := http.ReadRequest(clientReader)
		if err != nil {
			if err != io.EOF {
				ledger.AddReason(ReasonHttpDecodeError, 1, 0)
			}
			return
		}

		txID := fmt.Sprintf("%s-h%d", flow.Snapshot().FlowID, httpTxSeq.Add(1))
		host := req.Host
		if host == "" {
			host = flow.Snapshot().DstIP
		}
		path := req.URL.RequestURI()
		fullURL := fmt.Sprintf("%s://%s%s", scheme, host, path)
		reqEnc := strings.ToLower(req.Header.Get("Content-Encoding"))
		if reqEnc == "" {
			reqEnc = "identity"
		}
		isWS := strings.EqualFold(req.Header.Get("Upgrade"), "websocket")

		tx := HttpTransactionEvent{
			ID:           txID,
			FlowID:       flow.Snapshot().FlowID,
			SessionID:    flow.Snapshot().SessionID,
			UID:          flow.Snapshot().UID,
			Scheme:       scheme,
			HTTPVersion:  "HTTP/1.1",
			Method:       req.Method,
			Host:         host,
			Path:         path,
			URL:          fullURL,
			IsWebSocket:  isWS,
			IsChunked:    len(req.TransferEncoding) > 0 && strings.EqualFold(req.TransferEncoding[0], "chunked"),
			ReqHeaders:   flattenHeaders(req.Header),
			ReqEncoding:  reqEnc,
			DecryptState: decryptState,
			StartedAtUs:  start.UnixMicro(),
		}

		// Stream request body verbatim to raw blob + forward to upstream simultaneously
		var rawReqBuf bytes.Buffer
		var reqRawWriter *BlobStreamWriter
		if blobDir != "" && (req.ContentLength != 0 || len(req.TransferEncoding) > 0) {
			reqRawWriter, _ = NewBlobStreamWriter(blobDir, tx.SessionID, txID, "req_raw", encKey)
		}

		reqBytes, writeErr := forwardAndCaptureBody(upstream, req, reqRawWriter, func(n int64) {
			flow.AddTx(n)
		})
		_ = reqBytes
		_ = rawReqBuf
		if reqRawWriter != nil {
			if meta, cErr := reqRawWriter.Close(); cErr == nil {
				tx.ReqRawBlob = meta.RelPath
				tx.ReqBodySizeRaw = meta.SizeBytes
				tx.ReqSHA256Raw = meta.SHA256
				tx.ReqBodySizeDec = meta.SizeBytes
				tx.ReqSHA256Dec = meta.SHA256
			}
		}
		if writeErr != nil && writeErr != io.EOF {
			tx.ErrorReason = writeErr.Error()
			tx.EndedAtUs = time.Now().UnixMicro()
			tx.TotalMs = float64(time.Since(start).Microseconds()) / 1000.0
			emitHttpTx(tx, thresholds, ledger, sink)
			return
		}

		resp, err := http.ReadResponse(upReader, req)
		if err != nil {
			ledger.AddReason(ReasonHttpDecodeError, 1, 0)
			tx.ErrorReason = err.Error()
			tx.EndedAtUs = time.Now().UnixMicro()
			tx.TotalMs = float64(time.Since(start).Microseconds()) / 1000.0
			emitHttpTx(tx, thresholds, ledger, sink)
			return
		}

		tx.TTFBMs = float64(time.Since(start).Microseconds()) / 1000.0
		tx.StatusCode = resp.StatusCode
		tx.ReasonPhrase = http.StatusText(resp.StatusCode)
		tx.ResHeaders = flattenHeaders(resp.Header)
		tx.ResContentType = resp.Header.Get("Content-Type")
		resEnc := strings.ToLower(strings.TrimSpace(resp.Header.Get("Content-Encoding")))
		if resEnc == "" {
			resEnc = "identity"
		}
		tx.ResEncoding = resEnc
		tx.IsStreaming = strings.Contains(strings.ToLower(tx.ResContentType), "text/event-stream") ||
			strings.Contains(strings.ToLower(tx.ResContentType), "application/x-ndjson")
		tx.IsChunked = tx.IsChunked ||
			(len(resp.TransferEncoding) > 0 && strings.EqualFold(resp.TransferEncoding[0], "chunked"))

		// Forward response headers & stream body into both raw wire and decoded blobs
		if isWS && resp.StatusCode == http.StatusSwitchingProtocols {
			if _, err := fmt.Fprintf(client, "HTTP/%d.%d %s\r\n", resp.ProtoMajor, resp.ProtoMinor, resp.Status); err != nil {
				_ = resp.Body.Close()
				return
			}
			_ = resp.Header.Write(client)
			_, _ = io.WriteString(client, "\r\n")
			_ = resp.Body.Close()
			tx.Scheme = "ws"
			if scheme == "https" {
				tx.Scheme = "wss"
			}
			tx.EndedAtUs = time.Now().UnixMicro()
			tx.TotalMs = tx.TTFBMs
			emitHttpTx(tx, thresholds, ledger, sink)
			relayWebSocketFrames(txID, clientReader, upstream, upReader, client, flow, sink)
			return
		}

		bodyErr := captureResponseBodyDual(client, resp, blobDir, encKey, &tx, flow, ledger)
		_ = resp.Body.Close()
		if bodyErr != nil && bodyErr != io.EOF {
			tx.ErrorReason = bodyErr.Error()
		}

		tx.EndedAtUs = time.Now().UnixMicro()
		tx.TotalMs = float64(time.Since(start).Microseconds()) / 1000.0
		emitHttpTx(tx, thresholds, ledger, sink)

		if req.Close || resp.Close || bodyErr != nil {
			return
		}
	}
}

// ProxyHTTP1StreamDual writes response status + headers separately and tees the body
// into both a raw wire blob and a streaming decoded blob (gzip/deflate/br/zstd).
func captureResponseBodyDual(
	client io.Writer,
	resp *http.Response,
	blobDir string,
	encKey []byte,
	tx *HttpTransactionEvent,
	flow *FlowRecord,
	ledger *Ledger,
) error {
	if _, err := fmt.Fprintf(client, "HTTP/%d.%d %s\r\n", resp.ProtoMajor, resp.ProtoMinor, resp.Status); err != nil {
		return err
	}
	if err := resp.Header.Write(client); err != nil {
		return err
	}
	if _, err := io.WriteString(client, "\r\n"); err != nil {
		return err
	}

	var rawWriter, decWriter *BlobStreamWriter
	var err error
	if blobDir != "" {
		rawWriter, err = NewBlobStreamWriter(blobDir, tx.SessionID, tx.ID, "res_raw", encKey)
		if err != nil {
			rawWriter = nil
		}
		if tx.ResEncoding != "identity" {
			decWriter, _ = NewBlobStreamWriter(blobDir, tx.SessionID, tx.ID, "res_decoded", encKey)
		}
	}

	pr, pw := io.Pipe()
	var decWG sync.WaitGroup
	var decErr error
	if decWriter != nil {
		decWG.Add(1)
		go func() {
			defer decWG.Done()
			decReader, _, oErr := openDecodedReader(tx.ResEncoding, pr)
			if oErr != nil {
				decErr = oErr
				_, _ = io.Copy(io.Discard, pr)
				return
			}
			defer decReader.Close()
			_, decErr = io.Copy(decWriter, decReader)
		}()
	}

	buf := make([]byte, 32*1024)
	for {
		n, rErr := resp.Body.Read(buf)
		if n > 0 {
			chunk := buf[:n]
			flow.AddRx(int64(n))
			if rawWriter != nil {
				_, _ = rawWriter.Write(chunk)
			}
			if decWriter != nil {
				_, _ = pw.Write(chunk)
			}
			if _, wErr := client.Write(chunk); wErr != nil {
				_ = pw.CloseWithError(wErr)
				decWG.Wait()
				closeBlobs(tx, rawWriter, decWriter)
				return wErr
			}
		}
		if rErr != nil {
			_ = pw.Close()
			decWG.Wait()
			if decErr != nil {
				ledger.AddReason(ReasonHttpDecodeError, 1, 0)
			}
			closeBlobs(tx, rawWriter, decWriter)
			if rErr == io.EOF {
				return nil
			}
			return rErr
		}
	}
}

func closeBlobs(tx *HttpTransactionEvent, rawWriter, decWriter *BlobStreamWriter) {
	if rawWriter != nil {
		if meta, err := rawWriter.Close(); err == nil {
			tx.ResRawBlob = meta.RelPath
			tx.ResBodySizeRaw = meta.SizeBytes
			tx.ResSHA256Raw = meta.SHA256
			if decWriter == nil {
				tx.ResBodySizeDec = meta.SizeBytes
				tx.ResSHA256Dec = meta.SHA256
			}
		}
	}
	if decWriter != nil {
		if meta, err := decWriter.Close(); err == nil {
			tx.ResDecodedBlob = meta.RelPath
			tx.ResBodySizeDec = meta.SizeBytes
			tx.ResSHA256Dec = meta.SHA256
		}
	}
}

func forwardAndCaptureBody(
	upstream io.Writer,
	req *http.Request,
	rawWriter *BlobStreamWriter,
	onBytes func(int64),
) (int64, error) {
	// Write request line + headers to upstream
	if _, err := fmt.Fprintf(upstream, "%s %s HTTP/1.1\r\n", req.Method, req.URL.RequestURI()); err != nil {
		return 0, err
	}
	if req.Host != "" {
		if _, err := fmt.Fprintf(upstream, "Host: %s\r\n", req.Host); err != nil {
			return 0, err
		}
	}
	if err := req.Header.Write(upstream); err != nil {
		return 0, err
	}
	if _, err := io.WriteString(upstream, "\r\n"); err != nil {
		return 0, err
	}
	if req.Body == nil {
		return 0, nil
	}
	defer req.Body.Close()

	buf := make([]byte, 32*1024)
	var total int64
	for {
		n, rErr := req.Body.Read(buf)
		if n > 0 {
			chunk := buf[:n]
			onBytes(int64(n))
			total += int64(n)
			if rawWriter != nil {
				_, _ = rawWriter.Write(chunk)
			}
			if _, wErr := upstream.Write(chunk); wErr != nil {
				return total, wErr
			}
		}
		if rErr != nil {
			if rErr == io.EOF {
				return total, nil
			}
			return total, rErr
		}
	}
}

func relayWebSocketFrames(
	txID string,
	clientReader io.Reader,
	upstreamWriter io.Writer,
	upstreamReader io.Reader,
	clientWriter io.Writer,
	flow *FlowRecord,
	sink EventSink,
) {
	var wg sync.WaitGroup
	wg.Add(2)

	go func() {
		defer wg.Done()
		var seq int64
		for {
			seq++
			ev, err := parseWSFrame(txID, seq, "tx", clientReader, upstreamWriter)
			if ev != nil {
				flow.AddTx(ev.PayloadSize)
				if sink != nil {
					sink.OnWsFrame(ev.ToJSON())
				}
			}
			if err != nil {
				return
			}
		}
	}()

	go func() {
		defer wg.Done()
		var seq int64
		for {
			seq++
			ev, err := parseWSFrame(txID, seq, "rx", upstreamReader, clientWriter)
			if ev != nil {
				flow.AddRx(ev.PayloadSize)
				if sink != nil {
					sink.OnWsFrame(ev.ToJSON())
				}
			}
			if err != nil {
				return
			}
		}
	}()

	wg.Wait()
}

func flattenHeaders(h http.Header) []HttpHeaderKV {
	out := make([]HttpHeaderKV, 0, len(h))
	for k, vals := range h {
		for _, v := range vals {
			out = append(out, HttpHeaderKV{Name: k, Value: v})
		}
	}
	return out
}

func emitHttpTx(tx HttpTransactionEvent, th AlertThresholds, ledger *Ledger, sink EventSink) {
	ledger.AddTransaction()
	if sink != nil {
		if b, err := json.Marshal(tx); err == nil {
			sink.OnHttpTransaction(string(b))
		}
	}
	evaluateTransactionAlerts(tx, th, sink)
}
