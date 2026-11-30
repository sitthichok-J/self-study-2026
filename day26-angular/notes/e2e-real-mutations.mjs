// Day 26: ทำให้แอป "พัง" ทีละแบบ แล้วดูว่าชุด e2e-real (ที่ชี้ backend จริง/real-like) จับได้ไหม
//   รันที่โฟลเดอร์ day26-angular:  node notes/e2e-real-mutations.mjs
// ต้องมี chromium (PLAYWRIGHT_BROWSERS_PATH ถ้าจำเป็น) และพอร์ต 8091 / 4311 ว่าง; แต่ละรอบ build ใหม่ (~10 วินาที) แล้วรันชุดทั้งหมดด้วย REAL_WAIT_MS สั้น
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'claim-list-ng');
const muts = [
  ['R1 detail ไม่แยก 400 (id ผิดรูปแบบกลับเป็น HTTP 400 ดิบ)', 'src/app/claim-detail/claim-detail.ts', "if (status === 400) return 'รหัสเคลมไม่ถูกต้อง';", ''],
  ['R2 detail ไม่แสดงเหตุผล (decision_reason)', 'src/app/claim-detail/claim-detail.html', '@if (c.decision_reason) {', '@if (false) {'],
  ['R3 interceptor ไม่เติม Idempotency-Key', 'src/app/idempotency.interceptor.ts', "if (req.method !== 'POST' || req.headers.has(IDEMPOTENCY_HEADER)) return next(req);", 'return next(req);'],
  ['R4 SSR proxy ไม่ส่งต่อ idempotency-key', 'src/api-proxy.ts', "['content-type', 'accept', 'idempotency-key']", "['content-type', 'accept']"],
  ['R5 ตัวกรองสถานะไม่ถูกส่งไป backend', 'src/app/claim-resource.ts', "...(q.status === 'ALL' ? {} : { status: q.status }),", ''],
  ['R6 ฟอร์มส่ง amount เป็นบาทแทนสตางค์', 'src/app/claim.service.ts', null, null],
];
const sh = (cmd, args, env = {}) => spawnSync(cmd, args, { cwd: app, env: { ...process.env, ...env }, encoding: 'utf8', shell: process.platform === 'win32' });

const api = spawn(process.execPath, [join(root, 'mock-api/real-like.mjs')], { env: { ...process.env, PORT: '8091', WORKER_DELAY_MS: '800', LIST_TTL_MS: '3000' }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const runSuite = () => sh('npx', ['playwright', 'test', '-c', 'playwright.real.config.ts'], { BACKEND_URL: 'http://localhost:8091', REAL_WAIT_MS: '14000' });
let caught = 0, total = 0;
try {
  for (const [name, file, from, to] of muts) {
    if (from === null) { console.log(`-- ข้าม ${name} (ไม่มีจุดแก้ที่ชัด)`); continue; }
    total++;
    const path = join(app, file);
    const orig = readFileSync(path, 'utf8');
    if (!orig.includes(from)) { console.log(`?? ${name}: ไม่เจอข้อความที่จะแก้ (โค้ดเปลี่ยนไป?)`); continue; }
    writeFileSync(path, orig.replace(from, to));
    try {
      const b = sh('npm', ['run', 'build']);
      if (b.status !== 0) { console.log(`?? ${name}: build ไม่ผ่าน (ไม่นับ)\n${(b.stdout + b.stderr).slice(-400)}`); total--; continue; }
      const r = runSuite();
      const failed = (r.stdout.match(/^\s+✘/gm) ?? []).length;
      const ok = r.status !== 0;
      if (ok) caught++;
      console.log(`${ok ? 'จับได้' : 'หลุด!'}  ${name}  (เทสต์ที่ล้ม ${failed})`);
    } finally {
      writeFileSync(path, orig);
    }
  }
  console.log('\nbuild กลับเป็นโค้ดจริงแล้วรันซ้ำ (ต้องเขียว)');
  sh('npm', ['run', 'build']);
  const clean = runSuite();
  console.log(clean.status === 0 ? 'เขียวทั้งชุด' : 'ไม่เขียว!\n' + clean.stdout.slice(-800));
  console.log(`\nจับได้ ${caught}/${total}`);
  process.exitCode = caught === total && clean.status === 0 ? 0 : 1;
} finally {
  api.kill();
}
