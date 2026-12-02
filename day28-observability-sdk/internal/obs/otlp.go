package obs

import (
	"context"
	"fmt"
	"net/url"
	"time"

	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

// countingExporter counts export calls. The SDK batch processor drops spans
// silently when its queue is full and gives no hook for that, so unlike Day 10
// there is no "spans dropped" metric: only ok/error per export call.
type countingExporter struct {
	sdktrace.SpanExporter
	m func() *Metrics
}

func (c countingExporter) ExportSpans(ctx context.Context, ss []sdktrace.ReadOnlySpan) error {
	err := c.SpanExporter.ExportSpans(ctx, ss)
	if err != nil {
		c.m().OTLPExport.Inc("error")
	} else {
		c.m().OTLPExport.Inc("ok")
	}
	return err
}

// normalizeEndpoint turns OTLP_ENDPOINT (e.g. http://jaeger:4318) into the full
// traces URL. otlptracehttp.WithEndpointURL posts to exactly the path it is
// given, so without this "http://jaeger:4318" goes to "/" and Jaeger answers 404
// (found by the real run: every export failed, no trace reached Jaeger).
func normalizeEndpoint(endpoint string) (string, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return "", err
	}
	if u.Scheme == "" || u.Host == "" {
		return "", fmt.Errorf("OTLP endpoint %q needs a scheme and host, e.g. http://jaeger:4318", endpoint)
	}
	if u.Path == "" || u.Path == "/" {
		u.Path = "/v1/traces"
	}
	return u.String(), nil
}

// newOTLPTracer sends spans to an OTLP/HTTP endpoint (Jaeger accepts it on 4318)
// through the SDK batch processor.
func newOTLPTracer(service, endpoint string) (*Tracer, error) {
	full, err := normalizeEndpoint(endpoint)
	if err != nil {
		return nil, err
	}
	exp, err := otlptracehttp.New(context.Background(), otlptracehttp.WithEndpointURL(full))
	if err != nil {
		return nil, err
	}
	return newTracer(service, sdktrace.WithBatcher(
		countingExporter{SpanExporter: exp, m: M},
		sdktrace.WithBatchTimeout(2*time.Second),
	)), nil
}
