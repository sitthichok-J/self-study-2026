import { ALLOWED_METHODS, createApiProxy, FORWARD_HEADERS, MAX_BODY_BYTES, MAX_QUERY_LENGTH, UPSTREAM_TIMEOUT_MS } from './api-proxy';

function fakeRes() {
  const res: any = { statusCode: 0, headers: {} as Record<string, string>, body: undefined as unknown, json: undefined as unknown };
  res.status = (c: number) => ((res.statusCode = c), res);
  res.setHeader = (k: string, v: string) => ((res.headers[k] = v), res);
  res.send = (b: unknown) => ((res.body = b), res);
  res.json = (b: unknown) => ((res.json = b), res);
  return res;
}

function reply(status: number, body: string, type: string | null = 'application/json') {
  return new Response(type ? body : null, { status, headers: type ? { 'content-type': type } : {} });
}

// เรียก proxy หนึ่งครั้ง คืน fetchFn กับ res ให้เทสต์ดูว่าส่งต่อไหมและตอบอะไร
async function call(req: { method: string; url: string; headers?: Record<string, string> }, fetchFn = vi.fn(async () => reply(200, '{}'))) {
  const res = fakeRes();
  const sent = { headers: {}, ...req };
  await createApiProxy('http://be:8080', fetchFn as any)(sent as any, res);
  return { fetchFn, res, sent };
}

describe('api proxy (SSR)', () => {
  it('GET: ต่อ URL ท้ายจาก backendUrl + req.url (ตัด /api ออกแล้ว) และส่ง status/body/content-type กลับ', async () => {
    const fetchFn = vi.fn(async () => reply(200, '{"items":[]}'));
    const { res } = await call({ method: 'GET', url: '/claims?limit=11&offset=0' }, fetchFn);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://be:8080/claims?limit=11&offset=0');
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/json');
    expect(Buffer.from(res.body as Buffer).toString()).toBe('{"items":[]}');
  });

  it('ส่งต่อเฉพาะ header ที่อนุญาต (content-type, accept, idempotency-key) ไม่ส่ง cookie/authorization/content-length', async () => {
    const fetchFn = vi.fn(async () => reply(201, '{}'));
    const req = {
      method: 'POST',
      url: '/claims',
      headers: { 'content-type': 'application/json', 'content-length': '2', 'idempotency-key': 'k1', cookie: 'a=b', authorization: 'x', accept: 'application/json' },
    };
    const { sent } = await call(req, fetchFn);
    const init = (fetchFn.mock.calls[0] as unknown as [string, any])[1];
    expect(init.headers).toEqual({ 'content-type': 'application/json', accept: 'application/json', 'idempotency-key': 'k1' });
    expect(init.body).toBe(sent); // ส่ง stream ของ request ต่อไปตรง ๆ ไม่อ่านเข้า memory
    expect(init.duplex).toBe('half');
  });

  it('status ของ backend ผ่านตรง ๆ (เช่น 503 ไม่ถูกแปลง) เพื่อให้ retry interceptor ฝั่ง client ทำงานเหมือนเดิม', async () => {
    const { res } = await call({ method: 'GET', url: '/claims' }, vi.fn(async () => reply(503, 'busy', null)));
    expect(res.statusCode).toBe(503);
    expect(res.headers['content-type']).toBeUndefined();
  });

  it('backend ติดต่อไม่ได้ → 502 พร้อม JSON (ไม่เอาข้อความ error จริงไปบอก client)', async () => {
    const { res } = await call({ method: 'GET', url: '/claims' }, vi.fn(async () => { throw new Error('ECONNREFUSED 10.1.2.3:8080'); }));
    expect(res.statusCode).toBe(502);
    expect(res.json).toEqual({ error: 'backend_unreachable' });
  });

  it('baseline: รายการ header ที่ส่งต่อ', () => {
    expect(FORWARD_HEADERS).toMatchSnapshot();
  });
});

describe('api proxy: allowlist ของ path และ method (วันที่ 29)', () => {
  it.each(['GET /claims', 'GET /claims/3f2a-bc12', 'GET /claims?status=PENDING&limit=11', 'POST /claims'])('ส่งต่อ %s', async (what) => {
    const [method, url] = what.split(' ');
    const { fetchFn, res } = await call({ method, url, headers: { 'content-length': '2' } });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
  });

  it.each([
    '/healthz', '/readyz', '/metrics', '/', '/admin', '/claimsx', '/claims/', '/claims//x', '/claims/a/b',
    '/claims/../healthz', '/claims/%2e%2e/healthz', '/claims/..%2fhealthz', '/claims/a.b', '/claims/a\\b', '/claims/a b',
    '/claims/' + 'a'.repeat(65), '//evil.example/claims', '/CLAIMS',
  ])('ไม่ส่งต่อ path %s (404 และไม่เรียก backend)', async (url) => {
    const { fetchFn, res } = await call({ method: 'GET', url });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(404);
    expect(res.json).toEqual({ error: 'not_found' });
  });

  it('POST ไปที่ /claims/<id> ไม่ได้ (backend ไม่มี route นี้)', async () => {
    const { fetchFn, res } = await call({ method: 'POST', url: '/claims/abc', headers: { 'content-length': '2' } });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(404);
  });

  it.each(['PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE', 'get'])('method %s → 405 และไม่เรียก backend', async (method) => {
    const { fetchFn, res } = await call({ method, url: '/claims' });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(405);
    expect(res.headers['allow']).toBe('GET, POST');
  });

  it('query string ยาวเกินเพดาน → 414', async () => {
    const ok = await call({ method: 'GET', url: '/claims?' + 'a'.repeat(MAX_QUERY_LENGTH - 1) });
    expect(ok.res.statusCode).toBe(200);
    const long = await call({ method: 'GET', url: '/claims?' + 'a'.repeat(MAX_QUERY_LENGTH) });
    expect(long.fetchFn).not.toHaveBeenCalled();
    expect(long.res.statusCode).toBe(414);
  });

  it('ทุก response (ทั้งสำเร็จและ error) ห้าม cache', async () => {
    for (const req of [
      { method: 'GET', url: '/claims' },
      { method: 'GET', url: '/healthz' },
      { method: 'PUT', url: '/claims' },
      { method: 'POST', url: '/claims' },
    ]) {
      expect((await call(req)).res.headers['cache-control']).toBe('no-store');
    }
    const failing = await call({ method: 'GET', url: '/claims' }, vi.fn(async () => { throw new Error('x'); }));
    expect(failing.res.headers['cache-control']).toBe('no-store');
  });
});

describe('api proxy: ขนาด body (วันที่ 29)', () => {
  it('POST ที่ไม่บอก content-length (เช่น chunked) → 411 ไม่เรียก backend', async () => {
    const { fetchFn, res } = await call({ method: 'POST', url: '/claims' });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(411);
  });

  it.each(['abc', '-1', '1.5', '', '0x10', '1e3'])('content-length "%s" ใช้ไม่ได้ → 411', async (cl) => {
    const { fetchFn, res } = await call({ method: 'POST', url: '/claims', headers: { 'content-length': cl } });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(411);
  });

  it('เกิน 1 MB → 413, เท่ากับ 1 MB พอดีผ่าน', async () => {
    const big = await call({ method: 'POST', url: '/claims', headers: { 'content-length': String(MAX_BODY_BYTES + 1) } });
    expect(big.fetchFn).not.toHaveBeenCalled();
    expect(big.res.statusCode).toBe(413);
    expect(big.res.json).toEqual({ error: 'payload_too_large' });
    const edge = await call({ method: 'POST', url: '/claims', headers: { 'content-length': String(MAX_BODY_BYTES) } });
    expect(edge.fetchFn).toHaveBeenCalledTimes(1);
  });

  it('GET ไม่ต้องมี content-length', async () => {
    expect((await call({ method: 'GET', url: '/claims' })).res.statusCode).toBe(200);
  });
});

describe('api proxy: เวลารอ backend (วันที่ 29)', () => {
  it('ส่ง AbortSignal ที่หมดเวลาไปกับทุก request', async () => {
    const { fetchFn } = await call({ method: 'GET', url: '/claims' });
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal!.aborted).toBe(false);
  });

  it('เพดานเวลาที่ตั้งไว้ใช้จริง: fetch ที่ค้างถูกตัดเมื่อครบเวลา', async () => {
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_ok, fail) => {
      init.signal!.addEventListener('abort', () => fail(init.signal!.reason));
    }));
    const res = fakeRes();
    await createApiProxy('http://be', hang as any, 20)({ method: 'GET', url: '/claims', headers: {} } as any, res);
    expect(res.statusCode).toBe(504);
    expect(res.json).toEqual({ error: 'backend_timeout' });
  });

  it('timeout ต่างจาก backend ล่ม: 504 กับ 502', async () => {
    const timeout = Object.assign(new Error('t'), { name: 'TimeoutError' });
    expect((await call({ method: 'GET', url: '/claims' }, vi.fn(async () => { throw timeout; }))).res.statusCode).toBe(504);
    expect((await call({ method: 'GET', url: '/claims' }, vi.fn(async () => { throw new Error('boom'); }))).res.statusCode).toBe(502);
  });

  it('baseline: เพดานและ allowlist ที่ใช้อยู่', () => {
    expect({ ALLOWED_METHODS, MAX_BODY_BYTES, MAX_QUERY_LENGTH, UPSTREAM_TIMEOUT_MS }).toMatchSnapshot();
  });
});
