// Day 29: ถ่ายภาพ Prometheus จาก stack ที่รันอยู่ (ต้องรัน real-run.bat ก่อน ซึ่งปล่อย stack ไว้) ภาพลง backend/notes/screenshots
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend/notes/screenshots');
const shots = [
  ['1-prometheus-rate-limited-total.png', 'http://localhost:9091/graph?g0.expr=rate_limited_total&g0.tab=1&g0.range_input=15m'],
  ['2-prometheus-requests-by-code.png', 'http://localhost:9091/graph?g0.expr=sum%20by%20(route%2Ccode)%20(http_requests_total%7Bjob%3D%22claims-api%22%7D)&g0.tab=1&g0.range_input=15m'],
];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
for (const [name, url] of shots) {
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: path.join(out, name) });
  console.log('saved', name);
}
await b.close();
