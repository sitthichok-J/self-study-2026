package obs

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"sync"
	"time"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/trace"
)

// Tracing is now the OpenTelemetry SDK. This file keeps the small surface the
// rest of the code already used (Start, StartKind, Attr, Span.SetAttr ...) so
// service and handler code did not change; only what happens underneath did.

const instrumentationName = "github.com/sitthichok-J/self-study-2026/day28-observability-sdk"

// SpanContext is the part of a span's identity that crosses process borders.
type SpanContext struct {
	TraceID [16]byte
	SpanID  [8]byte
	Sampled bool
}

func (sc SpanContext) Valid() bool {
	return trace.TraceID(sc.TraceID).IsValid() && trace.SpanID(sc.SpanID).IsValid()
}

func (sc SpanContext) Traceparent() string {
	flags := "00"
	if sc.Sampled {
		flags = "01"
	}
	return "00-" + hex.EncodeToString(sc.TraceID[:]) + "-" + hex.EncodeToString(sc.SpanID[:]) + "-" + flags
}

type Attr struct {
	Key string
	Val any // string, int, int64, bool; anything else is printed with %v
}

func (a Attr) kv() attribute.KeyValue {
	switch v := a.Val.(type) {
	case string:
		return attribute.String(a.Key, v)
	case int:
		return attribute.Int(a.Key, v)
	case int64:
		return attribute.Int64(a.Key, v)
	case bool:
		return attribute.Bool(a.Key, v)
	default:
		return attribute.String(a.Key, fmt.Sprint(v))
	}
}

// SpanKind uses the same numbers as OpenTelemetry (internal=1 ... consumer=5).
type SpanKind int

const (
	KindInternal SpanKind = 1
	KindServer   SpanKind = 2
	KindClient   SpanKind = 3
	KindProducer SpanKind = 4
	KindConsumer SpanKind = 5
)

// SpanData is a finished span as the tests (and MemExporter) see it.
type SpanData struct {
	Name    string
	Kind    SpanKind
	Context SpanContext
	Parent  [8]byte
	Start   time.Time
	End     time.Time
	Attrs   []Attr
	ErrMsg  string // non-empty => status ERROR
	Service string
}

func (d SpanData) Duration() time.Duration { return d.End.Sub(d.Start) }

func spanData(s sdktrace.ReadOnlySpan) SpanData {
	sc := s.SpanContext()
	d := SpanData{
		Name: s.Name(), Kind: SpanKind(s.SpanKind()),
		Context: SpanContext{TraceID: sc.TraceID(), SpanID: sc.SpanID(), Sampled: sc.IsSampled()},
		Parent:  s.Parent().SpanID(),
		Start:   s.StartTime(), End: s.EndTime(),
	}
	for _, kv := range s.Attributes() {
		d.Attrs = append(d.Attrs, Attr{Key: string(kv.Key), Val: kv.Value.AsInterface()})
	}
	if st := s.Status(); st.Code == codes.Error {
		d.ErrMsg = st.Description
		if d.ErrMsg == "" {
			d.ErrMsg = "error"
		}
	}
	if r := s.Resource(); r != nil {
		if v, ok := r.Set().Value("service.name"); ok {
			d.Service = v.AsString()
		}
	}
	return d
}

// Tracer owns an SDK TracerProvider.
type Tracer struct {
	tp *sdktrace.TracerProvider
	tr trace.Tracer
}

func newResource(service string) *resource.Resource {
	return resource.NewSchemaless(attribute.String("service.name", service))
}

func newTracer(service string, opts ...sdktrace.TracerProviderOption) *Tracer {
	opts = append(opts, sdktrace.WithResource(newResource(service)))
	tp := sdktrace.NewTracerProvider(opts...)
	return &Tracer{tp: tp, tr: tp.Tracer(instrumentationName)}
}

// NewTracer builds a tracer that hands every finished span to exp at once
// (synchronous: meant for tests). exp may be nil: ids still exist for logs.
func NewTracer(service string, exp sdktrace.SpanExporter) *Tracer {
	if exp == nil {
		return newTracer(service)
	}
	return newTracer(service, sdktrace.WithSyncer(exp))
}

// Shutdown flushes and stops the provider.
func (t *Tracer) Shutdown(ctx context.Context) error { return t.tp.Shutdown(ctx) }

// Span wraps an SDK span.
type Span struct{ s trace.Span }

func (s *Span) End()                    { s.s.End() }
func (s *Span) SetName(n string)        { s.s.SetName(n) }
func (s *Span) SetAttr(k string, v any) { s.s.SetAttributes(Attr{Key: k, Val: v}.kv()) }

// SetError marks the span failed with the error text as description.
func (s *Span) SetError(err error) {
	if err != nil {
		s.s.SetStatus(codes.Error, err.Error())
	}
}

func (s *Span) MarkError(msg string) { s.s.SetStatus(codes.Error, msg) }

func (s *Span) Context() SpanContext { return fromOtel(s.s.SpanContext()) }

func fromOtel(sc trace.SpanContext) SpanContext {
	return SpanContext{TraceID: sc.TraceID(), SpanID: sc.SpanID(), Sampled: sc.IsSampled()}
}

// SpanFromContext returns the current span, or nil when ctx has none.
func SpanFromContext(ctx context.Context) *Span {
	sp := trace.SpanFromContext(ctx)
	if !sp.SpanContext().IsValid() {
		return nil
	}
	return &Span{s: sp}
}

// Start begins a span on this tracer (the process-wide helpers below use the global one).
func (t *Tracer) Start(ctx context.Context, name string, kind SpanKind, attrs ...Attr) (context.Context, *Span) {
	return t.start(ctx, name, kind, attrs)
}

func (t *Tracer) start(ctx context.Context, name string, kind SpanKind, attrs []Attr) (context.Context, *Span) {
	opts := []trace.SpanStartOption{trace.WithSpanKind(trace.SpanKind(kind))}
	if len(attrs) > 0 {
		kvs := make([]attribute.KeyValue, 0, len(attrs))
		for _, a := range attrs {
			kvs = append(kvs, a.kv())
		}
		opts = append(opts, trace.WithAttributes(kvs...))
	}
	ctx, sp := t.tr.Start(ctx, name, opts...)
	return ctx, &Span{s: sp}
}

// ---- propagation: W3C traceparent, done by the SDK propagator ----

var propagator = propagation.TraceContext{}

// ParseTraceparent reads a traceparent header value.
func ParseTraceparent(s string) (SpanContext, bool) {
	ctx := propagator.Extract(context.Background(), propagation.MapCarrier{"traceparent": s})
	sc := trace.SpanContextFromContext(ctx)
	if !sc.IsValid() {
		return SpanContext{}, false
	}
	return fromOtel(sc), true
}

// ContextWithRemote sets the parent that came in over the wire.
func ContextWithRemote(ctx context.Context, sc SpanContext) context.Context {
	var flags trace.TraceFlags
	if sc.Sampled {
		flags = trace.FlagsSampled
	}
	return trace.ContextWithRemoteSpanContext(ctx, trace.NewSpanContext(trace.SpanContextConfig{
		TraceID: sc.TraceID, SpanID: sc.SpanID, TraceFlags: flags, Remote: true,
	}))
}

// TraceparentFromContext is what gets copied into message payloads.
func TraceparentFromContext(ctx context.Context) string {
	c := propagation.MapCarrier{}
	propagator.Inject(ctx, c)
	return c["traceparent"]
}

// TraceIDFromContext returns the hex trace id of the current span ("" if none).
func TraceIDFromContext(ctx context.Context) string {
	if sc := trace.SpanContextFromContext(ctx); sc.IsValid() {
		return sc.TraceID().String()
	}
	return ""
}

// ---- process-wide tracer, so service code does not need it injected ----

var (
	gmu     sync.RWMutex
	gTracer = NewTracer("app", nil)
)

func SetTracer(t *Tracer) *Tracer {
	gmu.Lock()
	defer gmu.Unlock()
	old := gTracer
	gTracer = t
	return old
}

func globalTracer() *Tracer { gmu.RLock(); defer gmu.RUnlock(); return gTracer }

// Start uses the process-wide tracer.
func Start(ctx context.Context, name string, attrs ...Attr) (context.Context, *Span) {
	return globalTracer().start(ctx, name, KindInternal, attrs)
}

func StartKind(ctx context.Context, name string, kind SpanKind, attrs ...Attr) (context.Context, *Span) {
	return globalTracer().start(ctx, name, kind, attrs)
}

// NewRequestID: 16 random bytes as hex.
func NewRequestID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	return hex.EncodeToString(b[:])
}

// MemExporter keeps finished spans in memory (tests). It is an SDK exporter.
type MemExporter struct {
	mu    sync.Mutex
	spans []SpanData
}

func (m *MemExporter) ExportSpans(_ context.Context, ss []sdktrace.ReadOnlySpan) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, s := range ss {
		m.spans = append(m.spans, spanData(s))
	}
	return nil
}

func (m *MemExporter) Shutdown(context.Context) error { return nil }

func (m *MemExporter) Spans() []SpanData {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]SpanData(nil), m.spans...)
}
