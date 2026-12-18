import type { NextApiRequest, NextApiResponse } from 'next';
import { applyApiSecurityHeaders, getAuthStatusInfo } from '../../../lib/serverAuth';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  applyApiSecurityHeaders(res);

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  return res.status(200).json(getAuthStatusInfo());
}
