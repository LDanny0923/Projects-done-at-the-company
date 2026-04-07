import type { Language, AnalysisResult } from '../types';

const API_KEY = import.meta.env.VITE_API_KEY as string;
const MODEL = import.meta.env.VITE_MODEL as string;

const ENDPOINT = import.meta.env.DEV
  ? '/api-proxy/v1/chat/completions'
  : `${import.meta.env.VITE_BASE_URL as string}/chat/completions`;

// ── Step 1: OCR ─────────────────────────────────────────────────────────────
const OCR_PROMPTS: Record<Language, string> = {
  en: `You are an OCR scanner. Transcribe every character in this image EXACTLY as printed.
Do NOT correct anything. Return ONLY raw JSON: {"extractedText": "exact text, \\n for line breaks"}`,

  zh: `你是印刷品质检员，任务是逐笔核查每个字的部首结构，不允许凭语义猜测。

针对图中每个汉字，先在脑中描述它的【上部偏旁】和【下部结构】，再写出该字。

特别注意区分形近字，例如：
- 荤：上面是「艹」（��字头，三笔）
- 晕：上面是「日」（日字旁，四笔围成方块）

将图片中实际印刷的文字原样抄录，若某字上面是「日」就写「晕」，不要因为"菜单上应该用荤"而改写。

仅返回原始 JSON：{"extractedText": "图中实际文字，换行用 \\n"}`,
};

// ── Step 2: 形近字专项核查（仅中文）───────────────────────────────────────
const ZH_RADICAL_CHECK = `仔细看这张图片中每一个「荤」字（如果有的话），回答：
它的【最顶部】是什么？
A. 艹（草字头：横折横三笔，像个小草帽）
B. 日（日字旁：四笔围成小方块，像太阳）
C. 其他（请描述）

对图中每一行菜单分别回答，例如：
- 第1行「一X一素」：X 的顶部是 A/B/C
- 第2行「一X两素」：X 的顶部是 A/B/C
...

最后汇总：图中实际用的是「荤」还是「晕」（或其他字）？
仅返回原始 JSON：
{
  "actualChar": "图中实际写的字（荤 或 晕 或其他）",
  "expectedChar": "正确应该用的字",
  "isError": true或false,
  "explanation": "说明"
}`;

// ── Step 3: 综合错误分析 ────────────────────────────────────────────────────
const ANALYZE_PROMPTS: Record<Language, string> = {
  en: `The following text was extracted from the image:
"""
{TEXT}
"""
Find ALL spelling, capitalization, spacing, and punctuation errors. Return ONLY raw JSON:
{
  "errors": [{"original":"...","corrected":"...","type":"spelling|capitalization|spacing|punctuation|collocation|creative","explanation":"..."}],
  "notes": ""
}
If no errors, return {"errors": [], "notes": ""}.`,

  zh: `以下文字从图片中提取：
"""
{TEXT}
"""
找出所有错别字、标点、空格等错误。仅返回原始 JSON：
{
  "errors": [{"original":"...","corrected":"...","type":"spelling|capitalization|spacing|punctuation|collocation|creative","explanation":"..."}],
  "notes": ""
}
如无错误，返回 {"errors": [], "notes": ""}。`,
};

function stripBrackets(text: string): string {
  return text.replace(/\[[^\]]{1,80}\]/g, '').replace(/\s{2,}/g, ' ').trim();
}

async function callAPI(messages: object[]): Promise<string> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${API_KEY}` },
    body: JSON.stringify({ model: MODEL, messages, max_tokens: 2048 }),
  });
  if (!res.ok) throw new Error(`API 错误 ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? '';
}

function parseJSON(raw: string): unknown {
  const block = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (block) return JSON.parse(block[1].trim());
  if (raw.includes('{')) {
    return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  }
  // Fallback: model returned a bare array (e.g. [])
  if (raw.includes('[')) {
    return { errors: JSON.parse(raw.slice(raw.indexOf('['), raw.lastIndexOf(']') + 1)), notes: '' };
  }
  return JSON.parse(raw);
}

function withImage(imageBase64: string, text: string) {
  return [{ role: 'user', content: [{ type: 'image_url', image_url: { url: imageBase64 } }, { type: 'text', text }] }];
}

export async function analyzeImage(
  imageBase64: string,
  language: Language,
  onProgress?: (msg: string) => void,
): Promise<AnalysisResult> {

  // ── Step 1: OCR ───────────────────────────────────────────────────────────
  onProgress?.('OCR 识别中...');
  const ocrRaw = await callAPI(withImage(imageBase64, OCR_PROMPTS[language]));
  console.log('[OCR]:', ocrRaw);

  let extractedText = '';
  try {
    extractedText = stripBrackets((parseJSON(ocrRaw) as { extractedText?: string }).extractedText ?? '');
  } catch {
    throw new Error('OCR 阶段返回格式异常，请重试');
  }
  if (!extractedText) throw new Error('未识别到文字，请换一张图片');

  // ── Step 2（仅中文）: 形近字部首专项核查 ──────────────────────────────────
  let radicalFix: { actualChar?: string; expectedChar?: string; isError?: boolean } = {};
  if (language === 'zh') {
    onProgress?.('形近字核查中...');
    const radicalRaw = await callAPI(withImage(imageBase64, ZH_RADICAL_CHECK));
    console.log('[Radical check]:', radicalRaw);
    try {
      radicalFix = parseJSON(radicalRaw) as typeof radicalFix;
    } catch {
      console.warn('形近字核查解析失败，跳过');
    }
  }

  // ── Step 3: 综合错误分析（纯文本）────────────────────────────────────────
  onProgress?.('AI 分析中...');
  const analyzeRaw = await callAPI([{
    role: 'user',
    content: ANALYZE_PROMPTS[language].replace('{TEXT}', extractedText),
  }]);
  console.log('[Analyze]:', analyzeRaw);

  let errors: AnalysisResult['errors'] = [];
  let notes = '';
  try {
    const analyzed = parseJSON(analyzeRaw) as { errors?: unknown[]; notes?: string };
    errors = Array.isArray(analyzed.errors) ? (analyzed.errors as AnalysisResult['errors']) : [];
    notes = analyzed.notes ?? '';
  } catch {
    throw new Error('分析阶段返回格式异常，请���试');
  }

  // ── 将形近字核查结果合并进 errors ────────────────────────────────────────
  if (
    language === 'zh' &&
    radicalFix.isError &&
    radicalFix.actualChar &&
    radicalFix.expectedChar &&
    radicalFix.actualChar !== radicalFix.expectedChar
  ) {
    const alreadyReported = errors.some(
      e => e.original === radicalFix.actualChar || e.corrected === radicalFix.expectedChar
    );
    if (!alreadyReported) {
      errors.unshift({
        original: radicalFix.actualChar,
        corrected: radicalFix.expectedChar,
        type: 'spelling',
        explanation: `形近字错误：图中写的是「${radicalFix.actualChar}」，正确应为「${radicalFix.expectedChar}」`,
      });
    }
    // 把 OCR 自动纠正的字还原成图片实际写的字
    extractedText = extractedText.replaceAll(radicalFix.expectedChar, radicalFix.actualChar);
  }

  return { extractedText, errors, notes };
}
