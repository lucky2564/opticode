import { loadUsage, summarizeUsage } from '../../server/store.js';

export default function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json(summarizeUsage(loadUsage()));
  }
  return res.status(405).json({ error: 'Method not allowed.' });
}
