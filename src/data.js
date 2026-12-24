import { qweatherHours } from './qweather-hours.mjs';
// 数据层：在手机端直接请求各数据源（用户自己的网络/IP），只有 Apple（DuckDuckGo）走服务器中转。
// 所有请求经 CapacitorHttp（原生 OkHttp），可以自定义 UA/Cookie、无 CORS 限制。
import { CapacitorHttp, Capacitor } from '@capacitor/core';

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const XM = 'https://weatherapi.market.xiaomi.com/wtr-v3';
const XM_AUTH = 'appKey=weather20151024&sign=zUFJoAR2ZVrDy1vF3D07';
export const SERVER = 'https://weather-agg.vercel.app';
const native = Capacitor.isNativePlatform();

// ---------- HTTP ----------
async function http(method, url, { headers = {}, data, timeout = 10000, text = false } = {}) {
  if (native) {
    const r = await CapacitorHttp.request({
      method, url, headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9', ...headers },
      data, connectTimeout: timeout, readTimeout: timeout, responseType: text ? 'text' : 'json',
    });
    if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
    let d = r.data;
    if (!text && typeof d === 'string') { try { d = JSON.parse(d); } catch {} }
    return { data: d, headers: r.headers || {} };
  }
  // 浏览器调试：走服务器
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), timeout);
  const r = await fetch(url, { method, headers, body: typeof data === 'string' ? data : data ? JSON.stringify(data) : undefined, signal: ctl.signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { data: text ? await r.text() : await r.json(), headers: Object.fromEntries(r.headers) };
}
const getJSON = (url, o) => http('GET', url, o).then((r) => r.data);
const getText = (url, o) => http('GET', url, { ...o, text: true }).then((r) => r.data);

// ---------- 工具 ----------
const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
export const ymd = (ms, sh) => new Date(ms + sh * 1000).toISOString().slice(0, 10);
export const ymdh = (ms, sh) => new Date(ms + sh * 1000).toISOString().slice(0, 13) + ':00';
const strip = (s = '') => String(s).replace(/(特别行政区|自治区|自治州|新区|市|区|县|省)$/u, '');
export function distKm(a, b, c, d) {
  const R = 6371, t = Math.PI / 180;
  const x = Math.sin(((c - a) * t) / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(((d - b) * t) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 天气现象 ----------
const XM_CODE = { 0: '晴', 1: '多云', 2: '阴', 3: '阵雨', 4: '雷阵雨', 5: '雷阵雨伴冰雹', 6: '雨夹雪', 7: '小雨', 8: '中雨', 9: '大雨', 10: '暴雨', 11: '大暴雨', 12: '特大暴雨', 13: '阵雪', 14: '小雪', 15: '中雪', 16: '大雪', 17: '暴雪', 18: '雾', 19: '冻雨', 20: '沙尘暴', 21: '小到中雨', 22: '中到大雨', 23: '大到暴雨', 24: '暴雨到大暴雨', 25: '大暴雨到特大暴雨', 26: '小到中雪', 27: '中到大雪', 28: '大到暴雪', 29: '浮尘', 30: '扬沙', 31: '强沙尘暴', 32: '浓雾', 49: '强浓雾', 53: '霾', 54: '中度霾', 55: '重度霾', 56: '严重霾', 57: '大雾', 58: '特强浓雾', 301: '雨', 302: '雪' };
const CY_SKY = { CLEAR_DAY: '晴', CLEAR_NIGHT: '晴', PARTLY_CLOUDY_DAY: '多云', PARTLY_CLOUDY_NIGHT: '多云', CLOUDY: '阴', LIGHT_HAZE: '轻度霾', MODERATE_HAZE: '中度霾', HEAVY_HAZE: '重度霾', LIGHT_RAIN: '小雨', MODERATE_RAIN: '中雨', HEAVY_RAIN: '大雨', STORM_RAIN: '暴雨', FOG: '雾', LIGHT_SNOW: '小雪', MODERATE_SNOW: '中雪', HEAVY_SNOW: '大雪', STORM_SNOW: '暴雪', DUST: '浮尘', SAND: '沙尘', WIND: '大风' };
const APPLE = { Clear: '晴', MostlyClear: '晴', PartlyCloudy: '多云', MostlyCloudy: '多云', Cloudy: '阴', Foggy: '雾', Haze: '霾', Smoky: '霾', Breezy: '微风', Windy: '大风', Drizzle: '小雨', Rain: '雨', HeavyRain: '大雨', Showers: '阵雨', ScatteredShowers: '阵雨', Thunderstorms: '雷阵雨', IsolatedThunderstorms: '雷阵雨', ScatteredThunderstorms: '雷阵雨', StrongStorms: '强雷暴', Snow: '雪', HeavySnow: '大雪', Flurries: '小雪', SnowShowers: '阵雪', ScatteredSnowShowers: '阵雪', Sleet: '雨夹雪', FreezingRain: '冻雨', FreezingDrizzle: '冻雨', MixedRainAndSnow: '雨夹雪', MixedRainAndSleet: '雨夹雪', MixedSnowAndSleet: '雨夹雪', Blizzard: '暴雪', BlowingSnow: '大雪', Hail: '冰雹', Hot: '晴', Frigid: '晴', SunShowers: '阵雨', SunFlurries: '阵雪', BlowingDust: '扬沙', Dust: '浮尘', TropicalStorm: '台风', Hurricane: '台风' };
const QW_ICON = { 100: '晴', 101: '多云', 102: '少云', 103: '晴间多云', 104: '阴', 150: '晴', 151: '多云', 152: '少云', 153: '晴间多云', 300: '阵雨', 301: '强阵雨', 302: '雷阵雨', 303: '强雷阵雨', 304: '雷阵雨伴冰雹', 305: '小雨', 306: '中雨', 307: '大雨', 308: '极端降雨', 309: '毛毛雨', 310: '暴雨', 311: '大暴雨', 312: '特大暴雨', 313: '冻雨', 314: '小到中雨', 315: '中到大雨', 316: '大到暴雨', 317: '暴雨到大暴雨', 318: '大暴雨到特大暴雨', 350: '阵雨', 351: '强阵雨', 399: '雨', 400: '小雪', 401: '中雪', 402: '大雪', 403: '暴雪', 404: '雨夹雪', 405: '雨雪天气', 406: '阵雨夹雪', 407: '阵雪', 408: '小到中雪', 409: '中到大雪', 410: '大到暴雪', 456: '阵雨夹雪', 457: '阵雪', 499: '雪', 500: '薄雾', 501: '雾', 502: '霾', 503: '扬沙', 504: '浮尘', 507: '沙尘暴', 508: '强沙尘暴', 509: '浓雾', 510: '强浓雾', 511: '中度霾', 512: '重度霾', 513: '严重霾', 514: '大雾', 515: '特强浓雾', 900: '热', 901: '冷' };

// ---------- 地点（小米城市库） ----------
function xmLoc(x) {
  const aff = (x.affiliation || '').split(',').map((s) => s.trim());
  return {
    key: x.locationKey || x.key, name: x.name,
    prov: aff.length > 1 ? aff[0] : x.name, country: aff[aff.length - 1] || '',
    affiliation: x.affiliation, lat: Number(x.latitude), lon: Number(x.longitude), shift: x.timeZoneShift ?? 28800,
  };
}
export async function searchCity(q) {
  const d = await getJSON(native ? `${XM}/location/city/search?name=${encodeURIComponent(q)}&locale=zh_cn&isGlobal=true&${XM_AUTH}` : `${SERVER}/api/search?q=${encodeURIComponent(q)}`);
  return native ? (Array.isArray(d) ? d : []).map(xmLoc) : d;
}
export async function geoCity(lat, lon) {
  const d = await getJSON(native ? `${XM}/location/city/geo?latitude=${lat}&longitude=${lon}&locale=zh_cn&isGlobal=true&${XM_AUTH}` : `${SERVER}/api/geo?lat=${lat}&lon=${lon}`);
  return native ? (Array.isArray(d) ? d : []).map(xmLoc) : d;
}
export async function hotCities() {
  try { const d = await getJSON(`${XM}/location/city/hots?locale=zh_cn&isGlobal=true&${XM_AUTH}`); return (d || []).map(xmLoc).filter((l) => l.key); } catch { return []; }
}

// ---------- 和风（官网页面） ----------
async function srcQweather(loc) {
  const id = String(loc.key).replace(/^weathercn:/, '');
  const h = await getText(`https://www.qweather.com/weather/x-${id}.html`);
  const today = ymd(Date.now(), loc.shift), ty = Number(today.slice(0, 4));
  const daily = [];
  for (const row of h.match(/city-forecast-tabs__row.*?<\/a>/gs) || []) {
    const md = /(\d+)月(\d+)日/.exec(row), ic = /202106d\/(\d+)\.png/.exec(row);
    const t = [...row.matchAll(/<span class="temp[^"]*">(-?\d+)°<\/span>/g)].map((x) => Number(x[1]));
    if (!md || t.length < 2) continue;
    let y = ty; const p2 = (s) => s.padStart(2, '0');
    const diff = (Date.parse(`${y}-${p2(md[1])}-${p2(md[2])}`) - Date.parse(today)) / 864e5;
    if (diff < -180) y++; else if (diff > 180) y--;
    daily.push({ date: `${y}-${p2(md[1])}-${p2(md[2])}`, max: t[0], min: t[1], day: ic ? QW_ICON[ic[1]] ?? null : null, night: null, pop: null });
  }
  if (!daily.length) throw new Error('页面解析失败');
  const cur = /current-live__item">\s*<p>(-?\d+)°<\/p>\s*<p>([^<]*)<\/p>/s.exec(h);
  const g = (re) => { const m = re.exec(h); return m ? m[1] : null; };
  return {
    current: { temp: cur ? +cur[1] : null, text: cur ? cur[2].trim() : null, humidity: num(g(/<p>(\d+)%<\/p>\s*<p>相对湿度/)), feels: num(g(/<p>(-?\d+)°<\/p>\s*<p>体感温度/)) },
    daily, hourly: qweatherHours(h, QW_ICON, loc.shift), note: g(/current-abstract">\s*([^<]*?)\s*<\/div>/s) || '',
  };
}

// ---------- 彩云（H5 通道：ticket 与本机 IP+UA 绑定，手机直连可长期复用） ----------
let cyTicket = null;
async function cyRefresh() {
  const r = await http('GET', 'https://h5.caiyunapp.com/h5', { text: true });
  const sc = Object.entries(r.headers).filter(([k]) => k.toLowerCase() === 'set-cookie').map(([, v]) => v).join(',');
  const m = /ticket=[^;,]+/.exec(sc);
  // 原生层 CapacitorCookies 会自动保存/携带 Cookie；响应头里拿不到时依赖它
  cyTicket = m ? m[0] : 'jar';
}
async function srcCaiyun(loc) {
  let d;
  if (native) {
    const body = JSON.stringify({ url: `https://api.caiyunapp.com/v2.5/<t2.5>/${loc.lon},${loc.lat}/weather?dailysteps=15&hourlysteps=48&alert=true` });
    for (let i = 0; i < 2; i++) {
      if (!cyTicket) await cyRefresh();
      try {
        d = (await http('POST', 'https://h5.caiyunapp.com/api/', { data: body, headers: { 'Content-Type': 'application/json', ...(cyTicket !== 'jar' ? { Cookie: cyTicket } : {}), Origin: 'https://h5.caiyunapp.com', Referer: 'https://h5.caiyunapp.com/h5' } })).data;
        break;
      } catch (e) { if (i) throw e; cyTicket = null; }
    }
  }
  if (d?.status !== 'ok') return serverSource('caiyun', loc); // 直连失败回落服务器
  const res = d.result, dl = res.daily, hr = res.hourly, rt = res.realtime;
  const daily = dl.temperature.map((t, i) => ({
    date: t.date.slice(0, 10), max: t.max, min: t.min,
    day: CY_SKY[dl.skycon_08h_20h?.[i]?.value] ?? CY_SKY[dl.skycon[i]?.value] ?? null,
    night: CY_SKY[dl.skycon_20h_32h?.[i]?.value] ?? null,
    pop: dl.precipitation?.[i]?.probability ?? null,
    sunrise: dl.astro?.[i]?.sunrise?.time, sunset: dl.astro?.[i]?.sunset?.time,
    aqi: dl.air_quality?.aqi?.[i]?.avg?.chn ?? null,
  }));
  const hourly = hr.temperature.map((t, i) => ({
    time: t.datetime.slice(0, 13) + ':00', temp: t.value, text: CY_SKY[hr.skycon[i]?.value] ?? null,
    pop: hr.precipitation?.[i]?.probability ?? null, precip: hr.precipitation?.[i]?.value ?? null,
    aqi: hr.air_quality?.aqi?.[i]?.value?.chn ?? null, wind: hr.wind?.[i]?.speed ?? null,
  }));
  const li = dl.life_index || {};
  const pickLi = (k) => li[k]?.[0]?.desc || null;
  return {
    current: {
      temp: rt.temperature, text: CY_SKY[rt.skycon] ?? null, feels: rt.apparent_temperature,
      humidity: rt.humidity != null ? Math.round(rt.humidity * 100) : null,
      wind: rt.wind?.speed ?? null, windDir: rt.wind?.direction ?? null,
      pressure: rt.pressure != null ? Math.round(rt.pressure / 100) : null, visibility: rt.visibility ?? null,
      aqi: rt.air_quality?.aqi?.chn ?? null, aqiText: rt.air_quality?.description?.chn ?? null,
      pm25: rt.air_quality?.pm25 ?? null, uv: rt.life_index?.ultraviolet?.desc ?? null, comfort: rt.life_index?.comfort?.desc ?? null,
    },
    daily, hourly,
    minutely: { text: res.minutely?.description || '', precip: res.minutely?.precipitation_2h || [], prob: res.minutely?.probability || [] },
    alerts: (res.alert?.content || []).map((a) => ({ title: a.title, text: a.description, code: a.code, source: a.source, time: a.pubtimestamp })),
    life: { 穿衣: pickLi('dressing'), 紫外线: pickLi('ultraviolet'), 洗车: pickLi('carWashing'), 舒适度: pickLi('comfort'), 感冒: pickLi('coldRisk') },
    note: res.forecast_keypoint || '',
  };
}

// ---------- 墨迹（H5 接口；偶发卡住返回空数据，用对冲请求） ----------
const mjPost = async (url, body, form) => (await http('POST', url, { data: body, timeout: 9000, headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'text/plain;charset=UTF-8' } })).data;
const mjCity = new Map();
async function mjSearch(name, loc) {
  const s = await mjPost('https://ssch.api.moji.com/citymanage/json/h5/searchCity', 'keyWord=' + encodeURIComponent(name), true);
  let best = null, bd = 1e9;
  for (const c of (s.city_list || []).filter((c) => strip(c.name) === strip(name) || strip(c.localName) === strip(name))) {
    const d = distKm(loc.lat, loc.lon, +c.latitude, +c.longtitude);
    if (d < bd) { bd = d; best = c; }
  }
  return best && bd <= 60 ? best : null;
}
function hedge(fn, ok) {
  return new Promise((res) => {
    let done = 0, fired = 0, pend = 0, last = null;
    const fire = () => {
      if (done || fired >= 4) return; fired++; pend++;
      fn().then((d) => { last = d; if (!done && ok(d)) { done = 1; res(d); } }).catch(() => {})
        .finally(() => { pend--; if (!done && pend === 0) { if (fired >= 4) { done = 1; res(last); } else fire(); } });
      if (fired < 4) setTimeout(() => { if (!done) fire(); }, 1200);
    };
    fire(); setTimeout(() => { if (!done) { done = 1; res(last); } }, 11000);
  });
}
async function srcMoji(loc) {
  let c = mjCity.get(loc.key);
  if (!c) {
    const b = (await mjSearch(loc.name, loc)) || (loc.prov && loc.prov !== loc.name ? await mjSearch(loc.prov, loc) : null);
    if (!b) throw new Error('墨迹未收录该地点');
    c = { id: b.cityId, label: `${b.pname} ${b.name}${strip(b.name) !== strip(loc.name) ? '（上级城市）' : ''}` };
    mjCity.set(loc.key, c);
  }
  const body = JSON.stringify({ cityId: c.id, cityType: 0 });
  const [det, fc] = await Promise.all([
    hedge(() => mjPost('https://h5ctywhr.api.moji.com/weatherDetail', body), (d) => d?.forecastHours?.forecastHour?.length),
    hedge(() => mjPost('https://h5ctywhr.api.moji.com/fc40', body), (d) => d?.forecastDays?.forecastDay?.length > 7),
  ]);
  const sh = loc.shift;
  const days = fc?.forecastDays?.forecastDay?.length ? fc.forecastDays.forecastDay : det?.forecastDays?.forecastDay || [];
  const daily = days.slice(0, 16).map((x) => ({
    date: ymd(x.predictDate * 1000, sh), max: num(x.tempHigh), min: num(x.tempLow), day: x.weatherDay || null, night: x.weatherNight || null, pop: null,
    aqi: num(x.aqiValue), sunrise: x.sunRise ? ymdh(x.sunRise * 1000, sh).slice(11, 13) + ':' + new Date((x.sunRise + sh) * 1000).toISOString().slice(14, 16) : null,
  }));
  const hourly = (det?.forecastHours?.forecastHour || []).map((x) => ({ time: ymdh(x.predictTime * 1000, sh), temp: num(x.temp), text: x.weather || null, aqi: num(x.aqiValue) }));
  if (!daily.length && !hourly.length) throw new Error('墨迹返回空数据');
  const cd = det?.condition || fc?.condition || {};
  return {
    current: { temp: num(cd.temp), text: cd.weather || null, feels: num(cd.realFeel), humidity: num(cd.humidity), windText: cd.windDir ? `${cd.windDir}${cd.windLevel}级` : null, aqi: det?.aqi?.value ?? null, aqiText: det?.aqi?.desc ?? null },
    daily, hourly,
    trend: fc?.forecastDays?.forecastDay40 || null,
    note: [c.label, fc?.forecastDays?.forecastDay40?.fallTrendDesc?.[0]?.desc].filter(Boolean).join('；'),
  };
}

// ---------- AccuWeather（经小米国际版） ----------
async function srcAccu(loc) {
  const d = await getJSON(`${XM}/weather/all?latitude=${loc.lat}&longitude=${loc.lon}&isLocated=true&locationKey=${encodeURIComponent(loc.key)}&days=15&${XM_AUTH}&isGlobal=true&locale=zh_cn`);
  const ids = (d.brandInfo?.brands || []).map((b) => b.brandId);
  if (!ids.includes('accu')) throw new Error('上游不是 AccuWeather');
  const fd = d.forecastDaily || {}, fh = d.forecastHourly || {};
  const srs = fd.sunRiseSet?.value || [];
  const base = srs[0]?.from ? srs[0].from.slice(0, 10) : (fd.pubTime || '').slice(0, 10);
  const daily = (fd.temperature?.value || []).map((t, i) => ({
    date: srs[i]?.from ? srs[i].from.slice(0, 10) : new Date(Date.parse(base) + i * 864e5).toISOString().slice(0, 10),
    max: num(t.from), min: num(t.to),
    day: XM_CODE[fd.weather?.value?.[i]?.from] ?? null, night: XM_CODE[fd.weather?.value?.[i]?.to] ?? null,
    pop: num(fd.precipitationProbability?.value?.[i]),
  }));
  const hStart = Date.parse(fh.temperature?.pubTime || '');
  const hourly = isNaN(hStart) ? [] : (fh.temperature?.value || []).map((t, i) => ({ time: ymdh(hStart + i * 36e5, loc.shift), temp: num(t), text: XM_CODE[fh.weather?.value?.[i]] ?? null }));
  const c = d.current || {};
  return {
    current: { temp: num(c.temperature?.value), text: XM_CODE[c.weather] ?? null, feels: num(c.feelsLike?.value), humidity: num(c.humidity?.value), pressure: num(c.pressure?.value), uv: c.uvIndex ?? null },
    daily, hourly, note: '经小米国际版接口',
  };
}

// ---------- 服务器中转（Apple 及兜底） ----------
async function serverSource(id, loc) {
  const qs = new URLSearchParams({ id, key: loc.key, name: loc.name, prov: loc.prov || '', lat: loc.lat, lon: loc.lon, shift: loc.shift ?? 28800, affiliation: loc.affiliation || '' });
  const r = await getJSON(`${SERVER}/api/source?${qs}`, { timeout: 20000 });
  if (!r.ok) throw new Error(r.error || '服务器返回失败');
  return r;
}

export const SOURCES = [
  { id: 'caiyun', name: '彩云天气', short: '彩云', color: '#3b82f6', fn: srcCaiyun },
  { id: 'qweather', name: '和风天气', short: '和风', color: '#22c55e', fn: srcQweather, cnOnly: true },
  { id: 'moji', name: '墨迹天气', short: '墨迹', color: '#f59e0b', fn: srcMoji, cnOnly: true },
  { id: 'apple', name: 'Apple 天气', short: 'Apple', color: '#94a3b8', fn: (l) => serverSource('apple', l), viaServer: true },
  { id: 'accu', name: 'AccuWeather', short: 'Accu', color: '#ef4444', fn: srcAccu },
];

// 浏览器调试时，除墨迹外都走服务器
export async function fetchSource(src, loc) {
  const t0 = Date.now();
  const isCN = String(loc.key).startsWith('weathercn:');
  if (src.cnOnly && !isCN) return { id: src.id, ok: false, skip: true, error: '仅支持国内城市', ms: 0 };
  try {
    const r = native || src.id === 'moji' ? await src.fn(loc) : await serverSource(src.id, loc);
    const today = ymd(Date.now(), loc.shift ?? 28800);
    r.daily = (r.daily || []).filter((d) => d.date >= today);
    return { ...r, id: src.id, ok: true, ms: Date.now() - t0 };
  } catch (e) {
    // 直连失败的源尝试服务器兜底（Apple 本就走服务器）
    if (native && !src.viaServer) {
      try { const r = await serverSource(src.id, loc); return { ...r, id: src.id, ok: true, ms: Date.now() - t0, note: (r.note || '') + '（服务器兜底）' }; } catch {}
    }
    return { id: src.id, ok: false, error: e.message || String(e), ms: Date.now() - t0 };
  }
}
export { sleep };
