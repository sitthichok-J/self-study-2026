// Day 26: ตรวจ "สัญญา" ของ API ตามที่ day08-backend (Go) ควรตอบ ยิงได้กับ API ตัวไหนก็ได้
//   node mock-api/contract-check.mjs <baseUrl> --target=real [--out=notes/contract-results.md]
//   node mock-api/contract-check.mjs http://localhost:8090 --target=mock   # mock เดิม: ข้อที่ต่างกันต้อง "ต่างตามที่จดไว้" ไม่ใช่ผ่านหมด
// --target=real  : ทุกข้อต้องผ่าน (ใช้กับ backend จริง http://localhost:8080 หรือ real-like.mjs)
// --target=mock  : ข้อที่ติด mockDiffers ต้องไม่ผ่าน (ถ้าผ่านแปลว่า mock เปลี่ยนไปหรือรายการต่างที่จดไว้ล้าสมัย)
// หมายเหตุ: ข้อที่ POST จะสร้างเคลมจริงลง DB (patient_ref ขึ้นต้น FAKE- เท่านั้น); ข้อที่รอ worker รอได้ถึง WAIT_MS (ค่าเริ่มต้น 40 วินาที)
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const BASE = (args.find((a) => a.startsWith('http')) ?? 'http://localhost:8080').replace(/\/$/, '');
const TARGET = (args.find((a) => a.startsWith('--target=')) ?? '--target=real').split('=')[1];
const OUT = args.find((a) => a.startsWith('--out='))?.split('=')[1];
const WAIT_MS = Number(process.env.WAIT_MS ?? 40_000);
const WAIT_LIST_MS = Number(process.env.WAIT_LIST_MS ?? 15_000); // ลิสต์แคช 10 วินาทีใน backend จริง

const call = async (method, path, { body, key, headers = {} } = {}) => {
  const h = { ...headers };
  if (key !== undefined) h['Idempotency-Key'] = key;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
  return { code: r.status, json, text, headers: r.headers };
};
const uniqRef = () => 'FAKE-C' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last.ok) return last; await sleep(500); } return last ?? { ok: false, why: 'หมดเวลา' }; };
const errBody = (r) => r.json && typeof r.json.error === 'string';

const shared = {}; // เก็บ claim ที่สร้างไว้ให้ข้อถัดไปใช้
// [ชื่อ, mockDiffers (mock เดิมต่างจากของจริงตามที่อ่านจากโค้ด), ฟังก์ชันตรวจ -> { ok, why }]
const cases = [
  ['GET /claims ไม่ใส่ parameter -> 200 { items[], limit:20, offset:0 }', false, async () => {
    const r = await call('GET', '/claims');
    return { ok: r.code === 200 && Array.isArray(r.json?.items) && r.json.limit === 20 && r.json.offset === 0, why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['GET /claims?limit=5 -> items ไม่เกิน 5 และ limit=5', false, async () => {
    const r = await call('GET', '/claims?limit=5&offset=0');
    return { ok: r.code === 200 && r.json.items.length <= 5 && r.json.limit === 5, why: `${r.code} limit=${r.json?.limit} n=${r.json?.items?.length}` };
  }],
  ['GET /claims?limit=101 -> 400 {error}', false, async () => {
    const r = await call('GET', '/claims?limit=101');
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['GET /claims?limit=abc -> 400 "limit and offset must be integers"', true, async () => {
    const r = await call('GET', '/claims?limit=abc');
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['GET /claims?status=BOGUS -> 400 (status ไม่รู้จัก)', true, async () => {
    const r = await call('GET', '/claims?status=BOGUS');
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['POST ไม่มี Idempotency-Key -> 400', false, async () => {
    const r = await call('POST', '/claims', { body: { patient_ref: uniqRef(), amount: 100 } });
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['POST patient_ref รูปแบบผิด -> 400', false, async () => {
    const r = await call('POST', '/claims', { body: { patient_ref: '1100100123456', amount: 100 }, key: randomUUID() });
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['POST amount = 0 -> 400', false, async () => {
    const r = await call('POST', '/claims', { body: { patient_ref: uniqRef(), amount: 0 }, key: randomUUID() });
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['POST body มีฟิลด์เกิน -> 400', false, async () => {
    const r = await call('POST', '/claims', { body: { patient_ref: uniqRef(), amount: 100, extra: 1 }, key: randomUUID() });
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['POST Idempotency-Key ยาวเกิน 100 ตัวอักษร -> 400', true, async () => {
    const r = await call('POST', '/claims', { body: { patient_ref: uniqRef(), amount: 100 }, key: 'k'.repeat(101) });
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['POST ปกติ -> 201 PENDING มี id, Location และฟิลด์ครบ (amount เป็นจำนวนเต็ม)', false, async () => {
    const key = randomUUID(), body = { patient_ref: uniqRef(), amount: 150000 };
    const r = await call('POST', '/claims', { body, key });
    const c = r.json ?? {};
    const keys = ['id', 'patient_ref', 'amount', 'status', 'created_at', 'updated_at'];
    const ok = r.code === 201 && c.status === 'PENDING' && keys.every((k) => k in c) && Number.isInteger(c.amount)
      && r.headers.get('location') === `/claims/${c.id}`;
    Object.assign(shared, { key, body, claim: c });
    return { ok, why: `${r.code} ${r.text.slice(0, 120)} location=${r.headers.get('location')}` };
  }],
  ['POST key เดิม + body เดิม -> 200 id เดิม + Idempotent-Replayed: true', false, async () => {
    const r = await call('POST', '/claims', { body: shared.body, key: shared.key });
    return { ok: r.code === 200 && r.json?.id === shared.claim?.id && r.headers.get('idempotent-replayed') === 'true', why: `${r.code} replayed=${r.headers.get('idempotent-replayed')}` };
  }],
  ['POST key เดิม + body ต่าง -> 409', false, async () => {
    const r = await call('POST', '/claims', { body: { ...shared.body, amount: 999 }, key: shared.key });
    return { ok: r.code === 409 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['GET /claims/{id} ของที่เพิ่งสร้าง -> 200 id ตรงกัน', false, async () => {
    const r = await call('GET', `/claims/${shared.claim?.id}`);
    return { ok: r.code === 200 && r.json?.id === shared.claim?.id && r.json?.patient_ref === shared.body?.patient_ref, why: `${r.code} ${r.text.slice(0, 100)}` };
  }],
  ['GET /claims/{uuid ที่ไม่มีอยู่} -> 404 "claim not found"', false, async () => {
    const r = await call('GET', `/claims/${randomUUID()}`);
    return { ok: r.code === 404 && r.json?.error === 'claim not found', why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['GET /claims/{id ที่ไม่ใช่ uuid} -> 400 (ไม่ใช่ 404)', true, async () => {
    const r = await call('GET', '/claims/CLM-001');
    return { ok: r.code === 400 && errBody(r), why: `${r.code} ${r.text.slice(0, 80)}` };
  }],
  ['เคลมที่เพิ่งสร้าง 2 ใบ (เว้นห่างกัน) ขึ้นในลิสต์ภายใน WAIT_LIST_MS (ลิสต์แคช) ใบหลังอยู่ก่อนใบแรก และใบแรกยังอยู่', false, async () => {
    await sleep(30); // ให้ created_at ต่างกันแน่ ๆ (ถ้าเท่ากันลำดับจะตัดสินด้วย id)
    const r2 = await call('POST', '/claims', { body: { patient_ref: uniqRef(), amount: 200000 }, key: randomUUID() });
    shared.claim2 = r2.json;
    return until(async () => {
      const l = await call('GET', '/claims?limit=100');
      const ids = (l.json?.items ?? []).map((c) => c.id);
      const i1 = ids.indexOf(shared.claim?.id), i2 = ids.indexOf(shared.claim2?.id);
      return { ok: ids[0] === shared.claim2?.id && i1 > i2 && i1 >= 0, why: `ใบหลังอยู่ที่ ${i2}, ใบแรกอยู่ที่ ${i1} จาก ${ids.length}` };
    }, WAIT_LIST_MS);
  }],
  ['ลิสต์เรียงใหม่สุดก่อน (created_at ลดลง)', false, async () => {
    const l = await call('GET', '/claims?limit=100');
    const ts = (l.json?.items ?? []).map((c) => c.created_at);
    return { ok: ts.length >= 2 && ts.every((t, i) => i === 0 || ts[i - 1] >= t), why: `n=${ts.length}` };
  }],
  ['worker เปลี่ยนเคลมยอดปกติเป็น APPROVED (reason "ok") ภายใน WAIT_MS', true, async () => {
    return until(async () => {
      const r = await call('GET', `/claims/${shared.claim?.id}`);
      return { ok: r.json?.status === 'APPROVED' && r.json?.decision_reason === 'ok', why: `status=${r.json?.status} reason=${r.json?.decision_reason}` };
    }, WAIT_MS);
  }],
  ['worker เปลี่ยนเคลมยอดเกิน 5,000,000 สตางค์เป็น REJECTED (reason "over_limit")', true, async () => {
    const r0 = await call('POST', '/claims', { body: { patient_ref: uniqRef(), amount: 9_000_000 }, key: randomUUID() });
    return until(async () => {
      const r = await call('GET', `/claims/${r0.json?.id}`);
      return { ok: r.json?.status === 'REJECTED' && r.json?.decision_reason === 'over_limit', why: `status=${r.json?.status} reason=${r.json?.decision_reason}` };
    }, WAIT_MS);
  }],
];

const rows = [];
let bad = 0;
for (const [name, mockDiffers, fn] of cases) {
  let res;
  try { res = await fn(); } catch (e) { res = { ok: false, why: `error: ${e.message}` }; }
  // real: ต้องผ่านหมด / mock: ข้อที่ mockDiffers ต้องไม่ผ่าน ข้ออื่นต้องผ่าน
  const expectPass = TARGET === 'mock' ? !mockDiffers : true;
  const good = res.ok === expectPass;
  if (!good) bad++;
  const tag = TARGET === 'mock' && mockDiffers ? (res.ok ? 'ผ่านทั้งที่ควรต่าง' : 'ต่างตามที่จดไว้') : res.ok ? 'ผ่าน' : 'ไม่ผ่าน';
  rows.push({ name, tag, good, why: res.why });
  console.log(`${good ? 'OK ' : 'XX '} [${tag}] ${name}${good ? '' : `\n      -> ${res.why}`}`);
}
console.log(`\ntarget=${TARGET} base=${BASE}: ${cases.length - bad}/${cases.length} ตรงตามที่คาด`);
if (OUT) {
  const md = [`# ผล contract-check`, '', `ยิงที่ ${BASE} (target=${TARGET}) เมื่อ ${new Date().toISOString()}`, '', '| ข้อ | ผล |', '|---|---|', ...rows.map((r) => `| ${r.name} | ${r.tag}${r.good ? '' : ' (ไม่ตรงที่คาด: ' + String(r.why).replace(/\|/g, '/') + ')'} |`), '', `ตรงตามที่คาด ${cases.length - bad}/${cases.length}`, ''].join('\n');
  writeFileSync(OUT, md);
}
process.exit(bad === 0 ? 0 : 1);
