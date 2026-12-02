package config

import "testing"

func TestLoad(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	if _, err := Load(); err == nil {
		t.Fatal("DATABASE_URL must be required")
	}
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("KAFKA_BROKERS", "a:1, b:2 ,,")
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(c.Brokers) != 2 || c.Brokers[1] != "b:2" {
		t.Fatalf("brokers %v", c.Brokers)
	}
	if c.HTTPAddr != ":8080" || c.Group != "claims-worker" {
		t.Fatalf("defaults %+v", c)
	}
}

func TestSecurityDefaultsAndVerifier(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JWT_SECRET", "")
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if c.MetricsAddr != ":9090" || c.JWTIssuer != "claim-tracker" || c.JWTAudience != "claims-api" || c.OTLPEndpoint != "" {
		t.Fatalf("defaults %+v", c)
	}
	if _, err := c.Verifier(); err == nil {
		t.Fatal("api must not start without a JWT secret")
	}
	t.Setenv("JWT_SECRET", "too-short")
	c, _ = Load()
	if _, err := c.Verifier(); err == nil {
		t.Fatal("a short secret must be refused")
	}
	t.Setenv("JWT_SECRET", "0123456789abcdef0123456789abcdef")
	t.Setenv("JWT_ISSUER", "other-issuer")
	c, _ = Load()
	if _, err := c.Verifier(); err != nil || c.JWTIssuer != "other-issuer" {
		t.Fatalf("%v %+v", err, c)
	}
}

func TestWorkerLoadsWithoutJWTSecret(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JWT_SECRET", "")
	if _, err := Load(); err != nil {
		t.Fatalf("worker does not need a JWT secret: %v", err)
	}
}

func TestRateLimitDefaultsAndValidation(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if c.RateLimitRPS != 50 || c.RateLimitBurst != 100 {
		t.Fatalf("defaults %v/%v", c.RateLimitRPS, c.RateLimitBurst)
	}
	t.Setenv("RATE_LIMIT_RPS", "2.5")
	t.Setenv("RATE_LIMIT_BURST", "7")
	if c, _ = Load(); c.RateLimitRPS != 2.5 || c.RateLimitBurst != 7 {
		t.Fatalf("parsed %v/%v", c.RateLimitRPS, c.RateLimitBurst)
	}
	t.Setenv("RATE_LIMIT_RPS", "0") // off: burst does not matter
	t.Setenv("RATE_LIMIT_BURST", "0")
	if _, err = Load(); err != nil {
		t.Fatalf("0/0 means off, got %v", err)
	}
	for name, env := range map[string][2]string{
		"rps not a number":   {"fast", "10"},
		"burst not a number": {"10", "1.5"},
		"negative rps":       {"-1", "10"},
		"negative burst":     {"10", "-1"},
		"on without burst":   {"10", "0"},
	} {
		t.Setenv("RATE_LIMIT_RPS", env[0])
		t.Setenv("RATE_LIMIT_BURST", env[1])
		if _, err := Load(); err == nil {
			t.Errorf("%s: Load accepted %v", name, env)
		}
	}
}
