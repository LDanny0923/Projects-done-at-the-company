// ===== 示例数据 =====
const SAMPLE_DATA = {
  ad_keywords: `bulk fans for wedding
handheld fans for wedding
handheld fans bulk
wedding fans bulk
wedding fans for guests
wedding favors for guests
handheld fans wedding
blue floral wedding decor
bulk wedding favors 48 pack`,
  title: "Bulk Fans for Wedding 48 Pack, Handheld Fans Wedding Favors for Guests, Blue Floral Paper Hand Fan for Bridal Shower Party",
  bullets: `【48 PACK WEDDING FANS】These beautiful handheld fans come in bulk pack of 48, perfect for your wedding ceremony and reception guests
【PREMIUM QUALITY MATERIAL】Made with high-quality cardstock paper with elegant blue floral design
【PERFECT WEDDING FAVORS】These hand fans double as wedding favors that guests will love and take home as souvenirs
【EASY TO HOLD AND USE】Lightweight and comfortable to hold, keeping guests cool during outdoor ceremonies
【VERSATILE USE】Great for weddings, bridal showers, garden parties, and outdoor events`,
  description: "Make your wedding ceremony unforgettable with these stunning bulk wedding fans. Each pack includes 48 handheld paper fans featuring an elegant blue floral design. These beautiful wedding favors are perfect for keeping guests comfortable during outdoor ceremonies while serving as charming keepsakes.",
  search_terms: "wedding fans bulk handheld fans for wedding guests wedding favors bulk paper fans wedding ceremony outdoor wedding accessories bridal shower favors"
};

// ===== 工具函数 =====
function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * 将标注列表应用到原始文本，生成带高亮的 HTML
 */
function buildAnnotatedHtml(original, annotations) {
  if (!original || !annotations || annotations.length === 0) {
    return `<span>${escapeHtml(original || '')}</span>`;
  }

  // 按词长度降序排序，优先匹配长词（避免短词破坏长词）
  const sorted = [...annotations].sort((a, b) => b.word.length - a.word.length);

  // 用特殊占位符逐步替换，避免重叠
  let html = escapeHtml(original);
  const placeholders = {};
  let idx = 0;

  for (const ann of sorted) {
    const word = escapeHtml(ann.word);
    const cls = getCategoryClass(ann.category);
    const reason = escapeHtml(ann.reason || '');
    // 大小写不敏感替换第一次出现
    const regex = new RegExp(`(?<![\\w-])${escapeRegex(word)}(?![\\w-])`, 'i');
    const placeholder = `%%PLACEHOLDER_${idx}%%`;
    placeholders[placeholder] = `<span class="${cls}" data-reason="${reason}" title="${reason}">${word}</span>`;
    html = html.replace(regex, placeholder);
    idx++;
  }

  // 替换占位符为真实 HTML
  for (const [ph, val] of Object.entries(placeholders)) {
    html = html.replace(ph, val);
  }

  return html;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getCategoryClass(cat) {
  const map = { core: 'hl-core', non_descriptive: 'hl-non', directional: 'hl-dir', infringing: 'hl-inf' };
  return map[cat] || 'hl-core';
}

function getCategoryLabel(cat) {
  const map = { core: '核心关键词', non_descriptive: '非描述词', directional: '指向性词', infringing: '同类注册词' };
  return map[cat] || cat;
}

function getRiskLabel(level) {
  const map = { high: '⚠️ 高风险', medium: '⚡ 中风险', low: '✅ 低风险' };
  return map[level] || level;
}

function countByCategory(annotations) {
  const counts = {};
  for (const a of (annotations || [])) {
    counts[a.category] = (counts[a.category] || 0) + 1;
  }
  return counts;
}

function totalAnnotations(data) {
  let total = 0;
  for (const field of Object.values(data.fields || {})) {
    total += (field.annotations || []).length;
  }
  return total;
}

// ===== 渲染结果 =====
function renderResult(data) {
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('errorArea').classList.add('hidden');
  document.getElementById('resultArea').classList.remove('hidden');

  // 产品摘要
  document.getElementById('productSummary').textContent = `📦 ${data.product_summary || '产品信息'}`;

  // 风险等级
  const badge = document.getElementById('riskBadge');
  badge.textContent = getRiskLabel(data.risk_level);
  badge.className = `risk-badge ${data.risk_level}`;
  document.getElementById('riskScore').textContent = `风险分: ${data.risk_score ?? '--'} / 100`;

  // Checklist
  const cl = data.checklist || {};
  const clBar = document.getElementById('checklistBar');
  clBar.innerHTML = [
    { key: 'has_brand_words', label: '品牌词', trueClass: 'alert', falseClass: 'ok', trueText: '发现品牌词', falseText: '无品牌词' },
    { key: 'has_ip_words', label: 'IP词', trueClass: 'warn', falseClass: 'ok', trueText: '发现IP词', falseText: '无IP词' },
    { key: 'has_non_descriptive', label: '非描述词', trueClass: 'warn', falseClass: 'ok', trueText: '发现非描述词', falseText: '无非描述词' },
    { key: 'trademark_query_needed', label: '商标查询', trueClass: 'alert', falseClass: 'ok', trueText: '需要查询商标局', falseText: '无需查询' },
  ].map(item => {
    const val = cl[item.key];
    const cls = val ? item.trueClass : item.falseClass;
    const icon = val ? (cls === 'alert' ? '🔴' : '🟡') : '✅';
    return `<div class="check-item ${cls}">${icon} ${val ? item.trueText : item.falseText}</div>`;
  }).join('');

  // 风险概述
  document.getElementById('riskSummary').textContent = data.risk_summary || '';

  // 高风险词
  const topRisks = data.top_risks || [];
  const topSection = document.getElementById('topRisksSection');
  if (topRisks.length === 0) {
    topSection.classList.add('hidden');
  } else {
    topSection.classList.remove('hidden');
    document.getElementById('topRisksList').innerHTML = topRisks.map(r => `
      <div class="risk-item">
        <span class="risk-word">${escapeHtml(r.word)}</span>
        <div class="risk-detail">
          ${escapeHtml(r.reason || '')}
          ${r.suggestion ? `<div class="suggestion">→ 建议替换为: ${escapeHtml(r.suggestion)}</div>` : ''}
        </div>
      </div>
    `).join('');
  }

  // 各字段标注
  const FIELD_LABELS = {
    ad_keywords: '广告框关键词 · Ad Keywords',
    title: '产品标题 · Title',
    bullets: '产品卖点 · Bullet Points',
    description: '产品描述 · Description',
    search_terms: '搜索词 · Search Terms',
  };

  const fieldsSection = document.getElementById('fieldsSection');
  fieldsSection.innerHTML = '';

  for (const [key, label] of Object.entries(FIELD_LABELS)) {
    const field = data.fields?.[key];
    // 只跳过未提供的字段，有内容就完整展示原文
    if (!field || !field.original || field.original === '（未提供）') continue;

    const annotations = field.annotations || [];
    const counts = countByCategory(annotations);
    const countBadge = Object.entries(counts).map(([cat, n]) => {
      const cls = getCategoryClass(cat);
      return `<span class="tag ${cls.replace('hl-', 'tag-').replace('-core','core').replace('-non','non').replace('-dir','dir').replace('-inf','inf')}" style="font-size:11px;">${getCategoryLabel(cat)}: ${n}</span>`;
    }).join('');

    const annotatedHtml = buildAnnotatedHtml(field.original, annotations);

    fieldsSection.innerHTML += `
      <div class="field-block">
        <div class="field-title">
          ${escapeHtml(label)}
          ${countBadge ? `<span style="display:flex;gap:4px;flex-wrap:wrap;">${countBadge}</span>` : ''}
        </div>
        <div class="field-text">${annotatedHtml}</div>
      </div>
    `;
  }

  // 改进建议
  const suggestions = data.suggestions || [];
  const sugList = document.getElementById('suggestionsList');
  sugList.innerHTML = suggestions.map(s => `<li>${escapeHtml(s)}</li>`).join('');
  document.getElementById('suggestionsSection').classList.toggle('hidden', suggestions.length === 0);
}

function showError(msg) {
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('resultArea').classList.add('hidden');
  document.getElementById('errorArea').classList.remove('hidden');
  document.getElementById('errorMsg').textContent = msg;
}

// ===== 提交逻辑 =====
let timerInterval = null;

function startLoadingTimer() {
  let sec = 0;
  const el = document.getElementById('loadingTimer');
  el.textContent = '0s';
  timerInterval = setInterval(() => {
    sec++;
    el.textContent = `${sec}s`;
  }, 1000);
}

function stopLoadingTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

document.getElementById('listingForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const payload = {
    ad_keywords: document.getElementById('ad_keywords').value.trim(),
    title: document.getElementById('title').value.trim(),
    bullets: document.getElementById('bullets').value.trim(),
    description: document.getElementById('description').value.trim(),
    search_terms: document.getElementById('search_terms').value.trim(),
  };

  if (!Object.values(payload).some(v => v)) {
    alert('请至少填写一个字段');
    return;
  }

  const btn = document.getElementById('submitBtn');
  btn.disabled = true;
  document.getElementById('btnText').classList.add('hidden');
  document.getElementById('btnLoading').classList.remove('hidden');

  // 显示加载状态
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('resultArea').classList.add('hidden');
  document.getElementById('errorArea').classList.add('hidden');
  document.getElementById('loadingState').classList.remove('hidden');
  startLoadingTimer();

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json();

    if (!res.ok) {
      showError(data.error || '请求失败，请检查网络或联系管理员');
      return;
    }

    renderResult(mergeCustomKeywords(data));
  } catch (err) {
    showError('网络错误: ' + err.message);
  } finally {
    stopLoadingTimer();
    btn.disabled = false;
    document.getElementById('btnText').classList.remove('hidden');
    document.getElementById('btnLoading').classList.add('hidden');
    document.getElementById('loadingState').classList.add('hidden');
  }
});

// ===== 载入示例数据 =====
document.getElementById('loadSampleBtn').addEventListener('click', () => {
  document.getElementById('ad_keywords').value = SAMPLE_DATA.ad_keywords;
  document.getElementById('title').value = SAMPLE_DATA.title;
  document.getElementById('bullets').value = SAMPLE_DATA.bullets;
  document.getElementById('description').value = SAMPLE_DATA.description;
  document.getElementById('search_terms').value = SAMPLE_DATA.search_terms;
});

// ===== 主题切换 =====
const themeBtn = document.getElementById('themeBtn');
const isDark = () => document.body.classList.contains('dark');

function applyTheme(dark) {
  document.body.classList.toggle('dark', dark);
  themeBtn.textContent = dark ? '🌙' : '☀️';
  localStorage.setItem('theme', dark ? 'dark' : 'light');
}

themeBtn.addEventListener('click', () => applyTheme(!isDark()));

// 初始化：读取上次偏好
applyTheme(localStorage.getItem('theme') === 'dark');

// ===== 词库（服务端加载，只读展示） =====
let serverVocab = [];

async function fetchVocab() {
  try {
    const res = await fetch('/api/vocab');
    serverVocab = await res.json();
  } catch { serverVocab = []; }
  renderVocabTags();
}

function renderVocabTags() {
  document.getElementById('customKwCount').textContent = serverVocab.length;
  const container = document.getElementById('customKwTags');
  if (serverVocab.length === 0) {
    container.innerHTML = '<span style="font-size:12px;color:#bbb;">词库为空</span>';
    return;
  }
  container.innerHTML = serverVocab.map(kw => {
    const cls = getCategoryClass(kw.category).replace('hl-', 'tag-');
    return `<span class="tag ${cls}" title="${escapeHtml(kw.reason || '')}">${escapeHtml(kw.word)}</span>`;
  }).join('');
}

// 折叠/展开
document.getElementById('customKwToggle').addEventListener('click', () => {
  const body = document.getElementById('customKwBody');
  const arrow = document.getElementById('customKwArrow');
  const open = body.classList.toggle('open');
  arrow.classList.toggle('open', open);
});

// 叠加词库到 AI 结果
function mergeCustomKeywords(data) {
  if (!serverVocab.length) return data;
  for (const field of Object.values(data.fields || {})) {
    if (!field?.original) continue;
    const textLower = field.original.toLowerCase();
    for (const kw of serverVocab) {
      if (!textLower.includes(kw.word.toLowerCase())) continue;
      const already = (field.annotations || []).some(a => a.word.toLowerCase() === kw.word.toLowerCase());
      if (!already) {
        if (!field.annotations) field.annotations = [];
        field.annotations.push({ word: kw.word, category: kw.category, reason: kw.reason || '词库匹配' });
      }
    }
  }
  return data;
}

// 初始化
fetchVocab();

