import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || 'dist';
const outDir = process.argv[3] || 'baked';
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.bin':'application/octet-stream',
  '.glb':'model/gltf-binary','.webp':'image/webp','.png':'image/png','.json':'application/json'};

fs.mkdirSync(outDir, { recursive: true });

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/save') {
    const name = (url.searchParams.get('name') || 'out.png').replace(/[^\w.-]/g, '_');
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      fs.writeFileSync(path.join(outDir, name), buf);
      console.log('saved', name, buf.length, 'bytes');
      res.writeHead(200); res.end('ok');
    });
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  let f = path.join(root, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(d);
  });
}).listen(8896, '127.0.0.1', () => console.log('bake server on 8896, out=' + outDir));
