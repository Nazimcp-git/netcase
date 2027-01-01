package engine

import (
	"encoding/json"
	"sync"
	"sync/atomic"
)

// Reason keys match src/types/capture.ts DropReasonKey exactly.
const (
	ReasonEncryptedNoCA             = "encrypted_no_ca"
	ReasonEncryptedUntrustedPinned  = "encrypted_untrusted_or_pinned"
	ReasonQuicEncryptedPassthrough  = "quic_encrypted_passthrough"
	ReasonUnsupportedProtocol       = "unsupported_protocol"
	ReasonHttpDecodeError           = "http_decode_error"
	ReasonFlowInterrupted           = "flow_interrupted"
	ReasonDiskFullPaused            = "disk_full_paused"
	ReasonTunReadError              = "tun_read_error"
	ReasonSocketProtectFailed       = "socket_protect_failed"
	ReasonQueueOverflow             = "queue_overflow"
	ReasonDiskWriteError            = "disk_write_error"
)

type reasonEntry struct {
	Key      string
	Label    string
	Severity string
	Detail   string
	Count    atomic.Int64
	Bytes    atomic.Int64
}

// Ledger maintains atomic, lock-free-hot-path accounting with zero silent drops.
type Ledger struct {
	tunPacketsRead atomic.Int64
	tunBytesRead   atomic.Int64
	flowsTotal     atomic.Int64
	txTotal        atomic.Int64
	droppedPackets atomic.Int64

	mu      sync.RWMutex
	reasons map[string]*reasonEntry
	order   []string
}

func NewLedger() *Ledger {
	l := &Ledger{
		reasons: make(map[string]*reasonEntry),
	}
	l.register(ReasonEncryptedNoCA, "Encrypted (User CA disabled)", "warning",
		"TLS traffic recorded as raw packets + SNI; decryption skipped because CA is off or disabled.")
	l.register(ReasonEncryptedUntrustedPinned, "TLS rejected / cert pinning", "error",
		"Client rejected user CA (certificate pinning or Android 7+ default trust). Never bypassed.")
	l.register(ReasonQuicEncryptedPassthrough, "QUIC / HTTP/3 passthrough", "warning",
		"UDP/443 QUIC packets captured raw; payload not decrypted.")
	l.register(ReasonUnsupportedProtocol, "Unsupported protocol", "info",
		"Non-TCP/UDP or unsupported IP payload preserved in raw packet capture.")
	l.register(ReasonHttpDecodeError, "HTTP decode error", "error",
		"Malformed framing or unknown Content-Encoding; raw wire bytes preserved untouched.")
	l.register(ReasonFlowInterrupted, "Flow interrupted", "warning",
		"Connection closed early by client, server, network switch, or OS service kill.")
	l.register(ReasonDiskFullPaused, "Disk full pause", "error",
		"Capture paused cleanly when free storage hit the configured safety floor.")
	l.register(ReasonTunReadError, "TUN read errors", "error",
		"Read error returned by Android VpnService TUN descriptor.")
	l.register(ReasonSocketProtectFailed, "Socket protect failures", "error",
		"VpnService.protect(fd) returned false; socket aborted to prevent routing loop.")
	l.register(ReasonQueueOverflow, "Buffer drops (backpressure)", "error",
		"Queue reached limit despite backpressure; explicitly counted here.")
	l.register(ReasonDiskWriteError, "Disk write errors", "error",
		"Failed to persist raw PCAPNG packets or body blob bytes to storage.")
	return l
}

func (l *Ledger) register(key, label, severity, detail string) {
	l.reasons[key] = &reasonEntry{
		Key:      key,
		Label:    label,
		Severity: severity,
		Detail:   detail,
	}
	l.order = append(l.order, key)
}

func (l *Ledger) AddTunRead(bytes int64) {
	l.tunPacketsRead.Add(1)
	l.tunBytesRead.Add(bytes)
}

func (l *Ledger) AddFlow() {
	l.flowsTotal.Add(1)
}

func (l *Ledger) AddTransaction() {
	l.txTotal.Add(1)
}

func (l *Ledger) AddDropped(reasonKey string, bytes int64) {
	l.droppedPackets.Add(1)
	l.AddReason(reasonKey, 1, bytes)
}

func (l *Ledger) AddReason(key string, count, bytes int64) {
	l.mu.RLock()
	entry, ok := l.reasons[key]
	l.mu.RUnlock()
	if !ok {
		return
	}
	entry.Count.Add(count)
	if bytes > 0 {
		entry.Bytes.Add(bytes)
	}
}

type ReasonSnapshot struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Severity string `json:"severity"`
	Count    int64  `json:"count"`
	Bytes    int64  `json:"bytes"`
	Detail   string `json:"detail"`
}

type CountersSnapshot struct {
	TunPacketsRead    int64            `json:"tunPacketsRead"`
	TunBytesRead      int64            `json:"tunBytesRead"`
	FlowsTotal        int64            `json:"flowsTotal"`
	TransactionsTotal int64            `json:"transactionsTotal"`
	DroppedPackets    int64            `json:"droppedPackets"`
	Reasons           []ReasonSnapshot `json:"reasons"`
}

func (l *Ledger) Snapshot() CountersSnapshot {
	l.mu.RLock()
	defer l.mu.RUnlock()

	reasons := make([]ReasonSnapshot, 0, len(l.order))
	for _, key := range l.order {
		r := l.reasons[key]
		reasons = append(reasons, ReasonSnapshot{
			Key:      r.Key,
			Label:    r.Label,
			Severity: r.Severity,
			Count:    r.Count.Load(),
			Bytes:    r.Bytes.Load(),
			Detail:   r.Detail,
		})
	}
	return CountersSnapshot{
		TunPacketsRead:    l.tunPacketsRead.Load(),
		TunBytesRead:      l.tunBytesRead.Load(),
		FlowsTotal:        l.flowsTotal.Load(),
		TransactionsTotal: l.txTotal.Load(),
		DroppedPackets:    l.droppedPackets.Load(),
		Reasons:           reasons,
	}
}

func (l *Ledger) ToJSON() string {
	b, err := json.Marshal(l.Snapshot())
	if err != nil {
		return "{}"
	}
	return string(b)
}
