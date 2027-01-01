package engine

import (
	"crypto/tls"
	"io"
	"net"
	"time"
)

// ProxyTLSMitm optionally decrypts HTTPS traffic using ONLY a user-installed CA.
// If the client rejects the certificate (Android 7+ default trust or cert pinning),
// the failure is counted honestly as `encrypted_untrusted_or_pinned` and never bypassed.
func ProxyTLSMitm(
	clientConn net.Conn,
	rawUpstream net.Conn,
	flow *FlowRecord,
	sni string,
	ca *UserCAManager,
	blobDir string,
	encKey []byte,
	thresholds AlertThresholds,
	ledger *Ledger,
	sink EventSink,
) {
	serverName := sni
	if serverName == "" {
		serverName = flow.Snapshot().DstIP
	}

	// Verify real upstream TLS certificate — never disable verification.
	upTLS := tls.Client(rawUpstream, &tls.Config{
		ServerName: serverName,
		MinVersion: tls.VersionTLS12,
		NextProtos: []string{"h2", "http/1.1"},
	})
	_ = upTLS.SetDeadline(time.Now().Add(15 * time.Second))
	if err := upTLS.Handshake(); err != nil {
		_ = upTLS.Close()
		_ = clientConn.Close()
		ledger.AddReason(ReasonEncryptedUntrustedPinned, 1, 0)
		emitTlsAlert(flow, serverName, "Upstream TLS handshake failed: "+err.Error(), sink)
		return
	}
	_ = upTLS.SetDeadline(time.Time{})

	negotiated := upTLS.ConnectionState().NegotiatedProtocol
	nextProtos := []string{"http/1.1"}
	if negotiated == "h2" {
		nextProtos = []string{"h2", "http/1.1"}
	}

	cliTLS := tls.Server(clientConn, ca.serverTLSConfig(serverName, nextProtos))
	_ = cliTLS.SetDeadline(time.Now().Add(15 * time.Second))
	if err := cliTLS.Handshake(); err != nil {
		_ = cliTLS.Close()
		_ = upTLS.Close()
		ledger.AddReason(ReasonEncryptedUntrustedPinned, 1, 0)
		emitTlsAlert(flow, serverName,
			"Client rejected user CA certificate (certificate pinning or Android 7+ default trust). Not bypassed.",
			sink)
		return
	}
	_ = cliTLS.SetDeadline(time.Time{})

	if cliTLS.ConnectionState().NegotiatedProtocol == "h2" {
		relayHTTP2WithObserver(cliTLS, upTLS, flow, ledger)
		return
	}

	ProxyHTTP1Stream(
		cliTLS, upTLS, flow, "https", "decrypted_user_ca",
		blobDir, encKey, thresholds, ledger, sink,
	)
}

func relayHTTP2WithObserver(cli, up net.Conn, flow *FlowRecord, ledger *Ledger) {
	defer cli.Close()
	defer up.Close()

	txPipeR, txPipeW := io.Pipe()
	rxPipeR, rxPipeW := io.Pipe()

	txObs := newHTTP2StreamObserver(flow.Snapshot().FlowID, "tx", ledger, nil, nil, nil)
	rxObs := newHTTP2StreamObserver(flow.Snapshot().FlowID, "rx", ledger, nil, nil, nil)

	go func() {
		defer txPipeR.Close()
		// Skip client connection preface (24 bytes: "PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n")
		var preface [24]byte
		if _, err := io.ReadFull(txPipeR, preface[:]); err == nil {
			txObs.consume(txPipeR)
		}
	}()
	go func() {
		defer rxPipeR.Close()
		rxObs.consume(rxPipeR)
	}()

	done := make(chan struct{}, 2)
	go func() {
		_, _ = io.Copy(io.MultiWriter(up, txPipeW), cli)
		_ = txPipeW.Close()
		done <- struct{}{}
	}()
	go func() {
		_, _ = io.Copy(io.MultiWriter(cli, rxPipeW), up)
		_ = rxPipeW.Close()
		done <- struct{}{}
	}()
	<-done
	<-done
}

func emitTlsAlert(flow *FlowRecord, host, message string, sink EventSink) {
	if sink == nil {
		return
	}
	ev := AlertEvent{
		ID:          flow.Snapshot().FlowID + "-tls-reject",
		Severity:    "error",
		Kind:        "capture_error",
		Title:       "TLS handshake rejected (no bypass)",
		Message:     message,
		AppName:     "UID " + intToStr(flow.Snapshot().UID),
		Host:        host,
		CreatedAtMs: time.Now().UnixMilli(),
	}
	sink.OnAlert(ev.ToJSON())
}

func intToStr(n int) string {
	if n < 0 {
		return "unknown"
	}
	if n == 0 {
		return "0"
	}
	var buf [12]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	return string(buf[i:])
}
