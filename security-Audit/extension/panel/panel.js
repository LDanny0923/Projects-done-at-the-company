// ===== 工具函数 =====

function $(id) { return document.getElementById(id); }

function showToast(msg) {
  const toast = $('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2500);
}

function showLoading(text = 'AI 分析中...') {
  $('loadingText').textContent = text;
  $('loadingOverlay').style.display = 'flex';
}

function hideLoading() {
  $('loadingOverlay').style.display = 'none';
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function setRiskBadge(el, text) {
  el.textContent = text || '';
  el.className = 'risk-badge';
  if (!text) return;
  const t = text.toLowerCase();
  if (t.includes('高') || t.includes('high')) el.classList.add('risk-high');
  else if (t.includes('中') || t.includes('mid')) el.classList.add('risk-mid');
  else el.classList.add('risk-low');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast('已复制到剪贴板');
  } catch {
    showToast('复制失败，请手动复制');
  }
}

// ===== API 请求 =====

async function apiRequest(path, options = {}) {
  const { backendUrl, extensionSecret } = await chrome.storage.sync.get(['backendUrl', 'extensionSecret']);
  const base = (backendUrl || 'http://localhost:3000').replace(/\/$/, '');
  const headers = { 'X-Extension-Secret': extensionSecret || '', ...options.headers };
  const res = await fetch(`${base}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function getCurrentPageContent(options = {}) {
  const { forceRefresh = false } = options;
  const activeTab = await getActiveTab();
  if (!activeTab?.id) return null;

  const cacheKey = `pageContent:${activeTab.id}`;
  const readCache = async () => {
    const stored = await chrome.storage.session.get([cacheKey, 'latestPageContent']);
    return stored[cacheKey] || (stored.latestPageContent?.tabId === activeTab.id ? stored.latestPageContent : null);
  };

  if (!forceRefresh) {
    return readCache();
  }

  const refreshStartedAt = Date.now();
  try {
    await chrome.tabs.sendMessage(activeTab.id, { type: 'REQUEST_PAGE_CONTENT' });
  } catch {
    return readCache();
  }

  for (let i = 0; i < 8; i += 1) {
    const content = await readCache();
    if (content?.updatedAt && content.updatedAt >= refreshStartedAt) {
      return content;
    }
    await sleep(150);
  }

  return readCache();
}

async function refreshPageInfo(forceRefresh = false) {
  const pageContent = await getCurrentPageContent({ forceRefresh });
  updatePageInfo(pageContent);
}

// ===== Tab 切换 =====

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    $(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// ===== 设置弹窗 =====

$('helpBtn').addEventListener('click', () => {
  $('helpModal').style.display = 'flex';
});

$('closeHelpBtn').addEventListener('click', () => {
  $('helpModal').style.display = 'none';
});

$('settingsBtn').addEventListener('click', async () => {
  const { backendUrl, extensionSecret } = await chrome.storage.sync.get(['backendUrl', 'extensionSecret']);
  $('backendUrlInput').value = backendUrl || '';
  $('secretInput').value = extensionSecret || '';
  $('settingsModal').style.display = 'flex';
});

$('cancelSettingsBtn').addEventListener('click', () => {
  $('settingsModal').style.display = 'none';
});

$('saveSettingsBtn').addEventListener('click', async () => {
  const backendUrl = $('backendUrlInput').value.trim();
  const extensionSecret = $('secretInput').value.trim();
  await chrome.storage.sync.set({ backendUrl, extensionSecret });
  $('settingsModal').style.display = 'none';
  showToast('设置已保存');
});

$('testConnectionBtn').addEventListener('click', async () => {
  const el = $('healthResult');
  el.textContent = '测试中...';
  el.style.color = '#6b7280';
  try {
    const data = await apiRequest('/api/health');
    el.textContent = '✓ 连接成功';
    el.style.color = '#16a34a';
  } catch (err) {
    el.textContent = '✗ ' + err.message;
    el.style.color = '#dc2626';
  }
});

// ===== 模块1：审核备注 =====

// 监听页面内容更新
chrome.storage.session.onChanged.addListener(changes => {
  if (changes.latestPageContent) {
    updatePageInfo(changes.latestPageContent.newValue);
  }
});

refreshPageInfo(true);
window.addEventListener('focus', () => { refreshPageInfo(true); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshPageInfo(true);
});

function updatePageInfo(pageContent) {
  if (!pageContent) {
    $('pageUrl').textContent = '未获取到当前页面';
    $('pageType').textContent = '请切换到目标页面后重试';
    return;
  }
  const url = pageContent.url || '';
  $('pageUrl').textContent = url || '无页面信息';
  // 简单类型识别显示
  const typeMap = {
    amazon: '亚马逊页面',
    uspto: 'USPTO 商标查询',
    wipo: 'WIPO 商标查询',
    qichacha: '企查查',
    google: 'Google',
    justia: 'Justia',
  };
  let typeLabel = '通用页面';
  for (const [key, label] of Object.entries(typeMap)) {
    if (url.includes(key)) { typeLabel = label; break; }
  }
  $('pageType').textContent = typeLabel;
}

function formatExtractedInfo(extractedInfo) {
  if (!extractedInfo) return '';
  if (typeof extractedInfo === 'string') return extractedInfo.trim();
  if (Array.isArray(extractedInfo)) return extractedInfo.filter(Boolean).join('\n');
  return Object.entries(extractedInfo)
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim())
    .map(([key, value]) => `${key}：${Array.isArray(value) ? value.join('、') : value}`)
    .join('\n');
}

function formatRichText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    return value.map(item => formatRichText(item)).filter(Boolean).join('\n');
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) => {
        const text = formatRichText(item);
        return text ? `${key}：${text}` : '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return String(value).trim();
}

function buildAuditOutput(result) {
  const sections = [];
  const auditNote = (result.auditNote || '').trim();
  if (auditNote) sections.push(auditNote);

  const extractedInfo = formatExtractedInfo(result.extractedInfo);
  if (extractedInfo && !auditNote.includes(extractedInfo)) {
    sections.push(`\n【结构化提取信息】\n${extractedInfo}`);
  }

  if (Array.isArray(result.needsFurtherCheck) && result.needsFurtherCheck.length) {
    sections.push(`\n【需补充核查】\n${result.needsFurtherCheck.join('\n')}`);
  }

  return sections.join('\n').trim();
}

function clearAuditResult() {
  $('auditOutput').style.display = 'none';
  $('auditText').value = '';
  setRiskBadge($('riskBadge'), '');
  $('productTypeBadge').textContent = '';
  $('modSection').style.display = 'none';
  $('modText').textContent = '';
}

function clearCommsResult() {
  $('auditNotesInput').value = '';
  $('commsOutput').style.display = 'none';
  $('candidateList').innerHTML = '';
  $('copyCommsBtn').style.display = 'none';
  selectedCandidate = '';
}

function clearIpImage() {
  selectedImageFile = null;
  $('imageInput').value = '';
  $('previewImg').removeAttribute('src');
  $('previewImg').style.display = 'none';
  $('uploadPlaceholder').style.display = 'block';
}

function clearIpResult() {
  $('ipOutput').style.display = 'none';
  $('analysisMode').textContent = '';
  $('matchedDoc').textContent = '';
  $('candidateDocsSection').style.display = 'none';
  $('candidateDocsText').textContent = '';
  $('inferredSignalsSection').style.display = 'none';
  $('inferredSignalsText').textContent = '';
  $('trademarkSection').style.display = 'none';
  $('trademarkText').textContent = '';
  setRiskBadge($('ipRiskBadge'), '');
  $('ipElements').textContent = '';
  $('elementDiffs').textContent = '';
  $('combinationFeasibility').textContent = '';
  $('modSectionIp').style.display = 'none';
  $('ipModSuggestions').textContent = '';
}

function clearIpFormAndResult() {
  $('ipNameInput').value = '';
  $('ipDescInput').value = '';
  clearIpImage();
  clearIpResult();
}

$('analyzeBtn').addEventListener('click', async () => {
  try {
    showLoading('正在提取页面信息...');
    const latestPageContent = await getCurrentPageContent({ forceRefresh: true });
    if (!latestPageContent?.pageText) {
      hideLoading();
      showToast('未获取到当前页面内容，请刷新页面后重试');
      return;
    }

    showLoading('AI 生成审核备注中...');
    const result = await apiRequest('/api/audit/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: latestPageContent.url,
        pageText: latestPageContent.pageText,
      }),
    });

    hideLoading();
    $('auditOutput').style.display = 'block';
    $('auditText').value = buildAuditOutput(result);
    setRiskBadge($('riskBadge'), result.riskLevel);
    $('productTypeBadge').textContent = result.productType === 'pattern' ? '图案型' : '常规品';

    if (result.modificationSuggestions) {
      $('modSection').style.display = 'block';
      $('modText').textContent = result.modificationSuggestions;
    } else {
      $('modSection').style.display = 'none';
    }
  } catch (err) {
    hideLoading();
    showToast('错误：' + err.message);
  }
});

$('copyAuditBtn').addEventListener('click', () => {
  copyText($('auditText').value);
});

$('clearAuditBtn').addEventListener('click', () => {
  clearAuditResult();
  showToast('已清空审核备注结果');
});

$('sendToCommsBtn').addEventListener('click', () => {
  const text = $('auditText').value;
  if (!text) return;
  $('auditNotesInput').value = text;
  // 切换到对接文案 Tab
  document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  document.querySelector('.tab[data-tab="comms"]').classList.add('active');
  $('tab-comms').classList.add('active');
  showToast('已发送，点击「生成对接文案」');
});

// ===== 模块2：对接文案 =====

let selectedCandidate = '';

$('generateCommsBtn').addEventListener('click', async () => {
  const notes = $('auditNotesInput').value.trim();
  if (!notes) { showToast('请先填写审核备注内容'); return; }
  try {
    showLoading('AI 生成对接文案中...');
    const result = await apiRequest('/api/comms/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auditNotes: notes }),
    });
    hideLoading();

    $('commsOutput').style.display = 'block';
    const list = $('candidateList');
    list.innerHTML = '';
    selectedCandidate = '';
    $('copyCommsBtn').style.display = 'none';

    (result.candidates || []).forEach((text, i) => {
      if (!text) return;
      const item = document.createElement('div');
      item.className = 'candidate-item';
      item.innerHTML = `
        <input type="radio" name="candidate" class="candidate-radio" value="${i}">
        <div class="candidate-text">${text}</div>
      `;
      item.addEventListener('click', () => {
        document.querySelectorAll('.candidate-item').forEach(c => c.classList.remove('selected'));
        item.classList.add('selected');
        item.querySelector('input').checked = true;
        selectedCandidate = text;
        $('copyCommsBtn').style.display = 'block';
      });
      list.appendChild(item);
    });
  } catch (err) {
    hideLoading();
    showToast('错误：' + err.message);
  }
});

$('copyCommsBtn').addEventListener('click', () => {
  if (selectedCandidate) copyText(selectedCandidate);
});

$('clearCommsBtn').addEventListener('click', () => {
  clearCommsResult();
  showToast('已清空对接文案内容');
});

// ===== 模块3：IP 分析 =====

let selectedImageFile = null;

$('uploadArea').addEventListener('click', () => $('imageInput').click());

$('uploadArea').addEventListener('dragover', e => {
  e.preventDefault();
  $('uploadArea').style.borderColor = '#4f46e5';
});

$('uploadArea').addEventListener('dragleave', () => {
  $('uploadArea').style.borderColor = '#d1d5db';
});

$('uploadArea').addEventListener('drop', e => {
  e.preventDefault();
  $('uploadArea').style.borderColor = '#d1d5db';
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) setImage(file);
});

$('imageInput').addEventListener('change', e => {
  const file = e.target.files[0];
  if (file) setImage(file);
});

function setImage(file) {
  selectedImageFile = file;
  $('uploadPlaceholder').style.display = 'none';
  const img = $('previewImg');
  img.src = URL.createObjectURL(file);
  img.style.display = 'block';
}

function renderCandidateDocs(candidateDocs) {
  if (!Array.isArray(candidateDocs) || !candidateDocs.length) {
    $('candidateDocsSection').style.display = 'none';
    $('candidateDocsText').textContent = '';
    return;
  }

  $('candidateDocsSection').style.display = 'block';
  $('candidateDocsText').textContent = candidateDocs
    .map((item, index) => `${index + 1}. ${item.name}${item.score ? `（匹配分 ${item.score}）` : ''}`)
    .join('\n');
}

function renderInferredSignals(inferredSignals) {
  if (!Array.isArray(inferredSignals) || !inferredSignals.length) {
    $('inferredSignalsSection').style.display = 'none';
    $('inferredSignalsText').textContent = '';
    return;
  }

  $('inferredSignalsSection').style.display = 'block';
  $('inferredSignalsText').textContent = inferredSignals.join('、');
}

function renderTrademarkInfo(info) {
  if (!info || typeof info !== 'object') {
    $('trademarkSection').style.display = 'none';
    $('trademarkText').textContent = '';
    return;
  }

  const lines = [];
  if (info.source) lines.push(`数据来源：${info.source === 'USPTO' ? '✅ USPTO 真实数据' : '🤖 AI 推断'}`);
  if (info.owner) lines.push(`权利人：${info.owner}`);
  if (info.registrationStatus) lines.push(`注册状态：${info.registrationStatus}`);
  if (info.mainCategories) lines.push(`主要类别：${info.mainCategories}`);
  if (info.protectedElements) lines.push(`受保护元素：${info.protectedElements}`);
  if (info.enforcementLevel) lines.push(`维权力度：${info.enforcementLevel}`);
  if (info.knownRisks) lines.push(`跨境风险点：${info.knownRisks}`);

  if (!lines.length) {
    $('trademarkSection').style.display = 'none';
    return;
  }

  $('trademarkSection').style.display = 'block';
  $('trademarkText').textContent = lines.join('\n');
}

$('analyzeIpBtn').addEventListener('click', async () => {
  const description = $('ipDescInput').value.trim();
  const ipName = $('ipNameInput').value.trim();
  if (!description && !ipName && !selectedImageFile) {
    showToast('请至少提供 IP 名称、产品描述或产品图片中的一项');
    return;
  }

  try {
    showLoading('AI 分析 IP 侵权风险中...');
    const form = new FormData();
    form.append('description', description || '（未提供文字描述，仅基于图片进行初筛）');
    if (ipName) form.append('ipName', ipName);
    if (selectedImageFile) form.append('image', selectedImageFile);

    const { backendUrl, extensionSecret } = await chrome.storage.sync.get(['backendUrl', 'extensionSecret']);
    const base = (backendUrl || 'http://localhost:3000').replace(/\/$/, '');
    const res = await fetch(`${base}/api/ip/analyze`, {
      method: 'POST',
      headers: { 'X-Extension-Secret': extensionSecret || '' },
      body: form,
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || '请求失败');
    console.log('[IP分析结果]', JSON.stringify(result));

    hideLoading();
    $('ipOutput').style.display = 'block';
    $('analysisMode').textContent = result.analysisMode === 'known' ? '已命中文档（按内部IP文档分析）' : '未命中文档（按模型识别与通用知识分析）';
    $('matchedDoc').textContent = result.matchedIpDoc || '—';
    renderCandidateDocs(result.candidateDocs);
    renderInferredSignals(result.inferredSignals);
    renderTrademarkInfo(result.trademarkInfo);
    setRiskBadge($('ipRiskBadge'), result.riskLevel);
    $('ipElements').textContent = formatRichText(result.ipElements) || '—';
    $('elementDiffs').textContent = formatRichText(result.elementDifferences) || '—';
    $('combinationFeasibility').textContent = formatRichText(result.combinationFeasibility) || '—';

    const ipSuggestions = formatRichText(result.modificationSuggestions);
    if (ipSuggestions) {
      $('modSectionIp').style.display = 'block';
      $('ipModSuggestions').textContent = ipSuggestions;
    } else {
      $('modSectionIp').style.display = 'none';
    }

    if (result.ipStats) {
      $('ipStatsRow').style.display = 'flex';
      $('ipStatsText').textContent = `通过 ${result.ipStats.passCount} 个 / 不通过 ${result.ipStats.failCount} 个`;
    } else {
      $('ipStatsRow').style.display = 'none';
    }
  } catch (err) {
    hideLoading();
    showToast('错误：' + err.message);
  }
});

$('copyIpBtn').addEventListener('click', () => {
  const text = [
    `分析模式：${$('analysisMode').textContent}`,
    `匹配文档：${$('matchedDoc').textContent}`,
    `风险等级：${$('ipRiskBadge').textContent}`,
    `\nIP 元素：\n${$('ipElements').textContent}`,
    `\n差异分析：\n${$('elementDiffs').textContent}`,
    `\n搭配可行性：\n${$('combinationFeasibility').textContent}`,
    $('modSectionIp').style.display !== 'none' ? `\n改款建议：\n${$('ipModSuggestions').textContent}` : '',
  ].filter(Boolean).join('\n');
  copyText(text);
});

$('clearIpBtn').addEventListener('click', () => {
  clearIpFormAndResult();
  $('skuResult').style.display = 'none';
  $('skuInput').value = '';
  showToast('已清空 IP 分析内容');
});

// SKU 快查
async function doSkuLookup() {
  const sku = $('skuInput').value.trim();
  if (!sku) return;
  const resultEl = $('skuResult');
  try {
    const data = await apiRequest(`/api/ip/lookup?sku=${encodeURIComponent(sku)}`);
    resultEl.style.display = 'block';
    if (!data.found) {
      resultEl.className = 'sku-result not-found';
      resultEl.textContent = `未找到 ${sku}`;
    } else {
      const statusText = data.status === 'pass' ? '✅ 通过' : '❌ 不通过';
      const statsText = data.stats ? `（该IP历史：通过 ${data.stats.passCount} / 不通过 ${data.stats.failCount}）` : '';
      resultEl.className = `sku-result ${data.status}`;
      resultEl.textContent = `${statusText}  IP：${data.ip}  ${statsText}`;
    }
  } catch (err) {
    resultEl.style.display = 'block';
    resultEl.className = 'sku-result not-found';
    resultEl.textContent = '查询失败：' + err.message;
  }
}

$('skuLookupBtn').addEventListener('click', doSkuLookup);
$('skuInput').addEventListener('keydown', e => { if (e.key === 'Enter') doSkuLookup(); });
