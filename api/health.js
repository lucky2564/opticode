import { loadConfig } from '../server/store.js';
import { SUPPORTED_LANGUAGES } from '../server/systemPrompt.js';

export default function handler(req, res) {
  const cfg = loadConfig();
  const activeProviders = Object.values(cfg.providers)
    .filter((p) => p.enabled && Boolean(p.apiKey))
    .map((p) => p.id);

  res.status(200).json({
    status: 'ok',
    demoMode: activeProviders.length === 0,
    activeProviders,
    supportedLanguages: SUPPORTED_LANGUAGES,
  });
}
