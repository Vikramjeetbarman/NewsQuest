import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '..');

const envFile = path.join(SERVER_ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;
const num = (v, def, min, max) => {
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const bool = (v, def) => (v == null || v === '' ? def : /^(1|true|yes|on)$/i.test(v));

const isProd = env.NODE_ENV === 'production';

export const config = {
  port: num(env.PORT, 8787, 1, 65535),
  isProd,
  clientDist: path.resolve(SERVER_ROOT, '..', 'client', 'dist'),
  fetchIntervalMinutes: num(env.FETCH_INTERVAL_MINUTES, 15, 1, 1440),
  maxArticleAgeDays: num(env.MAX_ARTICLE_AGE_DAYS, 7, 1, 90),
  maxLiveArticles: num(env.MAX_LIVE_ARTICLES, 250, 30, 1000),
  timezone: env.APP_TIMEZONE || 'Asia/Kolkata',
  fullTextMode: ['off', 'ondemand', 'background'].includes(env.FULL_TEXT_MODE) ? env.FULL_TEXT_MODE : 'ondemand',
  corsOrigins: (env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  ai: {
    apiKey: env.OPENAI_API_KEY || '',
    geminiApiKey: env.GEMINI_API_KEY || '',
    groqApiKey: env.GROQ_API_KEY || '',
    openrouterApiKey: env.OPENROUTER_API_KEY || '',
    baseUrl: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: env.OPENAI_MODEL || 'gpt-4o-mini',
    geminiModel: env.GEMINI_MODEL || 'gemini-2.5-flash',
    autoEnhance: bool(env.AI_AUTO_ENHANCE, true),
  },
};
