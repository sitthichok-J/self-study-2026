// Day 27: ตรวจ workflow ของ GitHub Actions แบบ static ก่อน push (ไม่ใช่การรันบน Actions จริง)
// ใช้:  node check-workflows.mjs <repoRoot> [ไฟล์ workflow ...]   (ไม่ใส่ไฟล์ = ทุกไฟล์ใน <repoRoot>/day*/ci/*.yml)
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

const PINNED = /^[\w.-]+\/[\w.-]+@v\d+$/; // actions/checkout@v4 ผ่าน, @main หรือ @master ไม่ผ่าน

export function checkWorkflow(text, repoRoot, fileName) {
  const problems = [];
  const add = (code, msg) => problems.push({ code, msg });
  let doc;
  try { doc = parse(text); } catch (e) { return [{ code: 'yaml', msg: 'parse ไม่ผ่าน: ' + e.message.split('\n')[0] }]; }
  if (!doc || typeof doc !== 'object') return [{ code: 'yaml', msg: 'ไฟล์ว่างหรือไม่ใช่ object' }];
  if (!doc.name) add('name', 'ไม่มี name');
  const on = doc.on ?? doc[true]; // YAML 1.1 อาจอ่าน "on" เป็น true
  if (!on) add('on', 'ไม่มี on');
  const self = `.github/workflows/${fileName}`;
  const ownDir = fileName.replace(/\.ya?ml$/, '');
  for (const ev of ['push', 'pull_request']) {
    const paths = on?.[ev]?.paths;
    if (!paths) { add('paths', `${ev}: ไม่มี paths filter`); continue; }
    if (!paths.includes(self)) add('paths-self', `${ev}: paths ไม่มี ${self} (แก้ workflow แล้วไม่ trigger ตัวเอง)`);
    if (!paths.some((p) => p.startsWith(ownDir + '-') && p.endsWith('/**'))) add('paths-dir', `${ev}: paths ไม่ครอบโฟลเดอร์ ${ownDir}-*/**`);
  }
  if (!on?.workflow_dispatch && !(on && 'workflow_dispatch' in on)) add('dispatch', 'ไม่มี workflow_dispatch (สั่งรันเองจากหน้า Actions ไม่ได้)');
  if (doc.permissions?.contents !== 'read') add('permissions', 'ไม่ได้ตั้ง permissions: contents: read');
  const jobs = doc.jobs ?? {};
  if (!Object.keys(jobs).length) add('jobs', 'ไม่มี jobs');
  for (const [jn, job] of Object.entries(jobs)) {
    const at = `job ${jn}`;
    if (!job['runs-on']) add('runs-on', `${at}: ไม่มี runs-on`);
    if (!job['timeout-minutes']) add('timeout', `${at}: ไม่มี timeout-minutes (job ค้างจะกิน 6 ชั่วโมง)`);
    const wd = job.defaults?.run?.['working-directory'] ?? '.';
    if (!fs.existsSync(path.join(repoRoot, wd))) add('workdir', `${at}: working-directory ${wd} ไม่มีใน repo`);
    let pkg = null;
    try { pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, wd, 'package.json'), 'utf8')); } catch { /* ไม่มี package.json */ }
    let playwrightInstalled = false;
    for (const [i, st] of (job.steps ?? []).entries()) {
      const where = `${at} step ${i + 1}`;
      if (st.uses) {
        if (!PINNED.test(st.uses)) add('action-pin', `${where}: ${st.uses} ไม่ได้ pin เป็น major version (@vN)`);
        const cdp = st.with?.['cache-dependency-path'];
        if (cdp && !fs.existsSync(path.join(repoRoot, cdp))) add('cache-path', `${where}: cache-dependency-path ${cdp} ไม่มีใน repo`);
        const up = st.with?.path;
        if (st.uses.startsWith('actions/upload-artifact') && up && !up.startsWith(wd.split('/')[0])) add('artifact-path', `${where}: upload path ${up} อยู่นอกโฟลเดอร์ของ workflow`);
      }
      const run = st.run ?? '';
      if (/npx playwright install/.test(run)) playwrightInstalled = true;
      if (/playwright test|npm run (ci:e2e|e2e)/.test(run) && !playwrightInstalled) add('playwright-install', `${where}: รัน playwright ก่อนติดตั้ง chromium`);
      for (const m of run.matchAll(/npm run ([\w:.-]+)/g)) {
        if (pkg && !pkg.scripts?.[m[1]]) add('npm-script', `${where}: package.json ไม่มี script "${m[1]}"`);
      }
      if (/\bnpm install\b/.test(run)) add('npm-install', `${where}: ใช้ npm install (CI ควรใช้ npm ci ให้ตรง lockfile)`);
    }
    const usesNode = (job.steps ?? []).some((s) => s.uses?.startsWith('actions/setup-node'));
    if (usesNode && !(job.steps ?? []).some((s) => /npm ci/.test(s.run ?? ''))) add('npm-ci', `${at}: ตั้ง node แล้วไม่มี npm ci`);
  }
  return problems;
}

export function checkFiles(repoRoot, files) {
  return files.map((f) => ({ file: f, problems: checkWorkflow(fs.readFileSync(path.join(repoRoot, f), 'utf8'), repoRoot, path.basename(f)) }));
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('check-workflows.mjs')) {
  const root = path.resolve(process.argv[2] ?? '..');
  let files = process.argv.slice(3);
  if (!files.length) {
    for (const d of fs.readdirSync(root).filter((n) => /^day\d+/.test(n))) {
      const ci = path.join(root, d, 'ci');
      if (fs.existsSync(ci)) for (const f of fs.readdirSync(ci).filter((n) => /^day\d+\.yml$/.test(n))) files.push(path.join(d, 'ci', f));
    }
  }
  let bad = 0;
  for (const r of checkFiles(root, files)) {
    console.log(`${r.problems.length ? 'XX' : 'OK'}  ${r.file}  (${r.problems.length} ปัญหา)`);
    for (const p of r.problems) { console.log(`      [${p.code}] ${p.msg}`); bad++; }
  }
  process.exit(bad ? 1 : 0);
}
