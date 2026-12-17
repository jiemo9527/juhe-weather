import { SOURCES, fetchSource, searchCity, geoCity, hotCities } from '../src/data.js';
const qs = process.argv.slice(2).length ? process.argv.slice(2) : ['上海', '朝阳区', '西湖区', '青岛', 'Tokyo'];
console.log('hot', (await hotCities()).length);
console.log('geo', (await geoCity(30.27, 120.15))[0]?.name);
for (const q of qs) {
  const [loc] = await searchCity(q);
  const res = await Promise.all(SOURCES.map((s) => fetchSource(s, loc)));
  console.log(`== ${loc.name} ${loc.affiliation}`);
  for (const r of res) console.log('  ', r.id.padEnd(9), r.ok ? `ok ${String(r.ms).padStart(5)}ms ${r.daily.length}d/${r.hourly.length}h cur=${r.current?.temp} ${r.current?.text} aqi=${r.current?.aqi ?? ''} ${r.minutely?.text ? 'min✓' : ''} ${r.life ? 'life✓' : ''} ${(r.note || '').slice(0, 30)}` : (r.skip ? '- ' : 'FAIL ') + r.error);
}
