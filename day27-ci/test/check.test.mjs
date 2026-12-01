import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkWorkflow } from '../check-workflows.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const good = fs.readFileSync(path.join(here, 'good-day26.yml'), 'utf8');

// repo จำลอง: มีโฟลเดอร์/lockfile/scripts ที่ workflow อ้างถึง
const fx = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-'));
const wd = path.join(fx, 'day26-angular/claim-list-ng');
fs.mkdirSync(wd, { recursive: true });
fs.writeFileSync(path.join(wd, 'package-lock.json'), '{}');
fs.writeFileSync(path.join(wd, 'package.json'), JSON.stringify({ scripts: { 'test:ci': 'x', build: 'x', 'ci:e2e': 'x', e2e: 'x' } }));
const codes = (text, name = 'day26.yml') => checkWorkflow(text, fx, name).map((p) => p.code).sort();

test('workflow ปกติ ไม่มีปัญหา', () => assert.deepEqual(codes(good), []));

test('yaml พัง / ว่าง', () => {
  assert.deepEqual(codes('a: [1, 2'), ['yaml']);
  assert.deepEqual(codes(''), ['yaml']);
});

const mutations = [
  ['ไม่มี paths ของตัวเอง', (t) => t.replaceAll(', ".github/workflows/day26.yml"', ''), 'paths-self'],
  ['paths ไม่ครอบโฟลเดอร์', (t) => t.replaceAll('"day26-angular/**"', '"other/**"'), 'paths-dir'],
  ['ไม่มี workflow_dispatch', (t) => t.replace('  workflow_dispatch:\n', ''), 'dispatch'],
  ['ไม่มี permissions', (t) => t.replace('permissions:\n  contents: read', 'permissions:\n  contents: write'), 'permissions'],
  ['ไม่มี timeout', (t) => t.replace('    timeout-minutes: 20\n', ''), 'timeout'],
  ['working-directory ผิด', (t) => t.replace('working-directory: day26-angular/claim-list-ng', 'working-directory: day26-angular/nope'), 'workdir'],
  ['cache path ผิด', (t) => t.replace('cache-dependency-path: day26-angular/claim-list-ng/package-lock.json', 'cache-dependency-path: day26-angular/package-lock.json'), 'cache-path'],
  ['action ไม่ pin', (t) => t.replace('actions/checkout@v4', 'actions/checkout@main'), 'action-pin'],
  ['script ไม่มีใน package.json', (t) => t.replace('npm run test:ci', 'npm run test:nope'), 'npm-script'],
  ['รัน playwright ก่อนติดตั้ง chromium', (t) => t.replace('      - run: npx playwright install --with-deps chromium\n', ''), 'playwright-install'],
  ['ใช้ npm install แทน npm ci', (t) => t.replace('- run: npm ci', '- run: npm install'), 'npm-install'],
  ['upload path อยู่นอกโฟลเดอร์', (t) => t.replace('path: day26-angular/claim-list-ng/test-results', 'path: elsewhere/test-results'), 'artifact-path'],
];
for (const [name, mutate, code] of mutations) {
  test(`จับได้: ${name}`, () => {
    const t = mutate(good);
    assert.notEqual(t, good, 'mutation ต้องเปลี่ยนข้อความจริง');
    assert.ok(codes(t).includes(code), `ต้องมี ${code} แต่ได้ ${codes(t)}`);
  });
}

test('ไฟล์ชื่ออื่น: paths-self ต้องใช้ชื่อไฟล์จริง', () => {
  assert.ok(codes(good, 'day99.yml').includes('paths-self'));
});

// baseline: ผลตรวจ workflow จริงใน repo (ทุก day*/ci/day*.yml และ .github/workflows/*.yml) ต้องตรงกับ snapshot
// ถ้าเปลี่ยนใจให้ผลต่างไป รัน npm run test:update แล้วดู diff ของ test/__snapshots__/baseline.json ก่อน commit
test('baseline: ผลตรวจ workflow จริงของ repo', () => {
  const root = path.resolve(here, '../..');
  const files = [];
  for (const d of fs.readdirSync(root).filter((n) => /^day\d+/.test(n))) {
    const ci = path.join(root, d, 'ci');
    if (fs.existsSync(ci)) for (const f of fs.readdirSync(ci).filter((n) => /^day\d+\.yml$/.test(n))) files.push(`${d}/ci/${f}`);
  }
  const gh = path.join(root, '.github/workflows');
  if (fs.existsSync(gh)) for (const f of fs.readdirSync(gh).filter((n) => n.endsWith('.yml'))) files.push(`.github/workflows/${f}`);
  const got = {};
  for (const f of files.sort()) got[f] = checkWorkflow(fs.readFileSync(path.join(root, f), 'utf8'), root, path.basename(f)).map((p) => p.code).sort();
  const snap = path.join(here, '__snapshots__/baseline.json');
  if (process.env.UPDATE_SNAPSHOT || !fs.existsSync(snap)) {
    fs.mkdirSync(path.dirname(snap), { recursive: true });
    fs.writeFileSync(snap, JSON.stringify(got, null, 2) + '\n');
  }
  assert.deepEqual(got, JSON.parse(fs.readFileSync(snap, 'utf8')));
});

test('สำเนาใน day*/ci ต้องเหมือนไฟล์ใน .github/workflows (ถ้ามีทั้งสองที่)', () => {
  const root = path.resolve(here, '../..');
  const diffs = [];
  for (const d of fs.readdirSync(root).filter((n) => /^day\d+/.test(n))) {
    const ci = path.join(root, d, 'ci');
    if (!fs.existsSync(ci)) continue;
    for (const f of fs.readdirSync(ci).filter((n) => /^day\d+\.yml$/.test(n))) {
      const gh = path.join(root, '.github/workflows', f);
      if (fs.existsSync(gh) && fs.readFileSync(gh, 'utf8').replace(/\r\n/g, '\n') !== fs.readFileSync(path.join(ci, f), 'utf8').replace(/\r\n/g, '\n')) diffs.push(f);
    }
  }
  assert.deepEqual(diffs, []);
});
