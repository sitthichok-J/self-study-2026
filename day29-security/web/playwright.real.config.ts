import { defineConfig } from '@playwright/test';

// Day 26: e2e ชุด "backend จริง" — ไม่เปิด mock เอง เปิดแค่ SSR server แล้วชี้ BACKEND_URL ไปที่ backend ที่รันอยู่แล้ว
//   backend จริง (day08-backend ผ่าน run-all.ps1 -Keep):  npm run e2e:real
//   ซ้อมกับ real-like.mjs:  PORT=8091 node ../mock-api/real-like.mjs  แล้ว  BACKEND_URL=http://localhost:8091 npm run e2e:real
// ไม่มี /__reset: ทุกเทสต์สร้างข้อมูลด้วย patient_ref ไม่ซ้ำ (FAKE-R...) และตรวจแบบสัมพัทธ์ ไม่อ้างเลข id ตายตัว
// ต้อง `npm run build` ก่อน ใช้พอร์ตแยกจากชุด mock (4310) จะได้เปิดคู่กันได้
const APP_PORT = 4311;
const BACKEND_URL = process.env['BACKEND_URL'] ?? 'http://localhost:8080';

export default defineConfig({
  testDir: './e2e-real',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0, // ไม่ retry: ถ้าเทสต์เสถียรไม่ได้ ต้องรู้ ไม่ใช่ซ่อนด้วย retry
  reporter: 'list',
  timeout: 120_000, // เทสต์ที่รอ worker (Kafka) อาจใช้เวลาหลายวินาที
  use: { baseURL: `http://localhost:${APP_PORT}`, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'node dist/claim-list-ng/server/server.mjs',
    env: { PORT: String(APP_PORT), BACKEND_URL },
    url: `http://localhost:${APP_PORT}/claims`,
    reuseExistingServer: !process.env['CI'],
  },
});
