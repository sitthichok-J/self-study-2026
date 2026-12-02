import { CSP, SECURITY_HEADERS, securityHeaders } from './security-headers';

function run() {
  const headers: Record<string, string> = {};
  const res: any = { setHeader: (k: string, v: string) => ((headers[k] = v), res) };
  const next = vi.fn();
  securityHeaders()({} as any, res, next);
  return { headers, next };
}

describe('security headers (SSR server)', () => {
  it('ตั้งครบทุก header แล้วเรียก next() ครั้งเดียว', () => {
    const { headers, next } = run();
    expect(headers).toEqual(SECURITY_HEADERS);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it.each([
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'no-referrer'],
    ['Cross-Origin-Opener-Policy', 'same-origin'],
    ['Cross-Origin-Resource-Policy', 'same-origin'],
  ])('%s = %s', (name, value) => {
    expect(run().headers[name]).toBe(value);
  });

  it('Permissions-Policy ปิดอุปกรณ์ที่แอปไม่ใช้', () => {
    const pp = run().headers['Permissions-Policy'];
    for (const feature of ['camera', 'microphone', 'geolocation', 'payment', 'usb']) expect(pp).toContain(`${feature}=()`);
  });

  describe('CSP', () => {
    const directives = Object.fromEntries(CSP.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

    it('ปิดทุกอย่างเป็นค่าเริ่มต้น และห้ามฝัง/ถูกฝัง', () => {
      expect(directives['default-src']).toEqual(["'self'"]);
      expect(directives['object-src']).toEqual(["'none'"]);
      expect(directives['frame-ancestors']).toEqual(["'none'"]);
      expect(directives['base-uri']).toEqual(["'self'"]);
      expect(directives['form-action']).toEqual(["'self'"]);
    });

    it('ไม่มี wildcard, http:, https: หรือ eval ในที่ไหนเลย', () => {
      expect(CSP).not.toMatch(/(^|\s)\*(\s|;|$)/);
      expect(CSP).not.toMatch(/(^|\s)https?:(\s|;|$)/);
      expect(CSP).not.toContain('unsafe-eval');
    });

    it("script-src ยังมี 'unsafe-inline' (SSR event replay) แต่ไม่เปิดให้โหลด script จากที่อื่น", () => {
      expect(directives['script-src']).toEqual(["'self'", "'unsafe-inline'"]);
    });

    it('connect-src เป็น origin เดียวกัน (เรียก /api ผ่าน proxy เท่านั้น ไม่ยิงตรงไป backend)', () => {
      expect(directives['connect-src']).toEqual(["'self'"]);
    });

    it('baseline: CSP ทั้งบรรทัด', () => {
      expect(CSP).toMatchSnapshot();
    });
  });

  it('baseline: รายชื่อ header ทั้งหมด', () => {
    expect(Object.keys(SECURITY_HEADERS)).toMatchSnapshot();
  });
});
