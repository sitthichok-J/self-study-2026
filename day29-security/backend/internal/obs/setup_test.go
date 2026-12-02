package obs

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestMetricsMuxServesMetricsAndHealth(t *testing.T) {
	m := NewMetrics()
	m.ClaimsSubmitted.Inc("created")
	h := MetricsMux(m.Reg)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/metrics", nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `claims_submitted_total{result="created"} 1`) {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/healthz", nil))
	if rec.Code != 200 {
		t.Fatal(rec.Code)
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/claims", nil))
	if rec.Code != 404 {
		t.Fatalf("the metrics listener must serve nothing else, got %d", rec.Code)
	}
}

func TestSetupTracingWithoutEndpointStillGivesIDs(t *testing.T) {
	old := SetTracer(NewTracer("x", nil))
	defer SetTracer(old)
	stop := SetupTracing("svc", "")
	ctx, sp := Start(context.Background(), "a")
	if TraceIDFromContext(ctx) == "" || len(TraceparentFromContext(ctx)) != 55 {
		t.Fatal("ids are needed for log correlation even when nothing is exported")
	}
	sp.End()
	if err := stop(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestSetupTracingWithEndpointDoesNotHangOnShutdown(t *testing.T) {
	old := SetTracer(NewTracer("x", nil))
	defer SetTracer(old)
	stop := SetupTracing("svc", "http://127.0.0.1:1") // nothing listens: export fails, the service must not care
	_, sp := Start(context.Background(), "a")
	sp.End()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	done := make(chan struct{})
	go func() { _ = stop(ctx); close(done) }() // an error here is fine; blocking forever is not
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("shutdown hangs when the collector is down")
	}
}

func TestSetupTracingRejectsBadEndpointWithoutStoppingTheService(t *testing.T) {
	old := SetTracer(NewTracer("x", nil))
	defer SetTracer(old)
	stop := SetupTracing("svc", "://not a url")
	ctx, sp := Start(context.Background(), "a")
	sp.End()
	if TraceIDFromContext(ctx) == "" {
		t.Fatal("ids must still exist when the exporter could not be built")
	}
	if err := stop(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestNormalizeEndpoint(t *testing.T) {
	for in, want := range map[string]string{
		"http://jaeger:4318":          "http://jaeger:4318/v1/traces",
		"http://jaeger:4318/":         "http://jaeger:4318/v1/traces",
		"https://otel.example/custom": "https://otel.example/custom",
		"http://h:4318/v1/traces":     "http://h:4318/v1/traces",
	} {
		got, err := normalizeEndpoint(in)
		if err != nil || got != want {
			t.Errorf("%q -> %q, %v (want %q)", in, got, err, want)
		}
	}
	for _, bad := range []string{"jaeger:4318", "://not a url", "/just/a/path"} {
		if _, err := normalizeEndpoint(bad); err == nil {
			t.Errorf("%q must be rejected", bad)
		}
	}
}

// The test that the first real run needed: a span must arrive at the collector
// as POST /v1/traces when OTLP_ENDPOINT is only host:port.
func TestSetupTracingPostsSpansToV1Traces(t *testing.T) {
	got := make(chan string, 8)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got <- r.Method + " " + r.URL.Path + " " + r.Header.Get("Content-Type")
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	m := NewMetrics()
	oldM := SetMetrics(m)
	defer SetMetrics(oldM)
	oldT := SetTracer(NewTracer("x", nil))
	defer SetTracer(oldT)

	stop := SetupTracing("svc", srv.URL) // srv.URL has no path, like http://jaeger:4318
	_, sp := Start(context.Background(), "a")
	sp.End()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := stop(ctx); err != nil { // flushes the batch
		t.Fatal(err)
	}
	select {
	case line := <-got:
		if line != "POST /v1/traces application/x-protobuf" {
			t.Fatalf("collector saw %q", line)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("no export reached the collector")
	}
	if m.OTLPExport.Value("ok") != 1 || m.OTLPExport.Value("error") != 0 {
		t.Fatalf("ok=%v error=%v", m.OTLPExport.Value("ok"), m.OTLPExport.Value("error"))
	}
}
