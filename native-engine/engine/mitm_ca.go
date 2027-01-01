package engine

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// UserCAManager holds a user-generated local Root CA (ECDSA P-256) strictly created on-device.
// Never bypasses certificate pinning; clients that do not trust this CA fail handshake honestly.
type UserCAManager struct {
	caCert *x509.Certificate
	caKey  *ecdsa.PrivateKey
	mu     sync.RWMutex
	cache  map[string]*tls.Certificate
}

// GenerateUserCA creates a fresh on-device Root CA cert + private key PEM pair.
// Export ONLY certOutPath to the user for manual Android installation; never export keyOutPath.
func GenerateUserCA(certOutPath, keyOutPath string) error {
	if certOutPath == "" || keyOutPath == "" {
		return errors.New("cert and key paths are required")
	}
	if err := os.MkdirAll(filepath.Dir(certOutPath), 0700); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(keyOutPath), 0700); err != nil {
		return err
	}

	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
	if err != nil {
		return err
	}

	now := time.Now().UTC()
	tmpl := &x509.Certificate{
		SerialNumber: serial,
		Subject: pkix.Name{
			CommonName:   "NetScope Local Debug CA",
			Organization: []string{"NetScope On-Device Analyzer"},
		},
		NotBefore:             now.Add(-1 * time.Hour),
		NotAfter:              now.AddDate(2, 0, 0),
		IsCA:                  true,
		BasicConstraintsValid: true,
		MaxPathLen:            0,
		KeyUsage:              x509.KeyUsageCertSign | x509.KeyUsageCRLSign | x509.KeyUsageDigitalSignature,
	}

	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &priv.PublicKey, priv)
	if err != nil {
		return err
	}

	certFile, err := os.OpenFile(certOutPath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	if err := pem.Encode(certFile, &pem.Block{Type: "CERTIFICATE", Bytes: der}); err != nil {
		_ = certFile.Close()
		return err
	}
	_ = certFile.Close()

	keyDER, err := x509.MarshalECPrivateKey(priv)
	if err != nil {
		return err
	}
	keyFile, err := os.OpenFile(keyOutPath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	if err := pem.Encode(keyFile, &pem.Block{Type: "EC PRIVATE KEY", Bytes: keyDER}); err != nil {
		_ = keyFile.Close()
		return err
	}
	return keyFile.Close()
}

func LoadUserCAManager(certPath, keyPath string) (*UserCAManager, error) {
	certPEM, err := os.ReadFile(certPath)
	if err != nil {
		return nil, err
	}
	keyPEM, err := os.ReadFile(keyPath)
	if err != nil {
		return nil, err
	}
	cb, _ := pem.Decode(certPEM)
	if cb == nil {
		return nil, errors.New("invalid CA certificate PEM")
	}
	caCert, err := x509.ParseCertificate(cb.Bytes)
	if err != nil {
		return nil, err
	}
	kb, _ := pem.Decode(keyPEM)
	if kb == nil {
		return nil, errors.New("invalid CA key PEM")
	}
	caKey, err := x509.ParseECPrivateKey(kb.Bytes)
	if err != nil {
		return nil, err
	}
	return &UserCAManager{
		caCert: caCert,
		caKey:  caKey,
		cache:  make(map[string]*tls.Certificate),
	}, nil
}

func (m *UserCAManager) issueLeaf(hostOrIP string) (*tls.Certificate, error) {
	if hostOrIP == "" {
		return nil, errors.New("empty server name")
	}
	m.mu.RLock()
	if cached, ok := m.cache[hostOrIP]; ok {
		m.mu.RUnlock()
		return cached, nil
	}
	m.mu.RUnlock()

	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	tmpl := &x509.Certificate{
		SerialNumber: serial,
		Subject:      pkix.Name{CommonName: hostOrIP},
		NotBefore:    now.Add(-1 * time.Hour),
		NotAfter:     now.AddDate(0, 6, 0),
		KeyUsage:     x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	if ip := net.ParseIP(hostOrIP); ip != nil {
		tmpl.IPAddresses = []net.IP{ip}
	} else {
		tmpl.DNSNames = []string{hostOrIP}
	}

	der, err := x509.CreateCertificate(rand.Reader, tmpl, m.caCert, &priv.PublicKey, m.caKey)
	if err != nil {
		return nil, err
	}
	leafCert := &tls.Certificate{
		Certificate: [][]byte{der, m.caCert.Raw},
		PrivateKey:  priv,
	}

	m.mu.Lock()
	if len(m.cache) > 512 {
		// Simple bounded cache reset to avoid unbounded RAM growth.
		m.cache = make(map[string]*tls.Certificate)
	}
	m.cache[hostOrIP] = leafCert
	m.mu.Unlock()
	return leafCert, nil
}

func (m *UserCAManager) serverTLSConfig(fallbackHost string, nextProtos []string) *tls.Config {
	return &tls.Config{
		MinVersion: tls.VersionTLS12,
		NextProtos: nextProtos,
		GetCertificate: func(hello *tls.ClientHelloInfo) (*tls.Certificate, error) {
			name := hello.ServerName
			if name == "" {
				name = fallbackHost
			}
			cert, err := m.issueLeaf(name)
			if err != nil {
				return nil, fmt.Errorf("issue leaf for %s: %w", name, err)
			}
			return cert, nil
		},
	}
}
