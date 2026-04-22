const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const gemini = require('../services/geminiService');
const siteExtractor = require('../services/siteExtractor');
const auditStandards = require('../knowledge/auditStandards');

const SYSTEM_PROMPT = `你是一名专业的亚马逊跨境电商知识产权安全审核员。
你的任务是根据页面提取的信息，生成规范的审核备注，并在需要时给出图案型产品的改款建议。

以下是审核标准文档，请严格按照其中的标准进行判断：
{STANDARDS}

请用中文回复，格式专业、简洁。`;

const USER_PROMPT_TEMPLATE = `请根据以下页面信息，生成审核备注：

{PAGE_INFO}

---
请先判断当前页面属于商品页、商标页、专利页、版权/案例页、企业信息页、搜索结果页或通用页面。
然后从页面中抽取可用于审核备注的字段。不要编造页面中不存在的信息；缺失项写"未获取到"。

审核备注正文请使用以下模板化结构，便于直接复制到 Word 备注：
【页面类型】
【提取信息】
【风险判断】
【判断依据】
【处理建议】
【需补充核查】

如果判断为图案型产品，必须在"处理建议"中补充图案方向说明，并在 modificationSuggestions 中单独输出可执行改款建议。

请按以下 JSON 格式输出（严格 JSON，不要有多余文字）：
{
  "pageType": "页面类型描述",
  "extractedInfo": {
    "productName": "商品名称或未获取到",
    "brandOrIp": "品牌/IP/商标名称或未获取到",
    "rightsOwner": "权利人/申请人/企业主体或未获取到",
    "registrationOrCaseNo": "注册号/申请号/专利号/案件号或未获取到",
    "category": "商品类别/尼斯类别/产品类目或未获取到",
    "status": "状态或未获取到",
    "keyEvidence": "页面中可支持判断的关键证据"
  },
  "auditNote": "按上述模板输出的审核备注正文，可直接复制到Word备注中",
  "productType": "standard 或 pattern（常规产品/图案型产品）",
  "riskLevel": "低风险/中风险1/中风险2/高风险2/高风险3 等",
  "needsFurtherCheck": ["仍需人工补充核查的事项，没有则填空数组"],
  "modificationSuggestions": "改款建议（仅图案型产品填写，其余填null）"
}`;

router.post('/analyze', auth, async (req, res, next) => {
  try {
    const { url, pageText, siteType: clientSiteType } = req.body;
    if (!pageText) return res.status(400).json({ error: '缺少 pageText' });

    const siteType = clientSiteType || siteExtractor.detectSiteType(url);
    const pageInfo = siteExtractor.buildExtractionPrompt(siteType, pageText, url || '');

    const standards = auditStandards.getText();
    const systemPrompt = SYSTEM_PROMPT.replace('{STANDARDS}', standards || '（暂无审核标准文档，请通过 /admin 上传）');
    const userPrompt = USER_PROMPT_TEMPLATE.replace('{PAGE_INFO}', pageInfo);

    const raw = await gemini.callText(systemPrompt, userPrompt);
    let result;
    try {
      result = gemini.parseJSON(raw);
    } catch {
      // 如果解析失败，直接返回原始文本
      result = { auditNote: raw, productType: 'unknown', riskLevel: '', modificationSuggestions: null };
    }

    res.json({
      siteType,
      siteLabel: siteExtractor.SITE_LABELS[siteType],
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
