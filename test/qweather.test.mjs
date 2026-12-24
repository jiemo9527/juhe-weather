// node --test test/qweather.test.mjs ; optionally set WEATHER_WEB_DIR to check the server adapter too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const bundle = await build({entryPoints:['src/data.js'],bundle:true,platform:'node',format:'esm',alias:{'@capacitor/core':'./test/cap-shim.mjs'},write:false});
const app = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const clients = {app};
if (process.env.WEATHER_WEB_DIR) clients.web = await import(pathToFileURL(resolve(process.env.WEATHER_WEB_DIR,'lib/core.mjs')));
const loc = {key:'weathercn:101020100',shift:28800};
const page = `<p class="current-time">2026-12-31 22:48</p><a class="city-forecast-tabs__row"><p>12月31日</p><span class="temp">5°</span><span class="temp last">2°</span></a>`;
for (const [name,mod] of Object.entries(clients)) {
  const read = async (t,html) => {
    t.mock.method(globalThis,'fetch',async()=>new Response(html,{headers:{'content-type':'text/html'}}));
    return mod.SOURCES.find(s=>s.id==='qweather').fn(loc);
  };
  test(name+' 和风 24 小时跨年、午夜和正午',async t=>{
    const rows=Array.from({length:24},(_,i)=>({time:i<=12?i+'am':(i-12)+'pm',tmp:String(i-3),code:'104',deg:42}));
    const r=await read(t,page+'<script>window.hour24 = '+JSON.stringify(rows)+';</script>');
    assert.equal(r.hourly.length,24);
    for(const [i,h] of r.hourly.entries()) {
      assert.equal(h.time,`2027-01-01T${String(i).padStart(2,'0')}:00`);
      assert.equal(h.temp,i-3); assert.equal(h.text,'阴');assert.equal(h.windDir,42);assert.equal(h.pop??null,null);
    }
    assert.equal(r.daily.length,1);
  });
  test(name+' 23时起报，缺测不填零、不移位',async t=>{
    const r=await read(t,page+'<script>window.hour24=[{"time":"11pm","tmp":"0","code":"150"},{"time":"0am","tmp":""},{"time":"1am","tmp":"-2","code":"305"}];</script>');
    assert.deepEqual(r.hourly.map(h=>[h.time,h.temp,h.text]),[['2026-12-31T23:00',0,'晴'],['2027-01-01T01:00',-2,'小雨']]);
  });
  test(name+' 损坏的小时脚本不影响逐日，不执行脚本',async t=>{
    const r=await read(t,page+'<script>window.hour24 = [bad];</script>');
    assert.deepEqual(r.hourly,[]);assert.equal(r.daily[0].max,5);
  });
}
