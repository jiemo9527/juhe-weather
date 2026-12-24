// 聚合天气 App 主逻辑
import { Capacitor, registerPlugin } from '@capacitor/core';
const WeatherCard = registerPlugin('WeatherCard');
import { Preferences } from '@capacitor/preferences';
import { Geolocation } from '@capacitor/geolocation';
import { SplashScreen } from '@capacitor/splash-screen';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { App } from '@capacitor/app';
import { SOURCES, fetchSource, searchCity, geoCity, hotCities, ymd, ymdh } from './data.js';
import { icon, kind, bgClass } from './icons.js';

const native = Capacitor.isNativePlatform();
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
// 所有动态文字都经过 esc()，数值经过 r0()；innerHTML 仅拼接这些安全片段
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = (v) => (v == null || isNaN(v) ? '–' : Math.round(v));
const WK = '日一二三四五六';
const med = (a) => { const s = a.filter((v) => v != null && !isNaN(v)).sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const mode = (a) => { a = a.filter(Boolean); const c = {}; a.forEach((x) => (c[x] = (c[x] || 0) + 1)); return a.sort((x, y) => c[y] - c[x])[0] || ''; };
const tap = () => { if (native) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); };
const toast = (t) => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1800); };

// ---------- 状态 ----------
const S = {
  cities: [],          // [{...loc, located?:bool}]
  idx: 0,
  data: {},            // key -> { sources:{id:result}, at }
  settings: { sources: Object.fromEntries(SOURCES.map((s) => [s.id, true])), primary: 'median', effects: true, autoLocate: true },
  hiddenLines: new Set(),
};
const store = {
  async get(k, d) { try { const { value } = await Preferences.get({ key: k }); return value ? JSON.parse(value) : d; } catch { return d; } },
  set(k, v) { Preferences.set({ key: k, value: JSON.stringify(v) }).catch(() => {}); },
};
const cur = () => S.cities[S.idx];

// ---------- 页面路由（含安卓返回键） ----------
const stack = [];
function openPage(id) { tap(); $('#' + id).classList.add('on'); stack.push(id); }
$('#app').addEventListener('scroll', () => { $('#app').scrollLeft = 0; $('#app').scrollTop = 0; });
function back() {
  if ($('#sheet').classList.contains('on')) return closeSheet(), true;
  const id = stack.pop(); if (!id) return false;
  $('#' + id).classList.remove('on'); if (id === 'search') $('#q').blur(); return true;
}
$$('[data-back]').forEach((b) => (b.onclick = back));
App.addListener('backButton', () => { if (!back()) App.minimizeApp(); });

// ---------- 数据加载（逐源，先到先显示） ----------
let gen = {};
async function load(loc, { force = false } = {}) {
  const key = loc.key;
  const old = S.data[key];
  if (old?.loading && !force) return; // 正在加载，不重复发起
  const enabled = SOURCES.filter((s) => S.settings.sources[s.id]);
  // 缓存新鲜且每个启用的源都已有结果才跳过
  const complete = old && enabled.every(({ id }) => {
    const r = old.sources[id];
    // 1.0.0 的和风缓存仅有实况和逐日；升级后需要拉取逐时数据。
    return r && !r.stale && !r.pending && (r.skip || (r.ok && (id !== 'qweather' || r.hourly?.length > 0)));
  });
  if (!force && complete && Date.now() - old.at < 10 * 60e3) return;
  const my = (gen[key] = (gen[key] || 0) + 1);
  const d = { sources: {}, at: old?.at || 0, loading: true };
  for (const s of enabled) {
    const prev = old?.sources?.[s.id];
    d.sources[s.id] = prev?.ok ? { ...prev, sampleAt: prev.sampleAt ?? old.at, stale: true, pending: true } : { id: s.id, pending: true };
  }
  S.data[key] = d;
  if (cur()?.key === key) render();
  const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r({ ok: false, error: '超时' }), ms))]);
  await Promise.all(enabled.map((s) => withTimeout(fetchSource(s, loc), 30000).then((r) => {
    if (gen[key] !== my) return;
    // 失败时保留旧数据（标记为过期）
    const previous = d.sources[s.id];
    d.sources[s.id] = !r.ok && previous.ok
      ? { ...previous, pending: false, lastError: r.error }
      : r.ok ? { ...r, sampleAt: Date.now() } : r;
    if (cur()?.key === key) render();
  })));
  if (gen[key] !== my) return;
  d.loading = false;
  if (Object.values(d.sources).some(s => s.ok && !s.stale)) d.at = Date.now();
  saveCache();
  if (cur()?.key === key) { render(); stopPtr(); }
}
function saveCache() {
  const slim = {};
  for (const [k, v] of Object.entries(S.data)) slim[k] = { at: v.at, sources: Object.fromEntries(Object.entries(v.sources).filter(([, s]) => s.ok).map(([id, s]) => [id, { ...s, stale: !!(s.stale || s.pending), pending: false }])) };
  store.set('cache', slim);
}

// ---------- 聚合计算 ----------
function agg(loc) {
  const d = S.data[loc.key]; if (!d) return null;
  const sh = loc.shift ?? 28800, today = ymd(Date.now(), sh), nowH = ymdh(Date.now(), sh);
  const all = SOURCES.filter((s) => S.settings.sources[s.id]).map((s) => ({ meta: s, r: d.sources[s.id] || { pending: !!d.loading, error: d.loading ? '' : '未加载' } }));
  const ok = all.filter((x) => x.r.ok);
  const pick = (f) => { // 主数据：设置为某源时优先该源，否则取中位/众数
    if (S.settings.primary !== 'median') { const p = ok.find((x) => x.meta.id === S.settings.primary); if (p) { const v = f(p.r); if (v != null) return v; } }
    return null;
  };
  const curT = pick((r) => r.current?.temp) ?? med(ok.map((x) => x.r.current?.temp));
  const curW = pick((r) => r.current?.text) ?? mode(ok.map((x) => x.r.current?.text));
  const dates = [...new Set(ok.flatMap((x) => (x.r.daily || []).map((y) => y.date)))].filter((x) => x >= today).sort().slice(0, 15);
  const days = dates.map((date) => {
    const rows = ok.map((x) => ({ s: x.meta, v: x.r.daily.find((y) => y.date === date) })).filter((x) => x.v);
    const mx = rows.map((x) => x.v.max).filter((v) => v != null), mn = rows.map((x) => x.v.min).filter((v) => v != null);
    const pops = rows.map((x) => x.v.pop).filter((v) => v != null);
    const pr = S.settings.primary !== 'median' ? rows.find((x) => x.s.id === S.settings.primary)?.v : null;
    return {
      date, rows, n: rows.length,
      max: pr?.max ?? med(mx), min: pr?.min ?? med(mn),
      day: pr?.day || mode(rows.map((x) => x.v.day)), night: pr?.night || mode(rows.map((x) => x.v.night)),
      pop: pops.length ? Math.max(...pops) : null,
      spread: mx.length > 1 ? Math.round(Math.max(...mx) - Math.min(...mx)) : 0,
      maxs: mx,
    };
  });
  // 逐小时：中位数合成
  const hs = ok.filter((x) => x.r.hourly?.length);
  const times = [...new Set(hs.flatMap((x) => x.r.hourly.map((h) => h.time)))].filter((t) => t >= nowH).sort().slice(0, 48);
  const hours = times.map((t) => {
    const v = hs.map((x) => x.r.hourly.find((h) => h.time === t)).filter(Boolean);
    return { time: t, temp: med(v.map((h) => h.temp)), text: mode(v.map((h) => h.text)), pop: Math.max(-1, ...v.map((h) => h.pop ?? -1)), per: Object.fromEntries(hs.map((x) => [x.meta.id, x.r.hourly.find((h) => h.time === t)?.temp])) };
  });
  const cy = ok.find((x) => x.meta.id === 'caiyun')?.r;
  const mj = ok.find((x) => x.meta.id === 'moji')?.r;
  const curOf = (k) => { for (const id of ['caiyun', 'moji', 'accu', 'apple', 'qweather']) { const r = ok.find((x) => x.meta.id === id)?.r; if (r?.current?.[k] != null) return r.current[k]; } return null; };
  // 日出日落：优先彩云
  const t0 = cy?.daily?.find((x) => x.date === today);
  const sunrise = t0?.sunrise || '06:30', sunset = t0?.sunset || '18:00';
  const hm = nowH.slice(11, 16);
  const night = hm < sunrise || hm >= sunset;
  return {
    all, ok, today, nowH, curT, curW, days, hours, hs, night, sunrise, sunset,
    feels: med(ok.map((x) => x.r.current?.feels)), humidity: med(ok.map((x) => x.r.current?.humidity)),
    aqi: curOf('aqi'), aqiText: curOf('aqiText'), pm25: cy?.current?.pm25, wind: cy?.current?.wind, windDir: cy?.current?.windDir, windText: mj?.current?.windText,
    pressure: curOf('pressure'), visibility: cy?.current?.visibility, uv: cy?.current?.uv,
    minutely: cy?.minutely, alerts: cy?.alerts || [], life: cy?.life, keypoint: cy?.note || ok.find((x) => x.meta.id === 'qweather')?.r.note,
    trend: mj?.trend, loading: S.data[loc.key]?.loading, at: S.data[loc.key]?.at,
  };
}

// ---------- 渲染主页 ----------
const aqiLv = (v) => (v == null ? 0 : v <= 50 ? 1 : v <= 100 ? 2 : v <= 150 ? 3 : v <= 200 ? 4 : v <= 300 ? 5 : 6);
const AQI_T = ['', '优', '良', '轻度污染', '中度污染', '重度污染', '严重污染'];
const dirName = (deg) => (deg == null ? '' : ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round(((deg % 360) / 45)) % 8] + '风');
const beaufort = (kmh) => { if (kmh == null) return null; const b = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118]; let i = 0; while (i < b.length && kmh >= b[i]) i++; return i; };
const ICO = {
  hum: '<svg viewBox="0 0 24 24"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></svg>',
  wind: '<svg viewBox="0 0 24 24"><path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h8"/></svg>',
  feel: '<svg viewBox="0 0 24 24"><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  gauge: '<svg viewBox="0 0 24 24"><path d="M12 14l4-4"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/></svg>',
  leaf: '<svg viewBox="0 0 24 24"><path d="M5 19c8 0 14-6 14-14-8 0-14 6-14 14zM5 19l7-7"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path d="M7 15a5 5 0 1 1 9.6-2H17a3 3 0 0 1 0 6H8M8 21l1-2M12 21l1-2"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2L12 3zM12 10v5M12 18v.5"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  layers: '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/></svg>',
  loc: '<svg viewBox="0 0 24 24" class="locico"><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>',
};

function render() {
  const loc = cur();
  renderDots();
  if (!loc) {
    $('#cityName').textContent = '聚合天气';
    $('#content').innerHTML = `<div class="empty">还没有城市<br><span class="btn" id="addFirst">添加城市</span></div>`;
    $('#addFirst').onclick = () => { openPage('cities'); openSearch(); };
    return;
  }
  $('#cityName').innerHTML = `${loc.located ? ICO.loc : ''}${esc(loc.name)}`;
  const A = agg(loc);
  if (!A) return;
  setBg(A.ok.length ? A.curW : '', A.night);

  let h = '';
  // Hero
  if (!A.ok.length) {
    h += `<div class="hero"><div class="t skel" style="width:160px;height:100px;margin:0 auto"></div><div class="w skel" style="width:120px;height:20px;margin:14px auto 0"></div></div>`;
  } else {
    const d0 = A.days[0];
    const lv = aqiLv(A.aqi);
    h += `<div class="hero fade"><div class="t">${r0(A.curT)}<sup>°</sup></div>
      <div class="w">${esc(A.curW)}</div>
      <div class="r">${d0 ? `最高 ${r0(d0.max)}° 最低 ${r0(d0.min)}°` : ''}${A.feels != null ? ` · 体感 ${r0(A.feels)}°` : ''}</div>
      <div class="tags">${A.aqi != null ? `<span class="tag aqi${lv}">空气${esc(A.aqiText || AQI_T[lv])} ${r0(A.aqi)}</span>` : ''}${A.alerts.map((a, i) => `<span class="tag warn" data-alert="${i}">${ICO.warn.replace('<svg', '<svg style="width:13px;height:13px"')}${esc((a.title || '').replace(/^.*?发布/, '').replace(/信号$/, '') || '预警')}</span>`).join('')}</div></div>`;
  }

  // 各源实况
  h += `<div class="card"><h3><span class="l">${ICO.layers}各源实况</span><span class="more" data-go="src">${A.ok.length}/${A.all.filter((x) => !x.r.skip).length} 源${A.loading ? ' · 更新中' : ''}${ICO.chev}</span></h3><div class="srcrow">`;
  for (const { meta, r } of A.all) {
    h += `<div class="sc" data-src="${meta.id}"><div class="n"><span class="dot" style="background:${meta.color}"></span>${esc(meta.short)}</div>`;
    if (r.ok) h += `<div class="v">${r0(r.current?.temp)}°</div><div class="x">${esc(r.current?.text || '')}${r.stale ? ' · 旧' : ''}</div>`;
    else if (r.pending) h += `<div class="mini-spin"></div><div class="x">加载中</div>`;
    else h += `<div class="v" style="font-size:15px;margin:6px 0 4px">—</div><div class="x">${r.skip ? '仅国内' : '失败'}</div>`;
    h += `</div>`;
  }
  h += `</div></div>`;

  // 预警详情
  A.alerts.forEach((a, i) => { h += `<div class="card alert" data-alertcard="${i}"><div class="at">${ICO.warn.replace('<svg', '<svg style="width:16px;height:16px;vertical-align:-3px"')} ${esc(a.title)}</div><div class="ad">${esc(a.text)}</div></div>`; });

  // 分钟级降水
  if (A.minutely?.text) {
    const p = A.minutely.precip || [], mx = Math.max(0.05, ...p);
    h += `<div class="card mins"><h3><span class="l">${ICO.rain}未来两小时</span><span>彩云</span></h3>${esc(A.minutely.text)}`;
    if (p.some((v) => v > 0)) h += `<div class="bar">${p.map((v) => `<i style="height:${Math.max(2, (v / mx) * 100)}%"></i>`).join('')}</div><div class="ax"><span>现在</span><span>30分</span><span>1小时</span><span>90分</span><span>2小时</span></div>`;
    h += `</div>`;
  } else if (A.keypoint) h += `<div class="card mins">${esc(A.keypoint)}</div>`;

  // 逐小时
  if (A.hours.length) {
    h += `<div class="card"><h3><span class="l">${ICO.clock}逐小时预报</span><span>${A.hs.length} 源中位</span></h3><div class="hours" id="hours">`;
    const temps = A.hours.map((x) => x.temp).filter((v) => v != null), tmin = Math.min(...temps), tmax = Math.max(...temps);
    const W = 58, H = 44, pts = A.hours.map((x, i) => [i * W + W / 2, x.temp == null ? null : 6 + (H - 12) * (1 - (x.temp - tmin) / ((tmax - tmin) || 1))]);
    let path = '', seg = false; pts.forEach(([x, y]) => { if (y == null) { seg = false; return; } path += (seg ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1); seg = true; });
    // 每源细线
    let lines = '';
    for (const x of A.hs) {
      if (S.hiddenLines.has(x.meta.id)) continue;
      let p = '', sg = false;
      A.hours.forEach((hh, i) => { const v = hh.per[x.meta.id]; if (v == null) { sg = false; return; } const y = 6 + (H - 12) * (1 - (v - tmin) / ((tmax - tmin) || 1)); p += (sg ? 'L' : 'M') + (i * W + W / 2).toFixed(1) + ',' + Math.max(0, Math.min(H, y)).toFixed(1); sg = true; });
      lines += `<path d="${p}" stroke="${x.meta.color}" stroke-width="1.2" fill="none" opacity=".75"/>`;
    }
    h += `<div style="display:flex;flex-direction:column;min-width:${A.hours.length * W}px">`;
    h += `<div style="display:flex">${A.hours.map((x, i) => { const hr = x.time.slice(11, 13); const isNight = hr < A.sunrise.slice(0, 2) || hr >= A.sunset.slice(0, 2); return `<div class="hr${i === 0 ? ' now' : ''}"><div class="h">${i === 0 ? '现在' : x.time.endsWith('T00:00') ? x.time.slice(5, 10).replace('-', '/') : hr + '时'}</div><div class="ic">${icon(x.text, isNight)}</div><div class="condition">${esc(x.text || '–')}</div><div class="p">${x.pop > 0 ? r0(x.pop) + '%' : ''}</div></div>`; }).join('')}</div>`;
    h += `<svg class="hcurve" viewBox="0 0 ${A.hours.length * W} ${H}" preserveAspectRatio="none" style="width:${A.hours.length * W}px;height:${H}px;overflow:visible">${lines}<path d="${path}" stroke="#fff" stroke-width="2.5" fill="none" stroke-linejoin="round"/></svg>`;
    h += `<div style="display:flex">${A.hours.map((x) => `<div class="hr"><div class="tv">${r0(x.temp)}°</div></div>`).join('')}</div></div></div>`;
    h += `<div class="hsrc">${A.hs.map((x) => `<span data-line="${x.meta.id}" class="${S.hiddenLines.has(x.meta.id) ? '' : 'on'}"><span class="dot" style="background:${x.meta.color}"></span>${esc(x.meta.short)}</span>`).join('')}</div>`;
    h += `<div class="hour-heading">各源逐小时对比<small>左右滑动查看</small></div>${hourTable(A.hs, A.hours.map(v => v.time), '各源逐小时对比')}</div>`;
  }

  // 15 天
  if (A.days.length) {
    const all = A.days.flatMap((d) => [d.min, d.max]).filter((v) => v != null), lo = Math.min(...all), hi = Math.max(...all), sp = (hi - lo) || 1;
    h += `<div class="card"><h3><span class="l">${ICO.cal}${A.days.length} 天预报</span><span>点按查看各源</span></h3>`;
    A.days.forEach((d, i) => {
      const x = new Date(d.date + 'T00:00:00');
      const label = i === 0 ? '今天' : i === 1 ? '明天' : '周' + WK[x.getDay()];
      const wx = d.day && d.night && d.day !== d.night ? `${d.day}转${d.night}` : d.day || d.night;
      h += `<div class="day" data-day="${i}"><div class="d">${label}<small>${d.date.slice(5).replace('-', '/')}</small></div><div class="ic">${icon(d.day || d.night)}</div>
        <div class="wx">${esc(wx)}${d.pop != null && d.pop >= 20 ? `<b>${r0(d.pop)}%</b>` : ''}${d.spread >= 4 ? `<span class="split">分歧${d.spread}°</span>` : ''}</div>
        <div class="lo">${r0(d.min)}°</div>
        <div class="rng"><i style="left:${(((d.min ?? lo) - lo) / sp * 100).toFixed(1)}%;right:${((hi - (d.max ?? hi)) / sp * 100).toFixed(1)}%"></i>${i === 0 && A.curT != null ? `<u style="left:${((A.curT - lo) / sp * 100).toFixed(1)}%"></u>` : ''}</div>
        <div class="hi">${r0(d.max)}°</div></div>`;
    });
    if (A.trend?.fallTrendDesc?.[0]) h += `<div style="font-size:12px;color:var(--fg2);margin-top:8px">墨迹 40 天趋势：${esc(A.trend.fallTrendDesc[0].desc)}${A.trend.tempTrendDesc?.[0] ? '，' + esc(A.trend.tempTrendDesc[0].desc) : ''}</div>`;
    h += `</div>`;
  }

  // 详情网格
  if (A.ok.length) {
    const bf = beaufort(A.wind);
    const g = [
      ['feel', '体感温度', A.feels != null ? `${r0(A.feels)}<small>°</small>` : '–', A.feels != null && A.curT != null ? (A.feels < A.curT - 2 ? '风让体感更冷' : A.feels > A.curT + 2 ? '湿度让体感更热' : '与实际温度相近') : ''],
      ['hum', '湿度', A.humidity != null ? `${r0(A.humidity)}<small>%</small>` : '–', A.humidity != null ? (A.humidity > 80 ? '潮湿' : A.humidity < 30 ? '干燥' : '舒适') : ''],
      ['wind', '风', bf != null ? `${bf}<small>级</small>` : A.windText ? `<span style="font-size:20px">${esc(A.windText)}</span>` : '–', bf != null ? `${dirName(A.windDir)} ${r0(A.wind)} km/h` : ''],
      ['sun', '紫外线', A.uv ? `<span style="font-size:22px">${esc(A.uv)}</span>` : '–', ''],
      ['eye', '能见度', A.visibility != null ? `${r0(A.visibility)}<small>km</small>` : '–', ''],
      ['gauge', '气压', A.pressure != null ? `${r0(A.pressure)}<small>hPa</small>` : '–', ''],
      ['leaf', '空气质量', A.aqi != null ? `${r0(A.aqi)}` : '–', A.aqi != null ? `${AQI_T[aqiLv(A.aqi)]}${A.pm25 != null ? ` · PM2.5 ${r0(A.pm25)}` : ''}` : ''],
      ['sun', '日出日落', `<span style="font-size:20px">${esc(A.sunrise)}</span>`, `日落 ${esc(A.sunset)}`],
    ];
    h += `<div class="grid">${g.map(([ic, k, v, s]) => `<div class="card gi"><div class="k">${ICO[ic]}${k}</div><div class="v">${v}</div><div class="s">${esc(s)}</div></div>`).join('')}</div>`;
    if (A.life && Object.values(A.life).some(Boolean)) h += `<div class="card"><h3><span class="l">${ICO.leaf}生活指数</span><span>彩云</span></h3><div class="life">${Object.entries(A.life).map(([k, v]) => `<div>${k}<b>${esc(v || '–')}</b></div>`).join('')}</div></div>`;
  }

  const ts = A.at ? new Date(A.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
  h += `<div class="foot">${ts ? `${ts} 更新 · ` : ''}数据来自 和风 / 彩云 / 墨迹 / Apple / AccuWeather<br>温度取各源中位数，仅供参考</div>`;

  const sc = $('#scroller'), y = sc.scrollTop, hx = $('#hours')?.scrollLeft || 0;
  const left = $('#content .hour-compare')?.scrollLeft || 0;
  $('#content').innerHTML = h;
  if ($('#content .hour-compare')) $('#content .hour-compare').scrollLeft = left;
  sc.scrollTop = y; if ($('#hours')) $('#hours').scrollLeft = hx;
  bindHome(A);
  if ($('#srcPage').classList.contains('on')) renderSrcPage();
  if ($('#sheet').classList.contains('on')) {
    const day = A.days.findIndex(d => d.date === $('#sheet').dataset.date);
    if (day >= 0) openDay(A, day, true);
  }
}

function bindHome(A) {
  $$('[data-day]').forEach((e) => (e.onclick = () => openDay(A, +e.dataset.day)));
  $$('[data-line]').forEach((e) => (e.onclick = () => { const id = e.dataset.line; S.hiddenLines.has(id) ? S.hiddenLines.delete(id) : S.hiddenLines.add(id); tap(); render(); }));
  $$('[data-go=src], .sc').forEach((e) => (e.onclick = () => { renderSrcPage(); openPage('srcPage'); }));
  $$('[data-alertcard]').forEach((e) => (e.onclick = () => e.classList.toggle('open')));
  $$('[data-alert]').forEach((e) => (e.onclick = () => $(`[data-alertcard="${e.dataset.alert}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })));
}

// ---------- 背景 & 动效 ----------
let lastBg = '';
function setBg(text, night) {
  const c = text ? bgClass(text, night) : '';
  if (c === lastBg) return; lastBg = c;
  $('#bg').className = 'bg ' + c;
  document.querySelector('.fx')?.remove();
  if (!S.settings.effects) return;
  const k = kind(text);
  const fx = document.createElement('div'); fx.className = 'fx';
  if (['lrain', 'rain', 'storm', 'sleet'].includes(k)) {
    const n = k === 'lrain' ? 40 : 80;
    for (let i = 0; i < n; i++) { const e = document.createElement('i'); e.style.cssText = `left:${Math.random() * 110}%;height:${10 + Math.random() * 14}px;animation-duration:${0.5 + Math.random() * 0.4}s;animation-delay:${-Math.random() * 2}s;opacity:${0.3 + Math.random() * 0.5}`; fx.appendChild(e); }
  } else if (k === 'snow') {
    fx.classList.add('snow');
    for (let i = 0; i < 50; i++) { const e = document.createElement('i'); const s = 3 + Math.random() * 5; e.style.cssText = `left:${Math.random() * 100}%;width:${s}px;height:${s}px;animation-duration:${5 + Math.random() * 6}s;animation-delay:${-Math.random() * 10}s;opacity:${0.5 + Math.random() * 0.5}`; fx.appendChild(e); }
  } else if (k === 'clear' && night) {
    for (let i = 0; i < 40; i++) { const e = document.createElement('i'); e.className = 'star'; e.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 45}%;animation-delay:${-Math.random() * 3}s`; fx.appendChild(e); }
  } else return;
  document.body.insertBefore(fx, $('#app'));
}

// ---------- 底部弹层：某日各源 ----------
function hourCell(v) {
  if (!v) return '<td class="no-hour" aria-label="暂无预报">·</td>';
  const pop = Number.isFinite(v.pop) && v.pop >= 0 && v.pop <= 100
    ? `<span class="hour-pop" aria-label="降水概率 ${r0(v.pop)}%"><svg aria-hidden="true" viewBox="0 0 12 16"><path d="M6 1C4 4 1 7 1 10a5 5 0 0 0 10 0C11 7 8 4 6 1Z"/></svg>${r0(v.pop)}%</span>` : '';
  return `<td><b>${Number.isFinite(v.temp) ? r0(v.temp) + '°' : '–'}</b><span class="hour-text">${esc(v.text || '–')}</span>${pop}</td>`;
}

function hourTable(sources, times, label) {
  const columns = times.map((time, i) => {
    const date = time.slice(0, 10);
    const showDay = i === 0 || times[i-1].slice(0, 10) !== date;
    return `<th scope="col">${showDay ? esc(date.slice(5).replace('-', '/')) + ' ' : ''}${esc(time.slice(11,13))}时</th>`;
  }).join('');
  const rows = sources.map(({ meta, r }) => {
    const byTime = new Map(r.hourly.map(h => [h.time, h]));
    if (!times.some(t => byTime.has(t))) return '';
    return `<tr><th scope="row"><span class="dot" style="background:${meta.color}"></span> ${esc(meta.short)}</th>${times.map(t => hourCell(byTime.get(t))).join('')}</tr>`;
  }).join('');
  return `<div class="hscr hour-compare" tabindex="0" role="region" aria-label="${esc(label)}"><table><thead><tr><th scope="col">来源</th>${columns}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function openDay(A, i, updating = false) {
  if (!updating) tap();
  const left = updating ? $('#sheetBody .hour-compare')?.scrollLeft || 0 : 0;
  const d = A.days[i], x = new Date(d.date + 'T00:00:00');
  const label = i === 0 ? '今天' : i === 1 ? '明天' : '周' + WK[x.getDay()];
  let h = `<div class="sh-h"><b>${label} ${d.date.slice(5).replace('-', '/')}</b><span>${d.n} 个数据源${d.spread ? ` · 最高温分歧 ${d.spread}°` : ''}</span></div>`;
  h += `<table class="stab"><tr><th>来源</th><th>最高</th><th>最低</th><th>白天</th><th>夜间</th><th>降水</th></tr>`;
  for (const { s, v } of d.rows) h += `<tr><td><span class="dot" style="background:${s.color}"></span> ${esc(s.short)}</td><td class="hi2">${r0(v.max)}°</td><td class="lo2">${r0(v.min)}°</td><td>${esc(v.day || '–')}</td><td>${esc(v.night || '–')}</td><td>${v.pop != null ? r0(v.pop) + '%' : '–'}</td></tr>`;
  h += `<tr><td><b>中位数</b></td><td class="hi2"><b>${r0(d.max)}°</b></td><td class="lo2"><b>${r0(d.min)}°</b></td><td colspan="3"></td></tr></table>`;
  // 当日逐小时（各源）
  const times = [...new Set(A.hs.flatMap(x => x.r.hourly.map(v => v.time)).filter(t => t.startsWith(d.date)))].sort();
  if (times.length) h += `<div class="gh">当日逐小时</div>${hourTable(A.hs, times, '当日逐小时对比')}`;
  $('#sheetBody').innerHTML = h;
  $('#sheet').dataset.date = d.date;
  if ($('#sheetBody .hour-compare')) $('#sheetBody .hour-compare').scrollLeft = left;
  $('#mask').classList.add('on'); $('#sheet').classList.add('on');
}
function closeSheet() { $('#mask').classList.remove('on'); $('#sheet').classList.remove('on'); }
$('#mask').onclick = closeSheet;
(() => { let y0 = null; const s = $('#sheet');
  s.addEventListener('touchstart', (e) => { if (s.scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true });
  s.addEventListener('touchmove', (e) => { if (y0 != null && e.touches[0].clientY - y0 > 80) { closeSheet(); y0 = null; } }, { passive: true });
  s.addEventListener('touchend', () => (y0 = null)); })();

// ---------- 数据源对比页 ----------
function renderSrcPage() {
  const loc = cur(); if (!loc) return;
  const A = agg(loc);
  let h = `<div class="gh">${esc(loc.name)} · 各数据源状态</div><div class="group">`;
  for (const { meta, r } of A.all) {
    const st = r.ok ? `<span style="color:#34c759">● 正常</span> ${r.ms ?? ''}ms` : r.pending ? '加载中…' : r.skip ? '仅支持国内城市' : `<span style="color:#ff3b30">● ${esc(r.error || '失败')}</span>`;
    h += `<div class="row"><div><div class="rk"><span class="dot" style="background:${meta.color}"></span> ${esc(meta.name)}</div><div class="rd">${r.ok ? `${r.daily?.length || 0} 天 · ${r.hourly?.length || 0} 小时 · ${esc(r.note || '')}` : ''}</div></div><div class="rv">${st}</div></div>`;
  }
  h += `</div>`;
  if (A.hours.length) h += `<div class="gh">逐小时对比</div>${hourTable(A.hs, A.hours.map(v => v.time), '逐小时对比')}`;
  if (A.days.length) {
    h += `<div class="gh">逐日天气与高低温对比</div><div class="hscr"><table class="stab"><tr><th>来源</th>${A.days.map((d, i) => `<th>${i === 0 ? '今天' : i === 1 ? '明天' : d.date.slice(5).replace('-', '/')}</th>`).join('')}</tr>`;
    for (const { meta, r } of A.ok) h += `<tr><td><span class="dot" style="background:${meta.color}"></span> ${esc(meta.short)}</td>${A.days.map((d) => { const v = r.daily.find((x) => x.date === d.date); return `<td>${v ? `<span class="hi2">${r0(v.max)}</span>/<span class="lo2">${r0(v.min)}</span><span class="daily-weather">${esc([v.day, v.night].filter((w, i, a) => w && a.indexOf(w) === i).join('转') || '–')}</span>` : '·'}</td>`; }).join('')}</tr>`;
    h += `<tr><td><b>中位</b></td>${A.days.map((d) => `<td><b><span class="hi2">${r0(d.max)}</span>/<span class="lo2">${r0(d.min)}</span></b></td>`).join('')}</tr></table></div>`;
  }
  h += `<div class="ver">和风、墨迹仅覆盖国内；Apple 数据经服务器中转获取。<br>各源数据均来自其公开网页 / 客户端接口，仅供个人参考。</div>`;
  const positions = $$('#srcBody .hscr').map(el => el.scrollLeft);
  $('#srcBody').innerHTML = h;
  $$('#srcBody .hscr').forEach((el,i) => { el.scrollLeft = positions[i] || 0; });
}

// ---------- 城市圆点 & 左右滑动切换 ----------
function renderDots() { $('#dots').innerHTML = S.cities.length > 1 ? S.cities.map((_, i) => `<i class="${i === S.idx ? 'on' : ''}"></i>`).join('') : ''; }
function switchCity(i) {
  if (i < 0 || i >= S.cities.length || i === S.idx) return;
  S.idx = i; store.set('idx', i); tap(); lastBg = '';
  $('#scroller').scrollTop = 0; render(); load(cur());
}
(() => { let x0, y0, t0, lock;
  const sc = $('#scroller');
  sc.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); lock = !!e.target.closest('.hours,.srcrow,.hscr'); }, { passive: true });
  sc.addEventListener('touchend', (e) => {
    if (lock || x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50 && Date.now() - t0 < 600) switchCity(S.idx + (dx < 0 ? 1 : -1));
  }, { passive: true }); })();

// ---------- 下拉刷新 ----------
let ptrOn = false;
function stopPtr() { if (!ptrOn) return; ptrOn = false; const p = $('#ptr'); p.classList.remove('loading'); p.style.height = '0'; $('#ptrText').textContent = '下拉刷新'; }
(() => { const sc = $('#scroller'), p = $('#ptr'); let y0 = null, pull = 0;
  sc.addEventListener('touchstart', (e) => { if (sc.scrollTop <= 0 && !ptrOn) y0 = e.touches[0].clientY; }, { passive: true });
  sc.addEventListener('touchmove', (e) => { if (y0 == null) return; pull = Math.max(0, (e.touches[0].clientY - y0) * 0.5); if (pull > 0) { p.style.transition = 'none'; p.style.height = Math.min(pull, 90) + 'px'; $('#ptrText').textContent = pull > 60 ? '松开刷新' : '下拉刷新'; } }, { passive: true });
  sc.addEventListener('touchend', () => {
    if (y0 == null) return; y0 = null; p.style.transition = '';
    if (pull > 60 && cur()) { ptrOn = true; tap(); p.style.height = '44px'; p.classList.add('loading'); $('#ptrText').textContent = '正在更新'; load(cur(), { force: true }); setTimeout(stopPtr, 15000); }
    else p.style.height = '0';
    pull = 0;
  }); })();
$('#scroller').addEventListener('scroll', () => $('#topbar').classList.toggle('solid', $('#scroller').scrollTop > 40), { passive: true });

// ---------- 城市管理 ----------
$('#btnCities').onclick = () => { renderCities(); openPage('cities'); };
let editing = false;
$('#btnEdit').onclick = () => { editing = !editing; $('#btnEdit').textContent = editing ? '完成' : '编辑'; renderCities(); };
function renderCities() {
  const box = $('#cityList'); box.classList.toggle('editing', editing);
  box.innerHTML = S.cities.map((c, i) => {
    const A = S.data[c.key] ? agg(c) : null;
    const t = A?.ok.length ? A.curT : null, w = A?.ok.length ? A.curW : '';
    const d0 = A?.days?.[0];
    return `<div class="ccard cc-${w ? bgClass(w, A.night) : 'cloudy-day'}" data-city="${i}"><div><div class="cn">${c.located ? ICO.loc : ''}${esc(c.name)}</div><div class="cs">${esc(w || c.affiliation || '')}${d0 ? ` ${r0(d0.max)}° / ${r0(d0.min)}°` : ''}</div></div><div class="ct">${t != null ? r0(t) + '°' : ''}</div>${c.located ? '' : `<div class="del" data-del="${i}">删除</div>`}</div>`;
  }).join('') || '<div class="ver">还没有城市，点上方搜索添加</div>';
  $$('[data-city]', box).forEach((e) => (e.onclick = (ev) => {
    if (ev.target.closest('[data-del]')) return;
    if (editing) return;
    back(); switchCity(+e.dataset.city); if (+e.dataset.city === S.idx) render();
  }));
  $$('[data-del]', box).forEach((e) => (e.onclick = () => {
    const i = +e.dataset.del; const c = S.cities[i];
    S.cities.splice(i, 1); delete S.data[c.key];
    if (S.idx >= S.cities.length) S.idx = Math.max(0, S.cities.length - 1);
    store.set('cities', S.cities); store.set('idx', S.idx); tap(); renderCities(); render(); toast(`已删除 ${c.name}`);
  }));
}
function addCity(l, { located = false } = {}) {
  const key = l.key;
  if (located) {
    const i = S.cities.findIndex((c) => c.located);
    if (i >= 0) S.cities[i] = { ...l, located: true }; else S.cities.unshift({ ...l, located: true });
    S.idx = 0;
  } else {
    const i = S.cities.findIndex((c) => c.key === key && !c.located);
    if (i >= 0) S.idx = i; else { S.cities.push(l); S.idx = S.cities.length - 1; }
  }
  store.set('cities', S.cities); store.set('idx', S.idx);
  lastBg = ''; render(); load(cur());
}

// ---------- 搜索 ----------
$('#openSearch').onclick = openSearch;
async function openSearch() {
  openPage('search'); $('#q').value = ''; $('#sugList').innerHTML = ''; $('#hotBox').style.display = '';
  setTimeout(() => $('#q').focus(), 300);
  if (!$('#hotList').children.length) {
    const hot = await hotCities();
    $('#hotList').innerHTML = hot.slice(0, 18).map((l, i) => `<span class="chip" data-hot="${i}">${esc(l.name)}</span>`).join('');
    $$('[data-hot]').forEach((e) => (e.onclick = () => { pickCity(hot[+e.dataset.hot]); }));
  }
}
function pickCity(l) { tap(); back(); back(); addCity(l); toast(`已添加 ${l.name}`); }
let qt;
$('#q').addEventListener('input', () => {
  clearTimeout(qt); const v = $('#q').value.trim();
  $('#hotBox').style.display = v ? 'none' : '';
  if (!v) { $('#sugList').innerHTML = ''; return; }
  qt = setTimeout(async () => {
    try {
      const list = await searchCity(v);
      if ($('#q').value.trim() !== v) return;
      $('#sugList').innerHTML = list.length ? list.slice(0, 20).map((l, i) => `<div class="sug" data-sug="${i}"><div><b>${esc(l.name)}</b><br><small>${esc(l.affiliation)}</small></div>${S.cities.some((c) => c.key === l.key) ? '<span class="added">已添加</span>' : ''}</div>`).join('') : '<div class="ver">没有找到相关城市</div>';
      $$('[data-sug]').forEach((e) => (e.onclick = () => pickCity(list[+e.dataset.sug])));
    } catch (e) { $('#sugList').innerHTML = `<div class="ver">搜索失败：${esc(e.message)}</div>`; }
  }, 300);
});
$('#btnLocate').onclick = async () => { tap(); const ok = await locate(true); if (ok) { back(); back(); } };

// ---------- 定位 ----------
async function locate(manual) {
  try {
    if (native) {
      const p = await Geolocation.checkPermissions();
      if (p.location !== 'granted') { const r = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] }); if (r.location !== 'granted' && r.coarseLocation !== 'granted') throw new Error('未授予定位权限'); }
    }
    if (manual) toast('正在定位…');
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60e3 });
    const [l] = await geoCity(pos.coords.latitude, pos.coords.longitude);
    if (!l) throw new Error('无法识别当前位置');
    addCity(l, { located: true });
    if (manual) toast(`已定位到 ${l.name}`);
    return true;
  } catch (e) {
    if (manual) toast('定位失败：' + (e.message || e));
    return false;
  }
}

// ---------- 设置 ----------
$('#btnMore').onclick = () => { renderSettings(); openPage('settings'); };
function renderSettings() {
  const st = S.settings;
  let h = `<div class="gh">数据源</div><div class="group">${SOURCES.map((s) => `<div class="row" data-tog="${s.id}"><div><div class="rk"><span class="dot" style="background:${s.color}"></span> ${esc(s.name)}</div><div class="rd">${s.cnOnly ? '仅国内城市' : '全球'}${s.viaServer ? ' · 经服务器' : ' · 手机直连'}</div></div><div class="sw ${st.sources[s.id] ? 'on' : ''}"></div></div>`).join('')}</div>`;
  h += `<div class="gh">主数据（首页大字温度、15 天预报的取值）</div><div class="group">${[['median', '多源中位数', '推荐：减少单一来源偏差'], ...SOURCES.map((s) => [s.id, s.name, '以该源为准，缺失时用中位数'])].map(([k, n, d]) => `<div class="row" data-prim="${k}"><div><div class="rk">${esc(n)}</div><div class="rd">${d}</div></div><div class="rv" style="color:var(--acc);font-size:18px">${st.primary === k ? '✓' : ''}</div></div>`).join('')}</div>`;
  h += `<div class="gh">显示</div><div class="group"><div class="row" data-set="effects"><div class="rk">天气动效</div><div class="sw ${st.effects ? 'on' : ''}"></div></div><div class="row" data-set="autoLocate"><div><div class="rk">启动时自动定位</div><div class="rd">更新“当前位置”城市</div></div><div class="sw ${st.autoLocate ? 'on' : ''}"></div></div></div>`;
  if (Capacitor.getPlatform() === 'android') {
    h += `<div class="gh">桌面卡片</div><div class="group"><div class="row" id="addWidget"><div><div class="rk">添加逐小时预报</div><div class="rd">跟随当前城市 · 通过聚合服务后台更新</div></div><div class="rv">${ICO.chev}</div></div></div>`;
  }
  h += `<div class="gh">其它</div><div class="group"><div class="row" id="clrCache"><div class="rk">清除缓存</div><div class="rv">${ICO.chev}</div></div><div class="row" id="aboutRow"><div class="rk">关于</div><div class="rv">v1.1.0 ${ICO.chev}</div></div></div>`;
  h += `<div class="ver">聚合天气 v1.1.0<br>多源对比，取中位数，减少单一来源的偏差</div>`;
  $('#settingsBody').innerHTML = h;
  $$('[data-tog]').forEach((e) => (e.onclick = () => {
    const id = e.dataset.tog; st.sources[id] = !st.sources[id];
    if (!Object.values(st.sources).some(Boolean)) { st.sources[id] = true; return toast('至少保留一个数据源'); }
    store.set('settings', st); tap(); renderSettings(); S.data = {}; if (cur()) load(cur(), { force: true });
  }));
  $$('[data-prim]').forEach((e) => (e.onclick = () => { st.primary = e.dataset.prim; store.set('settings', st); tap(); renderSettings(); render(); }));
  $$('[data-set]').forEach((e) => (e.onclick = () => { const k = e.dataset.set; st[k] = !st[k]; store.set('settings', st); tap(); renderSettings(); if (k === 'effects') { lastBg = ''; render(); } }));
  const addWidget = $('#addWidget');
  if (addWidget) addWidget.onclick = async () => {
    tap();
    const result = await WeatherCard.pin().catch(() => null);
    if (!result?.requested) toast('长按桌面 → 小组件 → 聚合天气');
  };
  $('#clrCache').onclick = () => { S.data = {}; store.set('cache', {}); toast('缓存已清除'); if (cur()) load(cur(), { force: true }); };
  $('#aboutRow').onclick = () => toast('数据来自各家公开接口，仅供参考');
}

// ---------- 启动 ----------
(async () => {
  S.cities = await store.get('cities', []);
  S.idx = Math.min(await store.get('idx', 0), Math.max(0, S.cities.length - 1));
  S.settings = { ...S.settings, ...(await store.get('settings', {})) };
  S.settings.sources = { ...Object.fromEntries(SOURCES.map((s) => [s.id, true])), ...(S.settings.sources || {}) };
  const cache = await store.get('cache', {});
  for (const [k, v] of Object.entries(cache)) S.data[k] = { ...v, loading: false, at: v.at || 0 };
  render();
  if (native) setTimeout(() => SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {}), 120);
  if (cur()) load(cur());
  if (!S.cities.length || (S.settings.autoLocate && S.cities.some((c) => c.located))) {
    const ok = await locate(false);
    if (!ok && !S.cities.length) { const [l] = await searchCity('北京').catch(() => []); if (l) addCity(l); }
  }
  // 回到前台：超过 10 分钟自动刷新
  App.addListener('appStateChange', ({ isActive }) => { if (isActive && cur()) load(cur()); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cur()) load(cur()); });
})();