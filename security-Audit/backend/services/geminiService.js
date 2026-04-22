const DEFAULT_OPENAI_BASE_URL = 'https://api.tu-zi.com/v1/chat/completions';
const DEFAULT_OPENAI_MODEL = 'gemini-3-flash-preview';
const DEFAULT_ANTHROPIC_MODELS = [
  'claude-3-5-sonnet',
  'claude-3-5-sonnet-20241022',
  'claude-3-7-sonnet',
  'claude-sonnet-4',
];

function ensureEndpoint(baseUrl, endpointPath) {
  if (!baseUrl) return endpointPath;

  try {
    const url = new URL(baseUrl);
    if (!url.pathname || url.pathname === '/') {
      url.pathname = endpointPath;
      return url.toString();
    }
    return url.toString();
  } catch {
    return baseUrl;
  }
}

function getConfig() {
  const anthropicBaseUrl = process.env.ANTHROPIC_BASE_URL;
  const anthropicToken = process.env.ANTHROPIC_AUTH_TOKEN;
  const useAnthropic = Boolean(anthropicBaseUrl || anthropicToken);

  if (useAnthropic) {
    const configuredModels = [
      process.env.AI_MODEL,
      process.env.ANTHROPIC_MODEL,
      ...(process.env.ANTHROPIC_MODEL_FALLBACKS || '')
        .split(',')
        .map(item => item.trim())
        .filter(Boolean),
      ...DEFAULT_ANTHROPIC_MODELS,
    ];

    return {
      provider: 'anthropic',
      baseUrl: ensureEndpoint(anthropicBaseUrl || 'https://api.anthropic.com', '/v1/messages'),
      model: configuredModels.find(Boolean),
      modelCandidates: Array.from(new Set(configuredModels.filter(Boolean))),
      apiKey: process.env.AI_API_KEY || anthropicToken,
    };
  }

  return {
    provider: 'openai-compatible',
    baseUrl: process.env.AI_BASE_URL || process.env.GEMINI_API_BASE_URL || DEFAULT_OPENAI_BASE_URL,
    model: process.env.AI_MODEL || process.env.GEMINI_MODEL || DEFAULT_OPENAI_MODEL,
    modelCandidates: [process.env.AI_MODEL || process.env.GEMINI_MODEL || DEFAULT_OPENAI_MODEL],
    apiKey: process.env.AI_API_KEY || process.env.GEMINI_API_KEY,
  };
}

function getApiKey() {
  const { provider, apiKey } = getConfig();
  if (!apiKey) {
    if (provider === 'anthropic') {
      throw new Error('ANTHROPIC_AUTH_TOKEN 未配置（也兼容 AI_API_KEY）');
    }
    throw new Error('AI_API_KEY 未配置（也兼容旧字段 GEMINI_API_KEY）');
  }
  return apiKey;
}

async function doFetch(body, provider) {
  const { baseUrl } = getConfig();
  const headers = provider === 'anthropic'
    ? {
        'Content-Type': 'application/json',
        'x-api-key': getApiKey(),
        'anthropic-version': '2023-06-01',
      }
    : {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${getApiKey()}`,
      };

  const res = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`API 请求失败 (${res.status}): ${err}`);
  }

  const data = await res.json();
  if (provider === 'anthropic') {
    return data.content?.find(item => item.type === 'text')?.text || '';
  }
  return data.choices?.[0]?.message?.content || '';
}

function isAnthropicModelNotFoundError(error) {
  const message = String(error?.message || '');
  return message.includes('模型') && (message.includes('不存在') || message.includes('未上线'));
}

async function doAnthropicFetchWithFallback(buildBody) {
  const { modelCandidates } = getConfig();
  const tried = [];
  let lastError = null;

  for (const model of modelCandidates) {
    try {
      return await doFetch(buildBody(model), 'anthropic');
    } catch (error) {
      lastError = error;
      tried.push(model);
      if (!isAnthropicModelNotFoundError(error)) {
        throw error;
      }
    }
  }

  if (lastError) {
    lastError.message = `${lastError.message}；已尝试模型：${tried.join(', ')}`;
    throw lastError;
  }

  throw new Error('未配置可用的 Anthropic 模型');
}

/**
 * 纯文字调用
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @returns {Promise<string>}
 */
async function callText(systemPrompt, userPrompt) {
  const { provider, model } = getConfig();
  if (provider === 'anthropic') {
    return doAnthropicFetchWithFallback(selectedModel => ({
      model: selectedModel,
      temperature: 0.3,
      max_tokens: 8192,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: [{ type: 'text', text: userPrompt }],
        },
      ],
    }));
  }

  return doFetch({
    model,
    temperature: 0.3,
    max_tokens: 8192,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  }, provider);
}

/**
 * 多模态调用（图片 + 文字）
 * @param {string} systemPrompt
 * @param {Buffer} imageBuffer
 * @param {string} imageMime  e.g. 'image/jpeg'
 * @param {string} textPrompt
 * @returns {Promise<string>}
 */
async function callMultimodal(systemPrompt, imageBuffer, imageMime, textPrompt) {
  const base64 = imageBuffer.toString('base64');
  const { provider, model } = getConfig();

  if (provider === 'anthropic') {
    return doAnthropicFetchWithFallback(selectedModel => ({
      model: selectedModel,
      temperature: 0.3,
      max_tokens: 8192,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                type: 'base64',
                media_type: imageMime,
                data: base64,
              },
            },
            { type: 'text', text: textPrompt },
          ],
        },
      ],
    }));
  }

  return doFetch({
    model,
    temperature: 0.3,
    max_tokens: 8192,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: `data:${imageMime};base64,${base64}` } },
          { type: 'text', text: textPrompt },
        ],
      },
    ],
  }, provider);
}

function stripMarkdownCodeFence(text) {
  const trimmed = String(text || '').trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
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

/**
 * 解析返回的 JSON（处理 markdown 代码块包裹的情况）
 */
function parseJSON(text) {
  const raw = String(text || '').trim();
  const candidates = [
    raw,
    stripMarkdownCodeFence(raw),
  ];

  const fencedBlockMatch = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedBlockMatch?.[1]) {
    candidates.push(fencedBlockMatch[1].trim());
  }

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

  throw new Error('模型返回内容不是有效 JSON');
}

module.exports = { callText, callMultimodal, parseJSON };
