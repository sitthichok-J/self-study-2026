import type { NextFunction, Request, Response } from 'express';

// วันที่ 29: header ความปลอดภัยของ SSR server (ก่อนหน้านี้ server.ts ไม่ตั้งอะไรเลย)
// แยกออกจาก server.ts เพื่อให้เทสต์ได้โดยไม่ต้องเปิด server จริง
//
// CSP: 'unsafe-inline' ใน script-src ยังต้องเปิดไว้ เพราะ Angular SSR ฝัง script สำหรับ event replay
// ลงใน HTML ถ้าจะปิดต้องใช้ nonce ต่อ request (CSP_NONCE) ซึ่งยังไม่ได้ทำ จดไว้ใน README เป็น "ยังไม่แก้"
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export function securityHeaders() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    next();
  };
}
