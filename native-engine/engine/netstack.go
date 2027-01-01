package engine

import (
	"context"
	"fmt"
	"io"
	"net"
	"syscall"
	"time"

	"gvisor.dev/gvisor/pkg/tcpip"
	"gvisor.dev/gvisor/pkg/tcpip/adapters/gonet"
	"gvisor.dev/gvisor/pkg/tcpip/header"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv4"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv6"
	"gvisor.dev/gvisor/pkg/tcpip/stack"
	"gvisor.dev/gvisor/pkg/tcpip/transport/tcp"
	"gvisor.dev/gvisor/pkg/tcpip/transport/udp"
	"gvisor.dev/gvisor/pkg/waiter"
)

const (
	defaultNICID       tcpip.NICID = 1
	tcpReceiveWinSize              = 4 << 20 // 4 MiB window for 100 MB transfers
	maxInFlightTCPConn             = 4096    // supports 1,000+ parallel requests
)

type netstackRunner struct {
	s          *stack.Stack
	protector  SocketProtector
	uidLookup  UidResolver
	tracker    *FlowTracker
	ledger     *Ledger
	sink       EventSink
	blobDir    string
	encKey     []byte
	caManager  *UserCAManager
	thresholds AlertThresholds
	ipv6       bool
	http3      bool
	ctx        context.Context
	cancel     context.CancelFunc
}

func newNetstackRunner(
	ep stack.LinkEndpoint,
	protector SocketProtector,
	uidLookup UidResolver,
	tracker *FlowTracker,
	ledger *Ledger,
	sink EventSink,
	blobDir string,
	encKey []byte,
	caManager *UserCAManager,
	thresholds AlertThresholds,
	enableIPv6 bool,
	enableHTTP3 bool,
) (*netstackRunner, error) {
	ctx, cancel := context.WithCancel(context.Background())

	netProtos := []stack.NetworkProtocolFactory{ipv4.NewProtocol}
	if enableIPv6 {
		netProtos = append(netProtos, ipv6.NewProtocol)
	}

	s := stack.New(stack.Options{
		NetworkProtocols:   netProtos,
		TransportProtocols: []stack.TransportProtocolFactory{tcp.NewProtocol, udp.NewProtocol},
	})

	if err := s.CreateNIC(defaultNICID, ep); err != nil {
		cancel()
		return nil, fmt.Errorf("create NIC: %s", err)
	}
	if err := s.SetPromiscuousMode(defaultNICID, true); err != nil {
		cancel()
		return nil, fmt.Errorf("promiscuous mode: %s", err)
	}
	if err := s.SetSpoofing(defaultNICID, true); err != nil {
		cancel()
		return nil, fmt.Errorf("spoofing mode: %s", err)
	}

	routes := []tcpip.Route{
		{Destination: header.IPv4EmptySubnet, NIC: defaultNICID},
	}
	if enableIPv6 {
		routes = append(routes, tcpip.Route{Destination: header.IPv6EmptySubnet, NIC: defaultNICID})
	}
	s.SetRouteTable(routes)

	r := &netstackRunner{
		s:          s,
		protector:  protector,
		uidLookup:  uidLookup,
		tracker:    tracker,
		ledger:     ledger,
		sink:       sink,
		blobDir:    blobDir,
		encKey:     encKey,
		caManager:  caManager,
		thresholds: thresholds,
		ipv6:       enableIPv6,
		http3:      enableHTTP3,
		ctx:        ctx,
		cancel:     cancel,
	}

	tcpFwd := tcp.NewForwarder(s, tcpReceiveWinSize, maxInFlightTCPConn, r.handleTCP)
	s.SetTransportProtocolHandler(tcp.ProtocolNumber, tcpFwd.HandlePacket)

	udpFwd := udp.NewForwarder(s, r.handleUDP)
	s.SetTransportProtocolHandler(udp.ProtocolNumber, udpFwd.HandlePacket)

	return r, nil
}

func (r *netstackRunner) Close() {
	r.cancel()
	r.s.Close()
}

func (r *netstackRunner) dialProtected(network, addr string) (net.Conn, error) {
	dialer := &net.Dialer{
		Timeout:   15 * time.Second,
		KeepAlive: 30 * time.Second,
		Control: func(_, _ string, rc syscall.RawConn) error {
			var protectErr error
			err := rc.Control(func(fd uintptr) {
				if r.protector != nil && !r.protector.Protect(int(fd)) {
					r.ledger.AddReason(ReasonSocketProtectFailed, 1, 0)
					protectErr = fmt.Errorf("VpnService.protect(%d) returned false", fd)
				}
			})
			if err != nil {
				return err
			}
			return protectErr
		},
	}
	return dialer.DialContext(r.ctx, network, addr)
}

func (r *netstackRunner) handleTCP(req *tcp.ForwarderRequest) {
	id := req.ID()
	srcIP := id.Remote.Addr().String()
	srcPort := int(id.Remote.Port())
	dstIP := id.Local.Addr().String()
	dstPort := int(id.Local.Port())
	ipVer := 4
	if id.Local.Addr().Is6() {
		ipVer = 6
	}

	uid := -1
	if r.uidLookup != nil {
		uid = r.uidLookup.ResolveUID(syscall.IPPROTO_TCP, srcIP, srcPort, dstIP, dstPort)
	}

	var wq waiter.Queue
	ep, tcpErr := req.CreateEndpoint(&wq)
	if tcpErr != nil {
		req.Complete(true)
		r.ledger.AddReason(ReasonFlowInterrupted, 1, 0)
		return
	}
	req.Complete(false)

	clientConn := gonet.NewTCPConn(&wq, ep)
	l7 := "TCP"
	if dstPort == 443 {
		l7 = "HTTPS"
	} else if dstPort == 80 {
		l7 = "HTTP/1.1"
	}

	flow := r.tracker.OpenFlow(uid, ipVer, "TCP", l7, srcIP, srcPort, dstIP, dstPort)

	go func() {
		target := net.JoinHostPort(dstIP, fmt.Sprintf("%d", dstPort))
		upstream, err := r.dialProtected("tcp", target)
		if err != nil {
			_ = clientConn.Close()
			r.tracker.CloseFlow(flow, "failed", err.Error())
			return
		}

		// Plaintext HTTP/1.1 + WebSocket upgrade capture on port 80
		if dstPort == 80 {
			ProxyHTTP1Stream(
				clientConn, upstream, flow, "http", "plaintext",
				r.blobDir, r.encKey, r.thresholds, r.ledger, r.sink,
			)
			r.tracker.CloseFlow(flow, "complete", "")
			return
		}

		// Optional HTTPS decryption when user-installed CA is explicitly enabled (never bypasses pinning).
		if dstPort == 443 && r.caManager != nil {
			peekBuf := make([]byte, 4096)
			_ = clientConn.SetReadDeadline(time.Now().Add(5 * time.Second))
			n, _ := clientConn.Read(peekBuf)
			_ = clientConn.SetReadDeadline(time.Time{})
			var sni string
			if n > 0 {
				if info := ParseTLSClientHello(peekBuf[:n]); info != nil && info.SNI != "" {
					sni = info.SNI
					flow.SetSNI(sni)
				}
			}
			prefixed := &prefixConn{Conn: clientConn, head: peekBuf[:n]}
			ProxyTLSMitm(
				prefixed, upstream, flow, sni, r.caManager,
				r.blobDir, r.encKey, r.thresholds, r.ledger, r.sink,
			)
			r.tracker.CloseFlow(flow, "complete", "")
			return
		}

		// Non-MITM TLS passthrough with SNI extraction.
		defer clientConn.Close()
		defer upstream.Close()
		if dstPort == 443 {
			r.ledger.AddReason(ReasonEncryptedNoCA, 1, 0)
		}

		var sniChecked bool
		errCh := make(chan error, 2)
		go func() {
			n, e := copyCounted(upstream, clientConn, func(chunk []byte) {
				flow.AddTx(int64(len(chunk)))
				if !sniChecked && dstPort == 443 {
					sniChecked = true
					if info := ParseTLSClientHello(chunk); info != nil && info.SNI != "" {
						flow.SetSNI(info.SNI)
					}
				}
			})
			_ = n
			errCh <- e
		}()
		go func() {
			n, e := copyCounted(clientConn, upstream, func(chunk []byte) {
				flow.AddRx(int64(len(chunk)))
			})
			_ = n
			errCh <- e
		}()

		err1 := <-errCh
		err2 := <-errCh
		if err1 != nil && err1 != io.EOF {
			r.tracker.CloseFlow(flow, "interrupted", err1.Error())
			return
		}
		if err2 != nil && err2 != io.EOF {
			r.tracker.CloseFlow(flow, "interrupted", err2.Error())
			return
		}
		r.tracker.CloseFlow(flow, "complete", "")
	}()
}

func (r *netstackRunner) handleUDP(req *udp.ForwarderRequest) bool {
	id := req.ID()
	srcIP := id.Remote.Addr().String()
	srcPort := int(id.Remote.Port())
	dstIP := id.Local.Addr().String()
	dstPort := int(id.Local.Port())
	ipVer := 4
	if id.Local.Addr().Is6() {
		ipVer = 6
	}

	uid := -1
	if r.uidLookup != nil {
		uid = r.uidLookup.ResolveUID(syscall.IPPROTO_UDP, srcIP, srcPort, dstIP, dstPort)
	}

	var wq waiter.Queue
	ep, udpErr := req.CreateEndpoint(&wq)
	if udpErr != nil {
		r.ledger.AddReason(ReasonFlowInterrupted, 1, 0)
		return true
	}

	clientConn := gonet.NewUDPConn(&wq, ep)
	l7 := "UDP"
	if dstPort == 53 {
		l7 = "DNS"
	} else if dstPort == 443 {
		l7 = "HTTP/3"
		r.ledger.AddReason(ReasonQuicEncryptedPassthrough, 1, 0)
	}

	flow := r.tracker.OpenFlow(uid, ipVer, "UDP", l7, srcIP, srcPort, dstIP, dstPort)

	go func() {
		defer clientConn.Close()

		target := net.JoinHostPort(dstIP, fmt.Sprintf("%d", dstPort))
		upstream, err := r.dialProtected("udp", target)
		if err != nil {
			r.tracker.CloseFlow(flow, "failed", err.Error())
			return
		}
		defer upstream.Close()

		_ = upstream.SetDeadline(time.Now().Add(60 * time.Second))
		_ = clientConn.SetDeadline(time.Now().Add(60 * time.Second))

		var dnsQueryStart time.Time
		done := make(chan struct{}, 2)
		go func() {
			buf := make([]byte, 65535)
			for {
				n, err := clientConn.Read(buf)
				if n > 0 {
					flow.AddTx(int64(n))
					if dstPort == 53 {
						dnsQueryStart = time.Now()
					}
					_, _ = upstream.Write(buf[:n])
				}
				if err != nil {
					break
				}
			}
			done <- struct{}{}
		}()
		go func() {
			buf := make([]byte, 65535)
			for {
				n, err := upstream.Read(buf)
				if n > 0 {
					flow.AddRx(int64(n))
					if dstPort == 53 && r.sink != nil {
						rtt := 0.0
						if !dnsQueryStart.IsZero() {
							rtt = float64(time.Since(dnsQueryStart).Microseconds()) / 1000.0
						}
						if rec, dErr := ParseDNSPacket(flow.Snapshot().FlowID, buf[:n], rtt); dErr == nil {
							flow.SetSNI(rec.QueryName)
							r.sink.OnDnsRecord(rec.ToJSON())
						}
					}
					_, _ = clientConn.Write(buf[:n])
				}
				if err != nil {
					break
				}
			}
			done <- struct{}{}
		}()
		<-done
		r.tracker.CloseFlow(flow, "complete", "")
	}()
	return true
}

func copyCounted(dst io.Writer, src io.Reader, onChunk func([]byte)) (int64, error) {
	buf := make([]byte, 32*1024)
	var total int64
	for {
		nr, er := src.Read(buf)
		if nr > 0 {
			chunk := buf[:nr]
			onChunk(chunk)
			nw, ew := dst.Write(chunk)
			if nw > 0 {
				total += int64(nw)
			}
			if ew != nil {
				return total, ew
			}
			if nr != nw {
				return total, io.ErrShortWrite
			}
		}
		if er != nil {
			return total, er
		}
	}
}

type prefixConn struct {
	net.Conn
	head []byte
}

func (p *prefixConn) Read(b []byte) (int, error) {
	if len(p.head) > 0 {
		n := copy(b, p.head)
		p.head = p.head[n:]
		return n, nil
	}
	return p.Conn.Read(b)
}
