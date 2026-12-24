import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { get } from 'node:http';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

async function startServer(t) {
  const proc = spawn(process.execPath, ['weather-agg/server.mjs'], {env: {...process.env, PORT: '0'}});
  t.after(() => proc.kill());
  const [line] = await Promise.race([once(proc.stdout, 'data'), once(proc, 'exit').then(() => { throw Error('服务启动失败'); })]);
  const port = String(line).match(/:(\d+)/)[1];
  assert.notEqual(port, '0', '启动时输出实际端口');
  return `http://127.0.0.1:${port}`;
}

test('非法请求目标返回 400，服务仍可响应下一次请求', async t => {
  const origin = await startServer(t);
  const [res] = await once(get(origin, {path: '//['}), 'response');
  res.resume();
  assert.equal(res.statusCode, 400);
  assert.equal((await fetch(origin + '/')).status, 200);
});

test('本地聚合服务兼容 App 单源和桌面组件的来源筛选，不向未知源发请求', async t => {
  const base = await startServer(t) + '/api/';
  const loc = 'key=accu:1&lat=1&lon=2&name=test';
  assert.equal((await fetch(base+'source?id=unknown&'+loc)).status, 400);
  const one = await (await fetch(base+'source?id=qweather&'+loc)).json();
  assert.equal(one.id,'qweather');
  assert.equal(one.ok,false);
  const subset = await (await fetch(base+'forecast?only=moji,qweather&'+loc)).json();
  assert.deepEqual(subset.map(s=>s.id), ['qweather','moji']);
  assert.equal((await fetch(base+'forecast?only=unknown&'+loc)).status, 400);
});

async function renderForecast(daily, current = {}, hourly = []) {
  const page = await readFile('weather-agg/index.html', 'utf8');
  const nodes = {'#q': {addEventListener() {}}, '#go': {}, '#loc': {}, '#out': {}, '#chart': {clientWidth: 600}};
  const document = {querySelector: selector => nodes[selector], addEventListener() {}};
  const render = runInNewContext(page.match(/<script>([\s\S]*?)<\/script>/)[1] + '\nrender',
    {document, localStorage: {}, addEventListener() {}});
  render({loc: {}, dates: daily.map(x => x.date), consensus: daily.map(() => ({})),
    sources: [{id: 'caiyun', ok: true, daily, current, hourly}]});
  return {html: nodes['#out'].innerHTML, chart: nodes['#chart'].innerHTML};
}

test('降水概率只显示 0 到 100 的有限百分比，保留零', async () => {
  const values = [0, 12.5, 100, -1, 101, NaN, Infinity, null, '', false, '<img>'];
  const {html} = await renderForecast(values.map((pop, i) => ({date: `2099-01-${i+10}`, pop})));
  const cells = [...html.matchAll(/<span class="w">(.*?)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(cells.slice(0, 3), [' · 0%', ' · 12.5%', ' · 100%']);
  assert.deepEqual(cells.slice(3), values.slice(3).map(() => ''));
});

test('日期、湿度和逐小时图表标签按文本转义', async () => {
  const {html, chart} = await renderForecast([{date: '9999-<day>'}], {humidity: '<hum>'},
    [{time: '9999-01-01T<&:00', temp: 1}]);
  assert.match(html, /&lt;day&gt;/);
  assert.match(html, /&lt;hum&gt;%/);
  assert.match(chart, /&lt;&amp;<\/text>/);
});
