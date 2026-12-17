// 天气图标（内联 SVG，彩色），按中文天气描述匹配
const SUN = '<circle cx="32" cy="32" r="11" fill="#FFC53D"/><g stroke="#FFC53D" stroke-width="3.5" stroke-linecap="round"><path d="M32 9v6M32 49v6M9 32h6M49 32h6M15.7 15.7l4.2 4.2M44.1 44.1l4.2 4.2M15.7 48.3l4.2-4.2M44.1 19.9l4.2-4.2"/></g>';
const MOON = '<path d="M40 12a20 20 0 1 0 12 30A17 17 0 0 1 40 12z" fill="#FFE29A"/>';
const CLOUD = (x = 0, y = 0, c = '#F1F5F9', s = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M20 50h26a11 11 0 0 0 0-22 15 15 0 0 0-28.6 4A9 9 0 0 0 20 50z" fill="${c}"/>`;
const DARK = '#B9C3CF';
const RAIN = (n) => `<g stroke="#6EC1FF" stroke-width="3" stroke-linecap="round">${[[24, 54], [34, 54], [44, 54]].slice(0, n).map(([x, y]) => `<path d="M${x} ${y}l-3 7"/>`).join('')}</g>`;
const SNOW = '<g fill="#fff"><circle cx="24" cy="57" r="2.6"/><circle cx="34" cy="60" r="2.6"/><circle cx="44" cy="57" r="2.6"/></g>';
const BOLT = '<path d="M35 46l-6 10h6l-3 8 9-12h-6l4-6z" fill="#FFD43B"/>';
const FOG = '<g stroke="#E2E8F0" stroke-width="3.5" stroke-linecap="round"><path d="M14 26h36M10 34h44M16 42h32M20 50h24"/></g>';
const HAZE = '<g stroke="#E8D5A8" stroke-width="3.5" stroke-linecap="round"><path d="M14 26h36M10 34h44M16 42h32M20 50h24"/></g>';
const WIND = '<g stroke="#E2E8F0" stroke-width="3.5" stroke-linecap="round" fill="none"><path d="M10 26h30a6 6 0 1 0-6-6M10 36h40a6 6 0 1 1-6 6M10 46h22"/></g>';

const svg = (b) => `<svg viewBox="0 0 64 64" class="wi" aria-hidden="true">${b}</svg>`;
const ICONS = {
  clear: (n) => svg(n ? MOON : SUN),
  partly: (n) => svg(`<g transform="translate(6 -6) scale(.8)">${n ? MOON : SUN}</g>${CLOUD(2, 6)}`),
  cloudy: () => svg(`${CLOUD(-6, -6, DARK, 0.9)}${CLOUD(4, 4)}`),
  overcast: () => svg(`${CLOUD(-6, -6, '#94A3B8', 0.9)}${CLOUD(4, 4, DARK)}`),
  lrain: () => svg(`${CLOUD(0, -4, DARK)}${RAIN(2)}`),
  rain: () => svg(`${CLOUD(0, -4, '#94A3B8')}${RAIN(3)}`),
  storm: () => svg(`${CLOUD(0, -6, '#8391A3')}${BOLT}${RAIN(1)}`),
  snow: () => svg(`${CLOUD(0, -4, '#E2E8F0')}${SNOW}`),
  sleet: () => svg(`${CLOUD(0, -4, DARK)}${RAIN(1)}<circle cx="40" cy="58" r="2.6" fill="#fff"/>`),
  fog: () => svg(FOG),
  haze: () => svg(HAZE),
  wind: () => svg(WIND),
};

// 返回分类：用于图标和背景
export function kind(text = '') {
  const t = String(text);
  if (!t) return 'cloudy';
  if (/雷/.test(t)) return 'storm';
  if (/雨夹雪|冻雨|冰/.test(t)) return 'sleet';
  if (/雪/.test(t)) return 'snow';
  if (/暴雨|大雨|中雨|强阵雨/.test(t)) return 'rain';
  if (/雨/.test(t)) return 'lrain';
  if (/霾|沙|尘/.test(t)) return 'haze';
  if (/雾/.test(t)) return 'fog';
  if (/风/.test(t)) return 'wind';
  if (/阴/.test(t)) return 'overcast';
  if (/少云|晴间|多云/.test(t)) return /晴/.test(t) && !/多云/.test(t) ? 'partly' : 'partly';
  if (/晴/.test(t)) return 'clear';
  return 'cloudy';
}
export const icon = (text, night) => (ICONS[kind(text)] || ICONS.cloudy)(night);

// 背景类
export function bgClass(text, night) {
  const k = kind(text);
  if (k === 'clear') return night ? 'clear-night' : 'clear-day';
  if (k === 'partly' || k === 'cloudy') return night ? 'cloudy-night' : 'cloudy-day';
  if (k === 'overcast' || k === 'wind') return night ? 'overcast-night' : 'overcast';
  if (k === 'lrain' || k === 'rain' || k === 'storm' || k === 'sleet') return night ? 'rain-night' : 'rain';
  if (k === 'snow') return 'snow';
  if (k === 'fog') return 'fog';
  if (k === 'haze') return 'haze';
  return night ? 'cloudy-night' : 'cloudy-day';
}
