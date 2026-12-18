import type { NextApiRequest, NextApiResponse } from 'next';
import { checkRateLimit, getClientIp } from '../../../lib/rateLimit';
import {
  applyApiSecurityHeaders,
  claimLocalPasscode,
  issueLocalBearerToken,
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
  const rate = checkRateLimit(`auth-setup:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    return res.status(429).json({ error: 'Too many requests. Try again later.' });
  }

  const { passcode } = req.body ?? {};
  if (typeof passcode !== 'string') {
    return res.status(400).json({ error: 'Passcode is required.' });
  }

  const result = claimLocalPasscode(passcode);
  if (!result.ok) {
    return res.status(400).json({ error: result.error || 'Setup failed.' });
  }

  const token = issueLocalBearerToken();
  return res.status(200).json({ token });
}
