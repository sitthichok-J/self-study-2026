package obs

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

func scrape(t *testing.T, r *Registry) string {
	t.Helper()
	rec := httptest.NewRecorder()
	r.Handler().ServeHTTP(rec, httptest.NewRequest("GET", "/metrics", nil))
	if rec.Code != 200 {
		t.Fatalf("scrape: %d", rec.Code)
	}
	return rec.Body.String()
}

func mustPanic(t *testing.T, what string, f func()) {
	t.Helper()
	defer func() {
		if recover() == nil {
			t.Fatalf("%s should panic", what)
		}
	}()
	f()
}

// ---- metrics (client_golang underneath) ----

func TestCounterTextFormatFromRealRegistry(t *testing.T) {
	m := NewMetrics()
	m.ClaimsSubmitted.Inc("created")
	m.ClaimsSubmitted.Add(2, "created")
	body := scrape(t, m.Reg)
	if !strings.Contains(body, `claims_submitted_total{result="created"} 3`) {
		t.Fatalf("counter line missing:\n%s", body)
	}
	if !strings.Contains(body, "# TYPE claims_submitted_total counter") {
		t.Fatal("TYPE line missing")
	}
}

func TestMetricsEndpointContentType(t *testing.T) {
	m := NewMetrics()
	rec := httptest.NewRecorder()
	m.Reg.Handler().ServeHTTP(rec, httptest.NewRequest("GET", "/metrics", nil))
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/plain") {
		t.Fatalf("content type %q", ct)
	}
}

func TestCounterNeverDecreasesAndLabelMisuseFailsLoudly(t *testing.T) {
	m := NewMetrics()
	mustPanic(t, "negative Add", func() { m.ClaimsSubmitted.Add(-1, "created") })
	mustPanic(t, "wrong label count", func() { m.ClaimsSubmitted.Inc("created", "extra") })
	mustPanic(t, "no label", func() { m.ClaimsSubmitted.Inc() })
}

func TestHistogramRecordsCountAndBuckets(t *testing.T) {
	m := NewMetrics()
	m.HTTPDuration.Observe(0.2, "GET", "/x")
	m.HTTPDuration.Observe(3, "GET", "/x")
	if m.HTTPDuration.Count("GET", "/x") != 2 {
		t.Fatal("count")
	}
	body := scrape(t, m.Reg)
	for _, want := range []string{
		`http_request_duration_seconds_count{method="GET",route="/x"} 2`,
		`le="0.25"`, `le="+Inf"`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("missing %q in\n%s", want, body)
		}
	}
}

func TestKnownSeriesStartAtZero(t *testing.T) {
	body := scrape(t, NewMetrics().Reg)
	for _, want := range []string{
		`consumer_messages_total{outcome="dlq"} 0`,
		`claims_submitted_total{result="created"} 0`,
		`outbox_publish_total{result="error"} 0`,
		`authz_denied_total{resource="claim"} 0`,
		`http_panics_total 0`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("series should exist at 0: %s", want)
		}
	}
}

func TestRuntimeMetricsComeFromTheStandardCollectors(t *testing.T) {
	body := scrape(t, NewMetrics().Reg)
	for _, name := range []string{"go_goroutines", "go_memstats_heap_alloc_bytes", "http_requests_in_flight"} {
		if !strings.Contains(body, "\n"+name+" ") {
			t.Fatalf("%s missing", name)
		}
	}
}

func TestGaugeFuncIsReadAtScrapeTime(t *testing.T) {
	r := NewRegistry()
	n := 1.0
	r.NewGaugeFunc("test_gauge", "x", func() float64 { return n })
	n = 7
	if !strings.Contains(scrape(t, r), "test_gauge 7") {
		t.Fatal("gauge must reflect the value at scrape time")
	}
}

// ---- tracing (OpenTelemetry SDK underneath) ----

func TestTraceparentParse(t *testing.T) {
	sc, ok := ParseTraceparent("00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01")
	if !ok || !sc.Sampled || !sc.Valid() {
		t.Fatalf("valid header rejected: %+v %v", sc, ok)
	}
	if sc.Traceparent() != "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01" {
		t.Fatalf("round trip: %s", sc.Traceparent())
	}
	if sc, ok = ParseTraceparent("00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-00"); !ok || sc.Sampled {
		t.Fatal("flag 00 means not sampled")
	}
	for _, bad := range []string{
		"", "garbage", "00-ZZZ-garbage",
		"00-00000000000000000000000000000000-b7ad6b7169203331-01", // all-zero trace id
		"00-0af7651916cd43dd8448eb211c80319c-0000000000000000-01", // all-zero span id
		"00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331",    // missing flags
	} {
		if _, ok := ParseTraceparent(bad); ok {
			t.Fatalf("%q must be rejected", bad)
		}
	}
}

func withMem(t *testing.T) *MemExporter {
	t.Helper()
	mem := &MemExporter{}
	old := SetTracer(NewTracer("test", mem))
	t.Cleanup(func() { SetTracer(old) })
	return mem
}

func TestSpanParentingAndKind(t *testing.T) {
	mem := withMem(t)
	ctx, root := StartKind(context.Background(), "root", KindServer)
	_, child := Start(ctx, "child", Attr{"k", "v"})
	child.End()
	root.End()
	sp := mem.Spans()
	if len(sp) != 2 || sp[0].Name != "child" || sp[1].Name != "root" {
		t.Fatalf("spans: %+v", sp)
	}
	if sp[0].Context.TraceID != sp[1].Context.TraceID {
		t.Fatal("child must share the trace id")
	}
	if sp[0].Parent != sp[1].Context.SpanID {
		t.Fatal("child parent must be the root span")
	}
	if sp[1].Kind != KindServer || sp[0].Kind != KindInternal {
		t.Fatalf("kinds: %v %v", sp[1].Kind, sp[0].Kind)
	}
	if sp[1].Service != "test" {
		t.Fatalf("service.name = %q", sp[1].Service)
	}
}

func TestSpanAttributesAndError(t *testing.T) {
	mem := withMem(t)
	_, sp := Start(context.Background(), "x")
	sp.SetAttr("s", "a")
	sp.SetAttr("n", 3)
	sp.SetAttr("b", true)
	sp.SetError(errors.New("boom"))
	sp.End()
	d := mem.Spans()[0]
	got := map[string]any{}
	for _, a := range d.Attrs {
		got[a.Key] = a.Val
	}
	if got["s"] != "a" || got["n"] != int64(3) || got["b"] != true {
		t.Fatalf("attrs: %v", got)
	}
	if d.ErrMsg != "boom" {
		t.Fatalf("ErrMsg %q", d.ErrMsg)
	}
}

func TestRemoteParentContinuesTheTrace(t *testing.T) {
	mem := withMem(t)
	sc, _ := ParseTraceparent("00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01")
	ctx, sp := Start(ContextWithRemote(context.Background(), sc), "worker")
	sp.End()
	d := mem.Spans()[0]
	if d.Context.TraceID != sc.TraceID || d.Parent != sc.SpanID {
		t.Fatal("span must join the remote trace under the remote span")
	}
	if tp := TraceparentFromContext(ctx); !strings.HasPrefix(tp, "00-0af7651916cd43dd8448eb211c80319c-") || len(tp) != 55 {
		t.Fatalf("traceparent for the next hop: %q", tp)
	}
	if TraceIDFromContext(ctx) != "0af7651916cd43dd8448eb211c80319c" {
		t.Fatal("trace id from ctx")
	}
}

func TestUnsampledRemoteParentIsNotExported(t *testing.T) {
	mem := withMem(t)
	sc, _ := ParseTraceparent("00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-00")
	_, sp := Start(ContextWithRemote(context.Background(), sc), "x")
	sp.End()
	if n := len(mem.Spans()); n != 0 {
		t.Fatalf("the caller said do not sample, got %d spans", n)
	}
}

func TestNoContextMeansNoIDs(t *testing.T) {
	if TraceIDFromContext(context.Background()) != "" || TraceparentFromContext(context.Background()) != "" {
		t.Fatal("no span in ctx: no ids")
	}
	if SpanFromContext(context.Background()) != nil {
		t.Fatal("no span in ctx")
	}
}

type failExporter struct{}

func (failExporter) ExportSpans(context.Context, []sdktrace.ReadOnlySpan) error {
	return errors.New("collector down")
}
func (failExporter) Shutdown(context.Context) error { return nil }

func TestExportCallsAreCountedByResult(t *testing.T) {
	m := NewMetrics()
	get := func() *Metrics { return m }
	bad := countingExporter{SpanExporter: failExporter{}, m: get}
	if err := bad.ExportSpans(context.Background(), nil); err == nil {
		t.Fatal("error must still reach the SDK so it can retry")
	}
	_ = bad.ExportSpans(context.Background(), nil) // 2 failures vs 1 success: a swapped ok/error would not go unnoticed
	good := countingExporter{SpanExporter: &MemExporter{}, m: get}
	if err := good.ExportSpans(context.Background(), nil); err != nil {
		t.Fatal(err)
	}
	if m.OTLPExport.Value("error") != 2 || m.OTLPExport.Value("ok") != 1 {
		t.Fatalf("ok=%v error=%v", m.OTLPExport.Value("ok"), m.OTLPExport.Value("error"))
	}
}

func TestRequestIDShape(t *testing.T) {
	a, b := NewRequestID(), NewRequestID()
	if len(a) != 32 || a == b || !reqIDRe.MatchString(a) {
		t.Fatalf("%q %q", a, b)
	}
}

// ---- logging and HTTP middleware (unchanged behaviour from Day 10) ----

func newBuf() (*bytes.Buffer, *slog.Logger) {
	var b bytes.Buffer
	return &b, NewLogger(&b, slog.LevelDebug)
}

func lastLine(t *testing.T, b *bytes.Buffer) map[string]any {
	t.Helper()
	lines := strings.Split(strings.TrimSpace(b.String()), "\n")
	var m map[string]any
	if err := json.Unmarshal([]byte(lines[len(lines)-1]), &m); err != nil {
		t.Fatalf("not json: %q", lines[len(lines)-1])
	}
	return m
}

func TestLoggerAddsTraceAndRequestID(t *testing.T) {
	b, log := newBuf()
	tr := NewTracer("svc", nil)
	ctx, sp := tr.Start(context.Background(), "x", KindInternal)
	ctx = WithRequestID(ctx, "req-1")
	log.InfoContext(ctx, "hello")
	m := lastLine(t, b)
	if m["trace_id"] != TraceIDFromContext(ctx) || len(m["trace_id"].(string)) != 32 {
		t.Fatalf("trace_id: %v", m["trace_id"])
	}
	if m["request_id"] != "req-1" || len(m["span_id"].(string)) != 16 {
		t.Fatalf("%v", m)
	}
	_ = sp
	log.Info("no ctx")
	if _, ok := lastLine(t, b)["trace_id"]; ok {
		t.Fatal("no span in ctx => no trace_id")
	}
}

func TestLoggerRedactsSensitiveKeys(t *testing.T) {
	b, log := newBuf()
	log = log.With("access_token", "AAA")
	log.Info("x", "Authorization", "Bearer abc", "patient_ref", "FAKE-AB12", "db_password", "p", "amount", 5,
		slog.Group("g", slog.String("jwt", "zzz")))
	m := lastLine(t, b)
	s := b.String()
	for _, leak := range []string{"AAA", "Bearer abc", "FAKE-AB12", "zzz", `"p"`} {
		if strings.Contains(s, leak) {
			t.Errorf("leaked %q in %s", leak, s)
		}
	}
	if m["amount"] != float64(5) || m["Authorization"] != "[redacted]" {
		t.Fatalf("%v", m)
	}
}

func testMux() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /things/{id}", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(201)
		_, _ = w.Write([]byte("hi"))
	})
	mux.HandleFunc("GET /boom", func(http.ResponseWriter, *http.Request) { panic("secret-in-panic") })
	mux.HandleFunc("GET /fail", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
	return mux
}

func TestHTTPMiddlewareRecordsRouteNotRawPath(t *testing.T) {
	m := NewMetrics()
	mem := &MemExporter{}
	old := SetTracer(NewTracer("api", mem))
	defer SetTracer(old)
	b, log := newBuf()
	h := HTTP(testMux(), m, log)

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/things/123", nil))
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/things/456", nil))
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/nope/1", nil))
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/nope/2", nil))

	if m.HTTPRequests.Value("GET", "/things/{id}", "201") != 2 {
		t.Fatal("route label must be the pattern, not the raw path")
	}
	if m.HTTPRequests.Value("GET", "/nope/1", "404") != 0 || m.HTTPRequests.Value("GET", "unmatched", "404") != 2 {
		t.Fatal("unmatched paths must share one label")
	}
	if m.HTTPDuration.Count("GET", "/things/{id}") != 2 {
		t.Fatal("duration not observed")
	}
	if m.InFlightNow() != 0 {
		t.Fatal("in-flight gauge must return to 0")
	}
	if rec.Header().Get("X-Request-Id") == "" {
		t.Fatal("request id header missing")
	}
	sp := mem.Spans()
	if len(sp) != 4 || sp[0].Name != "GET /things/{id}" || sp[0].Kind != KindServer {
		t.Fatalf("spans: %+v", sp)
	}
	line := lastLine(t, b)
	if line["route"] != "unmatched" || line["status"] != float64(404) || line["trace_id"] == nil || line["request_id"] == nil {
		t.Fatalf("access log: %v", line)
	}
	if strings.Contains(b.String(), "/nope/2") || strings.Contains(b.String(), "/things/123") {
		t.Fatal("raw paths must not be logged")
	}
}

func TestHTTPMiddlewareRequestIDHandling(t *testing.T) {
	m := NewMetrics()
	_, log := newBuf()
	h := HTTP(testMux(), m, log)
	req := httptest.NewRequest("GET", "/things/1", nil)
	req.Header.Set("X-Request-Id", "abc-123")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Header().Get("X-Request-Id") != "abc-123" {
		t.Fatal("valid id should be kept")
	}
	req = httptest.NewRequest("GET", "/things/1", nil)
	req.Header.Set("X-Request-Id", "bad id\r\nInjected: 1")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	got := rec.Header().Get("X-Request-Id")
	if got == "" || strings.ContainsAny(got, " \r\n") || len(got) != 32 {
		t.Fatalf("unsafe id must be replaced, got %q", got)
	}
}

func TestHTTPMiddlewareContinuesIncomingTrace(t *testing.T) {
	m := NewMetrics()
	mem := &MemExporter{}
	old := SetTracer(NewTracer("api", mem))
	defer SetTracer(old)
	_, log := newBuf()
	h := HTTP(testMux(), m, log)
	req := httptest.NewRequest("GET", "/things/1", nil)
	req.Header.Set("traceparent", "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01")
	h.ServeHTTP(httptest.NewRecorder(), req)
	sp := mem.Spans()[0]
	if sp.Context.Traceparent()[3:35] != "0af7651916cd43dd8448eb211c80319c" {
		t.Fatal("trace id not continued")
	}
	req = httptest.NewRequest("GET", "/things/1", nil)
	req.Header.Set("traceparent", "garbage")
	h.ServeHTTP(httptest.NewRecorder(), req)
	if mem.Spans()[1].Context.Traceparent()[3:35] == "0af7651916cd43dd8448eb211c80319c" {
		t.Fatal("garbage header must start a new trace")
	}
}

func TestHTTPMiddlewarePanicBecomes500WithoutLeak(t *testing.T) {
	m := NewMetrics()
	mem := &MemExporter{}
	old := SetTracer(NewTracer("api", mem))
	defer SetTracer(old)
	b, log := newBuf()
	rec := httptest.NewRecorder()
	HTTP(testMux(), m, log).ServeHTTP(rec, httptest.NewRequest("GET", "/boom", nil))
	if rec.Code != 500 || strings.Contains(rec.Body.String(), "secret-in-panic") {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if strings.Contains(b.String(), "secret-in-panic") {
		t.Fatal("panic value must not be logged")
	}
	if m.Panics.Value() != 1 || m.HTTPRequests.Value("GET", "/boom", "500") != 1 {
		t.Fatal("panic not counted")
	}
	if mem.Spans()[0].ErrMsg == "" {
		t.Fatal("span should be marked as error")
	}
}

func TestHTTPMiddlewareServerErrorMarksSpan(t *testing.T) {
	m := NewMetrics()
	mem := &MemExporter{}
	old := SetTracer(NewTracer("api", mem))
	defer SetTracer(old)
	_, log := newBuf()
	HTTP(testMux(), m, log).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/fail", nil))
	if mem.Spans()[0].ErrMsg != "http 503" {
		t.Fatalf("%q", mem.Spans()[0].ErrMsg)
	}
}
