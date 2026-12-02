import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// เวลารอสูงสุดของสิ่งที่ backend ทำทีหลัง: worker (Kafka) เปลี่ยนสถานะ และลิสต์แคช 10 วินาที (ปรับได้ด้วย env)
const WAIT_MS = Number(process.env['REAL_WAIT_MS'] ?? 60_000);
const ref = () => 'FAKE-R' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();

// สร้างเคลมผ่าน SSR server (/api -> backend) เหมือนที่เบราว์เซอร์ทำ
async function createClaim(request: APIRequestContext, amount: number, patientRef = ref()) {
  const res = await request.post('/api/claims', { data: { patient_ref: patientRef, amount }, headers: { 'Idempotency-Key': randomUUID() } });
  expect(res.status(), await res.text()).toBe(201);
  const claim = (await res.json()) as { id: string; patient_ref: string; status: string };
  return claim;
}

// รีโหลดทีละรอบจนเงื่อนไขเป็นจริง (ลิสต์/detail อาจล้าหลังจากแคชของ backend)
async function reloadUntil(page: Page, check: () => Promise<boolean>) {
  await expect
    .poll(
      async () => {
        await page.reload();
        return check();
      },
      { timeout: WAIT_MS, intervals: [1000, 2000, 2000] },
    )
    .toBe(true);
}

test.describe('กับ backend จริง (หรือ real-like)', () => {
  test('SSR: HTML ดิบของ /claims มีเคลมที่เพิ่งสร้างและ ng-state (รอจนลิสต์แคชของ backend หมดอายุ)', async ({ request }) => {
    const c = await createClaim(request, 150_000);
    // ลิสต์แคชใน backend 10 วินาที: ตอนเพิ่งสร้าง HTML อาจยังไม่มีใบนี้ (หรือว่างเปล่าถ้าแคชเก็บตอนยังไม่มีข้อมูล) จึงรอ ไม่ assert ทันที
    let html = '';
    await expect
      .poll(
        async () => {
          html = await (await request.get('/claims')).text();
          return html.includes(c.id);
        },
        { timeout: WAIT_MS, intervals: [1000, 2000, 2000] },
      )
      .toBe(true);
    expect(html.match(/<app-claim-card/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(html).toContain('id="ng-state"');
  });

  test('สร้างเคลมผ่านฟอร์ม: กลับหน้ารายการ และเคลมใหม่ขึ้นใบแรก (อาจช้าตามแคชลิสต์)', async ({ page }) => {
    const patientRef = ref();
    await page.goto('/claims');
    await page.getByRole('button', { name: /ล็อกอิน/ }).click();
    await page.getByRole('link', { name: 'สร้างเคลม', exact: true }).click();
    await page.getByLabel('patient_ref').fill(patientRef);
    await page.getByLabel('ยอดเงิน (บาท)').fill('1234.5');
    await page.getByRole('button', { name: 'ส่งเคลม' }).click();
    await expect(page).toHaveURL(/\/claims$/);
    // ห้ามใช้ locator.first().textContent() ตรงนี้: ถ้าลิสต์ยังว่าง มันรอจน timeout ทั้งเทสต์ (เจอจริงในรอบแรก) ใช้ allTextContents ที่คืน [] ทันที
    await reloadUntil(page, async () => ((await page.locator('app-claim-card').allTextContents())[0] ?? '').includes(patientRef));
  });

  test('detail: เคลมใหม่เป็น PENDING หรือ APPROVED แล้วลงเอยที่ APPROVED เหตุผล ok', async ({ request, page }) => {
    const c = await createClaim(request, 150_000);
    await page.goto(`/claims/${c.id}`);
    await expect(page.locator('.d-id')).toHaveText(c.id);
    expect(['PENDING', 'APPROVED']).toContain((await page.locator('.d-status').textContent())?.trim());
    await reloadUntil(page, async () => ((await page.locator('.d-status').allTextContents())[0] ?? '').trim() === 'APPROVED');
    await expect(page.locator('.d-reason')).toHaveText('ok');
  });

  test('detail: ยอดเกิน 5,000,000 สตางค์ ลงเอยที่ REJECTED เหตุผล over_limit', async ({ request, page }) => {
    const c = await createClaim(request, 9_000_000);
    await page.goto(`/claims/${c.id}`);
    await reloadUntil(page, async () => ((await page.locator('.d-status').allTextContents())[0] ?? '').trim() === 'REJECTED');
    await expect(page.locator('.d-reason')).toHaveText('over_limit');
  });

  test('FAKE-POISON ค้าง PENDING (worker ส่งเข้า DLQ ไม่เปลี่ยนสถานะ)', async ({ request, page }) => {
    test.setTimeout(WAIT_MS + 60_000);
    const c = await createClaim(request, 100, 'FAKE-POISON');
    await page.goto(`/claims/${c.id}`);
    // ให้เวลา worker ลองซ้ำ (เทียบกับกรณีปกติที่เปลี่ยนภายในไม่กี่วินาที) แล้วยังต้องเป็น PENDING
    await page.waitForTimeout(Math.min(WAIT_MS, 15_000));
    await page.reload();
    await expect(page.locator('.d-status')).toHaveText('PENDING');
  });

  test('id ที่ไม่ใช่ uuid: backend ตอบ 400 หน้าแสดง "รหัสเคลมไม่ถูกต้อง"', async ({ page }) => {
    await page.goto('/claims/CLM-001');
    await expect(page.locator('.error')).toContainText('รหัสเคลมไม่ถูกต้อง');
  });

  test('uuid ที่ไม่มีอยู่: backend ตอบ 404 หน้าแสดง "ไม่พบเคลมนี้"', async ({ page }) => {
    await page.goto(`/claims/${randomUUID()}`);
    await expect(page.locator('.error')).toContainText('ไม่พบเคลมนี้');
  });

  test('กรองสถานะ PENDING: เห็น FAKE-POISON ที่ค้างอยู่ และทุกใบเป็น PENDING', async ({ request, page }) => {
    const poison = await createClaim(request, 100, 'FAKE-POISON');
    await page.goto('/claims');
    await page.getByLabel('สถานะ').selectOption('PENDING');
    await reloadUntil(page, async () => {
      // reload รีเซ็ตตัวกรอง จึงเลือกใหม่ทุกรอบ
      await page.getByLabel('สถานะ').selectOption('PENDING');
      await expect
        .poll(async () => (await page.locator('.status').allTextContents()).length)
        .toBeGreaterThan(0);
      const badges = (await page.locator('.status').allTextContents()).map((b) => b.trim());
      const ids = await page.locator('.card-id').allTextContents();
      return badges.every((b) => b === 'PENDING') && ids.includes(poison.id);
    });
  });
});
