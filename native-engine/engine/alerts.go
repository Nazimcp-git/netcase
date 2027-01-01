package engine

import (
	"encoding/json"
	"fmt"
	"time"
)

type AlertEvent struct {
	ID            string `json:"id"`
	TransactionID string `json:"transactionId,omitempty"`
	Severity      string `json:"severity"` // warning | error
	Kind          string `json:"kind"`     // unencrypted_http | large_upload | slow_request | failed_request
	Title         string `json:"title"`
	Message       string `json:"message"`
	AppName       string `json:"appName"`
	Host          string `json:"host"`
	CreatedAtMs   int64  `json:"createdAtMs"`
}

func (a *AlertEvent) ToJSON() string {
	b, err := json.Marshal(a)
	if err != nil {
		return "{}"
	}
	return string(b)
}

type AlertThresholds struct {
	AlertUnencryptedHTTP bool
	LargeUploadBytes     int64
	SlowRequestMs        float64
}

func DefaultAlertThresholds() AlertThresholds {
	return AlertThresholds{
		AlertUnencryptedHTTP: true,
		LargeUploadBytes:     10 * 1024 * 1024, // 10 MB
		SlowRequestMs:        2000,
	}
}

func evaluateTransactionAlerts(tx HttpTransactionEvent, th AlertThresholds, sink EventSink) {
	if sink == nil {
		return
	}
	nowMs := time.Now().UnixMilli()
	emit := func(sev, kind, title, msg string) {
		ev := AlertEvent{
			ID:            fmt.Sprintf("%s-%s", tx.ID, kind),
			TransactionID: tx.ID,
			Severity:      sev,
			Kind:          kind,
			Title:         title,
			Message:       msg,
			AppName:       fmt.Sprintf("UID %d", tx.UID),
			Host:          tx.Host,
			CreatedAtMs:   nowMs,
		}
		sink.OnAlert(ev.ToJSON())
	}

	if th.AlertUnencryptedHTTP && tx.Scheme == "http" {
		emit("warning", "unencrypted_http",
			"Unencrypted HTTP request",
			fmt.Sprintf("Plaintext %s request sent to %s%s.", tx.Method, tx.Host, tx.Path))
	}
	if th.LargeUploadBytes > 0 && tx.ReqBodySizeRaw >= th.LargeUploadBytes {
		emit("warning", "large_upload",
			fmt.Sprintf("Large upload (%.1f MB)", float64(tx.ReqBodySizeRaw)/(1024*1024)),
			fmt.Sprintf("Uploaded %d bytes to %s%s.", tx.ReqBodySizeRaw, tx.Host, tx.Path))
	}
	if th.SlowRequestMs > 0 && tx.TotalMs >= th.SlowRequestMs {
		emit("warning", "slow_request",
			fmt.Sprintf("Slow request (%.2f s)", tx.TotalMs/1000.0),
			fmt.Sprintf("%s %s exceeded slow threshold.", tx.Method, tx.Host))
	}
	if tx.StatusCode >= 500 || tx.ErrorReason != "" {
		msg := tx.ErrorReason
		if msg == "" {
			msg = fmt.Sprintf("Server returned HTTP %d %s.", tx.StatusCode, tx.ReasonPhrase)
		}
		emit("error", "failed_request",
			fmt.Sprintf("Request failed (%d)", tx.StatusCode),
			msg)
	}
}
