// 后端请求封装
// 第一次使用前请在插件设置中配置后端地址和密钥

async function apiRequest(path, options = {}) {
  const { backendUrl, extensionSecret } = await chrome.storage.sync.get(['backendUrl', 'extensionSecret']);
  const base = (backendUrl || 'http://localhost:3000').replace(/\/$/, '');

  const headers = {
    'X-Extension-Secret': extensionSecret || '',
    ...options.headers,
  };

  const res = await fetch(`${base}${path}`, { ...options, headers });
  const data = await res.json();

  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data;
}

async function analyzeAudit(url, pageText, siteType) {
  return apiRequest('/api/audit/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, pageText, siteType }),
  });
}

async function generateComms(auditNotes) {
  return apiRequest('/api/comms/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ auditNotes }),
  });
}

async function analyzeIP(imageFile, description, ipName) {
  const form = new FormData();
  form.append('description', description || '（未提供文字描述，仅基于图片进行初筛）');
  if (ipName) form.append('ipName', ipName);
  if (imageFile) form.append('image', imageFile);
  return apiRequest('/api/ip/analyze', { method: 'POST', body: form });
}

async function checkHealth() {
  return apiRequest('/api/health');
}

// analyzeAudit, generateComms, analyzeIP, checkHealth 供将来模块化时使用
