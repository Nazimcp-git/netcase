package engine

import (
	"crypto/x509"
	"path/filepath"
	"testing"
)

func TestUserCAGeneratesValidTrustedLeafAndRejectsUntrusted(t *testing.T) {
	dir := t.TempDir()
	certPath := filepath.Join(dir, "netscope-ca.crt")
	keyPath := filepath.Join(dir, "netscope-ca.key")

	if err := GenerateUserCA(certPath, keyPath); err != nil {
		t.Fatalf("GenerateUserCA failed: %v", err)
	}
	mgr, err := LoadUserCAManager(certPath, keyPath)
	if err != nil {
		t.Fatalf("LoadUserCAManager failed: %v", err)
	}

	tlsLeaf, err := mgr.issueLeaf("api.acmeshop.dev")
	if err != nil {
		t.Fatalf("IssueLeaf failed: %v", err)
	}
	leaf, err := x509.ParseCertificate(tlsLeaf.Certificate[0])
	if err != nil {
		t.Fatalf("parse leaf failed: %v", err)
	}

	// Verify against the user CA pool -> MUST succeed
	trustedPool := x509.NewCertPool()
	trustedPool.AddCert(mgr.caCert)
	if _, err := leaf.Verify(x509.VerifyOptions{
		DNSName: "api.acmeshop.dev",
		Roots:   trustedPool,
	}); err != nil {
		t.Fatalf("expected leaf to verify against user CA, got: %v", err)
	}

	// Verify against an empty pool -> MUST fail (no bypass!)
	emptyPool := x509.NewCertPool()
	if _, err := leaf.Verify(x509.VerifyOptions{
		DNSName: "api.acmeshop.dev",
		Roots:   emptyPool,
	}); err == nil {
		t.Fatal("expected leaf to fail verification without trusted user CA")
	}
}
