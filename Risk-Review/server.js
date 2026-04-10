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
  "top_risks": [{"word": "词汇", "reason": "原因", "suggestion": "建议替换为"}],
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
- reason字段必须用中文`;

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ 风险审核工具已启动: http://localhost:${PORT}`);
});
