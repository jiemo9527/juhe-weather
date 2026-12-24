import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const code = await readFile(new URL('../src/main.js', import.meta.url),'utf8');

test('离线刷新不把旧天气时间改成现在', async () => {
  const loc = {key:'a'};
  const old = {ok:true,id:'apple',hourly:[{time:'2026-01-01T10:00',temp:10}]};
  const S = {data:{a:{at:12345,sources:{apple:old}}},settings:{sources:{apple:true}}};
  let saved;
  const context={S, cur:()=>null, SOURCES:[{id:'apple'}], fetchSource:async()=>({ok:false}),
    store:{set:(key,value)=>{saved=value;}},setTimeout:()=>{},loc};
  await vm.runInNewContext(code.slice(code.indexOf('let gen ='),code.indexOf('// ---------- 聚合计算'))+'\nload(loc,{force:true})',context);
  assert.equal(saved.a.at,12345);
  assert.equal(saved.a.sources.apple.stale,true);
});

test('只有逐日刷新成功时，逐时源保留上次成功时间，重复失败不重置', async () => {
  const loc = {key:'a'};
  const old = {ok:true,id:'apple',hourly:[{time:'2026-01-01T10:00',temp:10}]};
  const S = {data:{a:{at:12345,sources:{apple:old}}},settings:{sources:{apple:true,moji:true}}};
  let saved;
  const context={S, cur:()=>null, SOURCES:[{id:'apple'},{id:'moji'}],
    fetchSource:async s=>s.id==='apple'?{ok:false}:{ok:true,id:s.id,hourly:[],daily:[{}]},
    store:{set:(key,value)=>{saved=value;}},setTimeout:()=>{},loc};
  await vm.runInNewContext(code.slice(code.indexOf('let gen ='),code.indexOf('// ---------- 聚合计算'))+'\nload(loc,{force:true}).then(()=>load(loc,{force:true}))',context);
  assert.ok(saved.a.at > 12345);
  assert.equal(saved.a.sources.apple.sampleAt,12345);
});

test('Android 设置提供添加桌面卡片入口，不支持固定时给出手动步骤',async () => {
  const button = {}, body = {}, tips = [];
  const context = {native:true, esc:String, Capacitor:{getPlatform:()=> 'android'}, $:s=>s==='#addWidget'?button:body,
    $$:()=>[], S:{settings:{sources:{}}}, SOURCES:[], ICO:{}, toast:t=>tips.push(t), tap(){},
    WeatherCard:{pin:async()=>({requested:false})}};
  vm.runInNewContext(code.slice(code.indexOf('function renderSettings()'),code.indexOf('// ---------- 启动'))+'\nrenderSettings()',context);
  assert.match(body.innerHTML,/添加.*小时预报/);
  await button.onclick();
  assert.match(tips[0],/长按桌面/);
});
