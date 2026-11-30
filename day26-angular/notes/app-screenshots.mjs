// Day 26: เก็บภาพหน้าจอแอปตอนรันกับ API ที่มีพฤติกรรมแบบ backend จริง (uuid, worker เปลี่ยนสถานะทีหลัง, ลิสต์แคช)
//   ซ้อม:  PORT=8091 WORKER_DELAY_MS=4000 LIST_TTL_MS=3000 node mock-api/real-like.mjs
//          (ที่ claim-list-ng) BACKEND_URL=http://localhost:8091 PORT=4311 node dist/claim-list-ng/server/server.mjs
//          node notes/app-screenshots.mjs [โฟลเดอร์ปลายทาง]   (รันที่ day26-angular)      ถ้าชี้ BACKEND_URL ไปที่ backend จริงก็ใช้สคริปต์เดิมเก็บภาพจริงได้
import { createRequire } from 'node:module';
// หา playwright จาก claim-list-ng/node_modules (ไฟล์นี้อยู่ใน notes/ จึง import ตรง ๆ ไม่เจอ)
const { chromium } = createRequire(import.meta.url)('../claim-list-ng/node_modules/@playwright/test');
import { randomUUID } from 'node:crypto';

const APP = process.env.APP_URL ?? 'http://localhost:4311';
const OUT = process.argv[2] ?? '.';
const ref = () => 'FAKE-S' + randomUUID().replace(/-/g, '').slice(0, 7).toUpperCase();
const create = async (amount, patient_ref = ref()) => {
  const r = await fetch(`${APP}/api/claims`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: JSON.stringify({ patient_ref, amount }) });
  return r.json();
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1.5 });
const shot = (name, opts = {}) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts });

// ข้อมูลตั้งต้น: ยอดปกติหลายใบ + ยอดเกินกำหนด + poison
const normals = []; for (const a of [150_000, 320_000, 76_000]) normals.push(await create(a));
const big = await create(9_000_000);
const poison = await create(100, 'FAKE-POISON');

// 1) เคลมใหม่ทันทีหลังสร้าง: PENDING แล้ว worker เปลี่ยนเป็น APPROVED
await page.goto(`${APP}/claims/${normals[0].id}`);
await page.locator('.d-status').waitFor();
await shot('s2-detail-pending-right-after-create', { fullPage: false, clip: { x: 0, y: 0, width: 1100, height: 420 } });
for (let i = 0; i < 20; i++) { await sleep(1000); await page.reload(); if ((await page.locator('.d-status').textContent())?.trim() === 'APPROVED') break; }
await shot('s3-detail-approved-reason-ok', { clip: { x: 0, y: 0, width: 1100, height: 420 } });

await page.goto(`${APP}/claims/${big.id}`);
for (let i = 0; i < 20 && (await page.locator('.d-status').textContent())?.trim() !== 'REJECTED'; i++) { await sleep(1000); await page.reload(); }
await shot('s4-detail-rejected-over-limit', { clip: { x: 0, y: 0, width: 1100, height: 420 } });

await page.goto(`${APP}/claims/${poison.id}`);
await sleep(7000); await page.reload();
await shot('s5-detail-poison-stays-pending', { clip: { x: 0, y: 0, width: 1100, height: 420 } });

// 2) id ผิดรูปแบบ (backend จริงตอบ 400) / uuid ที่ไม่มี (404)
await page.goto(`${APP}/claims/CLM-001`); await page.locator('.error').waitFor();
await shot('s6-detail-invalid-id-400', { clip: { x: 0, y: 0, width: 1100, height: 300 } });
await page.goto(`${APP}/claims/${randomUUID()}`); await page.locator('.error').waitFor();
await shot('s7-detail-unknown-uuid-404', { clip: { x: 0, y: 0, width: 1100, height: 300 } });

// 3) ลิสต์: id เป็น uuid, สถานะหลายแบบ (รอแคชลิสต์หมดอายุก่อน)
for (let i = 0; i < 15; i++) { await page.goto(`${APP}/claims`); const ids = await page.locator('.card-id').allTextContents(); if (ids.includes(poison.id)) break; await sleep(1000); }
await shot('s1-list-uuid-ids', { fullPage: true });
await page.getByLabel('สถานะ').selectOption('PENDING');
await page.locator('.status').first().waitFor();
await sleep(800);
await shot('s8-list-filter-pending', { fullPage: true });

// 4) สร้างผ่านฟอร์ม -> กลับหน้ารายการ (ลิสต์อาจยังไม่มีเคลมใหม่ ตามแคช) -> รีโหลดจนขึ้นใบแรก
const formRef = ref();
await page.goto(`${APP}/claims`);
await page.getByRole('button', { name: /ล็อกอิน/ }).click();
await page.getByRole('link', { name: 'สร้างเคลม', exact: true }).click();
await page.getByLabel('patient_ref').fill(formRef);
await page.getByLabel('ยอดเงิน (บาท)').fill('1234.5');
await page.getByRole('button', { name: 'ส่งเคลม' }).click();
await page.waitForURL(/\/claims$/);
await sleep(600);
await shot('s9-after-form-submit-list-may-lag', { fullPage: true });
for (let i = 0; i < 15; i++) { await page.reload(); if (((await page.locator('app-claim-card').allTextContents())[0] ?? '').includes(formRef)) break; await sleep(1000); }
await shot('s10-created-claim-first-after-cache-expiry', { fullPage: true });
await browser.close();
console.log('เก็บภาพเสร็จ ->', OUT);
