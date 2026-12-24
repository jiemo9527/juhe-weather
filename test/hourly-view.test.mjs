import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
// Exercise the real daily sheet renderer without a WebView or network.
const code=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
const slice=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
function sheet() {
  const date='2026-12-18', node={dataset:{},classList:{add(){}},querySelector:()=>null};
  const A={days:[{date,n:2,rows:[]}],hs:[{meta:{id:'apple',short:'Apple'},r:{hourly:[{time:date+'T03:00',temp:3,text:'毛毛雨',pop:42},{time:date+'T04:00',temp:0,text:'阴',pop:0}]}},{meta:{id:'qweather',short:'和风'},r:{hourly:[{time:date+'T04:00',temp:-1,text:'小雪',pop:null},{time:date+'T05:00',temp:null,text:'<img>',pop:null}]}}]};
  vm.runInNewContext(slice('const esc =','const med =')+slice('// ---------- 底部弹层：某日各源','function closeSheet()')+'\nopenDay(A,0);',{A,$:()=>node,tap(){}});
  return node.innerHTML.split('当日逐小时').at(-1);
}
test('逐时单元按时间对齐，显示气温、天气及真实降水概率',()=>{
  const html=sheet();assert.match(html,/3°[^]*毛毛雨[^]*42%/);assert.match(html,/0°[^]*阴[^]*0%/);
  const qw=html.split('和风').at(-1);assert.match(qw,/·[^]*-1°[^]*小雪/);assert.doesNotMatch(qw,/%|<img>|null°/);assert.match(qw,/&lt;img&gt;/);
});
