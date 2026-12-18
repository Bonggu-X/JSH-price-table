// 로컬 개발 서버 (Vercel 없이 확인용): npm run dev -> http://localhost:3000
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import refreshHandler from '../api/refresh.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript' };
createServer(async (req, res) => {
  if (req.url === '/api/refresh') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      req.body = JSON.parse(body || '{}');
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (obj) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)); };
      await refreshHandler(req, res);
    });
    return;
  }
  const file = req.url === '/' ? 'index.html' : req.url.slice(1);
  try {
    const data = await readFile(join(process.cwd(), 'public', file));
    res.setHeader('content-type', TYPES[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch { res.statusCode = 404; res.end('not found'); }
}).listen(3000, () => console.log('http://localhost:3000'));
