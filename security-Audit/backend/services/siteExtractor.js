/**
 * 按网站类型识别当前页面，并生成对应的提取指令
 */

const SITE_PATTERNS = [
  { type: 'amazon_product', pattern: /amazon\.(com|co\.jp|co\.uk|de|fr|ca)\/(.*\/)?dp\//i },
  { type: 'amazon_search', pattern: /amazon\.(com|co\.jp|co\.uk|de|fr|ca)\/s\?/i },
  { type: 'uspto', pattern: /uspto\.gov/i },
  { type: 'wipo', pattern: /branddb\.wipo\.int|wipo\.int/i },
  { type: 'tmdn', pattern: /tmdn\.org/i },
  { type: 'qichacha', pattern: /qichacha\.com/i },
  { type: 'google_patent', pattern: /patents\.google\.com/i },
  { type: 'justia', pattern: /justia\.com/i },
  { type: 'google_image', pattern: /google\.(com|cn)\/search.*tbm=isch/i },
];

function detectSiteType(url) {
  if (!url) return 'generic';
  for (const { type, pattern } of SITE_PATTERNS) {
    if (pattern.test(url)) return type;
  }
  return 'generic';
}

const SITE_LABELS = {
  amazon_product: '亚马逊商品页',
  amazon_search: '亚马逊搜索页',
  uspto: 'USPTO 商标查询',
  wipo: 'WIPO 商标查询',
  tmdn: 'TMDN 商标查询',
  qichacha: '企查查企业信息',
  google_patent: 'Google 专利',
  justia: 'Justia 法律案例',
  google_image: 'Google 图片搜索',
  generic: '通用页面',
};

const EXTRACTION_INSTRUCTIONS = {
  amazon_product: `
从亚马逊商品页提取以下信息（如有）：
- 商品名称（title）
- ASIN
- 品牌名（Brand）
- 卖家名称（Sold by）
- 商品分类路径
- 价格
- 上架时间（Date First Available）
- 商品描述（Bullet points）
- 图片数量
请将提取到的内容按上述字段整理。`,

  amazon_search: `
从亚马逊搜索页提取以下信息：
- 搜索关键词
- 前10条结果的ASIN和商品名称
- 最早上架的商品（如可判断）`,

  uspto: `
从USPTO商标查询页提取以下信息（如有）：
- 商标名称
- 注册号/申请号
- 申请人/持有人名称
- 商品/服务类别（Nice分类）
- 商标状态（Registered/Pending/Abandoned等）
- 注册日期/申请日期
- 国家`,

  wipo: `
从WIPO商标查询页提取以下信息（如有）：
- 商标名称
- 国际注册号
- 持有人名称及国家
- 指定保护国家/地区
- 商品/服务类别
- 注册状态`,

  tmdn: `
从TMDN商标查询页提取商标名称、申请人、类别、状态、注册号等信息。`,

  qichacha: `
从企查查页面提取以下信息（如有）：
- 企业名称
- 法定代表人
- 注册资本
- 成立日期
- 经营范围
- 司法风险数量
- 知识产权相关信息`,

  google_patent: `
从Google专利页面提取以下信息（如有）：
- 专利号
- 专利标题
- 发明人
- 受让人/持有人
- 申请日期
- 授权日期
- 专利摘要（前200字）
- 权利要求摘要`,

  justia: `
从Justia页面提取以下信息（如有）：
- 案件名称
- 案件类型（侵权/版权等）
- 原告/被告
- 涉及的知识产权类型
- 案件结果（如有）
- 相关产品/品牌`,

  google_image: `
从Google图片搜索页面提取：
- 搜索关键词
- 主要图片来源网站（前5个）`,

  generic: `
从当前页面提取与知识产权审核相关的所有有用信息，包括但不限于：
品牌名称、商标信息、版权声明、专利信息、公司名称、产品名称等。`,
};

function buildExtractionPrompt(siteType, pageText, url) {
  const instruction = EXTRACTION_INSTRUCTIONS[siteType] || EXTRACTION_INSTRUCTIONS.generic;
  const truncatedText = pageText.slice(0, 12000); // 控制 token 用量
  return `当前页面：${url}\n页面类型：${SITE_LABELS[siteType]}\n\n${instruction}\n\n--- 页面内容 ---\n${truncatedText}`;
}

module.exports = { detectSiteType, buildExtractionPrompt, SITE_LABELS };
