const http  = require('http');
const https = require('https');
const fs    = require('fs');
const path  = require('path');

const PORT = process.env.PORT || process.argv[2] || 8899;
const ROOT = __dirname;

// ── 本地开发：从 tool/.env 读取密钥（此文件不提交到 git）──────────────────────
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  fs.readFileSync(envFile, 'utf8').split('\n').forEach(line => {
    const eq = line.indexOf('=');
    if (eq > 0) {
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      if (k && !process.env[k]) process.env[k] = v;
    }
  });
}

const CLAUDE_KEY = process.env.CLAUDE_KEY || '';
const SPELL_KEY  = process.env.SPELL_KEY  || '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
};

// ── 代理转发 ──────────────────────────────────────────────────────────────────
// 每次新建独立 Agent，禁用连接复用，避免 Zeabur 环境下 TLS bad record mac 错误
function proxy(targetUrl, reqHeaders, body, res) {
  const u = new URL(targetUrl);
  const agent = new https.Agent({ keepAlive: false, rejectUnauthorized: false });
  const opts = {
    hostname: u.hostname,
    path:     u.pathname + u.search,
    method:   'POST',
    agent,
    headers:  { ...reqHeaders, 'Content-Length': Buffer.byteLength(body) },
  };
  const pr = https.request(opts, (r) => {
    res.writeHead(r.statusCode, { 'Content-Type': r.headers['content-type'] || 'application/json' });
    r.pipe(res);
  });
  pr.on('error', e => { res.writeHead(502); res.end(JSON.stringify({ error: e.message })); });
  pr.write(body);
  pr.end();
}

// ── 收集请求体 ────────────────────────────────────────────────────────────────
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end',  () => resolve(Buffer.concat(chunks).toString()));
    req.on('error', reject);
  });
}

// ── 图片 URL 抓取（跟随重定向）────────────────────────────────────────────────
function fetchImageUrl(targetUrl, res, hops = 5) {
  if (hops < 0) { res.writeHead(400); res.end(JSON.stringify({ error: '重定向次数过多' })); return; }
  let parsed;
  try { parsed = new URL(targetUrl); } catch {
    res.writeHead(400); res.end(JSON.stringify({ error: '无效的 URL' })); return;
  }
  const mod = parsed.protocol === 'https:' ? https : http;
  const reqOpts = {
    hostname: parsed.hostname,
    path: parsed.pathname + parsed.search,
    headers: { 'User-Agent': 'Mozilla/5.0' },
  };
  mod.get(reqOpts, r => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
      const next = r.headers.location.startsWith('http') ? r.headers.location : `${parsed.origin}${r.headers.location}`;
      r.resume();
      fetchImageUrl(next, res, hops - 1);
      return;
    }
    if (r.statusCode !== 200) { res.writeHead(400); res.end(JSON.stringify({ error: `HTTP ${r.statusCode}` })); return; }
    const ct = (r.headers['content-type'] || 'image/jpeg').split(';')[0].trim();
    if (!ct.startsWith('image/')) { res.writeHead(400); res.end(JSON.stringify({ error: '该链接不是图片' })); return; }
    const chunks = [];
    r.on('data', c => chunks.push(c));
    r.on('end', () => {
      const buf = Buffer.concat(chunks);
      const name = parsed.pathname.split('/').pop().split('?')[0].replace(/[^a-zA-Z0-9._-]/g, '') || 'image.jpg';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ base64: buf.toString('base64'), mediaType: ct, name }));
    });
  }).on('error', e => { res.writeHead(400); res.end(JSON.stringify({ error: e.message })); });
}

// ── HTTP 服务器 ───────────────────────────────────────────────────────────────
http.createServer(async (req, res) => {

  // ── 图片 URL 抓取 ───────────────────────────────────────────────────────────
  if (req.method === 'POST' && req.url === '/api/fetch-image') {
    const body = await readBody(req);
    let url;
    try { url = JSON.parse(body).url; } catch { res.writeHead(400); res.end(JSON.stringify({ error: '请求格式错误' })); return; }
    fetchImageUrl(url, res);
    return;
  }

  // ── 代理：Claude ────────────────────────────────────────────────────────────
  if (req.method === 'POST' && req.url === '/api/claude') {
    if (!CLAUDE_KEY) { res.writeHead(500); res.end(JSON.stringify({ error: 'CLAUDE_KEY 未配置' })); return; }
    const body = await readBody(req);
    proxy('https://api.aicodewith.com/v1/messages', {
      'Content-Type':      'application/json',
      'x-api-key':         CLAUDE_KEY,
      'anthropic-version': '2023-06-01',
    }, body, res);
    return;
  }

  // ── 代理：Spell / 图片生成 ──────────────────────────────────────────────────
  if (req.method === 'POST' && req.url === '/api/spell') {
    if (!SPELL_KEY) { res.writeHead(500); res.end(JSON.stringify({ error: 'SPELL_KEY 未配置' })); return; }
    const body = await readBody(req);
    proxy('https://api.tu-zi.com/v1/chat/completions', {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${SPELL_KEY}`,
    }, body, res);
    return;
  }

  // ── 静态文件 ────────────────────────────────────────────────────────────────
  const filePath = path.join(ROOT, req.url === '/' ? 'index.html' : req.url);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });

}).listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
