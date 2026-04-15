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
  title: 'Bulk Fans for Wedding 48 Pack, Handheld Fans Wedding Favors for Guests, Blue Floral Paper Hand Fan for Bridal Shower Party',
  bullets: `48 PACK WEDDING FANS
These beautiful handheld fans come in a bulk pack of 48, perfect for wedding ceremony and reception guests
PREMIUM QUALITY MATERIAL
Made with high-quality cardstock paper and an elegant blue floral design
PERFECT WEDDING FAVORS
These hand fans double as wedding favors that guests will love and take home as souvenirs
EASY TO HOLD AND USE
Lightweight and comfortable to hold, keeping guests cool during outdoor ceremonies`,
  description: 'Make your wedding ceremony unforgettable with these stunning bulk wedding fans. Each pack includes 48 handheld paper fans featuring an elegant blue floral design. These beautiful wedding favors are perfect for keeping guests comfortable during outdoor ceremonies while serving as charming keepsakes.',
  search_terms: 'wedding fans bulk handheld fans for wedding guests wedding favors bulk paper fans wedding ceremony outdoor wedding accessories bridal shower favors'
};

const FIELD_LABELS = {
  ad_keywords: '广告框关键词 · Ad Keywords',
  title: '产品标题 · Title',
  bullets: '产品卖点 · Bullet Points',
  description: '产品描述 · Description',
  search_terms: '搜索词 · Search Terms',
};

const CATEGORY_PRIORITY = {
  core: 1,
  non_descriptive: 2,
  directional: 3,
  infringing: 4,
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeRegex(str) {
  return String(str ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeWordKey(word) {
  return String(word || '').trim().toLowerCase();
}

function getCategoryClass(cat) {
  const map = {
    core: 'hl-core',
    non_descriptive: 'hl-non',
    directional: 'hl-dir',
    infringing: 'hl-inf',
  };
  return map[cat] || 'hl-core';
}

function getTagClass(cat) {
  const map = {
    core: 'tag-core',
    non_descriptive: 'tag-non',
    directional: 'tag-dir',
    infringing: 'tag-inf',
  };
  return map[cat] || 'tag-core';
}

function getCategoryLabel(cat) {
  const map = {
    core: '核心关键词',
    non_descriptive: '非描述性词',
    directional: '指向性词',
    infringing: '同类注册词',
  };
  return map[cat] || cat;
}

function getRiskLabel(level) {
  const map = {
    high: '⚠️ 高风险',
    medium: '🟡 中风险',
    low: '✅ 低风险',
  };
  return map[level] || level;
}

function mergeReasons(...reasons) {
  const values = [];
  for (const reason of reasons) {
    const trimmed = String(reason || '').trim();
    if (trimmed && !values.includes(trimmed)) {
      values.push(trimmed);
    }
  }
  return values.join('；');
}

function dedupeAnnotations(annotations) {
  const merged = new Map();

  for (const ann of (annotations || [])) {
    const word = String(ann?.word || '').trim();
    if (!word) continue;

    const key = normalizeWordKey(word);
    const candidate = {
      word,
      category: ann.category || 'core',
      reason: String(ann.reason || '').trim(),
    };

    if (!merged.has(key)) {
      merged.set(key, candidate);
      continue;
    }

    const existing = merged.get(key);
    existing.reason = mergeReasons(existing.reason, candidate.reason);
    if ((CATEGORY_PRIORITY[candidate.category] || 0) > (CATEGORY_PRIORITY[existing.category] || 0)) {
      existing.category = candidate.category;
    }
  }

  return Array.from(merged.values()).sort((a, b) => {
    if (b.word.length !== a.word.length) return b.word.length - a.word.length;
    return a.word.localeCompare(b.word);
  });
}

function collectAnnotationMatches(original, annotations) {
  const text = String(original || '');
  if (!text) return [];

  const selectedRanges = [];
  const matches = [];
  const normalizedAnnotations = dedupeAnnotations(annotations);

  for (const ann of normalizedAnnotations) {
    const regex = new RegExp(`(?<![\\w-])${escapeRegex(ann.word)}(?![\\w-])`, 'gi');
    let match;

    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = selectedRanges.some((range) => start < range.end && end > range.start);

      if (overlaps) continue;

      selectedRanges.push({ start, end });
      matches.push({
        start,
        end,
        text: match[0],
        word: ann.word,
        category: ann.category,
        reason: ann.reason,
      });
    }
  }

  return matches.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
}

function summarizeMatches(matches) {
  const merged = new Map();

  for (const match of (matches || [])) {
    const key = normalizeWordKey(match.word);
    if (!merged.has(key)) {
      merged.set(key, {
        word: match.text || match.word,
        category: match.category,
        reason: String(match.reason || '').trim(),
        count: 0,
      });
    }

    const existing = merged.get(key);
    existing.count += 1;
    existing.reason = mergeReasons(existing.reason, match.reason);
  }

  return Array.from(merged.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (b.word.length !== a.word.length) return b.word.length - a.word.length;
    return a.word.localeCompare(b.word);
  });
}

function countByCategory(items) {
  const counts = {};
  for (const item of (items || [])) {
    counts[item.category] = (counts[item.category] || 0) + 1;
  }
  return counts;
}

function buildAnnotatedHtml(original, matches) {
  const text = String(original || '');
  if (!text) return '<span></span>';
  if (!matches || matches.length === 0) {
    return `<span>${escapeHtml(text)}</span>`;
  }

  let cursor = 0;
  let html = '';

  for (const match of matches) {
    html += escapeHtml(text.slice(cursor, match.start));
    html += `<span class="${getCategoryClass(match.category)}">${escapeHtml(match.text)}</span>`;
    cursor = match.end;
  }

  html += escapeHtml(text.slice(cursor));
  return `<span>${html}</span>`;
}

function buildFieldHitListHtml(hitSummaries) {
  if (!hitSummaries || hitSummaries.length === 0) return '';

  return `
    <div class="field-hits">
      <div class="field-hits-title">命中词</div>
      <div class="field-hit-list">
        ${hitSummaries.map((item) => `
          <div class="field-hit-item" data-tm-word="${escapeHtml(item.word.toLowerCase())}">
            <div class="field-hit-main">
              <span class="tag ${getTagClass(item.category)}">${getCategoryLabel(item.category)}</span>
              <span class="field-hit-word">${escapeHtml(item.word)}</span>
              <span class="field-hit-count">命中 ${item.count} 次</span>
            </div>
            ${item.reason ? `<div class="field-hit-reason">${escapeHtml(item.reason)}</div>` : ''}
            <div class="tm-status-wrap"></div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function buildFieldAnalyses(data) {
  const analyses = {};

  for (const [key, label] of Object.entries(FIELD_LABELS)) {
    const field = data.fields?.[key];
    if (!field || !field.original || field.original === '（未提供）') continue;

    const matches = collectAnnotationMatches(field.original, field.annotations || []);
    const hitSummaries = summarizeMatches(matches);

    analyses[key] = {
      key,
      label,
      original: field.original,
      matches,
      hitSummaries,
      counts: countByCategory(hitSummaries),
      annotatedHtml: buildAnnotatedHtml(field.original, matches),
    };
  }

  return analyses;
}

function buildOverallHitCountMap(fieldAnalyses) {
  const counts = new Map();

  for (const field of Object.values(fieldAnalyses)) {
    for (const hit of field.hitSummaries) {
      const key = normalizeWordKey(hit.word);
      counts.set(key, (counts.get(key) || 0) + hit.count);
    }
  }

  return counts;
}

function mergeTopRisks(topRisks, overallHitCounts) {
  const merged = new Map();

  for (const item of (topRisks || [])) {
    const word = String(item?.word || '').trim();
    if (!word) continue;

    const key = normalizeWordKey(word);
    if (!merged.has(key)) {
      merged.set(key, {
        word,
        reason: String(item.reason || '').trim(),
        suggestion: String(item.suggestion || '').trim(),
        count: overallHitCounts.get(key) || 1,
      });
      continue;
    }

    const existing = merged.get(key);
    existing.reason = mergeReasons(existing.reason, item.reason);
    if (!existing.suggestion && item.suggestion) {
      existing.suggestion = String(item.suggestion).trim();
    }
    existing.count = Math.max(existing.count, overallHitCounts.get(key) || existing.count);
  }

  return Array.from(merged.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.word.localeCompare(b.word);
  });
}

function renderResult(data) {
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('errorArea').classList.add('hidden');
  document.getElementById('resultArea').classList.remove('hidden');

  const fieldAnalyses = buildFieldAnalyses(data);
  const overallHitCounts = buildOverallHitCountMap(fieldAnalyses);

  document.getElementById('productSummary').textContent = `📌 ${data.product_summary || '产品信息'}`;

  const badge = document.getElementById('riskBadge');
  badge.textContent = getRiskLabel(data.risk_level);
  badge.className = `risk-badge ${data.risk_level}`;
  document.getElementById('riskScore').textContent = `风险分: ${data.risk_score ?? '--'} / 100`;

  const cl = data.checklist || {};
  const clBar = document.getElementById('checklistBar');
  clBar.innerHTML = [
    { key: 'has_brand_words', trueClass: 'alert', falseClass: 'ok', trueText: '发现品牌词', falseText: '无品牌词' },
    { key: 'has_ip_words', trueClass: 'warn', falseClass: 'ok', trueText: '发现 IP 词', falseText: '无 IP 词' },
    { key: 'has_non_descriptive', trueClass: 'warn', falseClass: 'ok', trueText: '发现非描述性词', falseText: '无非描述性词' },
    { key: 'trademark_query_needed', trueClass: 'alert', falseClass: 'ok', trueText: '需要查询商标局', falseText: '无需查询' },
  ].map((item) => {
    const val = cl[item.key];
    const cls = val ? item.trueClass : item.falseClass;
    const icon = val ? (cls === 'alert' ? '🔶' : '🟡') : '✅';
    return `<div class="check-item ${cls}">${icon} ${val ? item.trueText : item.falseText}</div>`;
  }).join('');

  document.getElementById('riskSummary').textContent = data.risk_summary || '';

  const topRisks = mergeTopRisks(data.top_risks || [], overallHitCounts);
  const topSection = document.getElementById('topRisksSection');
  if (topRisks.length === 0) {
    topSection.classList.add('hidden');
  } else {
    topSection.classList.remove('hidden');
    document.getElementById('topRisksList').innerHTML = topRisks.map((item) => `
      <div class="risk-item" data-tm-word="${escapeHtml(item.word.toLowerCase())}">
        <div class="risk-head">
          <span class="risk-word">${escapeHtml(item.word)}</span>
          <span class="field-hit-count">命中 ${item.count} 次</span>
        </div>
        <div class="risk-detail">
          ${escapeHtml(item.reason || '')}
          ${item.suggestion ? `<div class="suggestion">→ 建议替换为: ${escapeHtml(item.suggestion)}</div>` : ''}
        </div>
        <div class="tm-status-wrap"></div>
      </div>
    `).join('');
  }

  const fieldsSection = document.getElementById('fieldsSection');
  fieldsSection.innerHTML = '';

  for (const field of Object.values(fieldAnalyses)) {
    const countBadge = Object.entries(field.counts).map(([cat, count]) => (
      `<span class="tag ${getTagClass(cat)}">${getCategoryLabel(cat)}: ${count}</span>`
    )).join('');

    fieldsSection.innerHTML += `
      <div class="field-block">
        <div class="field-title">
          <span>${escapeHtml(field.label)}</span>
          ${countBadge ? `<span class="field-badges">${countBadge}</span>` : ''}
        </div>
        <div class="field-text">${field.annotatedHtml}</div>
        ${buildFieldHitListHtml(field.hitSummaries)}
      </div>
    `;
  }

  const suggestions = data.suggestions || [];
  const sugList = document.getElementById('suggestionsList');
  sugList.innerHTML = suggestions.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  document.getElementById('suggestionsSection').classList.toggle('hidden', suggestions.length === 0);

  // 自动触发商标查询
  const tmWords = collectTmWords(data, fieldAnalyses);
  if (tmWords.length > 0) queryAndRenderTrademarks(tmWords);
}

function showError(msg) {
  document.getElementById('emptyState').classList.add('hidden');
  document.getElementById('resultArea').classList.add('hidden');
  document.getElementById('errorArea').classList.remove('hidden');
  document.getElementById('errorMsg').textContent = msg;
}

let timerInterval = null;

function startLoadingTimer() {
  let sec = 0;
  const el = document.getElementById('loadingTimer');
  el.textContent = '0s';
  timerInterval = setInterval(() => {
    sec += 1;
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

  if (!Object.values(payload).some(Boolean)) {
    alert('请至少填写一个字段');
    return;
  }

  const btn = document.getElementById('submitBtn');
  btn.disabled = true;
  document.getElementById('btnText').classList.add('hidden');
  document.getElementById('btnLoading').classList.remove('hidden');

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
    showError(`网络错误: ${err.message}`);
  } finally {
    stopLoadingTimer();
    btn.disabled = false;
    document.getElementById('btnText').classList.remove('hidden');
    document.getElementById('btnLoading').classList.add('hidden');
    document.getElementById('loadingState').classList.add('hidden');
  }
});

document.getElementById('loadSampleBtn').addEventListener('click', () => {
  document.getElementById('ad_keywords').value = SAMPLE_DATA.ad_keywords;
  document.getElementById('title').value = SAMPLE_DATA.title;
  document.getElementById('bullets').value = SAMPLE_DATA.bullets;
  document.getElementById('description').value = SAMPLE_DATA.description;
  document.getElementById('search_terms').value = SAMPLE_DATA.search_terms;
});

const themeBtn = document.getElementById('themeBtn');
const isDark = () => document.body.classList.contains('dark');

function applyTheme(dark) {
  document.body.classList.toggle('dark', dark);
  themeBtn.textContent = dark ? '🌙' : '☀️';
  localStorage.setItem('theme', dark ? 'dark' : 'light');
}

themeBtn.addEventListener('click', () => applyTheme(!isDark()));
applyTheme(localStorage.getItem('theme') === 'dark');

// ===== 管理员状态 =====
let adminPassword = sessionStorage.getItem('adminPwd') || '';
let isAdmin = false;

function setAdminUI(unlocked) {
  isAdmin = unlocked;
  const statusEl = document.getElementById('adminStatus');
  const btnEl = document.getElementById('adminToggleBtn');
  const vocabArea = document.getElementById('vocabAdminArea');
  const kbArea = document.getElementById('kbAdminArea');

  if (unlocked) {
    statusEl.textContent = '✅ 主管模式';
    statusEl.classList.add('unlocked');
    btnEl.textContent = '🔓 退出主管';
    btnEl.classList.add('active');
    vocabArea.classList.remove('hidden');
    kbArea.classList.remove('hidden');
  } else {
    statusEl.textContent = '普通员工模式';
    statusEl.classList.remove('unlocked');
    btnEl.textContent = '🔐 主管登录';
    btnEl.classList.remove('active');
    vocabArea.classList.add('hidden');
    kbArea.classList.add('hidden');
    adminPassword = '';
    sessionStorage.removeItem('adminPwd');
  }
  renderVocabTags();
  renderKB();
}

document.getElementById('adminToggleBtn').addEventListener('click', () => {
  if (isAdmin) { setAdminUI(false); return; }
  document.getElementById('adminLoginModal').classList.remove('hidden');
  document.getElementById('adminPwdInput').value = '';
  document.getElementById('adminLoginErr').textContent = '';
  document.getElementById('adminPwdInput').focus();
});

document.getElementById('adminLoginCancelBtn').addEventListener('click', () => {
  document.getElementById('adminLoginModal').classList.add('hidden');
});

document.getElementById('adminLoginConfirmBtn').addEventListener('click', async () => {
  const pwd = document.getElementById('adminPwdInput').value.trim();
  if (!pwd) { document.getElementById('adminLoginErr').textContent = '请输入密码'; return; }
  try {
    const res = await fetch('/api/admin/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwd }),
    });
    const data = await res.json();
    if (data.ok) {
      adminPassword = pwd;
      sessionStorage.setItem('adminPwd', pwd);
      document.getElementById('adminLoginModal').classList.add('hidden');
      setAdminUI(true);
    } else {
      document.getElementById('adminLoginErr').textContent = data.error || '密码错误';
    }
  } catch (err) {
    console.error('admin verify error:', err);
    document.getElementById('adminLoginErr').textContent = `网络错误: ${err.message || '请重试'}`;
  }
});

document.getElementById('adminPwdInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('adminLoginConfirmBtn').click();
});

// ===== 词汇库 =====
let serverVocab = [];

async function fetchVocab() {
  try {
    const res = await fetch('/api/vocab');
    serverVocab = await res.json();
  } catch {
    serverVocab = [];
  }
  renderVocabTags();
}

// 管理员：快速添加词汇
document.getElementById('vocabAddBtn').addEventListener('click', async () => {
  const word = document.getElementById('vocabWord').value.trim();
  const category = document.getElementById('vocabCat').value;
  const reason = document.getElementById('vocabReason').value.trim();
  if (!word) { alert('请输入词汇'); return; }
  try {
    const res = await fetch('/api/vocab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-password': adminPassword },
      body: JSON.stringify({ word, category, reason }),
    });
    const data = await res.json();
    if (res.ok) {
      document.getElementById('vocabWord').value = '';
      document.getElementById('vocabReason').value = '';
      await fetchVocab();
    } else {
      alert(data.error || '添加失败');
    }
  } catch { alert('网络错误'); }
});

function renderVocabTags() {
  document.getElementById('customKwCount').textContent = serverVocab.length;
  const container = document.getElementById('customKwTags');

  if (serverVocab.length === 0) {
    container.innerHTML = '<span style="font-size:12px;color:#bbb;">词库为空</span>';
    return;
  }

  container.innerHTML = serverVocab.map((kw) => (
    `<span class="tag ${getTagClass(kw.category)}" title="${escapeHtml(kw.reason || '')}">${escapeHtml(kw.word)}</span>`
  )).join('');
}

document.getElementById('customKwToggle').addEventListener('click', () => {
  const body = document.getElementById('customKwBody');
  const arrow = document.getElementById('customKwArrow');
  const open = body.classList.toggle('open');
  arrow.classList.toggle('open', open);
});

function mergeCustomKeywords(data) {
  if (!serverVocab.length) return data;

  for (const field of Object.values(data.fields || {})) {
    if (!field?.original) continue;

    const textLower = field.original.toLowerCase();
    for (const kw of serverVocab) {
      if (!textLower.includes(String(kw.word || '').toLowerCase())) continue;

      const existingIdx = (field.annotations || []).findIndex(
        (item) => normalizeWordKey(item.word) === normalizeWordKey(kw.word)
      );

      const entry = { word: kw.word, category: kw.category, reason: kw.reason || '词库匹配' };

      if (existingIdx >= 0) {
        // 词库优先：直接覆盖 AI 的标注
        field.annotations[existingIdx] = entry;
      } else {
        if (!field.annotations) field.annotations = [];
        field.annotations.push(entry);
      }
    }
  }

  return data;
}


// ===== 知识库 =====
let serverKB = [];
let kbEditIdx = -1; // -1 = new, >=0 = edit existing

async function fetchKB() {
  try {
    const res = await fetch('/api/kb');
    serverKB = await res.json();
  } catch {
    serverKB = [];
  }
  renderKB();
}

const KB_CAT_TAG = {
  core: 'tag-core',
  non_descriptive: 'tag-non',
  directional: 'tag-dir',
  infringing: 'tag-inf',
};

function renderKB() {
  document.getElementById('kbCount').textContent = serverKB.length;
  const container = document.getElementById('kbList');
  if (serverKB.length === 0) {
    container.innerHTML = '<span style="font-size:12px;color:#bbb;padding:6px 0;display:block">知识库为空</span>';
    return;
  }
  container.innerHTML = serverKB.map((entry, idx) => `
    <div class="kb-entry">
      <div class="kb-entry-header" data-kb-idx="${idx}">
        <span class="tag ${KB_CAT_TAG[entry.category] || 'tag-core'}" style="font-size:10px">${getCategoryLabel(entry.category)}</span>
        <span class="kb-entry-title">${escapeHtml(entry.title)}</span>
        <span class="custom-kw-arrow" id="kbArrow${idx}">▾</span>
      </div>
      <div class="kb-entry-body" id="kbBody${idx}">
        <div class="kb-entry-content">
          ${entry.definition ? `<div class="kb-field"><div class="kb-field-label">定义</div><div class="kb-field-text">${escapeHtml(entry.definition)}</div></div>` : ''}
          ${entry.criteria ? `<div class="kb-field"><div class="kb-field-label">判断标准</div><div class="kb-field-text">${escapeHtml(entry.criteria)}</div></div>` : ''}
          ${entry.examples ? `<div class="kb-field"><div class="kb-field-label">示例词汇</div><div class="kb-field-text">${escapeHtml(entry.examples)}</div></div>` : ''}
          ${entry.action ? `<div class="kb-field"><div class="kb-field-label">处理方式</div><div class="kb-field-text action">${escapeHtml(entry.action)}</div></div>` : ''}
          ${entry.note ? `<div class="kb-field"><div class="kb-field-label">补充说明</div><div class="kb-field-text">${escapeHtml(entry.note)}</div></div>` : ''}
          ${isAdmin ? `<div class="kb-admin-btns">
            <button class="btn-kb-edit" data-edit="${idx}">✏️ 编辑</button>
            <button class="btn-kb-del" data-del="${idx}">🗑️ 删除</button>
          </div>` : ''}
        </div>
      </div>
    </div>
  `).join('');

  // 展开/收起
  container.querySelectorAll('.kb-entry-header').forEach((header) => {
    header.addEventListener('click', (e) => {
      if (e.target.closest('.btn-kb-edit, .btn-kb-del')) return;
      const idx = header.dataset.kbIdx;
      const body = document.getElementById(`kbBody${idx}`);
      const arrow = document.getElementById(`kbArrow${idx}`);
      const open = body.classList.toggle('open');
      arrow.classList.toggle('open', open);
    });
  });

  // 编辑按钮
  container.querySelectorAll('.btn-kb-edit').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openKBEditModal(parseInt(btn.dataset.edit));
    });
  });

  // 删除按钮
  container.querySelectorAll('.btn-kb-del').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.del);
      if (!confirm(`确认删除「${serverKB[idx]?.title}」？`)) return;
      try {
        const res = await fetch(`/api/kb/${idx}`, {
          method: 'DELETE',
          headers: { 'x-admin-password': adminPassword },
        });
        if (res.ok) await fetchKB();
        else { const d = await res.json(); alert(d.error); }
      } catch { alert('网络错误'); }
    });
  });
}

// 知识库展开/收起面板
document.getElementById('kbToggle').addEventListener('click', () => {
  const body = document.getElementById('kbBody');
  const arrow = document.getElementById('kbArrow');
  const open = body.classList.toggle('open');
  arrow.classList.toggle('open', open);
});

// 新增知识库条目
document.getElementById('kbAddBtn').addEventListener('click', () => openKBEditModal(-1));

function openKBEditModal(idx) {
  kbEditIdx = idx;
  const modal = document.getElementById('kbEditModal');
  document.getElementById('kbEditTitle').textContent = idx < 0 ? '新增知识条目' : '编辑知识条目';
  const entry = idx >= 0 ? serverKB[idx] : {};
  document.getElementById('kbEditCat').value = entry.category || 'core';
  document.getElementById('kbEditTitleInput').value = entry.title || '';
  document.getElementById('kbEditDef').value = entry.definition || '';
  document.getElementById('kbEditCriteria').value = entry.criteria || '';
  document.getElementById('kbEditExamples').value = entry.examples || '';
  document.getElementById('kbEditAction').value = entry.action || '';
  document.getElementById('kbEditNote').value = entry.note || '';
  modal.classList.remove('hidden');
}

document.getElementById('kbEditCancelBtn').addEventListener('click', () => {
  document.getElementById('kbEditModal').classList.add('hidden');
});

document.getElementById('kbEditSaveBtn').addEventListener('click', async () => {
  const payload = {
    category: document.getElementById('kbEditCat').value,
    title: document.getElementById('kbEditTitleInput').value.trim(),
    definition: document.getElementById('kbEditDef').value.trim(),
    criteria: document.getElementById('kbEditCriteria').value.trim(),
    examples: document.getElementById('kbEditExamples').value.trim(),
    action: document.getElementById('kbEditAction').value.trim(),
    note: document.getElementById('kbEditNote').value.trim(),
  };
  if (!payload.title) { alert('请输入标题'); return; }
  try {
    const url = kbEditIdx < 0 ? '/api/kb' : `/api/kb/${kbEditIdx}`;
    const method = kbEditIdx < 0 ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-admin-password': adminPassword },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      document.getElementById('kbEditModal').classList.add('hidden');
      await fetchKB();
    } else {
      const d = await res.json();
      alert(d.error || '保存失败');
    }
  } catch { alert('网络错误'); }
});

fetchVocab();
fetchKB();


const TM_CATS = new Set(['infringing', 'directional', 'core']);

function collectTmWords(data, fieldAnalyses) {
  const words = new Set();
  for (const item of (data.top_risks || [])) {
    if (item.word) words.add(item.word.trim().toLowerCase());
  }
  for (const field of Object.values(fieldAnalyses)) {
    for (const hit of field.hitSummaries) {
      if (TM_CATS.has(hit.category)) words.add(hit.word.trim().toLowerCase());
    }
  }
  return [...words].slice(0, 15);
}

function setTmLoading(words) {
  const set = new Set(words);
  document.querySelectorAll('[data-tm-word]').forEach((el) => {
    if (!set.has(el.dataset.tmWord)) return;
    const wrap = el.querySelector('.tm-status-wrap');
    if (wrap) wrap.innerHTML = '<span class="tm-status tm-loading">🔍 USPTO / TMDN 查询中…</span>';
  });
}

function buildTmHtml(res) {
  const { uspto, tmdn } = res;
  const parts = [];

  // USPTO
  if (uspto.error) {
    parts.push('<span class="tm-status tm-error">USPTO 查询失败</span>');
  } else if (!uspto.total) {
    parts.push('<span class="tm-status tm-clear">✅ USPTO 未查到注册</span>');
  } else {
    const alive = (uspto.hits || []).filter(h => h.alive);
    if (alive.length > 0) {
      const h = alive[0];
      const cls = (h.classes || []).join(' / ') || '–';
      const owner = h.owner ? ` <span class="tm-label">持有人:</span> ${escapeHtml(h.owner.substring(0, 30))}` : '';
      const more = uspto.aliveCount > 1 ? `<span class="tm-more"> +${uspto.aliveCount - 1} 条有效</span>` : '';
      parts.push(`<span class="tm-status tm-found">🔴 USPTO <span class="tm-label">商标:</span> <strong>${escapeHtml(h.wordmark)}</strong>${owner} <span class="tm-class">类别: ${escapeHtml(cls)}</span><span class="tm-live">状态: 有效</span>${more}</span>`);
    } else {
      parts.push(`<span class="tm-status tm-cancelled">🟡 USPTO ${uspto.total} 条记录均已注销</span>`);
    }
  }

  // TMDN
  if (!tmdn.error) {
    if (!tmdn.total) {
      parts.push('<span class="tm-status tm-clear">✅ TMDN 未查到注册</span>');
    } else if (tmdn.aliveCount > 0) {
      const h = tmdn.hits.find(m => {
        const s = (m.status || '').toLowerCase();
        return ['注册', 'registered', 'valid', '有效'].some(k => s.includes(k));
      }) || tmdn.hits[0];
      parts.push(`<span class="tm-status tm-found">🔴 TMDN <span class="tm-label">商标:</span> <strong>${escapeHtml(h.name)}</strong> <span class="tm-label">来源:</span> ${escapeHtml(h.office)} <span class="tm-live">状态: 有效</span></span>`);
    } else {
      parts.push(`<span class="tm-status tm-cancelled">🟡 TMDN ${tmdn.total} 条记录均已注销</span>`);
    }
  }

  return `<div class="tm-status-row">${parts.join('')}</div>`;
}

async function queryAndRenderTrademarks(words) {
  setTmLoading(words);
  try {
    const res = await fetch('/api/trademark/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ words }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const { results } = await res.json();

    for (const [word, data] of Object.entries(results)) {
      const html = buildTmHtml(data);
      document.querySelectorAll('[data-tm-word]').forEach((el) => {
        if (el.dataset.tmWord !== word) return;
        const wrap = el.querySelector('.tm-status-wrap');
        if (wrap) wrap.innerHTML = html;
      });
    }
  } catch (e) {
    document.querySelectorAll('.tm-loading').forEach((el) => {
      el.className = 'tm-status tm-error';
      el.textContent = '⚠️ 商标查询失败';
    });
  }
}
