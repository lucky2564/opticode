import { loadConfig } from '../server/store.js';
import { runOrchestration } from '../server/orchestrator.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const {
      mode = 'generate',
      prompt = '',
      errorMessage = '',
      language = 'Auto',
      responseLanguage = 'Auto',
      forceFullPipeline = false,
    } = body;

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

    return res.status(200).json(output);
  } catch (err) {
    console.error('[Vercel /api/code] Error:', err.message);
    return res.status(502).json({
      error: err.message || 'Failed to process request across configured LLM providers.',
    });
  }
}
