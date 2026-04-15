require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const XLSX = require('xlsx');
const mammoth = require('mammoth');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/favicon.ico', (req, res) => res.status(204).end());

// ===== 词库存储 =====
const VOCAB_FILE = path.join(__dirname, 'data', 'vocabularies.json');
if (!fs.existsSync(path.join(__dirname, 'data'))) fs.mkdirSync(path.join(__dirname, 'data'));
if (!fs.existsSync(VOCAB_FILE)) fs.writeFileSync(VOCAB_FILE, '[]');

function loadVocab() {
  try { return JSON.parse(fs.readFileSync(VOCAB_FILE, 'utf8')); }
  catch { return []; }
}
function saveVocab(list) {
  fs.writeFileSync(VOCAB_FILE, JSON.stringify(list, null, 2));
}

// ===== 管理员密码中间件 =====
function requireAdmin(req, res, next) {
  const pwd = req.headers['x-admin-password'] || req.query.pwd;
  if (!process.env.ADMIN_PASSWORD || pwd !== process.env.ADMIN_PASSWORD) {
    return res.status(401).json({ error: '密码错误或未设置管理员密码' });
  }
  next();
}

// ===== 词库 API =====
// 公开：读取词库
app.get('/api/vocab', (req, res) => {
  res.json(loadVocab());
});

// 管理员：添加单条
app.post('/api/vocab', requireAdmin, (req, res) => {
  const { word, category, reason } = req.body;
  if (!word || !category) return res.status(400).json({ error: '缺少 word 或 category' });
  const list = loadVocab();
  if (list.some(k => k.word.toLowerCase() === word.toLowerCase())) {
    return res.status(409).json({ error: '词汇已存在' });
  }
  list.push({ word: word.trim(), category, reason: reason || '' });
  saveVocab(list);
  res.json({ ok: true, total: list.length });
});

// 管理员：删除
app.delete('/api/vocab/:idx', requireAdmin, (req, res) => {
  const idx = parseInt(req.params.idx);
  const list = loadVocab();
  if (idx < 0 || idx >= list.length) return res.status(404).json({ error: '索引不存在' });
  list.splice(idx, 1);
  saveVocab(list);
  res.json({ ok: true, total: list.length });
});

// 管理员：批量导入（JSON数组）
app.post('/api/vocab/import', requireAdmin, (req, res) => {
  const items = req.body;
  if (!Array.isArray(items)) return res.status(400).json({ error: '需要 JSON 数组' });
  const list = loadVocab();
  let added = 0, skipped = 0;
  for (const item of items) {
    if (!item.word || !item.category) { skipped++; continue; }
    if (list.some(k => k.word.toLowerCase() === item.word.toLowerCase())) { skipped++; continue; }
    list.push({ word: item.word.trim(), category: item.category, reason: item.reason || '' });
    added++;
  }
  saveVocab(list);
  res.json({ ok: true, added, skipped, total: list.length });
});

// 管理员：上传 Excel 文件
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
app.post('/api/vocab/upload', requireAdmin, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: '未收到文件' });
  const ext = path.extname(req.file.originalname).toLowerCase();
  let rows = [];

  try {
    if (ext === '.xlsx' || ext === '.xls') {
      const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1 });
      for (const row of data) {
        if (!row[0]) continue;
        rows.push({ word: String(row[0]).trim(), category: String(row[1] || 'infringing').trim(), reason: String(row[2] || '').trim() });
      }
    } else if (ext === '.docx') {
      const result = await mammoth.extractRawText({ buffer: req.file.buffer });
      for (const line of result.value.split('\n')) {
        const parts = line.split(/\t|,/);
        if (!parts[0].trim()) continue;
        rows.push({ word: parts[0].trim(), category: parts[1]?.trim() || 'infringing', reason: parts[2]?.trim() || '' });
      }
    } else {
      return res.status(400).json({ error: '仅支持 .xlsx .xls .docx 格式' });
    }

    const list = loadVocab();
    let added = 0, skipped = 0;
    for (const item of rows) {
      if (!item.word) { skipped++; continue; }
      if (list.some(k => k.word.toLowerCase() === item.word.toLowerCase())) { skipped++; continue; }
      list.push(item);
      added++;
    }
    saveVocab(list);
    res.json({ ok: true, added, skipped, total: list.length });
  } catch (e) {
    res.status(500).json({ error: '文件解析失败: ' + e.message });
  }
});

// ===== 知识库 API =====
const KB_FILE = path.join(__dirname, 'data', 'knowledge_base.json');
if (!fs.existsSync(KB_FILE)) fs.writeFileSync(KB_FILE, '[]');

function loadKB() {
  try { return JSON.parse(fs.readFileSync(KB_FILE, 'utf8')); }
  catch { return []; }
}
function saveKB(list) {
  fs.writeFileSync(KB_FILE, JSON.stringify(list, null, 2));
}

// 公开：读取知识库
app.get('/api/kb', (req, res) => {
  res.json(loadKB());
});

// 管理员：添加条目
app.post('/api/kb', requireAdmin, (req, res) => {
  const { title, category, definition, criteria, examples, action, note } = req.body;
  if (!title || !category) return res.status(400).json({ error: '缺少 title 或 category' });
  const list = loadKB();
  const entry = { id: 'kb_' + Date.now(), title, category, definition: definition || '', criteria: criteria || '', examples: examples || '', action: action || '', note: note || '' };
  list.push(entry);
  saveKB(list);
  res.json({ ok: true, total: list.length, entry });
});

// 管理员：更新条目
app.put('/api/kb/:idx', requireAdmin, (req, res) => {
  const idx = parseInt(req.params.idx);
  const list = loadKB();
  if (idx < 0 || idx >= list.length) return res.status(404).json({ error: '索引不存在' });
  const fields = ['title', 'category', 'definition', 'criteria', 'examples', 'action', 'note'];
  for (const f of fields) {
    if (req.body[f] !== undefined) list[idx][f] = req.body[f];
  }
  saveKB(list);
  res.json({ ok: true, entry: list[idx] });
});

// 管理员：删除条目
app.delete('/api/kb/:idx', requireAdmin, (req, res) => {
  const idx = parseInt(req.params.idx);
  const list = loadKB();
  if (idx < 0 || idx >= list.length) return res.status(404).json({ error: '索引不存在' });
  list.splice(idx, 1);
  saveKB(list);
  res.json({ ok: true, total: list.length });
});

// ===== 管理员鉴权接口（主页面用） =====
// 注意：始终返回 200，避免 Zeabur 等代理拦截 401 并替换为 HTML，导致前端 JSON 解析失败
app.post('/api/admin/verify', (req, res) => {
  const { password } = req.body;
  if (!process.env.ADMIN_PASSWORD || password !== process.env.ADMIN_PASSWORD) {
    return res.json({ ok: false, error: process.env.ADMIN_PASSWORD ? '密码错误' : '服务端未配置管理员密码' });
  }
  res.json({ ok: true });
});

// 管理员页面
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

const AI_CONFIG = {
  apiKey: process.env.AI_API_KEY,
  baseURL: process.env.AI_BASE_URL || 'https://api.tu-zi.com/v1/chat/completions',
  model: process.env.AI_MODEL || 'gemini-3-flash-preview',
};

const SYSTEM_PROMPT = `你是一名专业的亚马逊Listing商标侵权风险审核专家。

## 你的核心任务
对用户提供的亚马逊产品Listing文案进行全文扫描，识别并分类其中的词汇，输出风险审核报告。

## 词汇分类规则

### 1. 核心关键词 (core) - 黄色标注
定义：描述产品本质属性、功能、材质、用途的词汇，是整个Listing的核心词汇，尤其是标题、ST（搜索词）以及卖点/描述中以"特征词+本质词"结构出现的词组。
⚠️ 重要：这类词并不代表"安全合规"——恰恰相反，它们是需要重点去商标局（USPTO）查询注册情况的词，因为竞争对手可能已在同一产品类别下注册了这些词。
判断标准：
- 产品特征词 + 本质词结构（如 handheld fans, wedding favors, sourdough bread bag）
- 可直接描述产品外观、材质、用途的词
- 在该品类中高频出现的通用描述词
- 整个标题和ST中的核心词组均需标注
示例：fans, handheld, bulk, pack, wedding, outdoor, portable, sourdough, beeswax, neon sign

### 2. 非描述性词汇 (non_descriptive) - 红色标注
定义：与产品无直接关联、无实意、非地道表达的词汇，需要规避或修改。
判断标准：
- 无具体实意的夸大词（premium, amazing, perfect, best, top, high-end, quality）
- 与产品类别无关的词汇
- 非常规、不地道的英文表达
- 不必要的填充词（suitable for, ideal for 等泛用短语）
示例：amazing, premium quality, perfect for, top rated, high-end series

### 3. 指向性词汇 (directional) - 橙色下划线标注
定义：疑似有品牌归属的词汇，谷歌搜索有官网或亚马逊上有对应品牌店铺，需要人工进一步核查。
判断标准：
- 疑似品牌名（包括竞争对手品牌）、IP名称、角色名、影视剧名
- 首字母大写且非通用词汇
- 有品牌注册可能的专有名词
- 已知热门品牌/IP（如 Disney, NFL, NBA, The Summer I Turned Pretty 等影视IP）
- 品牌名称谐音或变体（如 Esembly, Hushee 等疑似品牌名）
⚠️ 注意：此类词需要人工进一步核查谷歌/亚马逊

### 4. 同类注册词 (infringing) - 蓝色标注
定义：已确认或高度疑似已在商标局注册、且与当前产品同类别的词汇，存在直接侵权风险。
判断标准：
- 已知注册商标词汇（如 YETI, Stanley, OXO, Coors 等）
- 在该产品类别下已有商标保护的词汇（强调"同类"：同一尼斯分类下）
- 与当前产品品类高度相关且有明确注册记录的品牌词
⚠️ 注意：此类词建议立即删除或查询USPTO同类别注册情况确认

## 输出要求
返回严格的JSON格式，不要包含任何markdown代码块标记：

{
  "product_summary": "根据Listing判断的产品描述（中文，一句话）",
  "fields": {
    "ad_keywords": {
      "original": "原始输入文本",
      "annotations": [
        {"word": "词汇", "category": "core|non_descriptive|directional|infringing", "reason": "中文原因说明"}
      ]
    },
    "title": { "original": "...", "annotations": [...] },
    "bullets": { "original": "...", "annotations": [...] },
    "description": { "original": "...", "annotations": [...] },
    "search_terms": { "original": "...", "annotations": [...] }
  },
  "risk_level": "high|medium|low",
  "risk_score": 0到100的数字,
  "risk_summary": "中文风险概述（2-3句话）",
  "top_risks": [{"word": "词汇", "reason": "原因", "suggestion": "基于原文上下文推导的替换建议"}],
  "checklist": {
    "has_brand_words": true或false,
    "has_ip_words": true或false,
    "has_non_descriptive": true或false,
    "trademark_query_needed": true或false
  },
  "suggestions": ["改进建议1", "改进建议2", "改进建议3"]
}

重要提示：
- 核心词(core)是需要查商标局的词，不代表合规，标注时要覆盖标题和ST中的主要词组
- 只标注确实需要关注的词汇，通用英文词汇（the, for, with, and等）不需要标注
- 每个词只标注一次，选择最高风险等级
- infringing类词必须强调"同类别"注册，避免跨类误判
- 影视IP名称（如 The Summer I Turned Pretty）、知名饮品/品牌（如 Coors）等属于infringing或directional类
- reason字段必须用中文
- top_risks[].suggestion 必须基于原文内容推导，不得凭空造词：
  1. 优先从其他字段（description/bullets/title）中找到已有的客观描述词汇作为替换候选
  2. 若原文有可直接复用的词组（如 description 中的"elegant"、"lightweight"），直接引用
  3. 对 non_descriptive 类：从原文中找能客观表达同等意思的替代词，或直接建议删除该词
  4. 对 infringing/directional 类：说明应删除该词并补充来自原文的产品特征词作为填充
  5. suggestion 的格式：给出1-2个具体可替换的词/词组，不要输出泛泛的"替换为更客观的描述"这类模糊建议`;

app.post('/api/analyze', async (req, res) => {
  const { ad_keywords, title, bullets, description, search_terms } = req.body;

  if (!title && !bullets && !description && !search_terms && !ad_keywords) {
    return res.status(400).json({ error: '请至少填写一个字段' });
  }

  const userContent = `请审核以下亚马逊产品Listing：

【广告框关键词】
${ad_keywords || '（未提供）'}

【产品标题 Title】
${title || '（未提供）'}

【产品卖点 Bullet Points】
${bullets || '（未提供）'}

【产品描述 Description】
${description || '（未提供）'}

【搜索词 Search Terms / ST】
${search_terms || '（未提供）'}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000); // 120s 超时

    const response = await fetch(AI_CONFIG.baseURL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${AI_CONFIG.apiKey}`,
      },
      body: JSON.stringify({
        model: AI_CONFIG.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userContent }
        ],
        temperature: 0.2,
        max_tokens: 4096,
      }),
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const errText = await response.text();
      console.error('AI API error:', errText);
      return res.status(500).json({ error: `AI接口错误: ${response.status}`, detail: errText });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      return res.status(500).json({ error: 'AI返回内容为空' });
    }

    // 清理并提取 JSON
    let cleaned = content
      .replace(/```json\s*/g, '')
      .replace(/```\s*/g, '')
      .trim();

    // 如果前后还有杂文，直接截取第一个完整的 { ... } 块
    const jsonStart = cleaned.indexOf('{');
    const jsonEnd = cleaned.lastIndexOf('}');
    if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
      cleaned = cleaned.slice(jsonStart, jsonEnd + 1);
    }

    let result;
    try {
      result = JSON.parse(cleaned);
    } catch (e) {
      console.error('JSON parse error:', e.message);
      console.error('Raw content:', content.slice(0, 500));
      return res.status(500).json({ error: 'AI返回格式解析失败，请重试', detail: e.message });
    }

    // 过滤掉非法 category 的标注，避免前端显示乱码数字
    const VALID_CATEGORIES = new Set(['core', 'non_descriptive', 'directional', 'infringing']);
    for (const field of Object.values(result.fields || {})) {
      if (Array.isArray(field.annotations)) {
        field.annotations = field.annotations.filter(a => VALID_CATEGORIES.has(a.category));
      }
    }

    res.json(result);
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(504).json({ error: 'AI 接口超时（120s），模型响应过慢，请稍后重试' });
    }
    console.error('Server error:', err);
    res.status(500).json({ error: '服务器错误: ' + err.message });
  }
});

// ===== Playwright 商标查询 =====
let pwBrowser = null;
let usptoPage = null;
let tmdnPage = null;
const tmMutex = { uspto: false, tmdn: false };

async function getPWBrowser() {
  if (pwBrowser?.isConnected()) return pwBrowser;
  const { chromium } = require('playwright');
  const os = require('os');

  // 找已安装的 chromium-XXXX 目录（非 headless-shell）
  const playwrightDir = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache'),
    'ms-playwright'
  );
  let executablePath;
  if (fs.existsSync(playwrightDir)) {
    const dirs = fs.readdirSync(playwrightDir);
    const chromiumDir = dirs.find(d => /^chromium-\d+$/.test(d));
    if (chromiumDir) {
      const candidates = [
        path.join(playwrightDir, chromiumDir, 'chrome-win64', 'chrome.exe'),
        path.join(playwrightDir, chromiumDir, 'chrome-win', 'chrome.exe'),
        path.join(playwrightDir, chromiumDir, 'chrome-linux', 'chrome'),
        path.join(playwrightDir, chromiumDir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
      ];
      executablePath = candidates.find(p => fs.existsSync(p));
    }
  }

  // 找不到 Playwright 内置的则 fallback 到系统 Chrome
  if (!executablePath) {
    const systemChromes = [
      path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      '/c/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    ];
    executablePath = systemChromes.find(p => fs.existsSync(p));
  }
  if (!executablePath) throw new Error('未找到 Chromium，请运行: npx playwright install chromium');
  console.log('🌐 Chromium:', executablePath);

  pwBrowser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--headless=new'],
  });
  pwBrowser.on('disconnected', () => { pwBrowser = null; usptoPage = null; tmdnPage = null; });
  return pwBrowser;
}

async function ensurePage(site) {
  const isUspoto = site === 'uspto';
  const stored = isUspoto ? usptoPage : tmdnPage;
  if (stored && !stored.isClosed()) return stored;

  const b = await getPWBrowser();
  const ctx = await b.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });
  const page = await ctx.newPage();

  if (isUspoto) {
    console.log('🔍 初始化 USPTO 页面...');
    await page.goto('https://tmsearch.uspto.gov/search/search-information', {
      waitUntil: 'domcontentloaded', timeout: 30000,
    });
    usptoPage = page;
    console.log('✅ USPTO 页面就绪');
  } else {
    console.log('🔍 初始化 TMDN 页面...');
    await page.goto('https://www.tmdn.org/tmview/', {
      waitUntil: 'domcontentloaded', timeout: 30000,
    });
    tmdnPage = page;
    console.log('✅ TMDN 页面就绪');
  }
  return page;
}

async function withMutex(key, fn) {
  while (tmMutex[key]) await new Promise(r => setTimeout(r, 80));
  tmMutex[key] = true;
  try { return await fn(); } finally { tmMutex[key] = false; }
}

async function queryUSPTO(word) {
  return withMutex('uspto', async () => {
    const body = {
      query: { bool: { must: [{ bool: { should: [
        { match_phrase: { WM: { query: word, boost: 5 } } },
        { match: { WM: { query: word, boost: 2 } } },
        { match_phrase: { PM: { query: word, boost: 2 } } },
      ]}}]}},
      size: 20, from: 0, track_total_hits: true,
      _source: ['wordmark', 'alive', 'internationalClass', 'ownerName', 'cancelDate', 'registrationDate'],
    };
    const r = await fetch('https://tmsearch.uspto.gov/prod-stage-v1-0-0/tmsearch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Origin': 'https://tmsearch.uspto.gov',
        'Referer': 'https://tmsearch.uspto.gov/search/search-information',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error('USPTO HTTP ' + r.status);
    const data = await r.json();
    const hits = (data.hits?.hits || []).map(h => ({
      wordmark: h.source.wordmark || '',
      alive: !!h.source.alive,
      classes: h.source.internationalClass || [],
      owner: ((h.source.ownerName || [])[0] || '').replace(/\s*\([^)]*\)\s*$/, '').trim(),
      registrationDate: (h.source.registrationDate || '').slice(0, 10) || null,
    }));
    return { source: 'USPTO', total: data.hits?.totalValue || 0, aliveCount: hits.filter(h => h.alive).length, hits };
  });
}

async function queryTMDN(word) {
  return withMutex('tmdn', async () => {
    let page;
    try {
      page = await ensurePage('tmdn');
      const data = await page.evaluate(async (w) => {
        const body = {
          page: '1', pageSize: '10', criteria: 'C', basicSearch: w, newPage: true,
          fields: ['ST13', 'tmName', 'tmOffice', 'tradeMarkStatus', 'niceClass', 'applicantName'],
        };
        const r = await fetch('/tmview/api/search/results?translate=true', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Accept': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }, word);

      const marks = (data.tradeMarks || []).slice(0, 5).map(m => ({
        name: m.tmName || '',
        status: m.tradeMarkStatus || '',
        office: m.tmOffice || '',
        classes: m.niceClass || [],
        applicant: (m.applicantName || [])[0] || '',
      }));
      const aliveKw = ['注册', 'registered', 'valid', '有效'];
      const aliveCount = marks.filter(m => aliveKw.some(k => (m.status || '').toLowerCase().includes(k))).length;
      return { source: 'TMDN', total: data.tradeMarks?.length || 0, aliveCount, hits: marks };
    } catch (e) {
      tmdnPage = null;
      throw e;
    }
  });
}

app.post('/api/trademark/query', async (req, res) => {
  const { words } = req.body;
  if (!Array.isArray(words) || !words.length) {
    return res.status(400).json({ error: '需要 words 数组' });
  }
  const unique = [...new Set(words.map(w => String(w || '').trim()).filter(Boolean))].slice(0, 15);

  const results = {};
  // USPTO + TMDN 并发跑，各自内部保持串行
  await Promise.all(unique.map(async (word) => {
    const [usptoRes, tmdnRes] = await Promise.allSettled([
      queryUSPTO(word),
      Promise.race([
        queryTMDN(word),
        new Promise((_, rej) => setTimeout(() => rej(new Error('TMDN timeout')), 20000)),
      ]),
    ]);
    results[word] = {
      uspto: usptoRes.status === 'fulfilled' ? usptoRes.value : { error: usptoRes.reason?.message, source: 'USPTO', total: 0, aliveCount: 0, hits: [] },
      tmdn: tmdnRes.status === 'fulfilled' ? tmdnRes.value : { error: tmdnRes.reason?.message, source: 'TMDN', total: 0, aliveCount: 0, hits: [] },
    };
  }));

  res.json({ results });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ 风险审核工具已启动: http://localhost:${PORT}`);
});
