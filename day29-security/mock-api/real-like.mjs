// Day 26: "real-like" API — จำลองพฤติกรรมของ day08-backend ตามที่ "อ่านจากโค้ด Go" (handler.go, service/claims.go, domain/claim.go)
// ไม่ใช่ตัว backend จริง และไม่ได้พิสูจน์ว่า backend จริงทำแบบนี้ ใช้ไว้ซ้อมชุด e2e/contract-check ในที่ที่รัน Docker ไม่ได้
// สิ่งที่ต่างจาก mock-api/server.mjs (Day 19–25) ตามที่อ่านจากโค้ด:
//   - id เป็น uuid v4; GET /claims/{id} ที่ id ไม่ใช่ uuid ได้ 400 (ไม่ใช่ 404)
//   - สถานะเปลี่ยนทีหลัง: POST ได้ PENDING แล้ว worker เปลี่ยนเป็น APPROVED (reason "ok") หรือ REJECTED (reason "over_limit", amount > 5,000,000)
//     FAKE-POISON ค้าง PENDING ตลอด (ไปอยู่ DLQ)
//   - ลิสต์แคช 10 วินาที (ListTTL) ไม่ถูกล้างตอนสร้าง/เปลี่ยนสถานะ เคลมใหม่จึงอาจขึ้นช้าได้ถึง 10 วินาที (ปรับด้วย LIST_TTL_MS เพื่อซ้อมให้เร็วขึ้น)
//   - validate: Idempotency-Key ยาวเกิน 100 ตัวอักษร -> 400, body มีฟิลด์เกิน -> 400, status ไม่รู้จัก -> 400, limit/offset ไม่ใช่เลข -> 400
// ใช้: PORT=8091 WORKER_DELAY_MS=1500 LIST_TTL_MS=10000 node mock-api/real-like.mjs   (POST /__reset ไว้ล้างข้อมูลตอนซ้อมเท่านั้น backend จริงไม่มี)
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PORT ?? 8091);
const WORKER_DELAY_MS = Number(process.env.WORKER_DELAY_MS ?? 1500);
const LIST_TTL_MS = Number(process.env.LIST_TTL_MS ?? 10_000);
const DEFAULT_LIMIT = 20, MAX_LIMIT = 100, MAX_AMOUNT = 1_000_000_000, OVER_LIMIT = 5_000_000;
const REF_RE = /^FAKE-[A-Z0-9]{3,12}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

let claims = []; // เรียงตาม created_at แล้ว id (ใหม่สุดก่อน) ตอนอ่าน
let byKey = new Map();
let listCache = new Map(); // key -> { at, body }

const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body) + '\n');
};
const err = (res, code, msg) => send(res, code, { error: msg });
const sortClaims = () => [...claims].sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? 1 : -1) : a.created_at < b.created_at ? 1 : -1));

function startWorker(claim) {
  setTimeout(() => {
    if (claim.patient_ref === 'FAKE-POISON') return; // retry หมดแล้วเข้า DLQ สถานะยังเป็น PENDING
    const over = claim.amount > OVER_LIMIT;
    claim.status = over ? 'REJECTED' : 'APPROVED';
    claim.decision_reason = over ? 'over_limit' : 'ok';
    claim.updated_at = new Date().toISOString();
    // worker ล้างแคชเฉพาะ claim:<id> (ไม่ล้าง claims:list:*) จึงไม่แตะ listCache ที่นี่ตามที่โค้ดจริงเป็น
  }, WORKER_DELAY_MS);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;
  if (req.method === 'POST' && path === '/__reset') {
    claims = []; byKey = new Map(); listCache = new Map();
    return void res.end('reset\n');
  }
  if (req.method === 'GET' && path === '/healthz') return send(res, 200, { status: 'ok' });
  if (req.method === 'GET' && path === '/readyz') return send(res, 200, { status: 'ready' });

  if (path === '/claims' && req.method === 'POST') {
    const key = req.headers['idempotency-key'] ?? '';
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body;
    try { body = JSON.parse(raw); } catch { body = null; }
    const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : null;
    // json.Decoder + DisallowUnknownFields: ฟิลด์เกินห้าม; ฟิลด์หายได้ (กลายเป็นค่าศูนย์แล้วไปตกที่ validate)
    if (!keys || keys.some((k) => k !== 'patient_ref' && k !== 'amount')
      || (body.patient_ref !== undefined && typeof body.patient_ref !== 'string')
      || (body.amount !== undefined && !Number.isInteger(body.amount))) {
      return err(res, 400, 'request body must be valid JSON with patient_ref and amount');
    }
    const patientRef = body.patient_ref ?? '', amount = body.amount ?? 0;
    if (!key) return err(res, 400, 'Idempotency-Key header is required');
    if (key.length > 100) return err(res, 400, 'invalid input: idempotency key longer than 100 chars');
    if (!REF_RE.test(patientRef)) return err(res, 400, 'invalid input: patient_ref must match FAKE-[A-Z0-9]{3,12}');
    if (amount <= 0 || amount > MAX_AMOUNT) return err(res, 400, `invalid input: amount must be between 1 and ${MAX_AMOUNT}`);
    const hash = `${patientRef}|${amount}`;
    const seen = byKey.get(key);
    if (seen) {
      if (seen.hash !== hash) return err(res, 409, 'Idempotency-Key was already used with a different request');
      return send(res, 200, seen.claim, { Location: `/claims/${seen.claim.id}`, 'Idempotent-Replayed': 'true' });
    }
    const now = new Date().toISOString();
    const claim = { id: randomUUID(), patient_ref: patientRef, amount, status: 'PENDING', created_at: now, updated_at: now };
    claims.push(claim); byKey.set(key, { hash, claim });
    startWorker(claim);
    return send(res, 201, claim, { Location: `/claims/${claim.id}` });
  }

  const one = path.match(/^\/claims\/([^/]+)$/);
  if (one && req.method === 'GET') {
    const id = decodeURIComponent(one[1]);
    if (!UUID_RE.test(id)) return err(res, 400, 'invalid input: id is not a uuid');
    const c = claims.find((x) => x.id === id);
    return c ? send(res, 200, c) : err(res, 404, 'claim not found'); // detail ไม่ผ่านแคชตรงนี้: worker ล้าง claim:<id> ทุกครั้งที่เปลี่ยน จึงเห็นค่าล่าสุดเสมอ
  }

  if (path === '/claims' && req.method === 'GET') {
    const s = url.searchParams.get('status') ?? '';
    if (s && !STATUSES.includes(s)) return err(res, 400, `invalid input: unknown status "${s}"`);
    const num = (v, d) => (v === null || v === '' ? d : /^[+-]?\d+$/.test(v) ? Number(v) : NaN);
    const limitIn = num(url.searchParams.get('limit'), 0), offset = num(url.searchParams.get('offset'), 0);
    if (Number.isNaN(limitIn) || Number.isNaN(offset)) return err(res, 400, 'limit and offset must be integers');
    const limit = limitIn === 0 ? DEFAULT_LIMIT : limitIn;
    if (limit < 0 || limit > MAX_LIMIT || offset < 0) return err(res, 400, `invalid input: limit must be 1..${MAX_LIMIT} and offset >= 0`);
    const ck = `${s || 'all'}:${limit}:${offset}`;
    const hit = listCache.get(ck);
    if (hit && Date.now() - hit.at < LIST_TTL_MS) return send(res, 200, hit.body);
    const items = sortClaims().filter((c) => !s || c.status === s).slice(offset, offset + limit).map((c) => ({ ...c }));
    const body = { items, limit, offset };
    listCache.set(ck, { at: Date.now(), body });
    return send(res, 200, body);
  }

  if (path === '/claims' || one) { res.writeHead(405, { Allow: path === '/claims' ? 'GET, POST' : 'GET' }); return void res.end(); }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 page not found\n');
}).listen(PORT, () => console.log(`real-like api on :${PORT} (worker ${WORKER_DELAY_MS}ms, list ttl ${LIST_TTL_MS}ms)`));
