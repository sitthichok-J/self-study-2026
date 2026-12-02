"""Static checks for the deploy files (Day 10, SDK from Day 28, rate limit wiring Day 29) (no Docker needed).

Run:  python -m unittest discover -s tests -v
They are the 'does the config still say what we think it says' net: ports,
hardening flags, and that every metric / label used by alerts and the
dashboard really exists in the Go code.
"""
import json
import pathlib
import re
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent


def read(p):
    return (ROOT / p).read_text(encoding="utf-8")


def load_yaml(p):
    return yaml.safe_load(read(p))


def declared_metrics():
    """name -> (type, [labels]) parsed from the Go sources."""
    out = {}
    src = read("internal/obs/app.go") + read("internal/obs/metrics.go") + read("cmd/api/main.go")
    for m in re.finditer(r'New(Counter|Histogram)Vec\(\s*"([a-z_:0-9]+)"\s*,\s*"[^"]*"\s*,?\s*(?:nil\s*,?\s*)?([^)]*)\)', src):
        kind, name, rest = m.groups()
        out[name] = (kind.lower(), re.findall(r'"([a-z_]+)"', rest))
    for m in re.finditer(r'(?:NewGaugeFunc|newGauge)\(\s*"([a-z_:0-9]+)"', src):
        out[m.group(1)] = ("gauge", [])
    return out


# Provided by client_golang's standard collectors, so not declared in our Go
# source. Only the ones the alerts/dashboard query are listed (the Go test in
# internal/baseline checks that the collectors really expose them).
LIBRARY_METRICS = {
    "go_goroutines": ("gauge", ["job"]),
    "go_memstats_heap_alloc_bytes": ("gauge", ["job"]),
}

METRICS = {**declared_metrics(), **LIBRARY_METRICS}


def metric_uses(expr):
    """(metric, [labels used in its selector or by-clauses]) found in a PromQL string."""
    found = []
    for m in re.finditer(r'\b([a-z_][a-z0-9_]*)\s*(\{([^}]*)\})?', expr):
        name = m.group(1)
        base = re.sub(r'_(bucket|sum|count)$', '', name)
        if name in METRICS:
            real = name
        elif base in METRICS and METRICS[base][0] == "histogram":
            real = base
        else:
            continue
        labels = re.findall(r'([a-z_]+)\s*(?:=~|!=|=|!~)', m.group(3) or "")
        found.append((real, labels))
    return found


class TestComposeHardening(unittest.TestCase):
    def setUp(self):
        self.c = load_yaml("docker-compose.yml")
        self.svc = self.c["services"]

    def test_every_published_port_is_loopback_only(self):
        for name, s in self.svc.items():
            for p in s.get("ports", []):
                self.assertTrue(str(p).startswith("127.0.0.1:"), f"{name} publishes {p} on all interfaces")

    def test_metrics_port_is_not_published(self):
        for name in ("api", "worker"):
            for p in self.svc[name].get("ports", []):
                self.assertNotIn("9090", str(p).split(":")[-1], f"{name} publishes its metrics port")

    def test_otlp_port_is_not_published(self):
        for p in self.svc["jaeger"].get("ports", []):
            self.assertNotIn("4318", str(p))
            self.assertNotIn("4317", str(p))

    def test_app_containers_are_locked_down(self):
        for name in ("api", "worker"):
            s = self.svc[name]
            self.assertTrue(s.get("read_only"), name)
            self.assertIn("ALL", s.get("cap_drop", []), name)
            self.assertIn("no-new-privileges:true", s.get("security_opt", []), name)

    def test_nothing_is_privileged_or_host_networked(self):
        for name, s in self.svc.items():
            self.assertFalse(s.get("privileged"), name)
            self.assertNotEqual(s.get("network_mode"), "host", name)
            self.assertNotIn("/var/run/docker.sock", " ".join(map(str, s.get("volumes", []))), name)

    def test_secrets_are_required_from_the_environment(self):
        self.assertRegex(self.svc["api"]["environment"]["JWT_SECRET"], r"^\$\{JWT_SECRET:\?")
        self.assertRegex(self.svc["grafana"]["environment"]["GF_SECURITY_ADMIN_PASSWORD"], r"^\$\{GRAFANA_ADMIN_PASSWORD:\?")

    def test_worker_gets_no_jwt_secret(self):
        self.assertNotIn("JWT_SECRET", self.svc["worker"]["environment"])

    def test_grafana_has_no_anonymous_access(self):
        env = self.svc["grafana"]["environment"]
        self.assertEqual(str(env["GF_AUTH_ANONYMOUS_ENABLED"]).lower(), "false")
        self.assertEqual(str(env["GF_USERS_ALLOW_SIGN_UP"]).lower(), "false")

    def test_jaeger_accepts_otlp_and_apps_point_at_it(self):
        self.assertEqual(str(self.svc["jaeger"]["environment"]["COLLECTOR_OTLP_ENABLED"]).lower(), "true")
        for name in ("api", "worker"):
            self.assertEqual(self.svc[name]["environment"]["OTLP_ENDPOINT"], "http://jaeger:4318")

    def test_images_are_pinned(self):
        for name, s in self.svc.items():
            img = s.get("image")
            if img:
                self.assertIn(":", img, f"{name} has no tag")
                self.assertFalse(img.endswith(":latest"), f"{name} uses :latest")

    def test_dockerfile_runs_nonroot(self):
        d = read("Dockerfile")
        self.assertIn("distroless/static-debian12:nonroot", d)
        self.assertRegex(d, r"USER 65532:65532")
        self.assertIn("CGO_ENABLED=0", d)


class TestPrometheus(unittest.TestCase):
    def test_scrape_targets_are_the_internal_metrics_ports(self):
        p = load_yaml("deploy/prometheus/prometheus.yml")
        t = {j["job_name"]: j["static_configs"][0]["targets"] for j in p["scrape_configs"]}
        self.assertEqual(t, {"claims-api": ["api:9090"], "claims-worker": ["worker:9090"]})

    def test_rules_file_is_mounted_where_prometheus_expects_it(self):
        p = load_yaml("deploy/prometheus/prometheus.yml")
        self.assertEqual(p["rule_files"], ["/etc/prometheus/alerts.yml"])
        vols = " ".join(load_yaml("docker-compose.yml")["services"]["prometheus"]["volumes"])
        self.assertIn(":/etc/prometheus/alerts.yml:ro", vols)

    def test_alert_rules_are_well_formed(self):
        rules = load_yaml("deploy/prometheus/alerts.yml")["groups"][0]["rules"]
        names = [r["alert"] for r in rules]
        self.assertEqual(len(names), len(set(names)))
        for r in rules:
            self.assertIn("severity", r["labels"], r["alert"])
            self.assertIn("summary", r["annotations"], r["alert"])
            e = r["expr"]
            for a, b in ("()", "[]", "{}"):
                self.assertEqual(e.count(a), e.count(b), f"{r['alert']} unbalanced {a}{b}")

    def test_the_required_alerts_exist(self):
        names = {r["alert"] for r in load_yaml("deploy/prometheus/alerts.yml")["groups"][0]["rules"]}
        self.assertTrue({"HighErrorRate", "ApiDown", "DeadLetterGrowing", "AuthFailureSpike", "DbPoolSaturated"} <= names)

    def test_alert_metrics_and_labels_exist_in_go(self):
        for r in load_yaml("deploy/prometheus/alerts.yml")["groups"][0]["rules"]:
            uses = metric_uses(r["expr"])
            if r["alert"] == "ApiDown":
                continue  # uses the built-in 'up'
            self.assertTrue(uses, f"{r['alert']} references no known metric")
            for name, labels in uses:
                for lb in labels:
                    if lb in ("job", "le"):
                        continue
                    self.assertIn(lb, METRICS[name][1], f"{r['alert']}: {name} has no label {lb}")


class TestDashboard(unittest.TestCase):
    def setUp(self):
        self.d = json.loads(read("deploy/grafana/dashboards/claims-overview.json"))
        self.panels = [p for p in self.d["panels"] if p["type"] != "row"]

    def test_dashboard_is_valid_and_stable(self):
        self.assertEqual(self.d["uid"], "claims-overview")
        ids = [p["id"] for p in self.d["panels"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertFalse(self.d["editable"])

    def test_panels_do_not_overlap_and_fit_the_grid(self):
        boxes = [(p["gridPos"]["x"], p["gridPos"]["y"], p["gridPos"]["w"], p["gridPos"]["h"]) for p in self.d["panels"]]
        for x, y, w, h in boxes:
            self.assertLessEqual(x + w, 24)
        for i, a in enumerate(boxes):
            for b in boxes[i + 1:]:
                overlap = a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]
                self.assertFalse(overlap, f"{a} overlaps {b}")

    def test_red_and_use_sections_exist(self):
        titles = " ".join(p["title"] for p in self.d["panels"] if p["type"] == "row")
        self.assertIn("RED", titles)
        self.assertIn("USE", titles)
        self.assertIn("Security", titles)

    def test_every_panel_queries_a_known_metric_with_known_labels(self):
        for p in self.panels:
            self.assertTrue(p["targets"], p["title"])
            for t in p["targets"]:
                self.assertEqual(t["datasource"]["uid"], "prometheus")
                uses = metric_uses(t["expr"])
                self.assertTrue(uses, f"{p['title']}: no known metric in {t['expr']}")
                for name, labels in uses:
                    for lb in labels:
                        if lb in ("job", "le"):
                            continue
                        self.assertIn(lb, METRICS[name][1], f"{p['title']}: {name} has no label {lb}")
                for by in re.findall(r"by \(([^)]*)\)", t["expr"]):
                    for lb in [x.strip() for x in by.split(",")]:
                        if lb in ("le", "job"):
                            continue
                        self.assertTrue(any(lb in METRICS[n][1] for n, _ in uses), f"{p['title']}: by-label {lb} unknown")

    def test_datasource_uids_match_provisioning(self):
        ds = {d["uid"] for d in load_yaml("deploy/grafana/provisioning/datasources/datasources.yml")["datasources"]}
        self.assertEqual(ds, {"prometheus", "jaeger"})

    def test_dashboard_provider_path_matches_the_mount(self):
        path = load_yaml("deploy/grafana/provisioning/dashboards/dashboards.yml")["providers"][0]["options"]["path"]
        vols = " ".join(load_yaml("docker-compose.yml")["services"]["grafana"]["volumes"])
        self.assertIn(f":{path}:ro", vols)


class TestMetricContract(unittest.TestCase):
    def test_parser_finds_the_expected_families(self):
        for n in ("http_requests_total", "http_request_duration_seconds", "consumer_messages_total",
                  "auth_failures_total", "authz_denied_total", "db_pool_acquired_conns", "go_goroutines"):
            self.assertIn(n, METRICS)

    def test_counters_end_in_total_and_histograms_in_seconds(self):
        for n, (kind, _) in METRICS.items():
            if kind == "counter":
                self.assertTrue(n.endswith("_total"), n)
            if kind == "histogram":
                self.assertTrue(n.endswith("_seconds"), n)

    def test_no_high_cardinality_label_names(self):
        for n, (_, labels) in METRICS.items():
            for lb in labels:
                self.assertNotIn(lb, {"id", "claim_id", "user", "sub", "owner", "path", "url", "trace_id", "request_id"}, n)


class TestMigrations(unittest.TestCase):
    def test_every_up_has_a_down(self):
        ups = {p.name.replace(".up.sql", "") for p in (ROOT / "migrations").glob("*.up.sql")}
        downs = {p.name.replace(".down.sql", "") for p in (ROOT / "migrations").glob("*.down.sql")}
        self.assertEqual(ups, downs)

    def test_owner_migration_scopes_idempotency_per_owner(self):
        up = read("migrations/000002_owner.up.sql")
        self.assertIn("owner_id", up)
        self.assertIn("UNIQUE (owner_id, idempotency_key)", up)
        self.assertIn("DROP CONSTRAINT claims_idempotency_key_uq", up)
        down = read("migrations/000002_owner.down.sql")
        self.assertIn("UNIQUE (idempotency_key)", down)

    def test_repo_sql_matches_the_scoped_constraint(self):
        sql = read("internal/adapter/postgres/repo.go")
        self.assertIn("ON CONFLICT (owner_id, idempotency_key)", sql)
        self.assertIn("WHERE owner_id = $1 AND idempotency_key = $2", sql)
        self.assertIn("owner_id = $4::text", sql)


class TestNoSecretsInRepo(unittest.TestCase):
    """A small stand-in for gitleaks (the real tool is in scripts/security-scan.ps1)."""

    SKIP_DIRS = {".git", "node_modules"}

    def files(self):
        for p in ROOT.rglob("*"):
            if p.is_file() and not (set(p.parts) & self.SKIP_DIRS) and p.suffix not in {".png", ".mp4", ".gif"}:
                yield p

    def test_no_private_keys_cloud_keys_or_real_looking_tokens(self):
        bad = []
        pats = [r"-----BEGIN [A-Z ]*PRIVATE KEY-----", r"AKIA[0-9A-Z]{16}", r"eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}",
                r"ghp_[A-Za-z0-9]{30,}", r"xox[baprs]-[A-Za-z0-9-]{10,}"]
        for p in self.files():
            if p.name == "test_infra.py":
                continue
            try:
                t = p.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            for pat in pats:
                if re.search(pat, t):
                    bad.append(f"{p.relative_to(ROOT)}: {pat}")
        self.assertEqual(bad, [])

    def test_no_hardcoded_secret_assignments_outside_tests(self):
        bad = []
        for p in self.files():
            if p.suffix not in {".go", ".yml", ".yaml", ".ps1", ".bat", ".sh"} or p.name.endswith("_test.go"):
                continue
            for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
                if re.search(r'(?i)(jwt_?secret|admin_?password|api_?key)\s*[:=]\s*["\']?[A-Za-z0-9/+_-]{12,}', line) and "${" not in line and "$env:" not in line and "os.Getenv" not in line and "Env" not in line:
                    bad.append(f"{p.relative_to(ROOT)}:{n}")
        self.assertEqual(bad, [])

    def test_env_file_is_git_ignored(self):
        self.assertIn(".env", read(".gitignore").split())


class TestRateLimitWiring(unittest.TestCase):
    """Day 29: the limiter only helps if compose, config and main.go actually turn it on."""

    def test_compose_passes_rate_limit_settings_to_api(self):
        env = load_yaml("docker-compose.yml")["services"]["api"]["environment"]
        self.assertIn("RATE_LIMIT_RPS", env)
        self.assertIn("RATE_LIMIT_BURST", env)
        self.assertNotIn("RATE_LIMIT_RPS", load_yaml("docker-compose.yml")["services"]["worker"].get("environment", {}))

    def test_main_enables_limiter_and_header_cap(self):
        main = read("cmd/api/main.go")
        self.assertIn("WithRateLimit(cfg.RateLimitRPS, cfg.RateLimitBurst)", main)
        self.assertRegex(main, r"MaxHeaderBytes:\s*16\s*<<\s*10")

    def test_config_reads_both_variables_with_safe_defaults(self):
        cfg = read("internal/config/config.go")
        self.assertIn('"RATE_LIMIT_RPS"', cfg)
        self.assertIn('"RATE_LIMIT_BURST"', cfg)

    def test_limiter_does_not_trust_forwarded_for(self):
        src = read("internal/adapter/http/ratelimit.go")
        code = "\n".join(l for l in src.splitlines() if not l.strip().startswith("//"))
        self.assertNotIn("X-Forwarded-For", code)
        self.assertNotIn("X-Real-Ip", code)

    def test_rate_limited_metric_is_part_of_the_contract(self):
        self.assertIn("rate_limited_total", METRICS)
        self.assertIn("rate_limited_total", read("testdata/baseline.json"))


class TestPatchedDependencies(unittest.TestCase):
    """Day 29: govulncheck found these; the test keeps them from being rolled back."""

    @staticmethod
    def version(mod):
        m = re.search(re.escape(mod) + r"\s+v(\d+)\.(\d+)\.(\d+)", read("go.mod"))
        return tuple(int(x) for x in m.groups()) if m else None

    def test_klauspost_compress_has_the_fix_for_go_2026_6865(self):
        self.assertGreaterEqual(self.version("github.com/klauspost/compress"), (1, 20, 2))

    def test_go_sum_matches_go_mod_for_compress(self):
        v = self.version("github.com/klauspost/compress")
        self.assertIsNotNone(re.search(r"klauspost/compress v%d\.%d\.%d " % v, read("go.sum")))


class TestDocsExist(unittest.TestCase):
    def test_security_md_lists_open_items(self):
        t = read("SECURITY.md")
        for h in ("## ปิดแล้ว", "## ยังไม่ปิด", "## Threat"):
            self.assertIn(h, t)

    def test_readme_names_the_stdlib_deviation(self):
        self.assertIn("stdlib", read("README.md"))

    def test_security_md_has_no_stale_rate_limit_claim(self):
        self.assertNotIn("ไม่มี rate limit ที่ API", read("SECURITY.md"))
        self.assertIn("rate limit", read("SECURITY.md").lower())


if __name__ == "__main__":
    unittest.main()
