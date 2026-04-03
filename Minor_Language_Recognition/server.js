import express from 'express';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const API_KEY = process.env.API_KEY;
const BASE_URL = (process.env.BASE_URL || 'https://api.tu-zi.com').replace(/\/$/, '');
const MODEL = process.env.MODEL || 'gemini-2-flash';
const PORT = process.env.PORT || 3000;

if (!API_KEY) {
  console.error('ERROR: API_KEY environment variable is not set');
  process.exit(1);
}

app.use(express.json({ limit: '20mb' }));

// Expose non-sensitive config to frontend at runtime
app.get('/api/config', (_req, res) => {
  res.json({ model: MODEL });
});

// 每次新建独立 Agent，禁用连接复用，避免 Zeabur 环境下 TLS bad record mac 错误
function proxyPost(targetUrl, apiKey, body, res) {
  const u = new URL(targetUrl);
  const agent = new https.Agent({ keepAlive: false, rejectUnauthorized: false });
  const bodyStr = JSON.stringify(body);
  const opts = {
    hostname: u.hostname,
    path: u.pathname + u.search,
    method: 'POST',
    agent,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'Content-Length': Buffer.byteLength(bodyStr),
    },
  };
  const pr = https.request(opts, (r) => {
    res.status(r.statusCode).set('Content-Type', r.headers['content-type'] || 'application/json');
    r.pipe(res);
  });
  pr.on('error', (e) => {
    console.error('Proxy error:', e);
    res.status(502).json({ error: { message: 'Proxy request failed', type: 'proxy_error' } });
  });
  pr.write(bodyStr);
  pr.end();
}

// Proxy: forward AI requests with server-side API key
app.post('/api-proxy/v1/chat/completions', (req, res) => {
  proxyPost(`${BASE_URL}/v1/chat/completions`, API_KEY, req.body, res);
});

// Serve built frontend
app.use(express.static(path.join(__dirname, 'dist')));

// SPA fallback
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
