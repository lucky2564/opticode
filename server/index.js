import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getPublicConfig,
  loadConfig,
  loadUsage,
  resetUsage,
  saveConfig,
  summarizeUsage,
} from './store.js';
import { runOrchestration } from './orchestrator.js';
import { SUPPORTED_LANGUAGES } from './systemPrompt.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Simple in-memory sliding window rate limiter
const rateBuckets = new Map();
function rateLimiter(req, res, next) {
  const cfg = loadConfig();
  const limit = cfg.rateLimitPerMinute || 30;
  const now = Date.now();
  const key = req.ip || 'local';
  const windowMs = 60_000;
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= limit) {
    return res.status(429).json({
      error: `Rate limit exceeded (${limit} requests/minute). Please wait a moment and try again.`,
    });
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  next();
}

app.get('/api/health', (_req, res) => {
  const cfg = loadConfig();
  const configuredProviders = Object.values(cfg.providers)
    .filter((p) => p.enabled && Boolean(p.apiKey))
    .map((p) => p.id);

  res.json({
    status: 'ok',
    demoMode: configuredProviders.length === 0,
    activeProviders: configuredProviders,
    supportedLanguages: SUPPORTED_LANGUAGES,
  });
});

app.post('/api/code', rateLimiter, async (req, res) => {
  try {
    const {
      mode = 'generate',
      prompt = '',
      errorMessage = '',
      language = 'Auto',
      responseLanguage = 'Auto',
      forceFullPipeline = false,
    } = req.body || {};

    if (!['generate', 'fix', 'explain'].includes(mode)) {
      return res.status(400).json({ error: 'Invalid mode. Use generate, fix, or explain.' });
    }
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Please enter a prompt or paste code first.' });
    }

    const config = loadConfig();
    const output = await runOrchestration({
      config,
      mode,
      userPrompt: prompt.trim(),
      errorMessage: typeof errorMessage === 'string' ? errorMessage.trim() : '',
      language,
      responseLanguage,
      forceFullPipeline: Boolean(forceFullPipeline),
    });

    res.json(output);
  } catch (err) {
    console.error('[POST /api/code] Error:', err.message);
    res.status(502).json({
      error: err.message || 'Failed to process request across configured LLM providers.',
    });
  }
});

app.get('/api/admin/config', (_req, res) => {
  res.json(getPublicConfig(loadConfig()));
});

app.put('/api/admin/config', (req, res) => {
  try {
    const updated = saveConfig(req.body || {});
    res.json({
      message: 'Admin configuration saved securely on backend.',
      config: getPublicConfig(updated),
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update configuration.' });
  }
});

app.get('/api/admin/usage', (_req, res) => {
  res.json(summarizeUsage(loadUsage()));
});

app.post('/api/admin/usage/reset', (_req, res) => {
  resetUsage();
  res.json({ message: 'Usage logs cleared.', summary: summarizeUsage(loadUsage()) });
});

// Serve built frontend in production
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  const cfg = loadConfig();
  const activeCount = Object.values(cfg.providers).filter((p) => p.enabled && p.apiKey).length;
  console.log(`\n🚀 AI Code Writer backend running at http://localhost:${PORT}`);
  console.log(
    activeCount > 0
      ? `✅ Live LLM providers configured: ${activeCount}`
      : 'ℹ️  No API keys configured yet — running in Demo Mode until keys are added in Admin Panel or .env.'
  );
});
