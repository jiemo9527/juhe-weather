import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path';
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png'};
http.createServer(async(q,s)=>{try{const p=path.join('www',decodeURIComponent(new URL(q.url,'http://x').pathname.replace(/\/$/,'/index.html')));s.setHeader('Content-Type',T[path.extname(p)]||'application/octet-stream');s.end(await readFile(p))}catch{s.statusCode=404;s.end()}}).listen(8790,()=>console.log('serve 8790'));
