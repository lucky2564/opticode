import { getPublicConfig, loadConfig } from '../../server/store.js';

export default function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json(getPublicConfig(loadConfig()));
  }
  return res.status(400).json({
    error: 'On Vercel, update API keys and model IDs in Project Settings → Environment Variables and redeploy.',
  });
}
