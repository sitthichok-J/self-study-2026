package obs

import (
	"strings"
	"testing"
)

// The names below are what deploy/prometheus/alerts.yml and the Grafana
// dashboard query. Renaming one without updating those files breaks them
// silently, so the list is pinned here.
func TestMetricFamilyNamesAreTheContractWithDeployFiles(t *testing.T) {
	m := NewMetrics()
	// client_golang shows a label-vector family only once it has a series (Day 10's
	// own registry printed empty families too), so touch the three that start empty
	m.HTTPRequests.Add(0, "GET", "/x", "200")
	m.HTTPDuration.Observe(0.001, "GET", "/x")
	m.AuthFailures.Add(0, "missing")
	body := scrape(t, m.Reg)
	for _, name := range []string{
		"http_requests_total", "http_request_duration_seconds", "http_requests_in_flight", "http_panics_total",
		"claims_submitted_total", "claims_decided_total", "outbox_publish_total", "consumer_messages_total",
		"auth_failures_total", "authz_denied_total", "trace_export_total", "rate_limited_total",
	} {
		if !strings.Contains(body, "# TYPE "+name+" ") {
			t.Errorf("metric family %s missing", name)
		}
	}
	if strings.Contains(body, "trace_spans_dropped_total") {
		t.Error("the SDK gives no drop hook: this metric must not exist (it would always read 0)")
	}
}
