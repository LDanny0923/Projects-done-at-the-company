const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const gemini = require('../services/geminiService');

const SYSTEM_PROMPT = `你是一名亚马逊跨境电商知识产权安全审核员，擅长向开发团队传达产品风险情况。
请根据审核备注内容，生成简洁专业的风险对接文案。
要求：
1. 语言简洁，重点突出
2. 说清楚风险类型、风险等级和处理建议
3. 不要啰嗦，不要重复
请用中文回复。`;

const USER_PROMPT = `以下是审核备注内容：

{AUDIT_NOTES}

---
请生成3个不同风格的对接文案（给开发团队看的），按以下 JSON 格式输出（严格 JSON）：
{
  "candidates": [
    "版本1（简洁直接）：...",
    "版本2（详细说明）：...",
    "版本3（友好建议）：..."
  ]
}`;

router.post('/generate', auth, async (req, res, next) => {
  try {
    const { auditNotes } = req.body;
    if (!auditNotes || !auditNotes.trim()) {
      return res.status(400).json({ error: '缺少 auditNotes' });
    }

    const userPrompt = USER_PROMPT.replace('{AUDIT_NOTES}', auditNotes.slice(0, 8000));
    const raw = await gemini.callText(SYSTEM_PROMPT, userPrompt);

    let result;
    try {
      result = gemini.parseJSON(raw);
    } catch {
      result = { candidates: [raw] };
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
