import type { NextApiRequest, NextApiResponse } from 'next';
import { GoogleGenAI } from '@google/genai';
import { checkRateLimit, getClientIp } from '../../lib/rateLimit';
import {
  applyApiSecurityHeaders,
  authenticateApiRequest,
  verifySameOrigin,
} from '../../lib/serverAuth';

interface ChatResponseData {
  text?: string;
  error?: string;
}

const MAX_MESSAGE_LENGTH = 4000;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ChatResponseData>
) {
  applyApiSecurityHeaders(res);

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!verifySameOrigin(req)) {
    return res.status(403).json({ error: 'Forbidden origin.' });
  }

  const user = await authenticateApiRequest(req);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit(`chat:${user.uid}:${ip}`, 20, 60_000);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSeconds));
    return res
      .status(429)
      .json({ error: 'Too many requests. Please wait a moment.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'AI service is not configured on the server.',
    });
  }

  const { message } = req.body ?? {};
  if (typeof message !== 'string') {
    return res.status(400).json({ error: 'Message must be a text string.' });
  }

  const trimmedMessage = message.trim();
  if (!trimmedMessage) {
    return res.status(400).json({ error: 'Message is required.' });
  }

  if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: trimmedMessage,
      store: false,
    });

    const text = interaction.output_text ?? '';
    return res.status(200).json({ text });
  } catch (error) {
    console.error('Gemini API error:', error);
    return res
      .status(502)
      .json({ error: 'Failed to generate response. Please try again.' });
  }
}
