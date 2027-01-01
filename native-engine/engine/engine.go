package engine

import (
	"encoding/hex"
	"fmt"
	"path/filepath"
	"sync"
)

// SocketProtector is implemented in Kotlin and calls VpnService.protect(fd).
type SocketProtector interface {
	Protect(fd int) bool
}

// UidResolver is implemented in Kotlin using ConnectivityManager.getConnectionOwnerUid() (API 29+).
type UidResolver interface {
	ResolveUID(protocol int, srcIP string, srcPort int, dstIP string, dstPort int) int
}

// EventSink receives JSON-encoded flow, PCAPNG segment, HTTP/WS/DNS, alert, and counter events from Go.
type EventSink interface {
	OnFlowUpdate(flowJSON string)
	OnSegmentUpdate(segmentJSON string)
	OnHttpTransaction(txJSON string)
	OnWsFrame(frameJSON string)
	OnDnsRecord(dnsJSON string)
	OnAlert(alertJSON string)
	OnCountersUpdate(countersJSON string)
	OnEngineError(code string, message string)
}

// Engine is the gomobile-exported facade consumed by NetScopeVpnService.kt.
type Engine struct {
	mu         sync.Mutex
	running    bool
	bridge     *TunBridge
	runner     *netstackRunner
	pcapWriter *PcapngWriter
	tracker    *FlowTracker
	ledger     *Ledger
	sink       EventSink
	netType    string
}

func NewEngine() *Engine {
	return &Engine{
		ledger:  NewLedger(),
		netType: "Unknown",
	}
}

// Start launches gVisor netstack + PCAPNG writer + DNS/TLS-SNI/HTTP1/WS + optional user-CA MITM.
// Leave caCertPath/caKeyPath empty to disable HTTPS decryption.
func (e *Engine) Start(
	sessionID string,
	tunFD int,
	mtu int,
	ipv6Enabled bool,
	http3Enabled bool,
	storageDir string,
	encKeyHex string,
	segmentMaxMB int,
	caCertPath string,
	caKeyPath string,
	protector SocketProtector,
	uidLookup UidResolver,
	sink EventSink,
) error {
	e.mu.Lock()
	defer e.mu.Unlock()

	if e.running {
		return nil
	}

	var encKey []byte
	if encKeyHex != "" {
		k, err := hex.DecodeString(encKeyHex)
		if err != nil || len(k) != 32 {
			return fmt.Errorf("encKeyHex must decode to 32 bytes")
		}
		encKey = k
	}

	var caManager *UserCAManager
	if caCertPath != "" && caKeyPath != "" {
		cm, err := LoadUserCAManager(caCertPath, caKeyPath)
		if err != nil {
			return fmt.Errorf("load user CA: %w", err)
		}
		caManager = cm
	}

	e.ledger = NewLedger()
	e.sink = sink
	e.tracker = NewFlowTracker(sessionID, sink, e.ledger)

	var tap RawPacketTap
	blobDir := ""
	if storageDir != "" {
		pcapDir := filepath.Join(storageDir, "pcap")
		blobDir = filepath.Join(storageDir, "blobs")
		maxSegBytes := int64(segmentMaxMB) * 1024 * 1024
		pw, err := NewPcapngWriter(sessionID, pcapDir, encKey, maxSegBytes, e.ledger, sink)
		if err != nil {
			return err
		}
		e.pcapWriter = pw
		tap = pw
	}

	bridge, err := NewTunBridge(tunFD, mtu, e.ledger, tap)
	if err != nil {
		if e.pcapWriter != nil {
			_ = e.pcapWriter.Close()
			e.pcapWriter = nil
		}
		return err
	}

	runner, err := newNetstackRunner(
		bridge.Endpoint(),
		protector,
		uidLookup,
		e.tracker,
		e.ledger,
		sink,
		blobDir,
		encKey,
		caManager,
		DefaultAlertThresholds(),
		ipv6Enabled,
		http3Enabled,
	)
	if err != nil {
		bridge.Close()
		if e.pcapWriter != nil {
			_ = e.pcapWriter.Close()
			e.pcapWriter = nil
		}
		return err
	}

	e.bridge = bridge
	e.runner = runner
	e.running = true
	bridge.Start()
	return nil
}

func (e *Engine) Stop(reason string) {
	e.mu.Lock()
	if !e.running {
		e.mu.Unlock()
		return
	}
	e.running = false
	bridge := e.bridge
	runner := e.runner
	pw := e.pcapWriter
	tracker := e.tracker
	e.bridge = nil
	e.runner = nil
	e.pcapWriter = nil
	e.mu.Unlock()

	if tracker != nil {
		tracker.FlushOpenAsInterrupted(reason)
	}
	if runner != nil {
		runner.Close()
	}
	if bridge != nil {
		bridge.Close()
	}
	if pw != nil {
		_ = pw.Close()
	}
	if e.sink != nil {
		e.sink.OnCountersUpdate(e.ledger.ToJSON())
	}
}

func (e *Engine) OnNetworkChanged(newNetworkType string) {
	e.mu.Lock()
	prev := e.netType
	e.netType = newNetworkType
	tracker := e.tracker
	running := e.running
	e.mu.Unlock()

	if running && prev != newNetworkType && tracker != nil {
		tracker.FlushOpenAsInterrupted(fmt.Sprintf("Network switched: %s -> %s", prev, newNetworkType))
	}
}

func (e *Engine) PauseDiskFull() {
	e.mu.Lock()
	bridge := e.bridge
	e.mu.Unlock()
	if bridge != nil {
		bridge.SetPausedDiskFull(true)
	}
	e.ledger.AddReason(ReasonDiskFullPaused, 1, 0)
	if e.sink != nil {
		e.sink.OnCountersUpdate(e.ledger.ToJSON())
	}
}

func (e *Engine) IsRunning() bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.running
}

func (e *Engine) GetCountersJSON() string {
	return e.ledger.ToJSON()
}
