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
function proxy(targetUrl, reqHeaders, body, res) {
  const u = new URL(targetUrl);
  const opts = {
    hostname: u.hostname,
    path:     u.pathname + u.search,
    method:   'POST',
    headers:  { ...reqHeaders, 'Content-Length': Buffer.byteLength(body) },
  };
  const pr = https.request(opts, (r) => {
    res.writeHead(r.statusCode, { 'Content-Type': 'application/json' });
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

// ── HTTP 服务器 ───────────────────────────────────────────────────────────────
http.createServer(async (req, res) => {

  // ── 代理：Claude ───────────────────────────────────────────────────────────���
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
