import { test, expect } from './fixtures';

// Day 29: ตรวจกับ server จริง (SSR + proxy + mock API) ว่า header และ proxy ทำงานตามที่เทสต์หน่วยบอก
// และที่สำคัญคือ CSP ที่เข้มแล้ว "ไม่ทำให้หน้าพัง" (hydration, ปุ่มกดได้, ไม่มี violation)

test.describe('security headers', () => {
  test('หน้า HTML มี header ครบ และไม่เปิดเผย x-powered-by', async ({ request, api }) => {
    void api;
    const res = await request.get('/claims');
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-frame-options']).toBe('DENY');
    expect(h['referrer-policy']).toBe('no-referrer');
    expect(h['content-security-policy']).toContain("default-src 'self'");
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['content-security-policy']).toContain("object-src 'none'");
    expect(h['permissions-policy']).toBeTruthy();
    expect(h['x-powered-by']).toBeUndefined();
  });

  test('คำตอบของ /api ก็มี header เดียวกัน และห้าม cache', async ({ request, api }) => {
    void api;
    const res = await request.get('/api/claims?limit=1');
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toBe('no-store');
    expect(res.headers()['x-content-type-options']).toBe('nosniff');
    expect(res.headers()['content-security-policy']).toBeTruthy();
  });

  test('CSP เข้มแล้วหน้ายังทำงาน: hydrate ได้, กดถัดไปได้, ไม่มี violation และไม่มี console error', async ({ page, api }) => {
    void api;
    const problems: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(`console: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        (window as unknown as { __csp: string[] }).__csp ??= [];
        (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`);
      });
    });
    await page.goto('/claims');
    await page.getByRole('button', { name: /ถัดไป/ }).click();
    await expect(page.getByText('หน้า 2')).toBeVisible();
    const violations = await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
    expect(violations).toEqual([]);
    expect(problems).toEqual([]);
  });
});

test.describe('proxy /api', () => {
  test('path ที่ไม่อยู่ใน allowlist ไม่ถูกส่งต่อ (healthz, metrics, path แปลก)', async ({ request, api }) => {
    void api;
    for (const p of ['/api/healthz', '/api/metrics', '/api/claims/../healthz', '/api/admin', '/api/claims/a/b']) {
      const res = await request.get(p);
      expect(res.status(), p).toBe(404);
      expect(res.headers()['cache-control'], p).toBe('no-store');
    }
  });

  test('method ที่ไม่รองรับได้ 405 พร้อม Allow', async ({ request, api }) => {
    void api;
    const res = await request.delete('/api/claims');
    expect(res.status()).toBe(405);
    expect(res.headers()['allow']).toContain('GET');
  });

  test('POST ที่ body เกิน 1 MiB ถูกปฏิเสธ 413 ก่อนถึง backend', async ({ request, api }) => {
    void api;
    const res = await request.post('/api/claims', {
      headers: { 'content-type': 'application/json' },
      data: JSON.stringify({ patient_ref: 'FAKE-AB12', amount: 1, pad: 'x'.repeat(1_100_000) }),
    });
    expect(res.status()).toBe(413);
  });

  test('query string ยาวเกิน 512 ตัวอักษรได้ 414', async ({ request, api }) => {
    void api;
    const res = await request.get(`/api/claims?q=${'a'.repeat(600)}`);
    expect(res.status()).toBe(414);
  });

  test('ไม่ส่ง Authorization/Cookie ของ browser ต่อไปยัง backend', async ({ request, api }) => {
    void api;
    // mock-api ไม่สะท้อน header กลับ จึงตรวจแค่ว่าคำขอที่แนบมาไม่ทำให้ proxy พัง และตอบปกติ
    // (การไม่ส่งต่อ ตรวจละเอียดในเทสต์หน่วย api-proxy.spec.ts ด้วย fetch ปลอมที่ดู header ที่ถูกส่งออก)
    const res = await request.get('/api/claims?limit=1', {
      headers: { authorization: 'Bearer should-not-be-forwarded', cookie: 'sid=secret' },
    });
    expect(res.status()).toBe(200);
  });
});
