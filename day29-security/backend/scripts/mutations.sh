#!/bin/bash
# รันใน container golang: ก๊อปโค้ดไป /work ทีละรอบ แก้ 1 จุด แล้วดูว่า go test ล้มไหม (ล้ม = จับได้)
SRC=/src
PKGS="./internal/adapter/http ./internal/config ./internal/obs ./internal/baseline"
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
H=internal/adapter/http
mut "bucket ไม่เติม token ตามเวลา" $H/ratelimit.go 'b.tokens = math.Min(l.burst, b.tokens+t.Sub(b.last).Seconds()*l.rate)' 'b.tokens = math.Min(l.burst, b.tokens)'
mut "bucket เติมเกิน burst" $H/ratelimit.go 'b.tokens = math.Min(l.burst, b.tokens+t.Sub(b.last).Seconds()*l.rate)' 'b.tokens = b.tokens+t.Sub(b.last).Seconds()*l.rate'
mut "bucket ใหม่เริ่มว่าง" $H/ratelimit.go 'b = &bucket{tokens: l.burst, last: t}' 'b = &bucket{tokens: 0, last: t}'
mut "เกณฑ์ token เปลี่ยนจาก >=1 เป็น >1" $H/ratelimit.go 'if b.tokens >= 1 {' 'if b.tokens > 1 {'
mut "ไม่หัก token เมื่อผ่าน" $H/ratelimit.go '		b.tokens--
		return true, 0' '		return true, 0'
mut "เวลารอคำนวณผิด (ไม่หารด้วย rate)" $H/ratelimit.go 'return false, time.Duration((1 - b.tokens) / l.rate * float64(time.Second))' 'return false, time.Duration((1 - b.tokens) * float64(time.Second))'
mut "ไม่จำกัดจำนวน bucket" $H/ratelimit.go 'if len(l.buckets) >= maxBuckets {' 'if false {'
mut "evict ไม่ลบ bucket ที่เติมเต็มแล้ว" $H/ratelimit.go '>= l.burst {
			delete(l.buckets, k)' '>= l.burst+1e9 {
			delete(l.buckets, k)'
mut "key ใช้ทั้ง host:port (เปลี่ยน port = bucket ใหม่)" $H/ratelimit.go 'if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return host
	}' 'if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		_ = host
		return r.RemoteAddr
	}'
mut "เชื่อ X-Forwarded-For" $H/ratelimit.go 'func clientKey(r *nethttp.Request) string {' 'func clientKey(r *nethttp.Request) string {
	if v := r.Header.Get("X-Forwarded-For"); v != "" {
		return v
	}'
mut "probe ถูกจำกัดด้วย" $H/ratelimit.go 'if r.URL.Path == "/healthz" || r.URL.Path == "/readyz" {' 'if false {'
mut "ไม่ส่ง Retry-After" $H/ratelimit.go 'w.Header().Set("Retry-After", strconv.Itoa(secs))' 'w.Header().Set("Retry-After", strconv.Itoa(secs)[:0])'
mut "Retry-After ปัดลง ไม่ใช่ปัดขึ้น" $H/ratelimit.go 'secs := int(math.Ceil(wait.Seconds()))' 'secs := int(wait.Seconds())'
mut "ตอบ 503 แทน 429" $H/ratelimit.go 'nethttp.StatusTooManyRequests' 'nethttp.StatusServiceUnavailable'
mut "ไม่นับ metric rate_limited_total" $H/ratelimit.go 'obs.M().RateLimited.Inc()' 'obs.M().RateLimited.Add(0)'
mut "ไม่ log security_event" $H/ratelimit.go '"security_event", "rate_limited")' '"event", "rate_limited")'
mut "log ไอพีของ client" $H/ratelimit.go 'log.WarnContext(r.Context(), "request rate limited", "security_event", "rate_limited")' 'log.WarnContext(r.Context(), "request rate limited", "security_event", "rate_limited", "client", clientKey(r))'
mut "WithRateLimit ไม่ตั้งค่า" $H/ratelimit.go 'return func(o *options) { o.rps, o.burst = rps, burst }' 'return func(o *options) {}'
mut "limiter อยู่หลัง auth (ไม่กัน brute force)" $H/handler.go 'next = rateLimit(newLimiter(o.rps, o.burst, time.Now), log, mux)' '_ = rateLimit(newLimiter(o.rps, o.burst, time.Now), log, mux); next = mux'
mut "429 ไม่ได้ security headers" $H/handler.go 'return obs.HTTP(securityHeaders(next), obs.M(), log)' 'return obs.HTTP(next, obs.M(), log)'
C=internal/config
mut "ค่าเริ่มต้น rps เป็น 0 (ปิด limiter)" $C/config.go 'getFloat("RATE_LIMIT_RPS", 50)' 'getFloat("RATE_LIMIT_RPS", 0)'
mut "ยอมรับ rps ติดลบ" $C/config.go 'c.RateLimitRPS < 0 || c.RateLimitBurst < 0' 'false'
mut "ยอมรับ burst 0 ขณะเปิด limiter" $C/config.go 'c.RateLimitRPS > 0 && c.RateLimitBurst < 1' 'false'
echo "---- จับได้ $caught จาก $total" | tee -a "$OUT"
