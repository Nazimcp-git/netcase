package engine

import (
	"errors"
	"io"
	"os"
	"sync"
	"sync/atomic"

	"gvisor.dev/gvisor/pkg/buffer"
	"gvisor.dev/gvisor/pkg/tcpip"
	"gvisor.dev/gvisor/pkg/tcpip/header"
	"gvisor.dev/gvisor/pkg/tcpip/link/channel"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv4"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv6"
	"gvisor.dev/gvisor/pkg/tcpip/stack"
)

// RawPacketTap receives a pre-stack copy of every IP packet entering/leaving the TUN fd.
// Phase 3 wires this directly into the segmented AES-256-GCM PCAPNG writer.
type RawPacketTap interface {
	OnPacket(data []byte, isInbound bool)
}

// TunBridge connects Android's VpnService ParcelFileDescriptor fd to gVisor's channel.Endpoint.
// Applies backpressure on the read loop rather than silently dropping packets from memory.
type TunBridge struct {
	file     *os.File
	mtu      uint32
	endpoint *channel.Endpoint
	ledger   *Ledger
	tap      RawPacketTap
	paused   atomic.Bool

	stopOnce sync.Once
	stopCh   chan struct{}
	wg       sync.WaitGroup
}

func NewTunBridge(fd int, mtu int, ledger *Ledger, tap RawPacketTap) (*TunBridge, error) {
	if fd < 0 {
		return nil, errors.New("invalid TUN file descriptor")
	}
	if mtu < 1280 {
		mtu = 1500
	}
	file := os.NewFile(uintptr(fd), "netscope-tun")
	if file == nil {
		return nil, errors.New("failed to wrap TUN fd as os.File")
	}

	// Queue depth 2048 absorbs bursts; read loop blocks/backpressures if full rather than dropping.
	ep := channel.New(2048, uint32(mtu), "")

	return &TunBridge{
		file:     file,
		mtu:      uint32(mtu),
		endpoint: ep,
		ledger:   ledger,
		tap:      tap,
		stopCh:   make(chan struct{}),
	}, nil
}

func (tb *TunBridge) Endpoint() stack.LinkEndpoint {
	return tb.endpoint
}

func (tb *TunBridge) SetPausedDiskFull(paused bool) {
	tb.paused.Store(paused)
}

func (tb *TunBridge) Start() {
	tb.wg.Add(2)
	go tb.readLoop()
	go tb.writeLoop()
}

func (tb *TunBridge) Close() {
	tb.stopOnce.Do(func() {
		close(tb.stopCh)
		_ = tb.file.Close()
		tb.endpoint.Close()
	})
	tb.wg.Wait()
}

func (tb *TunBridge) readLoop() {
	defer tb.wg.Done()
	buf := make([]byte, tb.mtu+64)

	for {
		select {
		case <-tb.stopCh:
			return
		default:
		}

		if tb.paused.Load() {
			// Clean pause on disk safety floor — stop pulling new traffic into memory.
			return
		}

		n, err := tb.file.Read(buf)
		if err != nil {
			if errors.Is(err, io.EOF) || errors.Is(err, os.ErrClosed) {
				return
			}
			tb.ledger.AddReason(ReasonTunReadError, 1, 0)
			continue
		}
		if n <= 0 {
			continue
		}

		raw := make([]byte, n)
		copy(raw, buf[:n])

		// Count BEFORE touching any parser so nothing can ever vanish silently.
		tb.ledger.AddTunRead(int64(n))

		if tb.tap != nil {
			tb.tap.OnPacket(raw, true)
		}

		version := raw[0] >> 4
		var proto tcpip.NetworkProtocolNumber
		switch version {
		case 4:
			proto = ipv4.ProtocolNumber
		case 6:
			proto = ipv6.ProtocolNumber
		default:
			tb.ledger.AddDropped(ReasonUnsupportedProtocol, int64(n))
			continue
		}

		// Record non-TCP/UDP protocols explicitly (e.g. ICMP/ICMPv6/GRE/ESP)
		if version == 4 && len(raw) >= header.IPv4MinimumSize {
			l4 := raw[9]
			if l4 != uint8(header.TCPProtocolNumber) && l4 != uint8(header.UDPProtocolNumber) {
				tb.ledger.AddReason(ReasonUnsupportedProtocol, 1, int64(n))
			}
		} else if version == 6 && len(raw) >= header.IPv6MinimumSize {
			l4 := raw[6]
			if l4 != uint8(header.TCPProtocolNumber) && l4 != uint8(header.UDPProtocolNumber) {
				tb.ledger.AddReason(ReasonUnsupportedProtocol, 1, int64(n))
			}
		}

		pkt := stack.NewPacketBuffer(stack.PacketBufferOptions{
			Payload: buffer.MakeWithData(raw),
		})
		tb.endpoint.InjectInbound(proto, pkt)
		pkt.DecRef()
	}
}

func (tb *TunBridge) writeLoop() {
	defer tb.wg.Done()
	for {
		select {
		case <-tb.stopCh:
			return
		default:
		}

		pkt := tb.endpoint.Read()
		if pkt == nil {
			return
		}
		view := pkt.ToView()
		data := view.AsSlice()
		if len(data) > 0 {
			if tb.tap != nil {
				tb.tap.OnPacket(data, false)
			}
			_, _ = tb.file.Write(data)
		}
		view.Release()
		pkt.DecRef()
	}
}
