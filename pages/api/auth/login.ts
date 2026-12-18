import type { NextApiRequest, NextApiResponse } from 'next';
import { checkRateLimit, getClientIp } from '../../../lib/rateLimit';
import {
  applyApiSecurityHeaders,
  issueLocalBearerToken,
  verifyLocalPasscode,
  verifySameOrigin,
} from '../../../lib/serverAuth';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  applyApiSecurityHeaders(res);

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!verifySameOrigin(req)) {
    return res.status(403).json({ error: 'Forbidden origin.' });
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit(`auth-login:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    return res.status(429).json({ error: 'Too many login attempts. Try again later.' });
  }

  const { passcode } = req.body ?? {};
  if (typeof passcode !== 'string' || !passcode) {
    return res.status(400).json({ error: 'Passcode is required.' });
  }

  if (!verifyLocalPasscode(passcode)) {
    return res.status(401).json({ error: 'Invalid passcode.' });
  }

  const token = issueLocalBearerToken();
  return res.status(200).json({ token });
}
