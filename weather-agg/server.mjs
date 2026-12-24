// 多源天气聚合：小米 / AccuWeather(经小米) / 彩云 / 高德 / 墨迹 / 和风 / Apple(经 DuckDuckGo)
// 全部使用各家网页/客户端公开接口，无需 API Key。运行：node server.mjs  →  http://localhost:8787
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const PORT = Number(process.env.PORT || 8787);
const DIR = path.dirname(fileURLToPath(import.meta.url));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const XM = 'https://weatherapi.market.xiaomi.com/wtr-v3';
const XM_AUTH = 'appKey=weather20151024&sign=zUFJoAR2ZVrDy1vF3D07';
const TIMEOUT = 12000;

// ---------- 工具 ----------
async function get(url, opt = {}) {
  const r = await fetch(url, {
    ...opt,
    headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9', ...(opt.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  return r;
}
async function getJSON(url, opt) {
  const r = await get(url, opt);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function getText(url, opt) {
  const r = await get(url, opt);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
const round = (v) => (v == null ? null : Math.round(v));
// 以 tzShift(秒) 计算本地日期 YYYY-MM-DD
const localDate = (ms, shift) => new Date(ms + shift * 1000).toISOString().slice(0, 10);
const localHour = (ms, shift) => new Date(ms + shift * 1000).toISOString().slice(0, 13) + ':00';
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const strip = (s = '') => s.replace(/(特别行政区|自治区|自治州|新区|市|区|县|省)$/u, '');
function distKm(a, b, c, d) {
  const R = 6371, t = Math.PI / 180;
  const x = Math.sin(((c - a) * t) / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin(((d - b) * t) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// ---------- 天气现象文字映射 ----------
const XM_CODE = { 0: '晴', 1: '多云', 2: '阴', 3: '阵雨', 4: '雷阵雨', 5: '雷阵雨伴冰雹', 6: '雨夹雪', 7: '小雨', 8: '中雨', 9: '大雨', 10: '暴雨', 11: '大暴雨', 12: '特大暴雨', 13: '阵雪', 14: '小雪', 15: '中雪', 16: '大雪', 17: '暴雪', 18: '雾', 19: '冻雨', 20: '沙尘暴', 21: '小到中雨', 22: '中到大雨', 23: '大到暴雨', 24: '暴雨到大暴雨', 25: '大暴雨到特大暴雨', 26: '小到中雪', 27: '中到大雪', 28: '大到暴雪', 29: '浮尘', 30: '扬沙', 31: '强沙尘暴', 32: '浓雾', 49: '强浓雾', 53: '霾', 54: '中度霾', 55: '重度霾', 56: '严重霾', 57: '大雾', 58: '特强浓雾', 301: '雨', 302: '雪' };
const CY_SKY = { CLEAR_DAY: '晴', CLEAR_NIGHT: '晴', PARTLY_CLOUDY_DAY: '多云', PARTLY_CLOUDY_NIGHT: '多云', CLOUDY: '阴', LIGHT_HAZE: '轻度霾', MODERATE_HAZE: '中度霾', HEAVY_HAZE: '重度霾', LIGHT_RAIN: '小雨', MODERATE_RAIN: '中雨', HEAVY_RAIN: '大雨', STORM_RAIN: '暴雨', FOG: '雾', LIGHT_SNOW: '小雪', MODERATE_SNOW: '中雪', HEAVY_SNOW: '大雪', STORM_SNOW: '暴雪', DUST: '浮尘', SAND: '沙尘', WIND: '大风' };
const APPLE = { Clear: '晴', MostlyClear: '大部晴朗', PartlyCloudy: '多云', MostlyCloudy: '大部多云', Cloudy: '阴', Foggy: '雾', Haze: '霾', Smoky: '烟', Breezy: '微风', Windy: '大风', Drizzle: '毛毛雨', Rain: '雨', HeavyRain: '大雨', Showers: '阵雨', ScatteredShowers: '零星阵雨', Thunderstorms: '雷雨', IsolatedThunderstorms: '局部雷雨', ScatteredThunderstorms: '零星雷雨', StrongStorms: '强雷暴', Snow: '雪', HeavySnow: '大雪', Flurries: '小阵雪', SnowShowers: '阵雪', ScatteredSnowShowers: '零星阵雪', Sleet: '雨夹雪', FreezingRain: '冻雨', FreezingDrizzle: '冻毛毛雨', MixedRainAndSnow: '雨夹雪', MixedRainAndSleet: '雨夹冰粒', MixedSnowAndSleet: '雪夹冰粒', Blizzard: '暴风雪', BlowingSnow: '吹雪', Hail: '冰雹', Hot: '炎热', Frigid: '严寒', SunShowers: '太阳雨', SunFlurries: '太阳雪', BlowingDust: '扬尘', Dust: '浮尘', TropicalStorm: '热带风暴', Hurricane: '飓风' };
const QW_ICON = { 100: '晴', 101: '多云', 102: '少云', 103: '晴间多云', 104: '阴', 150: '晴', 151: '多云', 152: '少云', 153: '晴间多云', 300: '阵雨', 301: '强阵雨', 302: '雷阵雨', 303: '强雷阵雨', 304: '雷阵雨伴冰雹', 305: '小雨', 306: '中雨', 307: '大雨', 308: '极端降雨', 309: '毛毛雨', 310: '暴雨', 311: '大暴雨', 312: '特大暴雨', 313: '冻雨', 314: '小到中雨', 315: '中到大雨', 316: '大到暴雨', 317: '暴雨到大暴雨', 318: '大暴雨到特大暴雨', 350: '阵雨', 351: '强阵雨', 399: '雨', 400: '小雪', 401: '中雪', 402: '大雪', 403: '暴雪', 404: '雨夹雪', 405: '雨雪天气', 406: '阵雨夹雪', 407: '阵雪', 408: '小到中雪', 409: '中到大雪', 410: '大到暴雪', 456: '阵雨夹雪', 457: '阵雪', 499: '雪', 500: '薄雾', 501: '雾', 502: '霾', 503: '扬沙', 504: '浮尘', 507: '沙尘暴', 508: '强沙尘暴', 509: '浓雾', 510: '强浓雾', 511: '中度霾', 512: '重度霾', 513: '严重霾', 514: '大雾', 515: '特强浓雾', 900: '热', 901: '冷' };

// ---------- 地点 ----------
// loc = { key, name, prov, lat, lon, shift }
function xmLoc(x) {
  const aff = (x.affiliation || '').split(',').map((s) => s.trim());
  return {
    key: x.locationKey || x.key,
    name: x.name,
    prov: aff.length > 1 ? aff[0] : x.name,
    country: aff[aff.length - 1] || '',
    affiliation: x.affiliation,
    lat: Number(x.latitude),
    lon: Number(x.longitude),
    shift: x.timeZoneShift ?? 28800,
  };
}
async function search(q) {
  const d = await getJSON(`${XM}/location/city/search?name=${encodeURIComponent(q)}&locale=zh_cn&isGlobal=true&${XM_AUTH}`);
  return (Array.isArray(d) ? d : []).map(xmLoc);
}
async function geo(lat, lon) {
  const d = await getJSON(`${XM}/location/city/geo?latitude=${lat}&longitude=${lon}&locale=zh_cn&isGlobal=true&${XM_AUTH}`);
  return (Array.isArray(d) ? d : []).map(xmLoc);
}

// ---------- 数据源 ----------
// 统一结构：{ current:{temp,text,feels,humidity}, daily:[{date,max,min,day,night,pop}], hourly:[{time,temp,text}], note }

function parseXiaomi(d, loc) {
  const fd = d.forecastDaily || {}, fh = d.forecastHourly || {};
  const temps = fd.temperature?.value || [];
  const weathers = fd.weather?.value || [];
  const pops = fd.precipitationProbability?.value || [];
  const srs = fd.sunRiseSet?.value || [];
  const base = srs[0]?.from ? srs[0].from.slice(0, 10) : (fd.pubTime || '').slice(0, 10);
  const daily = temps.map((t, i) => ({
    date: srs[i]?.from ? srs[i].from.slice(0, 10) : addDays(base, i),
    max: num(t.from), min: num(t.to),
    day: XM_CODE[weathers[i]?.from] ?? null, night: XM_CODE[weathers[i]?.to] ?? null,
    pop: num(pops[i]),
  }));
  // 小米接口降水概率经常全为 0，视为缺失
  if (daily.every((x) => !x.pop)) daily.forEach((x) => (x.pop = null));
  const hStart = Date.parse(fh.temperature?.pubTime || '');
  const hw = fh.weather?.value || [];
  const hourly = isNaN(hStart) ? [] : (fh.temperature?.value || []).map((t, i) => ({
    time: localHour(hStart + i * 3600000, loc.shift), temp: num(t), text: XM_CODE[hw[i]] ?? null,
  }));
  const c = d.current || {};
  return {
    current: { temp: num(c.temperature?.value), text: XM_CODE[c.weather] ?? null, feels: num(c.feelsLike?.value), humidity: num(c.humidity?.value) },
    daily, hourly,
    brands: (d.brandInfo?.brands || []).map((b) => b.names?.zh_CN || b.brandId),
  };
}

async function srcXiaomi(loc) {
  const url = `${XM}/weather/all?latitude=${loc.lat}&longitude=${loc.lon}&isLocated=true&locationKey=${encodeURIComponent(loc.key)}&days=15&${XM_AUTH}&isGlobal=false&locale=zh_cn`;
  const d = await getJSON(url);
  const r = parseXiaomi(d, loc);
  r.note = r.brands.length ? `上游：${r.brands.join(' + ')}` : '';
  return r;
}

async function srcAccu(loc) {
  // 小米国际版对同一地点返回 AccuWeather 数据（brandId=accu）
  const url = `${XM}/weather/all?latitude=${loc.lat}&longitude=${loc.lon}&isLocated=true&locationKey=${encodeURIComponent(loc.key)}&days=15&${XM_AUTH}&isGlobal=true&locale=zh_cn`;
  const d = await getJSON(url);
  const ids = (d.brandInfo?.brands || []).map((b) => b.brandId);
  if (!ids.includes('accu')) throw new Error(`上游不是 AccuWeather（${ids.join(',') || '未知'}）`);
  const r = parseXiaomi(d, loc);
  r.note = '经小米国际版转接';
  return r;
}

let cyTicket = null;
async function cyRefresh() {
  const r = await get('https://h5.caiyunapp.com/h5');
  const ck = (r.headers.getSetCookie?.() || []).map((s) => s.split(';')[0]).find((s) => s.startsWith('ticket='));
  if (!ck) throw new Error('未取得彩云 h5 ticket');
  cyTicket = ck;
}
async function srcCaiyun(loc) {
  const body = JSON.stringify({ url: `https://api.caiyunapp.com/v2.5/<t2.5>/${loc.lon},${loc.lat}/weather?dailysteps=15&hourlysteps=48&alert=true` });
  let d;
  for (let i = 0; i < 2; i++) {
    if (!cyTicket) await cyRefresh();
    const r = await get('https://h5.caiyunapp.com/api/', {
      method: 'POST', body,
      headers: { 'Content-Type': 'application/json', Cookie: cyTicket, Origin: 'https://h5.caiyunapp.com', Referer: 'https://h5.caiyunapp.com/h5' },
    });
    if (r.status === 401 && i === 0) { cyTicket = null; continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    d = await r.json();
    break;
  }
  if (d?.status !== 'ok') throw new Error(d?.error || '彩云返回失败');
  const res = d.result, dl = res.daily, hr = res.hourly, rt = res.realtime;
  const daily = dl.temperature.map((t, i) => ({
    date: t.date.slice(0, 10), max: t.max, min: t.min,
    day: CY_SKY[dl.skycon_08h_20h?.[i]?.value] ?? CY_SKY[dl.skycon[i]?.value] ?? null,
    night: CY_SKY[dl.skycon_20h_32h?.[i]?.value] ?? null,
    pop: dl.precipitation?.[i]?.probability ?? null,
  }));
  const hourly = hr.temperature.map((t, i) => ({ time: t.datetime.slice(0, 13) + ':00', temp: t.value, text: CY_SKY[hr.skycon[i]?.value] ?? null }));
  return {
    current: { temp: rt.temperature, text: CY_SKY[rt.skycon] ?? null, feels: rt.apparent_temperature, humidity: rt.humidity != null ? Math.round(rt.humidity * 100) : null },
    daily, hourly,
    note: res.forecast_keypoint || '',
  };
}

async function srcAmap(loc) {
  const g = await getJSON(`https://www.amap.com/service/regeo?longitude=${loc.lon}&latitude=${loc.lat}`);
  const adcode = g?.data?.adcode || g?.data?.cityadcode;
  if (!adcode) throw new Error('逆地理编码失败');
  const d = await getJSON(`https://www.amap.com/service/weather?adcode=${adcode}`);
  const arr = d?.data?.data;
  if (!Array.isArray(arr)) throw new Error(d?.data?.message || '无数据');
  const daily = arr.map((x) => {
    const day = x.forecast_data.find((f) => f.daynight === 0) || x.forecast_data[0];
    const night = x.forecast_data.find((f) => f.daynight === 1) || day;
    return { date: x.forecast_date, max: num(day.max_temp), min: num(day.min_temp), day: day.weather_name, night: night.weather_name, pop: null };
  });
  const live = arr[0]?.live || {};
  return { current: { temp: num(live.temperature), text: live.weather_name || null }, daily, hourly: [], note: `${g.data.desc || ''}（网页接口只给 2 天）` };
}

async function srcMoji(loc) {
  const s = await getJSON(`https://tianqi.moji.com/api/citysearch/${encodeURIComponent(loc.name)}`);
  const list = s.city_list || [];
  if (!list.length) throw new Error('墨迹未找到该城市');
  const pick = list.find((c) => strip(c.name) === strip(loc.name) && strip(c.pname) === strip(loc.prov))
    || list.find((c) => strip(c.pname) === strip(loc.prov)) || list[0];
  const r = await get(`https://tianqi.moji.com/api/redirect/${pick.cityId}`, { redirect: 'manual' });
  const loc0 = r.headers.get('location');
  if (!loc0) throw new Error('墨迹城市跳转失败');
  const to = new URL(loc0, 'https://tianqi.moji.com').href;
  const [h15, hNow] = await Promise.all([
    getText(to.replace('/weather/', '/forecast15/')),
    getText(to).catch(() => ''),
  ]);
  const today = localDate(Date.now(), loc.shift);
  const [ty] = today.split('-').map(Number);
  const re = /<li[^>]*>\s*<span class="week">[^<]*<\/span>\s*<span class="wea">([^<]*)<\/span>.*?<b>(-?\d+)°<\/b>\s*<strong>(-?\d+)°<\/strong>.*?<span class="wea">([^<]*)<\/span>\s*<span class="week">(\d+)\/(\d+)<\/span>/gs;
  const daily = [];
  for (const m of h15.matchAll(re)) {
    const mo = Number(m[5]), da = Number(m[6]);
    let y = ty;
    const cand = `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    // 跨年修正
    const diff = (Date.parse(cand) - Date.parse(today)) / 86400000;
    if (diff < -180) y++; else if (diff > 180) y--;
    daily.push({ date: `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`, max: Number(m[2]), min: Number(m[3]), day: m[1], night: m[4], pop: null });
  }
  if (!daily.length) throw new Error('页面解析失败（可能被 WAF 拦截）');
  const cur = /wea_weather clearfix">\s*<em>(-?\d+)<\/em>.*?<b>([^<]*)<\/b>/s.exec(hNow);
  const hum = /湿度\s*(\d+)%/.exec(hNow);
  return {
    current: { temp: cur ? Number(cur[1]) : null, text: cur ? cur[2] : null, humidity: hum ? Number(hum[1]) : null },
    daily, hourly: [], note: `${pick.pname} ${pick.name}`,
  };
}

async function srcQweather(loc) {
  const id = String(loc.key).replace(/^weathercn:/, '');
  const h = await getText(`https://www.qweather.com/weather/x-${id}.html`);
  const today = localDate(Date.now(), loc.shift);
  const [ty] = today.split('-').map(Number);
  const rows = h.match(/city-forecast-tabs__row.*?<\/a>/gs) || [];
  const daily = [];
  for (const row of rows) {
    const md = /(\d+)月(\d+)日/.exec(row);
    const ic = /202106d\/(\d+)\.png/.exec(row);
    const t = [...row.matchAll(/<span class="temp[^"]*">(-?\d+)°<\/span>/g)].map((x) => Number(x[1]));
    if (!md || t.length < 2) continue;
    let y = ty;
    const cand = `${y}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`;
    const diff = (Date.parse(cand) - Date.parse(today)) / 86400000;
    if (diff < -180) y++; else if (diff > 180) y--;
    daily.push({ date: `${y}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`, max: t[0], min: t[1], day: ic ? QW_ICON[ic[1]] ?? null : null, night: null, pop: null });
  }
  if (!daily.length) throw new Error('页面解析失败');
  const cur = /current-live__item">\s*<p>(-?\d+)°<\/p>\s*<p>([^<]*)<\/p>/s.exec(h);
  const abs = /current-abstract">\s*([^<]*?)\s*<\/div>/s.exec(h);
  const hum = /<p>(\d+)%<\/p>\s*<p>相对湿度/.exec(h);
  const feels = /<p>(-?\d+)°<\/p>\s*<p>体感温度/.exec(h);
  return {
    current: { temp: cur ? Number(cur[1]) : null, text: cur ? cur[2].trim() : null, humidity: hum ? Number(hum[1]) : null, feels: feels ? Number(feels[1]) : null },
    daily, hourly: [], note: abs ? abs[1] : '',
  };
}

async function srcApple(loc) {
  // DuckDuckGo 天气卡片后端是 Apple WeatherKit；它只接受地名，返回坐标用于核对
  const q = loc.prov && loc.prov !== loc.name ? `${loc.name} ${loc.prov}` : loc.name;
  const t = await getText(`https://duckduckgo.com/js/spice/forecast/${encodeURIComponent(q)}/zh`);
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s < 0) throw new Error('无数据');
  const d = JSON.parse(t.slice(s, e + 1));
  const meta = d.currentWeather?.metadata || {};
  const dist = distKm(loc.lat, loc.lon, meta.latitude, meta.longitude);
  if (dist > 80) throw new Error(`DDG 把「${q}」解析到了 ${meta.latitude},${meta.longitude}，距离 ${Math.round(dist)} km，已丢弃`);
  const daily = (d.forecastDaily?.days || []).map((x) => ({
    date: localDate(Date.parse(x.forecastStart), loc.shift),
    max: x.temperatureMax, min: x.temperatureMin,
    day: APPLE[x.daytimeForecast?.conditionCode || x.conditionCode] ?? x.conditionCode,
    night: APPLE[x.overnightForecast?.conditionCode] ?? null,
    pop: x.precipitationChance != null ? Math.round(x.precipitationChance * 100) : null,
  }));
  const now = Date.now();
  const hourly = (d.forecastHourly?.hours || []).filter((x) => Date.parse(x.forecastStart) >= now - 3600000).slice(0, 48)
    .map((x) => ({ time: localHour(Date.parse(x.forecastStart), loc.shift), temp: x.temperature, text: APPLE[x.conditionCode] ?? x.conditionCode }));
  const c = d.currentWeather || {};
  return {
    current: { temp: c.temperature, text: APPLE[c.conditionCode] ?? c.conditionCode, feels: c.temperatureApparent, humidity: c.humidity != null ? Math.round(c.humidity * 100) : null },
    daily, hourly, note: `经 DuckDuckGo；坐标 ${meta.latitude},${meta.longitude}（偏差 ${dist.toFixed(1)} km）`,
  };
}

const SOURCES = [
  { id: 'qweather', name: '和风天气', fn: srcQweather, cnOnly: true },
  { id: 'caiyun', name: '彩云天气', fn: srcCaiyun },
  { id: 'amap', name: '高德', fn: srcAmap, cnOnly: true },
  { id: 'moji', name: '墨迹天气', fn: srcMoji, cnOnly: true },
  { id: 'xiaomi', name: '小米天气', fn: srcXiaomi, cnOnly: true },
  { id: 'apple', name: 'Apple 天气', fn: srcApple },
  { id: 'accu', name: 'AccuWeather', fn: srcAccu },
];

// ---------- 聚合 ----------
const cache = new Map();
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };

async function runSources(loc, selected = SOURCES) {
  const isCN = String(loc.key).startsWith('weathercn:');
  return Promise.all(selected.map(async (s) => {
    const t0 = Date.now();
    if (s.cnOnly && !isCN) return { id: s.id, name: s.name, ok: false, error: '仅支持国内城市', ms: 0 };
    try {
      const r = await s.fn(loc);
      return { id: s.id, name: s.name, ok: true, ms: Date.now() - t0, ...r };
    } catch (e) {
      return { id: s.id, name: s.name, ok: false, error: e.name === 'TimeoutError' ? '超时' : e.message, ms: Date.now() - t0 };
    }
  }));
}

async function forecast(loc) {
  const ck = `${loc.key}|${loc.lat}|${loc.lon}`;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.t < 10 * 60000) return hit.v;
  const results = await runSources(loc);
  const today = localDate(Date.now(), loc.shift);
  for (const r of results) if (r.ok) r.daily = r.daily.filter((d) => d.date >= today);
  const dates = [...new Set(results.flatMap((r) => (r.ok ? r.daily.map((d) => d.date) : [])))].sort().slice(0, 15);
  const consensus = dates.map((date) => {
    const rows = results.filter((r) => r.ok).map((r) => r.daily.find((d) => d.date === date)).filter(Boolean);
    const maxs = rows.map((d) => d.max).filter((v) => v != null), mins = rows.map((d) => d.min).filter((v) => v != null);
    return {
      date, n: rows.length,
      max: round(median(maxs)), min: round(median(mins)),
      maxSpread: maxs.length > 1 ? Math.round(Math.max(...maxs) - Math.min(...maxs)) : 0,
      minSpread: mins.length > 1 ? Math.round(Math.max(...mins) - Math.min(...mins)) : 0,
    };
  });
  const cur = results.filter((r) => r.ok && r.current?.temp != null).map((r) => r.current.temp);
  const v = { loc, today, dates, consensus, currentMedian: round(median(cur)), sources: results, fetchedAt: new Date().toISOString() };
  cache.set(ck, { t: Date.now(), v });
  return v;
}

// ---------- HTTP ----------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

http.createServer(async (req, res) => {
  let u;
  try {
    u = new URL(req.url, 'http://x');
  } catch {
    return send(res, 400, { error: '无效请求地址' });
  }
  try {
    if (u.pathname === '/' || u.pathname === '/index.html') {
      return send(res, 200, await readFile(path.join(DIR, 'index.html')), 'text/html; charset=utf-8');
    }
    if (u.pathname === '/api/search') {
      const q = (u.searchParams.get('q') || '').trim();
      return send(res, 200, q ? await search(q) : []);
    }
    if (u.pathname === '/api/geo') {
      return send(res, 200, await geo(Number(u.searchParams.get('lat')), Number(u.searchParams.get('lon'))));
    }
    if (u.pathname === '/api/forecast' || u.pathname === '/api/source') {
      const single = u.pathname === '/api/source';
      const ids = single ? [u.searchParams.get('id')] : u.searchParams.get('only')?.split(',');
      if (ids && ids.some(id => !SOURCES.some(s => s.id === id))) return send(res, 400, { error: '未知数据源' });
      let loc;
      const q = u.searchParams.get('q');
      if (q) {
        [loc] = await search(q);
        if (!loc) return send(res, 404, { error: `找不到城市：${q}` });
      } else {
        const p = Object.fromEntries(u.searchParams);
        loc = { key: p.key, name: p.name, prov: p.prov || p.name, lat: Number(p.lat), lon: Number(p.lon), shift: Number(p.shift ?? 28800), affiliation: p.affiliation };
        if (!loc.key || !loc.name || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lon) || !Number.isFinite(loc.shift)) return send(res, 400, { error: '缺少参数' });
      }
      if (ids) {
        const rows = await runSources(loc, SOURCES.filter(s => ids.includes(s.id)));
        return send(res, 200, single ? rows[0] : rows);
      }
      return send(res, 200, await forecast(loc));
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, 502, { error: e.message });
  }
}).listen(PORT, '127.0.0.1', function () { console.log(`weather-agg on http://127.0.0.1:${this.address().port}`); });