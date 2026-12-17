// 模拟 @capacitor/core 原生环境：CapacitorHttp 用 Node fetch 实现（带 Cookie 罐，模拟 CapacitorCookies）
const jar = new Map();
export const Capacitor = { isNativePlatform: () => true };
export const CapacitorHttp = {
  async request({ method, url, headers = {}, data, responseType, readTimeout }) {
    const host = new URL(url).host;
    const h = { ...headers };
    if (!h.Cookie && jar.get(host)) h.Cookie = jar.get(host);
    const r = await fetch(url, { method, headers: h, body: data, signal: AbortSignal.timeout(readTimeout || 10000), redirect: 'follow' });
    const sc = r.headers.getSetCookie?.() || [];
    if (sc.length) jar.set(host, sc.map((s) => s.split(';')[0]).join('; '));
    const t = await r.text();
    const ct = r.headers.get('content-type') || '';
    let d = t;
    if (ct.includes('json') || responseType === 'json') { try { d = JSON.parse(t); } catch {} }
    // 原生层把 set-cookie 合并后返回
    const hd = Object.fromEntries(r.headers); if (sc.length) hd['Set-Cookie'] = sc.join(', ');
    return { status: r.status, data: d, headers: hd };
  },
};
