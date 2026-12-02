package http

import (
	"bytes"
	"io"
	"log/slog"
	nethttp "net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/memory"
	"github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/service"
)

// fakeClock lets the tests move time by hand: no sleeps, no flaky refill.
type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time          { return c.t }
func (c *fakeClock) advance(d time.Duration) { c.t = c.t.Add(d) }
func newClock() *fakeClock                   { return &fakeClock{t: time.Unix(1_700_000_000, 0)} }

// ---- the token bucket itself ----

func TestLimiterAllowsABurstThenRefuses(t *testing.T) {
	c := newClock()
	l := newLimiter(1, 3, c.now)
	for i := 0; i < 3; i++ {
		if ok, _ := l.allow("a"); !ok {
			t.Fatalf("request %d of the burst was refused", i+1)
		}
	}
	if ok, _ := l.allow("a"); ok {
		t.Fatal("the 4th request must be refused")
	}
}

func TestLimiterRefillsWithTimeButNeverPastTheBurst(t *testing.T) {
	c := newClock()
	l := newLimiter(2, 3, c.now) // 2 tokens per second, bucket of 3
	for i := 0; i < 3; i++ {
		l.allow("a")
	}
	c.advance(500 * time.Millisecond) // +1 token
	if ok, _ := l.allow("a"); !ok {
		t.Fatal("one token should be back after 0.5s")
	}
	if ok, _ := l.allow("a"); ok {
		t.Fatal("only one token was added")
	}
	c.advance(time.Hour) // far more than a full bucket
	granted := 0
	for i := 0; i < 10; i++ {
		if ok, _ := l.allow("a"); ok {
			granted++
		}
	}
	if granted != 3 {
		t.Fatalf("after a long idle time exactly the burst (3) is allowed, got %d", granted)
	}
}

func TestLimiterTellsHowLongToWait(t *testing.T) {
	c := newClock()
	l := newLimiter(0.5, 1, c.now) // one token every 2 seconds
	l.allow("a")
	ok, wait := l.allow("a")
	if ok || wait != 2*time.Second {
		t.Fatalf("ok=%v wait=%v, want refused and 2s", ok, wait)
	}
	c.advance(time.Second)
	if _, wait = l.allow("a"); wait != time.Second {
		t.Fatalf("after 1s the wait is 1s, got %v", wait)
	}
}

func TestLimiterKeepsClientsApart(t *testing.T) {
	c := newClock()
	l := newLimiter(1, 1, c.now)
	l.allow("a")
	if ok, _ := l.allow("a"); ok {
		t.Fatal("a should be out of tokens")
	}
	if ok, _ := l.allow("b"); !ok {
		t.Fatal("b must not pay for a's requests")
	}
}

func TestLimiterMemoryIsBounded(t *testing.T) {
	c := newClock()
	l := newLimiter(1, 1, c.now)
	for i := 0; i < maxBuckets+500; i++ {
		l.allow("client-" + time.Duration(i).String()) // distinct keys, none ever refills
	}
	if len(l.buckets) > maxBuckets {
		t.Fatalf("%d buckets kept, the cap is %d", len(l.buckets), maxBuckets)
	}
}

func TestLimiterEvictsIdleClientsFirst(t *testing.T) {
	c := newClock()
	l := newLimiter(1, 2, c.now)
	l.allow("busy") // 1 token left
	for i := 0; i < maxBuckets-1; i++ {
		l.allow("idle-" + time.Duration(i).String())
	}
	c.advance(time.Minute) // everyone is full again
	l.allow("busy")
	l.allow("busy") // busy is empty now
	l.allow("newcomer")
	// the idle buckets are the ones that go: only busy and newcomer remain (dropping one bucket at random would leave ~10000)
	if len(l.buckets) != 2 {
		t.Fatalf("%d buckets left after eviction, want 2 (busy + newcomer)", len(l.buckets))
	}
	if ok, _ := l.allow("busy"); ok {
		t.Fatal("evicting idle clients must not hand the busy one a fresh bucket")
	}
}

// ---- the middleware ----

func okHandler() nethttp.Handler {
	return nethttp.HandlerFunc(func(w nethttp.ResponseWriter, _ *nethttp.Request) { w.WriteHeader(200) })
}

func hit(h nethttp.Handler, path, remote string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("GET", path, nil)
	req.RemoteAddr = remote
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestRateLimitAnswers429WithRetryAfterAndJSON(t *testing.T) {
	m := newMetrics(t)
	c := newClock()
	h := rateLimit(newLimiter(0.5, 1, c.now), slog.New(slog.NewTextHandler(io.Discard, nil)), okHandler())
	if r := hit(h, "/claims", "192.0.2.1:5000"); r.Code != 200 {
		t.Fatalf("first request: %d", r.Code)
	}
	r := hit(h, "/claims", "192.0.2.1:5001") // same host, other source port
	if r.Code != 429 {
		t.Fatalf("second request: %d, want 429", r.Code)
	}
	if got := r.Header().Get("Retry-After"); got != "2" {
		t.Fatalf("Retry-After = %q, want 2", got)
	}
	if !strings.Contains(r.Body.String(), `"error":"too many requests"`) {
		t.Fatalf("body %q", r.Body)
	}
	if m.RateLimited.Value() != 1 {
		t.Fatalf("rate_limited_total = %v, want 1", m.RateLimited.Value())
	}
}

func TestRetryAfterIsAtLeastOneSecond(t *testing.T) {
	newMetrics(t)
	c := newClock()
	h := rateLimit(newLimiter(100, 1, c.now), slog.New(slog.NewTextHandler(io.Discard, nil)), okHandler())
	hit(h, "/claims", "192.0.2.1:1")
	if got := hit(h, "/claims", "192.0.2.1:1").Header().Get("Retry-After"); got != "1" {
		t.Fatalf("a 10ms wait is rounded up to 1s, got %q", got)
	}
	// 0.4 tokens/s: the next token is 2.5s away, so clients are told 3, never 2
	h = rateLimit(newLimiter(0.4, 1, c.now), slog.New(slog.NewTextHandler(io.Discard, nil)), okHandler())
	hit(h, "/claims", "192.0.2.2:1")
	if got := hit(h, "/claims", "192.0.2.2:1").Header().Get("Retry-After"); got != "3" {
		t.Fatalf("2.5s must round up to 3, got %q", got)
	}
}

func TestProbesAreNeverRateLimited(t *testing.T) {
	newMetrics(t)
	c := newClock()
	h := rateLimit(newLimiter(0.001, 1, c.now), slog.New(slog.NewTextHandler(io.Discard, nil)), okHandler())
	hit(h, "/claims", "192.0.2.1:1") // spends the only token
	for _, p := range []string{"/healthz", "/readyz"} {
		for i := 0; i < 20; i++ {
			if r := hit(h, p, "192.0.2.1:1"); r.Code != 200 {
				t.Fatalf("%s was limited on request %d", p, i+1)
			}
		}
	}
	if r := hit(h, "/claims", "192.0.2.1:1"); r.Code != 429 {
		t.Fatalf("/claims should still be limited, got %d", r.Code)
	}
}

func TestForwardedForHeaderCannotPickABucket(t *testing.T) {
	newMetrics(t)
	c := newClock()
	h := rateLimit(newLimiter(0.001, 1, c.now), slog.New(slog.NewTextHandler(io.Discard, nil)), okHandler())
	req := func(xff string) int {
		r := httptest.NewRequest("GET", "/claims", nil)
		r.RemoteAddr = "192.0.2.1:1"
		r.Header.Set("X-Forwarded-For", xff)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, r)
		return rec.Code
	}
	if req("203.0.113.1") != 200 {
		t.Fatal("first request refused")
	}
	if req("203.0.113.2") != 429 {
		t.Fatal("a spoofed X-Forwarded-For got a bucket of its own")
	}
}

func TestRateLimitIsLoggedAsASecurityEvent(t *testing.T) {
	newMetrics(t)
	var buf bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&buf, nil))
	c := newClock()
	h := rateLimit(newLimiter(0.001, 1, c.now), log, okHandler())
	hit(h, "/claims", "192.0.2.9:1")
	hit(h, "/claims", "192.0.2.9:1")
	if !strings.Contains(buf.String(), `"security_event":"rate_limited"`) {
		t.Fatalf("log: %s", buf.String())
	}
	if strings.Contains(buf.String(), "192.0.2.9") {
		t.Fatal("the client address must not be written to the log")
	}
}

// ---- through New (what the real server runs) ----

func limitedHandler(rps float64, burst int) nethttp.Handler {
	q := slog.New(slog.NewTextHandler(io.Discard, nil))
	svc := service.NewClaims(memory.NewRepo(), memory.NewCache(), q)
	return New(svc, nil, q, testVerifier, WithRateLimit(rps, burst))
}

func TestNewWithoutTheOptionNeverLimits(t *testing.T) {
	newMetrics(t)
	h, _, _ := setup(nil)
	for i := 0; i < 300; i++ {
		if r := hit(h, "/healthz", "192.0.2.1:1"); r.Code != 200 {
			t.Fatalf("request %d: %d", i+1, r.Code)
		}
	}
	for i := 0; i < 300; i++ {
		if r := do(h, "GET", "/claims", "", nil); r.Code == 429 {
			t.Fatalf("limited with no option set (request %d)", i+1)
		}
	}
}

func TestZeroRateLeavesTheLimiterOff(t *testing.T) {
	newMetrics(t)
	h := limitedHandler(0, 5)
	for i := 0; i < 50; i++ {
		if r := do(h, "GET", "/claims", "", nil); r.Code == 429 {
			t.Fatalf("rps=0 must mean off, limited at request %d", i+1)
		}
	}
}

func TestLimitedRouterRefusesAfterTheBurstEvenWithoutAToken(t *testing.T) {
	m := newMetrics(t)
	h := limitedHandler(0.001, 2) // no refill during the test
	noTok := map[string]string{"Authorization": ""}
	codes := []int{}
	for i := 0; i < 4; i++ {
		codes = append(codes, do(h, "GET", "/claims", "", noTok).Code)
	}
	want := []int{401, 401, 429, 429}
	for i := range want {
		if codes[i] != want[i] {
			t.Fatalf("codes %v, want %v (brute-forcing tokens must be throttled before the auth check)", codes, want)
		}
	}
	if m.RateLimited.Value() != 2 {
		t.Fatalf("rate_limited_total = %v, want 2", m.RateLimited.Value())
	}
}

func TestRateLimitedResponseStillCarriesSecurityHeaders(t *testing.T) {
	newMetrics(t)
	h := limitedHandler(0.001, 1)
	do(h, "GET", "/claims", "", nil)
	r := do(h, "GET", "/claims", "", nil)
	if r.Code != 429 {
		t.Fatalf("code %d", r.Code)
	}
	if r.Header().Get("X-Content-Type-Options") != "nosniff" || r.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("headers %v", r.Header())
	}
	if r.Header().Get("X-Request-Id") == "" {
		t.Fatal("429 must still be traceable by request id")
	}
}

func TestLimitedRouterKeepsProbesOpen(t *testing.T) {
	newMetrics(t)
	h := limitedHandler(0.001, 1)
	do(h, "GET", "/claims", "", nil)
	for i := 0; i < 20; i++ {
		if r := hit(h, "/healthz", "192.0.2.1:1"); r.Code != 200 {
			t.Fatalf("healthz limited at request %d", i+1)
		}
	}
}
