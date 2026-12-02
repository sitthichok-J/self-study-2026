// ทำให้โค้ดผิดทีละจุดแล้วดูว่าเทสต์แดงไหม (แดง = จับได้)
// รัน: node scripts/mutations.mjs   (ที่โฟลเดอร์ web หลัง npm ci) ผลเขียนที่ notes/mutations-web.txt
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const work = join(root, '.mut-work');
const FILES = ['api-proxy.ts', 'api-proxy.spec.ts', 'security-headers.ts', 'security-headers.spec.ts'];
const SNAPS = ['api-proxy.spec.ts.snap', 'security-headers.spec.ts.snap'];

const P = 'api-proxy.ts';
const H = 'security-headers.ts';
const MUTATIONS = [
  ['response ไม่ห้าม cache', P, "res.setHeader('cache-control', 'no-store');", ''],
  ['อนุญาต method DELETE', P, "['GET', 'POST']", "['GET', 'POST', 'DELETE']"],
  ['405 ไม่บอก Allow', P, "res.setHeader('allow', ALLOWED_METHODS.join(', '));", ''],
  ['id ใน path รับจุดและ %', P, '[A-Za-z0-9-]{1,64}', '[A-Za-z0-9.%-]{1,64}'],
  ['regex path ไม่ล็อกต้นสาย', P, '/^\\/claims', '/\\/claims'],
  ['POST ไป /claims/<id> ได้', P, " || (req.method === 'POST' && path !== '/claims')", ''],
  ['เพดาน body เป็น 16 MB', P, '1 << 20; //', '1 << 24; //'],
  ['body เท่าเพดานพอดีถูกปฏิเสธ', P, 'Number(declared) > MAX_BODY_BYTES', 'Number(declared) >= MAX_BODY_BYTES'],
  ['ไม่บังคับ content-length', P, "if (typeof declared !== 'string' || !/^\\d+$/.test(declared)) {", 'if (false) {'],
  ['content-length รับตัวเลขปนตัวอักษร', P, '!/^\\d+$/.test(declared)', '!/\\d+/.test(declared)'],
  ['query ยาวเท่าเพดานถูกปฏิเสธ', P, 'query.length > MAX_QUERY_LENGTH', 'query.length >= MAX_QUERY_LENGTH'],
  ['ไม่ตั้ง timeout ให้ fetch', P, '        signal: AbortSignal.timeout(timeoutMs),\n', ''],
  ['timeout ถูกตอบเป็น 502', P, "err.name === 'TimeoutError'", 'false'],
  ['ส่ง authorization ต่อ', P, "['content-type', 'accept', 'idempotency-key']", "['content-type', 'accept', 'idempotency-key', 'authorization']"],
  ['CSP ไม่มี frame-ancestors', H, `  "frame-ancestors 'none'",\n`, ''],
  ["CSP object-src เปิด self", H, `"object-src 'none'"`, `"object-src 'self'"`],
  ['CSP default-src เป็น *', H, `"default-src 'self'"`, `"default-src *"`],
  ['CSP เปิด unsafe-eval', H, `"script-src 'self' 'unsafe-inline'"`, `"script-src 'self' 'unsafe-inline' 'unsafe-eval'"`],
  ['CSP เปิด connect-src ทุก https', H, `"connect-src 'self'"`, `"connect-src 'self' https:"`],
  ['ไม่เรียก next()', H, 'next();', ''],
  ['ไม่ตั้ง nosniff', H, "  'X-Content-Type-Options': 'nosniff',\n", ''],
  ['ตั้งแค่ header แรก', H, 'for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);', 'const [n, v] = Object.entries(SECURITY_HEADERS)[0]; res.setHeader(n, v);'],
];

function prepare() {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(join(work, 'src', '__snapshots__'), { recursive: true });
  for (const f of FILES) cpSync(join(root, 'src', f), join(work, 'src', f));
  for (const f of SNAPS) cpSync(join(root, 'src', '__snapshots__', f), join(work, 'src', '__snapshots__', f));
}

function runTests() {
  const r = spawnSync('npx', ['vitest', 'run', '--globals', '--root', work], { cwd: root, shell: true, encoding: 'utf8', env: { ...process.env, CI: '1' } });
  const out = ((r.stdout || '') + (r.stderr || '')).replace(/\x1b\[[0-9;]*m/g, '');
  const failed = [...out.matchAll(/FAIL\s+src\/\S+\s+>\s+(.+)/g)].map((m) => m[1].trim());
  return { ok: r.status === 0, failed, out };
}

const lines = [];
const say = (s) => { console.log(s); lines.push(s); };

prepare();
const base = runTests();
if (!base.ok) { say('เทสต์ก่อนแก้ไม่ผ่าน หยุด'); console.log(base.out); process.exit(1); }
say('เทสต์ก่อนทำให้พัง: ผ่านทั้งหมด');

let caught = 0;
MUTATIONS.forEach(([name, file, from, to], i) => {
  prepare();
  const p = join(work, 'src', file);
  const src = readFileSync(p, 'utf8');
  if (!src.includes(from)) { say(`${i + 1}. ${name}: NOT APPLIED (ไม่เจอข้อความที่จะแก้)`); return; }
  writeFileSync(p, src.replace(from, to));
  const r = runTests();
  if (!r.ok) { caught++; say(`${i + 1}. ${name}: CAUGHT by ${r.failed[0] ?? '(build error)'}`); }
  else say(`${i + 1}. ${name}: SURVIVED  <-- เทสต์ยังผ่านทั้งที่โค้ดผิด`);
});
rmSync(work, { recursive: true, force: true });
say(`\nจับได้ ${caught} จาก ${MUTATIONS.length}`);
mkdirSync(join(root, 'notes'), { recursive: true });
writeFileSync(join(root, 'notes', 'mutations-web.txt'), lines.join('\n') + '\n');
process.exit(caught === MUTATIONS.length ? 0 : 1);
