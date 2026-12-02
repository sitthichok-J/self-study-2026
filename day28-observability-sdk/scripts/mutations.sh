#!/bin/bash
# รันใน container golang: ก๊อปโค้ดไป /work ทีละรอบ แก้ 1 จุด แล้วดูว่า go test ล้มไหม (ล้ม = จับได้)
SRC=/src
PKGS="./internal/obs ./internal/service ./internal/adapter/http ./internal/baseline"
OUT=$SRC/notes/mutations.txt
: > "$OUT"
n=0; caught=0; total=0
mut() { # name file old new
  n=$((n+1)); total=$((total+1))
  rm -rf /work && mkdir /work && (cd $SRC && tar cf - --exclude=./notes --exclude=./.git .) | (cd /work && tar xf -)
  cp "/work/$2" /tmp/before
  OLD="$3" NEW="$4" perl -0pi -e 'BEGIN{$o=$ENV{OLD};$n=$ENV{NEW}} s/\Q$o\E/$n/' "/work/$2"
  if cmp -s /tmp/before "/work/$2"; then echo "$n. $1: NOT APPLIED (pattern not found)" | tee -a "$OUT"; return; fi
  res=$(cd /work && go test -count=1 $PKGS 2>&1)
  if [ $? -ne 0 ] && echo "$res" | grep -q -- '--- FAIL\|FAIL\s'; then
    first=$(echo "$res" | grep -m1 -- '--- FAIL' | sed 's/^--- FAIL: //;s/ (.*//')
    [ -z "$first" ] && first="(build/compile error or package FAIL)"
    echo "$n. $1: CAUGHT by $first" | tee -a "$OUT"; caught=$((caught+1))
  else
    echo "$n. $1: SURVIVED  <-- เทสต์ยังผ่านทั้งที่โค้ดผิด" | tee -a "$OUT"
  fi
}
O=internal/obs
mut "span kind ถูกแทนด้วย internal ทุกครั้ง" $O/trace.go 'trace.WithSpanKind(trace.SpanKind(kind))' 'trace.WithSpanKind(trace.SpanKindInternal)'
mut "parent span id หาย" $O/trace.go 'Parent:  s.Parent().SpanID(),' 'Parent:  [8]byte{},'
mut "SetError ไม่ตั้ง status" $O/trace.go 's.s.SetStatus(codes.Error, err.Error())' '_ = err'
mut "MarkError ไม่ทำอะไร" $O/trace.go 'func (s *Span) MarkError(msg string) { s.s.SetStatus(codes.Error, msg) }' 'func (s *Span) MarkError(msg string) {}'
mut "ContextWithRemote ตั้ง sampled เสมอ" $O/trace.go 'if sc.Sampled {
		flags = trace.FlagsSampled
	}' 'flags = trace.FlagsSampled'
mut "TraceparentFromContext คืนค่าว่าง" $O/trace.go 'return c["traceparent"]' 'return ""'
mut "ParseTraceparent รับ header เสีย" $O/trace.go 'if !sc.IsValid() {
		return SpanContext{}, false
	}' 'if false {
		return SpanContext{}, false
	}'
mut "service.name ผิด" $O/trace.go 'attribute.String("service.name", service)' 'attribute.String("service.name", "unknown")'
mut "request id สั้นลงครึ่งหนึ่ง" $O/trace.go 'var b [16]byte
	_, _ = rand.Read(b[:])' 'var b [8]byte
	_, _ = rand.Read(b[:])'
mut "log ไม่มี trace_id" $O/logging.go 'slog.String("trace_id", sc.TraceID().String()),' ''
mut "log ไม่ซ่อนคีย์ที่มี token" $O/logging.go '"password", "passwd", "secret", "token"' '"password", "passwd", "secret"'
mut "route label เป็น path จริง" $O/middleware.go 'route := routeLabel(r.Pattern)' 'route := r.URL.Path'
mut "in-flight ไม่ลดลง" $O/middleware.go 'm.InFlight.Dec()' '_ = 0'
mut "ชื่อ metric http_requests_total เปลี่ยน" $O/app.go '"http_requests_total"' '"http_reqs_total"'
mut "ไม่สร้าง series dlq ที่ 0" $O/app.go '[]string{"processed", "retried", "dlq"}' '[]string{"processed", "retried"}'
mut "ไม่ลง collector ของ Go runtime" $O/app.go '	r.RegisterRuntime()
' ''
mut "Inc นับเพิ่มทีละ 2" $O/metrics.go 'func (c *CounterVec) Inc(lv ...string)            { c.v.WithLabelValues(lv...).Inc() }' 'func (c *CounterVec) Inc(lv ...string)            { c.v.WithLabelValues(lv...).Add(2) }'
mut "นับผลส่ง trace สลับ ok/error" $O/otlp.go 'c.m().OTLPExport.Inc("error")
	} else {
		c.m().OTLPExport.Inc("ok")' 'c.m().OTLPExport.Inc("ok")
	} else {
		c.m().OTLPExport.Inc("error")'
mut "ส่ง error ของ exporter ไม่ต่อให้ SDK" $O/otlp.go 'return err
}' 'return nil
}'
mut "/metrics รับ path อื่นด้วย" $O/setup.go 'mux.Handle("GET /metrics", reg.Handler())' 'mux.Handle("/", reg.Handler())'
mut "endpoint ไม่มี path ไม่ถูกเติม /v1/traces (บั๊กที่รันจริงเจอ)" $O/otlp.go 'u.Path = "/v1/traces"' '_ = u'
mut "endpoint ไม่มี scheme ถูกรับ" $O/otlp.go 'if u.Scheme == "" || u.Host == "" {' 'if false {'
echo "---- จับได้ $caught จาก $total" | tee -a "$OUT"
