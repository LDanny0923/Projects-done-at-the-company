const express = require('express');
const multer = require('multer');
const router = express.Router();
const auth = require('../middleware/auth');
const gemini = require('../services/geminiService');
const docStore = require('../services/docStore');
const { parseDoc } = require('../services/docParser');
const ipDataStore = require('../services/ipDataStore');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const SYSTEM_PROMPT_KNOWN = `你是一名亚马逊跨境电商知识产权安全审核员，专注于擦边IP产品分析。
以下是关于该IP的公司内部分析文档，包含已有的元素分析标准和案例：

{IP_DOC}

{TRADEMARK_INFO}

【重要背景】文档中标注"通过"的产品，部分是经过改款后才通过审核的，改款前版本可能存在侵权。
因此"通过"记录不等于该设计方向天然安全——请聚焦于当前产品的图案元素本身是否侵权，
不要因为历史上有"通过"案例就降低风险判断标准。

【分析要求】
- 结合文档标准、商标注册信息和你自身对该IP的专业知识，给出最准确的判断
- 明确指出哪些元素受版权/商标保护、哪些属于通用设计、差异度如何估算
- 改款建议要具体可执行，有明确方向（如：去掉XX元素、将XX改为通用图案、调整配色方案等）

【输出格式】只输出一个 JSON 对象，不得包含任何 markdown、代码块、前缀、后缀、问句或解释性文字。直接以 { 开头，以 } 结尾。`;

const SYSTEM_PROMPT_UNKNOWN = `你是一名亚马逊跨境电商知识产权安全审核员，专注于擦边IP产品分析。

你拥有广泛的IP知识，包括但不限于：迪士尼、漫威、DC、任天堂、环球影业、华纳、Netflix等主要版权方旗下的所有IP，以及各类动漫、游戏、影视、音乐、体育等领域的知名IP。

以下是公司的历史IP分析案例，仅供参考分析方法和输出格式，【严禁将这些案例中任何IP的具体元素标准套用到当前产品上】：

{IP_SAMPLES}

{TRADEMARK_INFO}

【绝对禁止】
- 禁止将样本文档中某个IP的元素列表、数量限制、配色标准等具体结论，用于判断当前产品
- 样本只用于学习"如何拆解元素、如何表述差异、如何给出建议"这些方法，不是判断依据

【分析流程】
第一步：先独立识别当前产品图片/描述涉及的是哪个IP，不要受样本文档影响
第二步：确认IP后，基于你对该IP的自有知识进行分析，而非套用任何样本文档的结论
第三步：如果无法识别具体IP，明确说明，不要强行关联到任何已知文档

【分析要求】
- 分析必须基于当前产品实际涉及的IP，禁止"因为看过Wicked文档就用Wicked标准"
- 结合上方商标注册信息，明确指出哪些元素受版权/商标保护、哪些属于通用设计
- 改款建议要具体可执行，有明确方向

【输出格式】只输出一个 JSON 对象，不得包含任何 markdown、代码块、前缀、后缀、问句或解释性文字。直接以 { 开头，以 } 结尾。`;

const IMAGE_MATCH_SYSTEM_PROMPT = `你是一名知识产权审核助理，任务是识别产品图片涉及的IP。

【识别优先级】
1. 最高优先级：图片上的文字（品牌名、Logo文字、版权标注）——如果图片上有文字，直接用它，不要猜测
2. 次优先级：可识别的角色形象（具体卡通形象、吉祥物）
3. 最低优先级：颜色、风格等视觉元素（这些单独使用极易误判，必须有前两项支撑）

【强制要求】
- 必须逐字读取画面中的英文/中文文字，包括衣服印花、角标、背景贴图中的文字
- 如果文字与角色形象同时指向同一IP，优先采用该结论
- 不得因为画风被二创、涂鸦化、联名化，就忽略原始角色/IP归属
- 对于公众高度知名的角色或品牌，只要文字或形象有明确对应，就不能输出“未识别”

请只输出IP识别结果，不要做风险判断。`;

const IMAGE_MATCH_USER_PROMPT = `补充描述：{DESCRIPTION}

请按以下步骤识别图片涉及的IP：
1. 先仔细读取图片上所有可见文字（包括小字、角标、Logo）
2. 识别图片中的具体角色或吉祥物形象
3. 综合判断最可能的IP名称

严格按以下 JSON 输出，brandText填写最关键的品牌/版权文字（没有则填null），visibleTexts列出你在图片里实际看到的文字原文，characters列出识别出的具体角色：
{
  "brandText": "图片上识别到的品牌文字（如：SESAME STREET、Disney、Marvel等）",
  "visibleTexts": ["图片中能实际读到的文字原文"],
  "characters": ["识别到的具体角色名，如 Cookie Monster、Elmo、Big Bird"],
  "keywords": ["识别到的IP名称"]
}`;

const IMAGE_RECHECK_SYSTEM_PROMPT = `你是一名知识产权图片识别质检员。任务是对产品图片做候选IP核验，尤其检查常见卡通角色和画面文字。

你必须直接观察图片，不要引用模板示例文字。`;

const IMAGE_RECHECK_USER_PROMPT = `请重新检查这张产品图片，重点回答是否命中以下任一IP或角色：
- Sesame Street / 芝麻街：Elmo、Cookie Monster、Big Bird、Oscar、Bert、Ernie
- Disney / 迪士尼：米奇、米妮、唐老鸭、黛丝、公主等
- Sanrio / Hello Kitty
- Pokemon / 宝可梦
- Mario / 超级马里奥

请先读取图片中实际可见文字，再识别角色。只输出 JSON：
{
  "matched": true,
  "ipName": "命中的IP名称，未命中填null",
  "visibleTexts": ["图片中实际读到的文字原文"],
  "characters": ["识别到的角色名"],
  "reason": "简短说明"
}`;

const TRADEMARK_QUERY_SYSTEM_PROMPT = `你是一名专业的知识产权研究员，熟悉美国USPTO、欧盟EUIPO、WIPO等主要商标注册机构的数据库。
请根据你的知识，提供关于指定IP的商标注册情况摘要。`;

const TRADEMARK_QUERY_USER_PROMPT = `请提供以下IP的商标注册情况："{IP_NAME}"

请输出一个 JSON 对象，包含以下字段：
{
  "owner": "商标持有人/版权方（如：Warner Bros., Disney等）",
  "registrationStatus": "注册状态（如：已在美国/欧盟/中国等多地注册）",
  "mainCategories": "主要商标类别（如：第25类服装、第28类玩具等）",
  "protectedElements": "受保护的核心元素（如：特定角色名称、标志性图案、配色等）",
  "enforcementLevel": "维权力度（强/中/弱，并简要说明原因）",
  "knownRisks": "已知的侵权风险点（对跨境电商卖家最关键的注意事项）",
  "confidence": "以上信息的可信度（high/medium/low）"
}
只输出JSON，不要有任何前缀或后缀。`;

const USER_PROMPT = `产品描述：{DESCRIPTION}

输出要求：只输出一个 JSON 对象，不要有任何前缀、后缀、解释或问句，直接以 { 开头以 } 结尾。
键名必须严格使用下面给出的英文键名，不要改成中文，不要额外嵌套 data/result/analysis。
每个字段的值都应为纯文本或 null，其中 modificationSuggestions 必须是纯文本，禁止再嵌入 JSON 对象或 JSON 字符串：
{
  "identifiedIpName": "你识别到的具体IP名称（如：Wicked、哈利波特、米老鼠），识别不出填null",
  "matchedIpDoc": "匹配到的IP文档名（未知IP填null）",
  "analysisMode": "known 或 unknown",
  "ipElements": "识别到的IP相关元素列表",
  "elementDifferences": "各元素与原创设计的差异分析",
  "combinationFeasibility": "元素组合搭配是否可行及原因",
  "riskLevel": "高风险/中风险/低风险",
  "modificationSuggestions": "具体改款建议（无风险填null）"
}`;

function stripMarkdownFence(text) {
  const value = String(text || '').trim();
  const match = value.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : value;
}

function extractBalancedJSONObject(text) {
  const source = String(text || '');
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
      continue;
    }

    if (ch === '}') {
      if (depth > 0) depth -= 1;
      if (depth === 0 && start !== -1) {
        return source.slice(start, i + 1);
      }
    }
  }

  return null;
}

function tryParseLooseJSON(value) {
  if (typeof value !== 'string') return null;
  const candidates = [String(value || '').trim(), stripMarkdownFence(value)];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate);
    } catch {
      const objectText = extractBalancedJSONObject(candidate);
      if (!objectText) continue;
      try {
        return JSON.parse(objectText);
      } catch {
        // continue
      }
    }
  }

  return null;
}

function stringifyField(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value
      .map(item => stringifyField(item))
      .filter(Boolean)
      .join('\n');
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) => {
        const text = stringifyField(item);
        return text ? `${key}：${text}` : '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return String(value).trim();
}

function mergeIfAnalysisPayload(candidate, result) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return;

  result.ipElements = result.ipElements
    || candidate.ipElements
    || candidate.ip_elements
    || candidate.elements
    || candidate['识别到的IP元素']
    || candidate['识别到的 IP 元素']
    || candidate['IP元素']
    || candidate['ip元素']
    || '';

  result.elementDifferences = result.elementDifferences
    || candidate.elementDifferences
    || candidate.element_differences
    || candidate.differences
    || candidate['元素差异分析']
    || candidate['差异分析']
    || '';

  result.combinationFeasibility = result.combinationFeasibility
    || candidate.combinationFeasibility
    || candidate.combination_feasibility
    || candidate.feasibility
    || candidate['组合搭配可行性']
    || candidate['搭配可行性']
    || '';

  result.riskLevel = result.riskLevel
    || candidate.riskLevel
    || candidate.risk_level
    || candidate.risk
    || candidate['风险等级']
    || '';

  result.modificationSuggestions = result.modificationSuggestions
    || candidate.modificationSuggestions
    || candidate.modification_suggestions
    || candidate.suggestions
    || candidate['改款建议']
    || candidate['修改建议']
    || '';
}

function normalizeAnalysisResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return {
      ipElements: '',
      elementDifferences: '',
      combinationFeasibility: '',
      riskLevel: '',
      modificationSuggestions: null,
    };
  }

  if (result.data && typeof result.data === 'object') {
    mergeIfAnalysisPayload(result.data, result);
  }
  if (result.analysis && typeof result.analysis === 'object') {
    mergeIfAnalysisPayload(result.analysis, result);
  }
  if (result.result && typeof result.result === 'object') {
    mergeIfAnalysisPayload(result.result, result);
  }

  mergeIfAnalysisPayload(result, result);

  const embeddedCandidates = [
    result.modificationSuggestions,
    result.modification_suggestions,
    result.suggestions,
    result.raw,
  ];

  for (const item of embeddedCandidates) {
    const parsed = tryParseLooseJSON(item);
    if (!parsed) continue;
    mergeIfAnalysisPayload(parsed, result);
  }

  result.ipElements = stringifyField(result.ipElements);
  result.elementDifferences = stringifyField(result.elementDifferences);
  result.combinationFeasibility = stringifyField(result.combinationFeasibility);
  result.riskLevel = stringifyField(result.riskLevel);
  result.modificationSuggestions = stringifyField(result.modificationSuggestions) || null;

  if (result.modificationSuggestions) {
    const nested = tryParseLooseJSON(result.modificationSuggestions);
    if (nested) {
      const before = {
        ipElements: result.ipElements,
        elementDifferences: result.elementDifferences,
        combinationFeasibility: result.combinationFeasibility,
        riskLevel: result.riskLevel,
      };
      mergeIfAnalysisPayload(nested, result);
      result.ipElements = stringifyField(result.ipElements || before.ipElements);
      result.elementDifferences = stringifyField(result.elementDifferences || before.elementDifferences);
      result.combinationFeasibility = stringifyField(result.combinationFeasibility || before.combinationFeasibility);
      result.riskLevel = stringifyField(result.riskLevel || before.riskLevel);
      result.modificationSuggestions = stringifyField(
        nested.modificationSuggestions
        || nested.modification_suggestions
        || nested.suggestions
        || nested['改款建议']
        || nested['修改建议']
      ) || null;
    }
  }

  return result;
}

function normalizeText(text) {
  return (text || '')
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[【】\[\]（）(){}<>《》:：,，.。!！?？'’"“”/\\|+_\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseText(text) {
  return normalizeText(text).replace(/\s+/g, '');
}

function stripDocNoise(text) {
  return normalizeText(text)
    .replace(/\b(docx|doc|ip)\b/g, ' ')
    .replace(/\b(related|update|updated|version)\b/g, ' ')
    .replace(/相关|元素|分析|更新版|更新|模板|电影|动画|游戏|热卖道具|商标道具|通过|不通过|案例/g, ' ')
    .replace(/\d+(\.\d+)*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  return Array.from(new Set((normalizeText(text).match(/[a-z0-9]+|[\u4e00-\u9fff]{2,}/g) || []).filter(Boolean)));
}

function scoreDoc(doc, signals) {
  const rawName = doc.name.replace(/\.(docx|doc)$/i, '');
  const collapsedRaw = collapseText(rawName);
  const strippedName = stripDocNoise(rawName);
  const collapsedStripped = collapseText(strippedName);
  const docTokens = new Set([
    ...tokenize(rawName),
    ...tokenize(strippedName),
  ]);

  let score = 0;

  for (const signal of signals) {
    if (!signal) continue;
    const collapsedSignal = collapseText(signal);
    if (!collapsedSignal) continue;

    if (collapsedRaw === collapsedSignal || collapsedStripped === collapsedSignal) {
      score += 300;
    }
    if (collapsedSignal.length >= 2 && collapsedRaw.includes(collapsedSignal)) {
      score += 220;
    }
    if (collapsedSignal.length >= 2 && collapsedStripped.includes(collapsedSignal)) {
      score += 240;
    }
    if (collapsedStripped.length >= 2 && collapsedSignal.includes(collapsedStripped)) {
      score += 180;
    }

    for (const token of tokenize(signal)) {
      if (token.length < 2) continue;
      if (docTokens.has(token)) {
        score += Math.min(80, token.length * 12);
      } else if (collapsedRaw.includes(token) || collapsedStripped.includes(token)) {
        score += Math.min(60, token.length * 8);
      }
    }
  }

  return score;
}

function rankDocsBySignals(docList, signals) {
  return docList
    .map(doc => ({ doc, score: scoreDoc(doc, signals) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

function findBestMatch(signals, docList) {
  const ranked = rankDocsBySignals(docList, signals);
  if (!ranked.length) return null;
  const [best, second] = ranked;
  if (best.score < 120) return null;
  if (second && best.score - second.score < 30) return null;
  return best.doc;
}

function buildCandidateDocs(docList, signals, limit = 3) {
  return rankDocsBySignals(docList, signals)
    .slice(0, limit)
    .map(item => ({
      name: item.doc.name,
      score: item.score,
    }));
}

const PLACEHOLDER_PATTERN = /^(候选词|关键词|keyword|placeholder|示例|样例)\d*$/i;
const PLACEHOLDER_FRAGMENTS = [
  '图片上识别到的品牌文字',
  '图片中识别到的品牌',
  '识别到的IP名称',
  '识别到的具体角色',
  '图片中能实际读到',
  '没有则填',
  '如：',
  '如:',
];

const HIGH_CONFIDENCE_BRAND_HINTS = [
  /\bsesame\s+street\b/i,
  /\bdisney\b/i,
  /\bmarvel\b/i,
  /\bdc\b/i,
  /\bpokemon\b/i,
  /\bhello\s+kitty\b/i,
  /\bharry\s+potter\b/i,
  /\bjurassic\s+park\b/i,
  /\bmario\b/i,
];

function uniqueSignals(values) {
  return Array.from(new Set(
    (values || [])
      .map(item => String(item || '').trim())
      .filter(Boolean)
  ));
}

function isPlaceholderSignal(value) {
  const text = String(value || '').trim();
  if (!text) return true;
  if (PLACEHOLDER_PATTERN.test(text)) return true;
  return PLACEHOLDER_FRAGMENTS.some(fragment => text.includes(fragment));
}

function containsHighConfidenceBrand(text) {
  const value = String(text || '').trim();
  if (!value || isPlaceholderSignal(value)) return false;
  return HIGH_CONFIDENCE_BRAND_HINTS.some(pattern => pattern.test(value));
}

function hasStrongIpEvidence({ brandText, visibleTexts, characters, signals }) {
  if (containsHighConfidenceBrand(brandText)) return true;
  if ((visibleTexts || []).some(item => containsHighConfidenceBrand(item))) return true;
  if ((signals || []).some(item => containsHighConfidenceBrand(item))) return true;
  return Array.isArray(characters) && characters.length >= 2;
}

function collectEvidenceTokens({ brandText, visibleTexts, characters, signals }) {
  return uniqueSignals([
    brandText,
    ...(visibleTexts || []),
    ...(characters || []),
    ...(signals || []),
  ]).filter(item => {
    if (isPlaceholderSignal(item)) return false;
    const normalized = normalizeText(item);
    return normalized && normalized.length >= 3;
  });
}

function riskLooksTooLow(riskLevel) {
  const value = String(riskLevel || '').trim().toLowerCase();
  return !value || value.includes('低');
}

function textDeniesIp(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  return [
    '未识别',
    '未检测到',
    '无特定',
    '通用设计',
    '公共领域',
    '不具备特定ip',
    '无明显ip',
  ].some(fragment => value.includes(fragment));
}

function shouldRecheckAnalysis(result, evidence) {
  if (!hasStrongIpEvidence(evidence)) return false;
  const identifiedIp = String(result?.identifiedIpName || '').trim();
  if (identifiedIp) return false;

  const ipElements = String(result?.ipElements || '').trim();
  const elementDifferences = String(result?.elementDifferences || '').trim();
  const combinationFeasibility = String(result?.combinationFeasibility || '').trim();

  return riskLooksTooLow(result?.riskLevel)
    || textDeniesIp(ipElements)
    || textDeniesIp(elementDifferences)
    || textDeniesIp(combinationFeasibility);
}

function analysisConflictsWithEvidence(result, evidence) {
  const tokens = collectEvidenceTokens(evidence);
  if (!tokens.length) return false;

  const joined = normalizeText([
    result?.identifiedIpName,
    result?.matchedIpDoc,
    result?.ipElements,
    result?.elementDifferences,
    result?.combinationFeasibility,
    result?.modificationSuggestions,
  ].filter(Boolean).join('\n'));

  if (!joined) return true;

  const hasOverlap = tokens.some(token => {
    const normalized = normalizeText(token);
    return normalized && joined.includes(normalized);
  });

  return !hasOverlap;
}

function hasNoImageEvidence(evidence) {
  return collectEvidenceTokens(evidence).length === 0;
}

function resultClaimsNoIp(result) {
  return textDeniesIp(result?.ipElements)
    || textDeniesIp(result?.elementDifferences)
    || textDeniesIp(result?.combinationFeasibility)
    || !String(result?.identifiedIpName || '').trim();
}

function applyImageUnknownFallback(result, hasFile, evidence) {
  if (!hasFile || !hasNoImageEvidence(evidence)) return result;

  return {
    ...result,
    identifiedIpName: null,
    matchedIpDoc: null,
    ipElements: '图片识别链路未能稳定读取产品图中的文字/角色信息，不能据此判定为无IP。该图属于图案型产品，需人工复核图片中的角色、品牌文字、版权元素后再定级。',
    elementDifferences: '当前模型未可靠提取图片元素，差异分析不可采信。请人工核查是否存在知名角色、作品名称、品牌文字或二创改绘元素；如存在，应按对应IP进行高风险方向复核。',
    combinationFeasibility: '暂不可判定为可行。图片输入未获得有效识别结果时，禁止按“通用设计/公共领域”放行。',
    riskLevel: '中风险2（需人工复核）',
    modificationSuggestions: '请补充填写疑似IP名称后重新分析；如图中存在知名角色或作品文字，应去除角色形象、IP名称、标志性配色和可识别构图，改为原创通用图案。',
    imageRecognitionWarning: '图片识别未获得有效证据，已阻止模型输出未验证的具体IP结论。',
  };
}

async function inferSignalsFromImage(file, description) {
  if (!file) return { signals: [], brandText: null, visibleTexts: [], characters: [] };
  const prompt = IMAGE_MATCH_USER_PROMPT.replace(
    '{DESCRIPTION}',
    (description || '（未提供补充描述）').slice(0, 1000)
  );

  try {
    const raw = await gemini.callMultimodal(
      IMAGE_MATCH_SYSTEM_PROMPT,
      file.buffer,
      file.mimetype,
      prompt
    );
    const parsed = gemini.parseJSON(raw);
    const rawBrandText = String(parsed.brandText || '').trim();
    const brandText = rawBrandText && !isPlaceholderSignal(rawBrandText) ? rawBrandText : null;
    const visibleTexts = Array.isArray(parsed.visibleTexts)
      ? parsed.visibleTexts.map(item => String(item || '').trim()).filter(item => item && !isPlaceholderSignal(item))
      : [];
    const characters = Array.isArray(parsed.characters)
      ? parsed.characters.map(item => String(item || '').trim()).filter(item => item && !isPlaceholderSignal(item))
      : [];
    const keywords = Array.isArray(parsed.keywords)
      ? parsed.keywords.map(item => String(item || '').trim()).filter(item => item && !isPlaceholderSignal(item))
      : [];
    // brandText 优先放在最前面作为最强信号
    const signals = uniqueSignals([
      ...(brandText ? [brandText] : []),
      ...visibleTexts,
      ...characters,
      ...keywords.map(item => String(item || '').trim()),
    ])
      .filter(item => item && !isPlaceholderSignal(item))
      .slice(0, 5);
    return { signals, brandText, visibleTexts, characters };
  } catch {
    return { signals: [], brandText: null, visibleTexts: [], characters: [] };
  }
}

async function recheckCommonIpFromImage(file) {
  if (!file) return { signals: [], brandText: null, visibleTexts: [], characters: [] };

  try {
    const raw = await gemini.callMultimodal(
      IMAGE_RECHECK_SYSTEM_PROMPT,
      file.buffer,
      file.mimetype,
      IMAGE_RECHECK_USER_PROMPT
    );
    const parsed = gemini.parseJSON(raw);
    const matched = parsed.matched === true || String(parsed.matched || '').toLowerCase() === 'true';
    const rawIpName = String(parsed.ipName || '').trim();
    const ipName = rawIpName && !isPlaceholderSignal(rawIpName) ? rawIpName : null;
    const visibleTexts = Array.isArray(parsed.visibleTexts)
      ? parsed.visibleTexts.map(item => String(item || '').trim()).filter(item => item && !isPlaceholderSignal(item))
      : [];
    const characters = Array.isArray(parsed.characters)
      ? parsed.characters.map(item => String(item || '').trim()).filter(item => item && !isPlaceholderSignal(item))
      : [];
    if (!matched && !ipName && !visibleTexts.length && !characters.length) {
      return { signals: [], brandText: null, visibleTexts: [], characters: [] };
    }
    const signals = uniqueSignals([ipName, ...visibleTexts, ...characters])
      .filter(item => item && !isPlaceholderSignal(item))
      .slice(0, 8);
    return {
      signals,
      brandText: ipName || null,
      visibleTexts,
      characters,
    };
  } catch {
    return { signals: [], brandText: null, visibleTexts: [], characters: [] };
  }
}

async function queryMarkerapi(ipName) {
  const username = process.env.MARKERAPI_USERNAME;
  const password = process.env.MARKERAPI_PASSWORD;
  if (!username || !password) return null;

  const encoded = encodeURIComponent(ipName.slice(0, 100));
  const url = `https://markerapi.com/api/v2/trademarks/trademark/${encoded}/status/all/start/1/username/${username}/password/${password}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    const trademarks = Array.isArray(data.trademarks) ? data.trademarks : [];
    if (!trademarks.length) return null;

    // 取活跃商标，优先 live/registered
    const active = trademarks.filter(t => /live|registered|active/i.test(t.status || ''));
    const sample = active.length ? active : trademarks;
    const owners = [...new Set(sample.map(t => t.owner).filter(Boolean))].slice(0, 3);
    const categories = [...new Set(sample.map(t => t.intclass).filter(Boolean))].slice(0, 5);

    return {
      owner: owners.join(' / ') || null,
      registrationStatus: `USPTO 数据库共 ${trademarks.length} 条记录，活跃 ${active.length} 条`,
      mainCategories: categories.length ? `第 ${categories.join('、')} 类` : null,
      protectedElements: sample.slice(0, 3).map(t => t.marktext || t.serialnumber).filter(Boolean).join('、') || null,
      enforcementLevel: active.length > 5 ? '强（大量活跃注册）' : active.length > 0 ? '中（有活跃注册）' : '弱（无活跃注册）',
      knownRisks: `USPTO 查询到 ${trademarks.length} 条商标记录，建议核查具体类别覆盖范围`,
      confidence: 'high',
      source: 'USPTO',
    };
  } catch {
    return null;
  }
}

async function queryTrademarkInfo(ipName) {
  if (!ipName) return null;

  // 优先查真实 USPTO 数据
  const realData = await queryMarkerapi(ipName);
  if (realData) return realData;

  // 兜底：Gemini 知识
  const userPrompt = TRADEMARK_QUERY_USER_PROMPT.replace('{IP_NAME}', ipName.slice(0, 200));
  try {
    const raw = await gemini.callText(TRADEMARK_QUERY_SYSTEM_PROMPT, userPrompt);
    const parsed = gemini.parseJSON(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.confidence === 'low') return null;
    return { ...parsed, source: 'AI' };
  } catch {
    return null;
  }
}

function formatTrademarkNote(info) {
  if (!info) return '';
  const lines = [
    `【商标注册情况】`,
    info.owner ? `- 权利人：${info.owner}` : '',
    info.registrationStatus ? `- 注册状态：${info.registrationStatus}` : '',
    info.mainCategories ? `- 主要类别：${info.mainCategories}` : '',
    info.protectedElements ? `- 受保护元素：${info.protectedElements}` : '',
    info.enforcementLevel ? `- 维权力度：${info.enforcementLevel}` : '',
    info.knownRisks ? `- 跨境电商风险点：${info.knownRisks}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

function formatImageEvidenceNote({ brandText, visibleTexts, characters }) {
  const lines = [
    '【图片直接证据】',
    brandText ? `- 品牌/版权文字：${brandText}` : '',
    Array.isArray(visibleTexts) && visibleTexts.length ? `- 图片可见文字：${visibleTexts.join(' / ')}` : '',
    Array.isArray(characters) && characters.length ? `- 识别到的角色：${characters.join(' / ')}` : '',
    '- 以上内容来自图片直接识别，优先级高于画风推测；若文字与角色均指向同一IP，不得按“通用图案”处理。',
  ].filter(Boolean);

  return lines.join('\n');
}

function buildEvidenceLockHint({ brandText, visibleTexts, characters, signals }) {
  const lines = [
    '【图片证据锁定】以下内容来自图片直接识别，你必须优先依据这些证据判断IP归属：',
    brandText ? `- 核心品牌/版权文字：${brandText}` : '',
    Array.isArray(visibleTexts) && visibleTexts.length ? `- 图片可见文字：${visibleTexts.join(' / ')}` : '',
    Array.isArray(characters) && characters.length ? `- 具体角色：${characters.join(' / ')}` : '',
    Array.isArray(signals) && signals.length ? `- 其他关联信号：${signals.join(' / ')}` : '',
    '- 若你的结论与以上证据不一致，必须以这些直接证据为准，不得擅自改判为其他IP。',
    '- 不得把明显属于A IP的角色和文字，解释成B IP的配色或风格联想。',
  ].filter(Boolean);

  return lines.join('\n');
}

function buildUserIpLockHint(ipName) {
  if (!ipName) return '';
  return `\n\n【用户指定IP】审核员已明确输入疑似IP："${ipName}"。你必须优先围绕该IP分析图片/描述中的侵权元素；除非图片直接证据明确指向另一个IP，否则不得输出“未识别IP”或改判为通用设计。`;
}

router.post('/analyze', auth, upload.single('image'), async (req, res, next) => {
  try {
    const description = String(req.body?.description || '').trim();
    const ipName = String(req.body?.ipName || '').trim();
    const hasUsefulDescription = description && description !== '（未提供文字描述，仅基于图片进行初筛）';

    console.log('[IP请求] description长度:', description.length, '| ipName:', ipName, '| req.file:', req.file ? `${req.file.originalname} ${req.file.size}bytes` : 'undefined');

    if (!hasUsefulDescription && !ipName && !req.file) {
      return res.status(400).json({ error: '请至少提供 description、ipName 或 image 之一' });
    }

    const ipDocs = await docStore.listDocs('ip-analysis/');
    const matchingSignals = [ipName, hasUsefulDescription ? description : ''].filter(Boolean);

    let matchedDoc = null;
    let analysisMode = 'unknown';
    let inferredSignals = [];
    let brandText = null;
    let visibleTexts = [];
    let recognizedCharacters = [];
    let candidateDocs = [];

    if (matchingSignals.length) {
      matchedDoc = findBestMatch(matchingSignals, ipDocs);
    }

    if (!matchedDoc && req.file) {
      const imageResult = await inferSignalsFromImage(req.file, description);
      inferredSignals = imageResult.signals;
      brandText = imageResult.brandText;
      visibleTexts = imageResult.visibleTexts;
      recognizedCharacters = imageResult.characters;
      if (!hasStrongIpEvidence({ brandText, visibleTexts, characters: recognizedCharacters, signals: inferredSignals })) {
        const recheckedImage = await recheckCommonIpFromImage(req.file);
        brandText = brandText || recheckedImage.brandText;
        visibleTexts = uniqueSignals([...visibleTexts, ...recheckedImage.visibleTexts]);
        recognizedCharacters = uniqueSignals([...recognizedCharacters, ...recheckedImage.characters]);
        inferredSignals = uniqueSignals([...inferredSignals, ...recheckedImage.signals]).slice(0, 8);
      }
      console.log('[IP预筛] brandText:', brandText, '| signals:', inferredSignals);
      if (inferredSignals.length) {
        matchedDoc = findBestMatch([...matchingSignals, ...inferredSignals], ipDocs);
      }
    }

    candidateDocs = buildCandidateDocs(ipDocs, [...matchingSignals, ...inferredSignals]);

    // 查历史通过/不通过数据
    const statsSignal = ipName || inferredSignals[0] || '';
    const ipStats = statsSignal ? ipDataStore.getIpStats(statsSignal) : null;
    const statsNote = ipStats
      ? `\n\n【历史审核数据】该IP（${ipStats.ipName}）历史通过案例 ${ipStats.passCount} 个，不通过案例 ${ipStats.failCount} 个。注意：通过案例中部分为改款后通过，不代表该设计方向天然安全。`
      : '';
    const imageEvidenceNote = req.file
      ? `\n\n${formatImageEvidenceNote({ brandText, visibleTexts, characters: recognizedCharacters })}`
      : '';
    const evidenceSignals = uniqueSignals([
      ipName,
      ...(hasUsefulDescription ? [description] : []),
      brandText,
      ...visibleTexts,
      ...recognizedCharacters,
      ...inferredSignals,
    ]);
    const precheckSignal = brandText || visibleTexts[0] || recognizedCharacters[0] || ipName || inferredSignals[0] || '';
    const precheckTrademarkInfo = precheckSignal ? await queryTrademarkInfo(precheckSignal) : null;

    function buildSystemPrompt(trademarkNote) {
      if (matchedDoc) {
        return null; // 占位，下面单独处理
      }
      return null;
    }

    // 构建 systemPrompt base
    let systemPromptBase;
    if (matchedDoc) {
      analysisMode = 'known';
      const buffer = await docStore.getDoc(matchedDoc.key);
      const docText = await parseDoc(buffer, matchedDoc.name);
      systemPromptBase = { type: 'known', docText: docText.slice(0, 600000) };
    } else {
      analysisMode = 'unknown';
      // 只有当用户明确输入了 IP 名称或描述时才加载相关样本
      // 纯图片输入不加载样本，避免 AI 用错误文档套用判断标准
      const hasExplicitSignals = matchingSignals.length > 0;
      let sampleText = '';
      if (hasExplicitSignals && ipDocs.length) {
        const rankedDocs = rankDocsBySignals(ipDocs, matchingSignals).map(item => item.doc);
        const sampleDocs = rankedDocs.slice(0, 5); // 只取最相关的5份，减少干扰
        if (sampleDocs.length) {
          const samples = await Promise.allSettled(
            sampleDocs.map(async doc => {
              const buf = await docStore.getDoc(doc.key);
              const text = await parseDoc(buf, doc.name);
              return `=== ${doc.name} ===\n${text.slice(0, 20000)}`;
            })
          );
          sampleText = samples
            .filter(r => r.status === 'fulfilled')
            .map(r => r.value)
            .join('\n\n');
        }
      }
      systemPromptBase = { type: 'unknown', sampleText: sampleText || '（无相关样本文档，请基于自有知识分析）' };
    }

    // 第一轮：无商标信息先做主分析
    function assembleSystemPrompt(trademarkNote) {
      const note = trademarkNote ? `\n\n${formatTrademarkNote(trademarkNote)}` : '';
      if (systemPromptBase.type === 'known') {
        return SYSTEM_PROMPT_KNOWN
          .replace('{IP_DOC}', systemPromptBase.docText)
          .replace('{TRADEMARK_INFO}', note.trim()) + statsNote;
      }
      return SYSTEM_PROMPT_UNKNOWN
        .replace('{IP_SAMPLES}', systemPromptBase.sampleText)
        .replace('{TRADEMARK_INFO}', note.trim()) + statsNote + imageEvidenceNote;
    }

    const descriptionText = hasUsefulDescription ? description : null;

    // brandText 是从图片文字识别出的最强信号，必须告知 AI
    const brandHint = brandText
      ? `\n\n【图片品牌文字识别结果（最高优先级）】图片上明确标注了品牌文字："${brandText}"，请以此作为IP判断的首要依据，不得因视觉风格而改判为其他IP。`
      : '';
    const visibleTextHint = visibleTexts.length
      ? `\n【图片可见文字】${visibleTexts.join(' / ')}`
      : '';
    const characterHint = recognizedCharacters.length
      ? `\n【图片角色识别】${recognizedCharacters.join(' / ')}`
      : '';
    const userIpHint = buildUserIpLockHint(ipName);

    let userPrompt;
    if (descriptionText) {
      userPrompt = USER_PROMPT.replace(
        '{DESCRIPTION}',
        (descriptionText + userIpHint + brandHint + visibleTextHint + characterHint).slice(0, 2500)
      );
    } else {
      userPrompt = USER_PROMPT.replace(
        '产品描述：{DESCRIPTION}\n\n',
        `【请仔细分析上方附图中的产品图案、配色、元素，识别涉及的IP并进行侵权风险分析。】${userIpHint}${brandHint}${visibleTextHint}${characterHint}\n\n`
      );
    }

    // 第一轮主分析
    // 如果有图片，在 system prompt 开头加声明，防止模型说"未收到图片"
    const imageDeclaration = req.file
      ? `【重要】本次请求已附带产品图片（${req.file.mimetype}，${Math.round(req.file.size / 1024)}KB）。你必须分析该图片的内容，禁止回复"未收到图片"或"缺少素材"之类的话。\n\n`
      : '';
    const firstSystemPrompt = imageDeclaration + assembleSystemPrompt(precheckTrademarkInfo);
    console.log('[IP主分析] hasFile:', !!req.file, '| brandText:', brandText, '| userPrompt前100字:', userPrompt.slice(0, 100));
    let raw;
    if (req.file) {
      raw = await gemini.callMultimodal(firstSystemPrompt, req.file.buffer, req.file.mimetype, userPrompt);
    } else {
      raw = await gemini.callText(firstSystemPrompt, userPrompt);
    }

    let result;
    try {
      result = gemini.parseJSON(raw);
    } catch {
      result = {
        ipElements: raw.slice(0, 500),
        elementDifferences: '模型返回格式异常，以下为原始内容片段',
        combinationFeasibility: '',
        riskLevel: '',
        modificationSuggestions: null,
      };
    }
    result = normalizeAnalysisResult(result);

    const evidencePayload = {
      brandText,
      visibleTexts,
      characters: recognizedCharacters,
      signals: evidenceSignals,
    };

    if (shouldRecheckAnalysis(result, evidencePayload) || analysisConflictsWithEvidence(result, evidencePayload)) {
      const recheckPrompt = `${userPrompt}

${buildEvidenceLockHint(evidencePayload)}

【复核指令】
你上一次的判断与图片直接证据不一致，请重新分析。
- 若图片中存在清晰品牌文字、作品名、角色名或多个可识别角色，不得再按“通用图案/公共领域/未识别”处理
- 必须明确写出识别到的IP名称和对应侵权元素
- 对于联名、二创、涂鸦化改绘，也要指出原始受保护IP与角色来源
- 如果出现品牌文字与角色同时命中，同类商品默认至少为中风险，通常应评估为高风险
`;

      const recheckSystemPrompt = imageDeclaration + assembleSystemPrompt(precheckTrademarkInfo);
      let recheckRaw;
      if (req.file) {
        recheckRaw = await gemini.callMultimodal(recheckSystemPrompt, req.file.buffer, req.file.mimetype, recheckPrompt);
      } else {
        recheckRaw = await gemini.callText(recheckSystemPrompt, recheckPrompt);
      }

      try {
        result = normalizeAnalysisResult(gemini.parseJSON(recheckRaw));
      } catch {
        // 保留首轮结果
      }
    }

    result = applyImageUnknownFallback(result, !!req.file, evidencePayload);

    // 用主分析识别出的 IP 名称查商标
    const skipAutoTrademark = Boolean(result.imageRecognitionWarning && hasNoImageEvidence(evidencePayload) && !ipName);
    const identifiedIp = skipAutoTrademark ? '' : (String(result.identifiedIpName || '').trim() || ipName || inferredSignals[0] || '');
    const trademarkInfo = identifiedIp ? await queryTrademarkInfo(identifiedIp) : null;

    res.json({
      ...result,
      analysisMode,
      matchedIpDoc: matchedDoc?.name || null,
      inferredSignals,
      candidateDocs,
      ipStats,
      trademarkInfo,
    });
  } catch (err) {
    next(err);
  }
});

// SKU/ID 查询接口
router.get('/lookup', auth, (req, res) => {
  const sku = String(req.query.sku || '').trim();
  if (!sku) return res.status(400).json({ error: '缺少 sku 参数' });
  const result = ipDataStore.lookupSku(sku);
  if (!result) return res.json({ found: false });
  const stats = ipDataStore.getIpStats(result.ip);
  res.json({ found: true, ...result, stats });
});

module.exports = router;
