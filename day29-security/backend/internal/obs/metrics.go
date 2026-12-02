package obs

import (
	"io"
	"net/http"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/collectors"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	dto "github.com/prometheus/client_model/go"
	"github.com/prometheus/common/expfmt"
)

// Registry wraps the real client_golang registry. The small wrappers below keep
// the call sites of Day 10 (Inc / Add / Observe with label values in order)
// unchanged, so only this package moved to the library.
type Registry struct{ reg *prometheus.Registry }

func NewRegistry() *Registry { return &Registry{reg: prometheus.NewRegistry()} }

// Prom exposes the underlying registry for code that wants the library API.
func (r *Registry) Prom() *prometheus.Registry { return r.reg }

// Handler serves the Prometheus text exposition format.
func (r *Registry) Handler() http.Handler {
	return promhttp.HandlerFor(r.reg, promhttp.HandlerOpts{})
}

// Write renders every family as text (used by the baseline test).
func (r *Registry) Write(w io.Writer) {
	mfs, err := r.reg.Gather()
	if err != nil {
		return
	}
	for _, mf := range mfs {
		_, _ = expfmt.MetricFamilyToText(w, mf)
	}
}

// NewGaugeFunc registers a gauge read at scrape time.
func (r *Registry) NewGaugeFunc(name, help string, f func() float64) {
	r.reg.MustRegister(prometheus.NewGaugeFunc(prometheus.GaugeOpts{Name: name, Help: help}, f))
}

// RegisterRuntime adds the standard Go runtime and process collectors
// (go_goroutines, go_memstats_*, process_*): the "U" of USE for the process.
func (r *Registry) RegisterRuntime() {
	r.reg.MustRegister(collectors.NewGoCollector(), collectors.NewProcessCollector(collectors.ProcessCollectorOpts{}))
}

// CounterVec: label values are passed in the order the labels were declared.
type CounterVec struct{ v *prometheus.CounterVec }

func (r *Registry) NewCounterVec(name, help string, labels ...string) *CounterVec {
	v := prometheus.NewCounterVec(prometheus.CounterOpts{Name: name, Help: help}, labels)
	r.reg.MustRegister(v)
	return &CounterVec{v: v}
}

func (c *CounterVec) Inc(lv ...string)            { c.v.WithLabelValues(lv...).Inc() }
func (c *CounterVec) Add(n float64, lv ...string) { c.v.WithLabelValues(lv...).Add(n) }

// Value reads one series back (tests). Asking for a series that does not exist
// yet creates it at 0, like any other WithLabelValues call.
func (c *CounterVec) Value(lv ...string) float64 {
	var m dto.Metric
	if err := c.v.WithLabelValues(lv...).Write(&m); err != nil {
		return -1
	}
	return m.GetCounter().GetValue()
}

// HistogramVec records durations in seconds.
type HistogramVec struct{ v *prometheus.HistogramVec }

func (r *Registry) NewHistogramVec(name, help string, buckets []float64, labels ...string) *HistogramVec {
	if buckets == nil {
		buckets = prometheus.DefBuckets
	}
	v := prometheus.NewHistogramVec(prometheus.HistogramOpts{Name: name, Help: help, Buckets: buckets}, labels)
	r.reg.MustRegister(v)
	return &HistogramVec{v: v}
}

func (h *HistogramVec) Observe(x float64, lv ...string) { h.v.WithLabelValues(lv...).Observe(x) }

// Count is the number of observations of one series (tests).
func (h *HistogramVec) Count(lv ...string) uint64 {
	var m dto.Metric
	if err := h.v.WithLabelValues(lv...).(prometheus.Metric).Write(&m); err != nil {
		return 0
	}
	return m.GetHistogram().GetSampleCount()
}

func (r *Registry) newGauge(name, help string) prometheus.Gauge {
	g := prometheus.NewGauge(prometheus.GaugeOpts{Name: name, Help: help})
	r.reg.MustRegister(g)
	return g
}
