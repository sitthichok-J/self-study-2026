import type { Request, Response } from 'express';

// วันที่ 9: ส่งต่อ /api/* ไป backend (เหมือน proxy.conf.json ของ ng serve) ใช้ตอน SSR
// แยกออกจาก server.ts เพื่อให้เทสต์ได้โดยไม่ต้องเปิด server จริง
//
// วันที่ 29: จากเดิมที่ส่งต่อทุก path/method/ขนาด body และรอ backend ไม่จำกัดเวลา
// ตอนนี้ส่งต่อเฉพาะที่ UI ใช้จริง (allowlist) และมีเพดานขนาดกับเวลา
export const FORWARD_HEADERS = ['content-type', 'accept', 'idempotency-key'];
export const ALLOWED_METHODS = ['GET', 'POST'];
export const MAX_BODY_BYTES = 1 << 20; // ตรงกับเพดานของ backend (MaxBytesReader 1 MB)
export const MAX_QUERY_LENGTH = 512;
export const UPSTREAM_TIMEOUT_MS = 10_000;

// /claims หรือ /claims/<id> เท่านั้น: id ไม่มีจุด เครื่องหมาย % หรือ / จึงไม่มีทาง ../ หรือ %2e%2e
const CLAIMS_PATH = /^\/claims(?:\/[A-Za-z0-9-]{1,64})?$/;

export function createApiProxy(backendUrl: string, fetchFn: typeof fetch = fetch, timeoutMs: number = UPSTREAM_TIMEOUT_MS) {
  return async (req: Request, res: Response): Promise<void> => {
    // ข้อมูลผู้ใช้ห้ามถูก cache ที่ browser หรือตัวกลาง ทุก response รวม error
    res.setHeader('cache-control', 'no-store');

    if (!ALLOWED_METHODS.includes(req.method)) {
      res.setHeader('allow', ALLOWED_METHODS.join(', '));
      res.status(405).json({ error: 'method_not_allowed' });
      return;
    }
    const queryAt = req.url.indexOf('?');
    const path = queryAt < 0 ? req.url : req.url.slice(0, queryAt);
    const query = queryAt < 0 ? '' : req.url.slice(queryAt);
    if (!CLAIMS_PATH.test(path) || (req.method === 'POST' && path !== '/claims')) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (query.length > MAX_QUERY_LENGTH) {
      res.status(414).json({ error: 'uri_too_long' });
      return;
    }
    const hasBody = req.method === 'POST';
    if (hasBody) {
      // ต้องรู้ขนาดล่วงหน้า (Node อ่าน body ตาม content-length เท่านั้น เกินที่บอกไม่ได้)
      const declared = req.headers['content-length'];
      if (typeof declared !== 'string' || !/^\d+$/.test(declared)) {
        res.status(411).json({ error: 'length_required' });
        return;
      }
      if (Number(declared) > MAX_BODY_BYTES) {
        res.status(413).json({ error: 'payload_too_large' });
        return;
      }
    }

    try {
      const headers: Record<string, string> = {};
      for (const name of FORWARD_HEADERS) {
        const value = req.headers[name];
        if (typeof value === 'string') headers[name] = value;
      }
      const upstream = await fetchFn(backendUrl + path + query, {
        method: req.method,
        headers,
        body: hasBody ? (req as unknown as BodyInit) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        ...(hasBody ? { duplex: 'half' } : {}),
      } as RequestInit);
      res.status(upstream.status);
      const type = upstream.headers.get('content-type');
      if (type) res.setHeader('content-type', type);
      res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') {
        res.status(504).json({ error: 'backend_timeout' });
      } else {
        res.status(502).json({ error: 'backend_unreachable' });
      }
    }
  };
}
