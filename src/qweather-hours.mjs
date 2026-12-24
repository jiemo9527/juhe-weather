// 和风的 0am 表示午夜，12am 表示正午。按城市墙上时间计算，不套用设备或服务器时区。
export function qweatherHours(html, icons, shift = 28800) {
  const match = /window\.hour24\s*=\s*(\[[^\]]*\])/.exec(html);
  if (!match) return [];
  let rows;
  try { rows = JSON.parse(match[1]); } catch { return []; }
  const stamp = /current-time["']>\s*(\d{4})-(\d\d)-(\d\d)\s+(\d{1,2}):/.exec(html);
  const hour = 3600000;
  const anchor = stamp ? Date.UTC(+stamp[1], +stamp[2]-1, +stamp[3], +stamp[4])
    : Math.floor((Date.now() + shift * 1000) / hour) * hour;
  const baseHour = new Date(anchor).getUTCHours();
  const result = [];
  let start;
  for (const row of rows.slice(0, 24)) {
    const label = /^(\d{1,2})(am|pm)$/i.exec(String(row?.time ?? '').trim());
    if (!label || +label[1] > 12) continue;
    const n = +label[1];
    const clock = n < 12 && label[2].toLowerCase() === 'pm' ? n + 12 : n;
    // 首小时可能在实况后一至两小时，也可能刚刚过去。用标签跨日，不猜测缺失项。
    if (start == null) {
      const delta = (clock - baseHour + 24) % 24;
      start = anchor + (delta > 12 ? delta - 24 : delta) * hour;
    }
    const offset = (clock - new Date(start).getUTCHours() + 24) % 24;
    const time = new Date(start + offset * hour).toISOString().slice(0, 16);
    if (!/^-?\d+(?:\.\d+)?$/.test(String(row.tmp).trim())) continue;
    if (result.length && time <= result[result.length - 1].time) continue;
    const windDir = row.deg == null || String(row.deg).trim() === '' ? null : Number(row.deg);
    result.push({ time, temp: Number(row.tmp), text: Object.hasOwnProperty.call(icons, row.code) ? icons[row.code] : null,
      windDir: windDir != null && windDir >= 0 && windDir <= 360 ? windDir : null, pop: null });
  }
  return result;
}
