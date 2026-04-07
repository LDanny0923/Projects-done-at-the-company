require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const AI_CONFIG = {
  apiKey: process.env.AI_API_KEY,
  baseURL: process.env.AI_BASE_URL || 'https://api.tu-zi.com/v1/chat/completions',
  model: process.env.AI_MODEL || 'gemini-3-flash-preview',
};

const SYSTEM_PROMPT = `你是一名专业的亚马逊Listing商标侵权风险审核专家。

## 你��核心任务
对用户提供的亚马逊产品Listing文案进行全文扫描，识别并分类其中的词汇，输出风险审核报告。

## 词汇分类规则

### 1. 核心关键词 (core) - 黄色标注
定义：描述产品本质属性、功能、材质、用途的词汇，属于合规词汇。
判断标准：
- 产品特征词 + 本质词结构（如 handheld fans, wedding favors）
- 可直接描述产品外观、材质、用途的词
- 在该品类中高频出现的通用描述词
示例：fans, handheld, bulk, pack, wedding, outdoor, portable

### 2. 非描述性词汇 (non_descriptive) - 红色标注
定义：与产品无直接关联、无实意、非地道表达的词汇，需要规避或修改。
判断标准：
- 无具体实意的夸大词（premium, amazing, perfect, best, top）
- 与产品类别无关的词汇
- 非常规、不地道的英文表达
- 不必要的填充词
示例：amazing, premium quality, perfect for, top rated

### 3. 指向性词汇 (directional) - 橙色下划线标注
定义：疑似有品牌归属的词汇，谷歌搜索有官网或亚马逊上有对应品牌店铺。
判断标准：
- 疑似品牌名、IP名称、角色名
- 首字母大写且非通用词汇
- 有品牌注册可能的专有名词
- 已知的热门品牌词（如 Disney, NFL, NBA 相关词汇）
⚠️ 注意：此类词需要人工进一步核查谷歌/亚马逊

### 4. 疑似侵权词 (infringing) - 蓝色标注
定义：已知或疑似已在商标局注册的词汇，与产品类别高度相关，存在直接侵权风险。
判断标准：
- 已知注册商标词汇（如 YETI, Stanley, OXO 等）
- 与竞争对手品牌名相似的词
- 在该产品类别下已有商标保护的词汇
⚠️ 注意：此类词建议立即删除或查询USPTO确认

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
- 只标注确实有风险的词汇，不要过度标注
- 通用英文词汇（the, for, with, and等）不需要标注
- 每个词只标注一次，选择最高风险等级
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
    const response = await fetch(AI_CONFIG.baseURL, {
      method: 'POST',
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
        temperature: 0.3,
        max_tokens: 4096,
      }),
    });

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

    // 清理可能的 markdown 代码块
    const cleaned = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

    let result;
    try {
      result = JSON.parse(cleaned);
    } catch (e) {
      console.error('JSON parse error, raw content:', content);
      return res.status(500).json({ error: 'AI返回格式解析失败', raw: content });
    }

    res.json(result);
  } catch (err) {
    console.error('Server error:', err);
    res.status(500).json({ error: '服务器错误: ' + err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ 风险审核工具已启动: http://localhost:${PORT}`);
});
