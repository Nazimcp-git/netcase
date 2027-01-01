package engine

import (
	"encoding/json"
	"fmt"
	"sync"
	"sync/atomic"
	"time"
)

// FlowEvent is emitted to Kotlin CaptureDatabase as structured JSON.
// In Phase 2, it carries complete L3/L4 metadata, UID attribution, byte/packet counts, and timing.
type FlowEvent struct {
	FlowID      string `json:"flowId"`
	SessionID   string `json:"sessionId"`
	UID         int    `json:"uid"`
	IPVersion   int    `json:"ipVersion"`
	L4Proto     string `json:"l4Proto"` // TCP | UDP | OTHER
	L7Proto     string `json:"l7Proto"` // TCP | UDP | DNS | TLS | HTTP/3
	SrcIP       string `json:"srcIp"`
	SrcPort     int    `json:"srcPort"`
	DstIP       string `json:"dstIp"`
	DstPort     int    `json:"dstPort"`
	TLSSNI      string `json:"tlsSni,omitempty"`
	BytesTx     int64  `json:"bytesTx"`
	BytesRx     int64  `json:"bytesRx"`
	PacketsTx   int64  `json:"packetsTx"`
	PacketsRx   int64  `json:"packetsRx"`
	StartedAtUs int64  `json:"startedAtUs"`
	EndedAtUs   int64  `json:"endedAtUs"`
	Status      string `json:"status"` // open | complete | failed | interrupted
	ErrorReason string `json:"errorReason,omitempty"`
}

type FlowRecord struct {
	mu    sync.Mutex
	event FlowEvent
}

func (r *FlowRecord) AddTx(bytes int64) {
	r.mu.Lock()
	r.event.BytesTx += bytes
	r.event.PacketsTx++
	r.mu.Unlock()
}

func (r *FlowRecord) AddRx(bytes int64) {
	r.mu.Lock()
	r.event.BytesRx += bytes
	r.event.PacketsRx++
	r.mu.Unlock()
}

func (r *FlowRecord) SetSNI(sni string) {
	if sni == "" {
		return
	}
	r.mu.Lock()
	r.event.TLSSNI = sni
	r.event.L7Proto = "HTTPS"
	r.mu.Unlock()
}

func (r *FlowRecord) Snapshot() FlowEvent {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.event
}

type FlowTracker struct {
	sessionID string
	seq       atomic.Int64
	mu        sync.RWMutex
	active    map[string]*FlowRecord
	sink      EventSink
	ledger    *Ledger
}

func NewFlowTracker(sessionID string, sink EventSink, ledger *Ledger) *FlowTracker {
	return &FlowTracker{
		sessionID: sessionID,
		active:    make(map[string]*FlowRecord),
		sink:      sink,
		ledger:    ledger,
	}
}

func (ft *FlowTracker) OpenFlow(
	uid int,
	ipVersion int,
	l4Proto string,
	l7Proto string,
	srcIP string,
	srcPort int,
	dstIP string,
	dstPort int,
) *FlowRecord {
	n := ft.seq.Add(1)
	id := fmt.Sprintf("%s-f%d", ft.sessionID, n)
	rec := &FlowRecord{
		event: FlowEvent{
			FlowID:      id,
			SessionID:   ft.sessionID,
			UID:         uid,
			IPVersion:   ipVersion,
			L4Proto:     l4Proto,
			L7Proto:     l7Proto,
			SrcIP:       srcIP,
			SrcPort:     srcPort,
			DstIP:       dstIP,
			DstPort:     dstPort,
			StartedAtUs: time.Now().UnixMicro(),
			Status:      "open",
		},
	}

	ft.mu.Lock()
	ft.active[id] = rec
	ft.mu.Unlock()

	ft.ledger.AddFlow()
	ft.emit(rec.Snapshot())
	return rec
}

func (ft *FlowTracker) CloseFlow(rec *FlowRecord, status string, errReason string) {
	if rec == nil {
		return
	}
	rec.mu.Lock()
	rec.event.Status = status
	rec.event.ErrorReason = errReason
	rec.event.EndedAtUs = time.Now().UnixMicro()
	snap := rec.event
	rec.mu.Unlock()

	ft.mu.Lock()
	delete(ft.active, snap.FlowID)
	ft.mu.Unlock()

	if status == "interrupted" {
		ft.ledger.AddReason(ReasonFlowInterrupted, 1, 0)
	}
	ft.emit(snap)
}

func (ft *FlowTracker) FlushOpenAsInterrupted(reason string) {
	ft.mu.Lock()
	open := make([]*FlowRecord, 0, len(ft.active))
	for _, r := range ft.active {
		open = append(open, r)
	}
	ft.active = make(map[string]*FlowRecord)
	ft.mu.Unlock()

	nowUs := time.Now().UnixMicro()
	for _, r := range open {
		r.mu.Lock()
		r.event.Status = "interrupted"
		r.event.ErrorReason = reason
		r.event.EndedAtUs = nowUs
		snap := r.event
		r.mu.Unlock()

		ft.ledger.AddReason(ReasonFlowInterrupted, 1, 0)
		ft.emit(snap)
	}
}

func (ft *FlowTracker) emit(ev FlowEvent) {
	if ft.sink == nil {
		return
	}
	b, err := json.Marshal(ev)
	if err != nil {
		return
	}
	ft.sink.OnFlowUpdate(string(b))
}
