import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const USAGE_FILE = path.join(DATA_DIR, 'usage.json');

const DEFAULT_CONFIG = {
  primaryProvider: 'openai',
  fallbackProvider: 'gemini',
  executionOrder: ['openai', 'gemini', 'claude'],
  costOptimization: true,
  simplePromptMaxChars: 120,
  requestTimeoutMs: 25000,
  maxRetries: 1,
  rateLimitPerMinute: 30,
  providers: {
    openai: {
      id: 'openai',
      name: 'OpenAI',
      roleLabel: 'Primary Code Generator',
      enabled: true,
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      apiKey: process.env.OPENAI_API_KEY || '',
      costPer1kInput: 0.00015,
      costPer1kOutput: 0.0006,
    },
    gemini: {
      id: 'gemini',
      name: 'Google Gemini',
      roleLabel: 'Code Reviewer',
      enabled: true,
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      apiKey: process.env.GEMINI_API_KEY || '',
      costPer1kInput: 0.00015,
      costPer1kOutput: 0.0006,
    },
    claude: {
      id: 'claude',
      name: 'Anthropic Claude',
      roleLabel: 'Code Optimizer & Explainer',
      enabled: true,
      model: process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-latest',
      apiKey: process.env.ANTHROPIC_API_KEY || '',
      costPer1kInput: 0.003,
      costPer1kOutput: 0.015,
    },
  },
};

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

export function maskApiKey(key) {
  if (!key || typeof key !== 'string') return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function loadConfig() {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_FILE)) {
    return structuredClone(DEFAULT_CONFIG);
  }
  try {
    const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    const merged = structuredClone(DEFAULT_CONFIG);
    merged.primaryProvider = saved.primaryProvider || merged.primaryProvider;
    merged.fallbackProvider = saved.fallbackProvider || merged.fallbackProvider;
    if (Array.isArray(saved.executionOrder) && saved.executionOrder.length === 3) {
      merged.executionOrder = saved.executionOrder.filter((id) => merged.providers[id]);
    }
    if (typeof saved.costOptimization === 'boolean') {
      merged.costOptimization = saved.costOptimization;
    }
    if (typeof saved.simplePromptMaxChars === 'number') {
      merged.simplePromptMaxChars = saved.simplePromptMaxChars;
    }
    if (typeof saved.requestTimeoutMs === 'number') {
      merged.requestTimeoutMs = saved.requestTimeoutMs;
    }
    if (typeof saved.maxRetries === 'number') {
      merged.maxRetries = saved.maxRetries;
    }
    if (typeof saved.rateLimitPerMinute === 'number') {
      merged.rateLimitPerMinute = saved.rateLimitPerMinute;
    }
    for (const id of ['openai', 'gemini', 'claude']) {
      if (saved.providers?.[id]) {
        merged.providers[id] = {
          ...merged.providers[id],
          ...saved.providers[id],
          apiKey:
            saved.providers[id].apiKey !== undefined && saved.providers[id].apiKey !== ''
              ? saved.providers[id].apiKey
              : merged.providers[id].apiKey,
        };
      }
    }
    return merged;
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export function saveConfig(patch) {
  const current = loadConfig();
  if (patch.primaryProvider && current.providers[patch.primaryProvider]) {
    current.primaryProvider = patch.primaryProvider;
  }
  if (patch.fallbackProvider !== undefined) {
    current.fallbackProvider =
      patch.fallbackProvider === '' || current.providers[patch.fallbackProvider]
        ? patch.fallbackProvider
        : current.fallbackProvider;
  }
  if (Array.isArray(patch.executionOrder)) {
    const valid = patch.executionOrder.filter((id) => current.providers[id]);
    const missing = ['openai', 'gemini', 'claude'].filter((id) => !valid.includes(id));
    current.executionOrder = [...valid, ...missing];
  }
  if (typeof patch.costOptimization === 'boolean') {
    current.costOptimization = patch.costOptimization;
  }
  if (typeof patch.simplePromptMaxChars === 'number' && patch.simplePromptMaxChars >= 20) {
    current.simplePromptMaxChars = Math.min(2000, Math.round(patch.simplePromptMaxChars));
  }
  if (typeof patch.requestTimeoutMs === 'number' && patch.requestTimeoutMs >= 3000) {
    current.requestTimeoutMs = Math.min(120000, Math.round(patch.requestTimeoutMs));
  }
  if (typeof patch.maxRetries === 'number' && patch.maxRetries >= 0) {
    current.maxRetries = Math.min(5, Math.round(patch.maxRetries));
  }
  if (typeof patch.rateLimitPerMinute === 'number' && patch.rateLimitPerMinute >= 1) {
    current.rateLimitPerMinute = Math.min(1000, Math.round(patch.rateLimitPerMinute));
  }
  if (patch.providers && typeof patch.providers === 'object') {
    for (const id of ['openai', 'gemini', 'claude']) {
      const p = patch.providers[id];
      if (!p) continue;
      if (typeof p.enabled === 'boolean') current.providers[id].enabled = p.enabled;
      if (typeof p.model === 'string' && p.model.trim()) {
        current.providers[id].model = p.model.trim();
      }
      if (typeof p.apiKey === 'string') {
        if (p.clearApiKey) {
          current.providers[id].apiKey = '';
        } else if (p.apiKey.trim()) {
          current.providers[id].apiKey = p.apiKey.trim();
        }
      } else if (p.clearApiKey) {
        current.providers[id].apiKey = '';
      }
    }
  }

  if (ensureDataDir()) {
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(current, null, 2), 'utf8');
    } catch {
      // Read-only filesystem (e.g., serverless)
    }
  }
  return current;
}

export function getPublicConfig(config = loadConfig()) {
  const providers = {};
  for (const id of ['openai', 'gemini', 'claude']) {
    const p = config.providers[id];
    const effectiveKey = p.apiKey || '';
    providers[id] = {
      id: p.id,
      name: p.name,
      roleLabel: p.roleLabel,
      enabled: p.enabled,
      model: p.model,
      hasApiKey: Boolean(effectiveKey),
      maskedApiKey: maskApiKey(effectiveKey),
      costPer1kInput: p.costPer1kInput,
      costPer1kOutput: p.costPer1kOutput,
    };
  }
  return {
    primaryProvider: config.primaryProvider,
    fallbackProvider: config.fallbackProvider,
    executionOrder: config.executionOrder,
    costOptimization: config.costOptimization,
    simplePromptMaxChars: config.simplePromptMaxChars,
    requestTimeoutMs: config.requestTimeoutMs,
    maxRetries: config.maxRetries,
    rateLimitPerMinute: config.rateLimitPerMinute,
    providers,
  };
}

export function loadUsage() {
  ensureDataDir();
  if (!fs.existsSync(USAGE_FILE)) {
    return { logs: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8'));
    return Array.isArray(parsed.logs) ? parsed : { logs: [] };
  } catch {
    return { logs: [] };
  }
}

export function recordUsage(entry) {
  const data = loadUsage();
  data.logs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  data.logs = data.logs.slice(0, 200);
  if (ensureDataDir()) {
    try {
      fs.writeFileSync(USAGE_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch {
      // Read-only filesystem (e.g., serverless)
    }
  }
  return data.logs[0];
}

export function resetUsage() {
  if (ensureDataDir()) {
    try {
      fs.writeFileSync(USAGE_FILE, JSON.stringify({ logs: [] }, null, 2), 'utf8');
    } catch {
      // Read-only filesystem (e.g., serverless)
    }
  }
}

export function summarizeUsage(data = loadUsage()) {
  const logs = data.logs || [];
  let totalTokens = 0;
  let totalCostUsd = 0;
  const byProvider = {
    openai: { requests: 0, tokens: 0, costUsd: 0 },
    gemini: { requests: 0, tokens: 0, costUsd: 0 },
    claude: { requests: 0, tokens: 0, costUsd: 0 },
    demo: { requests: 0, tokens: 0, costUsd: 0 },
  };
  const byMode = { generate: 0, fix: 0, explain: 0 };

  for (const log of logs) {
    totalTokens += log.totalTokens || 0;
    totalCostUsd += log.totalCostUsd || 0;
    if (log.mode && byMode[log.mode] !== undefined) {
      byMode[log.mode] += 1;
    }
    if (Array.isArray(log.steps)) {
      for (const s of log.steps) {
        if (s.status === 'success' && byProvider[s.provider]) {
          byProvider[s.provider].requests += 1;
          byProvider[s.provider].tokens += (s.inputTokens || 0) + (s.outputTokens || 0);
          byProvider[s.provider].costUsd += s.costUsd || 0;
        }
      }
    }
  }

  return {
    totalRequests: logs.length,
    totalTokens,
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    byProvider,
    byMode,
    recentLogs: logs.slice(0, 30),
  };
}
