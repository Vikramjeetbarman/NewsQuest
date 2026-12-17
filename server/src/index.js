import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { newsRouter } from './routes/news.js';
import { quizRouter } from './routes/quiz.js';
import { startScheduler } from './services/pipeline.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'https:', 'http://localhost:*'],
        scriptSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
  }),
);

const DEFAULT_CORS = new Set([
  'https://localhost',
  'http://localhost',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'capacitor://localhost',
]);

app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  if (origin && (DEFAULT_CORS.has(origin) || config.corsOrigins.includes(origin) || config.corsOrigins.includes('*'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  } else if (!origin || config.corsOrigins.includes('*')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

app.use(express.json({ limit: '100kb' }));

app.use((req, res, next) => {
  const start = performance.now();
  let bytes = 0;
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    try {
      bytes = Buffer.byteLength(JSON.stringify(body), 'utf8');
    } catch {}
    return originalJson(body);
  };
  res.on('finish', () => {
    if (req.path.startsWith('/api') && req.path !== '/api/stream') {
      const duration = Math.round(performance.now() - start);
      const sizeStr = bytes > 1024 ? `${(bytes / 1024).toFixed(1)}KB` : `${bytes}B`;
      if (duration > 150 || !config.isProd) {
        console.log(`[api] ${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms - ${sizeStr}`);
      }
    }
  });
  next();
});

app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding']);
    if (hasBody && !req.is('application/json')) return res.status(415).json({ error: 'Send JSON' });
  }
  next();
});

app.use('/api', newsRouter);
app.use('/api', quizRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

const PRIVACY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>NewsQuest Privacy Policy</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;max-width:740px;margin:40px auto;padding:0 20px;line-height:1.6;color:#111;background:#ECE8DE}
    h1,h2{margin-top:1.5em}
    .box{background:#fff;border:2px solid #111;padding:24px;border-radius:12px}
  </style>
</head>
<body>
  <div class="box">
    <h1>NewsQuest Privacy Policy</h1>
    <p><strong>Effective Date:</strong> December 17, 2026</p>
    <p><strong>Disclaimer:</strong> NewsQuest is an independent educational current-affairs and quiz application and <strong>does not represent a government entity</strong>. NewsQuest is not affiliated with, endorsed by, or authorized by the Government of India, Press Information Bureau (PIB), UPSC, SSC, The Times of India, or The Hindu.</p>
    <p><strong>Official Sources Referenced:</strong> Public government press releases are sourced from the Press Information Bureau (<a href="https://pib.gov.in" target="_blank" rel="noopener noreferrer">https://pib.gov.in</a>). Public news headlines are sourced from The Hindu (<a href="https://www.thehindu.com" target="_blank" rel="noopener noreferrer">https://www.thehindu.com</a>) and The Times of India (<a href="https://timesofindia.indiatimes.com" target="_blank" rel="noopener noreferrer">https://timesofindia.indiatimes.com</a>).</p>
    <h2>1. Data Stored on Your Device</h2>
    <p>Your local user profiles, solved question history, Vault saved questions, notes, study reminder settings, XP, streaks, coins, and achievements are stored strictly on your own device in local app storage (SQLite / IndexedDB). Exporting PDFs or backup files happens locally on your device only when initiated by you.</p>
    <h2>2. News &amp; Question Sync</h2>
    <p>When online, the app connects to the NewsQuest API server to fetch public news summaries and generated practice questions. No personal account credentials, Vault notes, or quiz answers are uploaded to the server.</p>
    <h2>3. External Links</h2>
    <p>Original news links open in your device's default web browser and are governed by the respective publisher's privacy policy.</p>
    <h2>4. Screen Protection &amp; Third-Party Sharing</h2>
    <p>The NewsQuest Android app restricts screenshots, screen recording, and screen sharing to protect practice content and study privacy. NewsQuest does not sell personal data or include third-party advertising trackers.</p>
    <h2>5. Contact</h2>
    <p>For support or privacy inquiries, contact: <a href="mailto:zeonvikram@gmail.com">zeonvikram@gmail.com</a></p>
  </div>
</body>
</html>`;

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

app.get('/privacy', (_req, res) => {
  res.type('html').send(PRIVACY_HTML);
});

if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
  app.use(express.static(config.clientDist, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
} else {
  app.get('/', (_req, res) =>
    res.type('text').send('NewsQuest API is running (stateless news & quiz bundle service). Privacy policy: /privacy'),
  );
}

app.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500 && !err.expose) console.error('[error]', err);
  const message = err.expose || status < 500 ? err.message : 'Something went wrong on our side';
  res.status(status).json({ error: message });
});

app.listen(config.port, () => {
  console.log(`NewsQuest API listening on http://localhost:${config.port}`);
  startScheduler();
});
