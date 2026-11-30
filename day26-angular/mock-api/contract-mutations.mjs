// Day 26: ทำให้ real-like.mjs "พัง" ทีละแบบ แล้วดูว่า contract-check.mjs จับได้ไหม (ถ้าไม่จับ = ตัวตรวจอ่อนเกินไป)
//   node mock-api/contract-mutations.mjs        (ต้องไม่มี process ใช้พอร์ต 8095)
import { readFileSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, 'real-like.mjs'), 'utf8');
const muts = [
  ['M1 id ไม่ใช่ uuid ตอบ 404 แทน 400', "return err(res, 400, 'invalid input: id is not a uuid');", "return err(res, 404, 'claim not found');"],
  ['M2 replay ตอบ 201 แทน 200', "return send(res, 200, seen.claim, {", "return send(res, 201, seen.claim, {"],
  ['M3 ลิสต์เรียงเก่าสุดก่อน', "a.created_at < b.created_at ? 1 : -1", "a.created_at < b.created_at ? -1 : 1"],
  ['M4 worker ไม่เปลี่ยนสถานะ', "claim.status = over ? 'REJECTED' : 'APPROVED';", "claim.status = 'PENDING';"],
  ['M5 รับฟิลด์เกินใน body', "keys.some((k) => k !== 'patient_ref' && k !== 'amount')", "false"],
  ['M6 reason ของ APPROVED เปลี่ยนจาก ok', "over ? 'over_limit' : 'ok'", "over ? 'over_limit' : 'approved'"],
  ['M7 ลิสต์ไม่คืน limit ที่แท้จริง (คืน 0)', "const body = { items, limit, offset };", "const body = { items, limit: 0, offset };"],
  ['M8 ไม่เช็ค Idempotency-Key ที่ขาด', "if (!key) return err(res, 400, 'Idempotency-Key header is required');", ""],
];
const dir = mkdtempSync(join(tmpdir(), 'rl-mut-'));
let caught = 0;
for (const [name, from, to] of muts) {
  if (!src.includes(from)) { console.log(`?? ${name}: ไม่เจอข้อความที่จะแก้ (real-like.mjs เปลี่ยนไป?)`); continue; }
  const f = join(dir, 'mut.mjs');
  writeFileSync(f, src.replace(from, to));
  const srv = spawn(process.execPath, [f], { env: { ...process.env, PORT: '8095', WORKER_DELAY_MS: '300', LIST_TTL_MS: '500' }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const r = spawnSync(process.execPath, [join(here, 'contract-check.mjs'), 'http://localhost:8095', '--target=real'], { env: { ...process.env, WAIT_MS: '3000', WAIT_LIST_MS: '2000' }, encoding: 'utf8' });
  srv.kill();
  await new Promise((r2) => setTimeout(r2, 300));
  const failed = (r.stdout.match(/^XX /gm) ?? []).length;
  const ok = r.status !== 0;
  if (ok) caught++;
  console.log(`${ok ? 'จับได้' : 'หลุด!'}  ${name}  (ข้อที่ไม่ผ่าน ${failed})`);
}
console.log(`\nจับได้ ${caught}/${muts.length}`);
process.exit(caught === muts.length ? 0 : 1);
