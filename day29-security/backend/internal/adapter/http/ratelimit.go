package http

import (
	"log/slog"
	"math"
	"net"
	nethttp "net/http"
	"strconv"
	"sync"
	"time"

	"github.com/sitthichok-J/self-study-2026/day29-security/backend/internal/obs"
)

// maxBuckets bounds the memory of the limiter: a client that sends one request
// from every address it can spoof must not be able to grow the map forever.
const maxBuckets = 10000

type bucket struct {
	tokens float64
	last   time.Time
}

// limiter is a token bucket per client key. rate = tokens added per second,
// burst = bucket size (how many requests may arrive back to back).
type limiter struct {
	mu      sync.Mutex
	rate    float64
	burst   float64
	now     func() time.Time
	buckets map[string]*bucket
}

func newLimiter(rps float64, burst int, now func() time.Time) *limiter {
	if burst < 1 {
		burst = 1
	}
	return &limiter{rate: rps, burst: float64(burst), now: now, buckets: map[string]*bucket{}}
}

// allow takes one token for key. When the bucket is empty it says how long to
// wait until one token exists again.
func (l *limiter) allow(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	t := l.now()
	b := l.buckets[key]
	if b == nil {
		if len(l.buckets) >= maxBuckets {
			l.evict(t)
		}
		b = &bucket{tokens: l.burst, last: t}
		l.buckets[key] = b
	}
	b.tokens = math.Min(l.burst, b.tokens+t.Sub(b.last).Seconds()*l.rate)
	b.last = t
	if b.tokens >= 1 {
		b.tokens--
		return true, 0
	}
	return false, time.Duration((1 - b.tokens) / l.rate * float64(time.Second))
}

// evict forgets clients whose bucket has refilled completely (they look the
// same as a new client). If every bucket is still in use it drops one anyway,
// so the map never passes maxBuckets.
func (l *limiter) evict(t time.Time) {
	for k, b := range l.buckets {
		if b.tokens+t.Sub(b.last).Seconds()*l.rate >= l.burst {
			delete(l.buckets, k)
		}
	}
	for k := range l.buckets {
		if len(l.buckets) < maxBuckets {
			return
		}
		delete(l.buckets, k)
	}
}

// clientKey is the peer address. X-Forwarded-For is NOT trusted: anyone can
// send it, so using it would let a client pick its own bucket.
func clientKey(r *nethttp.Request) string {
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}
	return r.RemoteAddr
}

// rateLimit answers 429 with Retry-After once a client is out of tokens. The
// probes stay open so a flood can never make the pod look unhealthy.
func rateLimit(l *limiter, log *slog.Logger, next nethttp.Handler) nethttp.Handler {
	return nethttp.HandlerFunc(func(w nethttp.ResponseWriter, r *nethttp.Request) {
		if r.URL.Path == "/healthz" || r.URL.Path == "/readyz" {
			next.ServeHTTP(w, r)
			return
		}
		ok, wait := l.allow(clientKey(r))
		if !ok {
			secs := int(math.Ceil(wait.Seconds()))
			if secs < 1 {
				secs = 1
			}
			w.Header().Set("Retry-After", strconv.Itoa(secs))
			obs.M().RateLimited.Inc()
			log.WarnContext(r.Context(), "request rate limited", "security_event", "rate_limited")
			writeJSON(w, nethttp.StatusTooManyRequests, errBody{Error: "too many requests"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

type options struct {
	rps   float64
	burst int
}

// Option changes how New builds the router.
type Option func(*options)

// WithRateLimit limits every client to rps requests per second with bursts of
// up to burst. rps <= 0 leaves the limiter off (the default, so existing
// callers and tests are unchanged).
func WithRateLimit(rps float64, burst int) Option {
	return func(o *options) { o.rps, o.burst = rps, burst }
}
