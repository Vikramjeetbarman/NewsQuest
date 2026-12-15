// Automated API verification for stateless NewsQuest Render server
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..', '..', 'server');

console.log('[test] Starting NewsQuest stateless API test server...');
const proc = spawn('node', ['src/index.js'], {
  cwd: serverRoot,
  env: { ...process.env, PORT: '8789', DEMO_FALLBACK: 'true', FETCH_INTERVAL_MINUTES: '60' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverOutput = '';
proc.stdout.on('data', (d) => (serverOutput += d.toString()));
proc.stderr.on('data', (d) => (serverOutput += d.toString()));

async function waitReady(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch('http://localhost:8789/api/meta');
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not become ready within ${timeoutMs}ms:\n${serverOutput}`);
}

async function runTests() {
  try {
    await waitReady();
    console.log('[test] Server is ready on http://localhost:8789');

    // 1. Meta check (and cache check)
    const t0 = Date.now();
    const metaRes1 = await fetch('http://localhost:8789/api/meta');
    const d0 = Date.now() - t0;
    const meta1 = await metaRes1.json();
    if (!meta1.sections || !meta1.status) throw new Error('Invalid /api/meta response');
    console.log(`[PASS] GET /api/meta responded in ${d0}ms (${meta1.sections.length} sections)`);

    // 2. Mobile Sync Bundle check
    const bundleRes = await fetch('http://localhost:8789/api/bundle');
    const bundle = await bundleRes.json();
    if (typeof bundle.demo !== 'boolean' || !Array.isArray(bundle.articles) || !Array.isArray(bundle.questions)) {
      throw new Error('Invalid /api/bundle response');
    }
    console.log(`[PASS] GET /api/bundle returned demo=${bundle.demo}, ${bundle.articles.length} live articles`);

    // 3. Capacitor CORS preflight check
    const corsRes = await fetch('http://localhost:8789/api/bundle', {
      method: 'OPTIONS',
      headers: { Origin: 'https://localhost' },
    });
    if (corsRes.status !== 204 || corsRes.headers.get('access-control-allow-origin') !== 'https://localhost') {
      throw new Error(`Unexpected Capacitor CORS response: ${corsRes.status} / ${corsRes.headers.get('access-control-allow-origin')}`);
    }
    console.log('[PASS] Capacitor CORS headers verified for https://localhost');

    // 4. News pagination check
    const newsRes = await fetch('http://localhost:8789/api/news?limit=10&offset=0');
    const newsData = await newsRes.json();
    if (!Array.isArray(newsData.items) || typeof newsData.total !== 'number' || newsData.items.length === 0) {
      throw new Error('Invalid /api/news response');
    }
    console.log(`[PASS] GET /api/news returned ${newsData.items.length} items (total: ${newsData.total})`);

    // 5. Ticker, Trending, Digest
    const tickerData = await (await fetch('http://localhost:8789/api/news/ticker')).json();
    if (!Array.isArray(tickerData.items)) throw new Error('Invalid /api/news/ticker response');
    const trendData = await (await fetch('http://localhost:8789/api/news/trending')).json();
    if (!Array.isArray(trendData.topics)) throw new Error('Invalid /api/news/trending response');
    const digestData = await (await fetch('http://localhost:8789/api/sections/all/digest')).json();
    if (!digestData.section || !digestData.brief) throw new Error('Invalid digest response');
    console.log('[PASS] Ticker, Trending, and Digest endpoints verified');

    // 6. Article Detail check
    const artId = newsData.items[0].id;
    const artData = await (await fetch(`http://localhost:8789/api/articles/${artId}`)).json();
    if (!artData.article || artData.article.id !== artId) throw new Error('Invalid article detail response');
    console.log(`[PASS] GET /api/articles/${artId} verified (canDeepRead=${artData.canDeepRead})`);

    // 7. Quiz Catalog check
    const catData = await (await fetch('http://localhost:8789/api/quiz/catalog')).json();
    if (!catData.types || typeof catData.total !== 'number' || catData.total === 0) throw new Error('Invalid quiz catalog response');
    console.log(`[PASS] GET /api/quiz/catalog returned ${catData.total} total questions`);

    // 8. Privacy Policy HTML check
    const privRes = await fetch('http://localhost:8789/privacy');
    const privHtml = await privRes.text();
    if (!privRes.ok || !privHtml.includes('NewsQuest Privacy Policy')) throw new Error('Invalid /privacy page');
    console.log('[PASS] GET /privacy returned standalone Play Store Privacy Policy HTML');

    console.log('\n[SUCCESS] All stateless API verification checks passed!');
  } finally {
    proc.kill('SIGTERM');
  }
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  proc.kill('SIGKILL');
  process.exit(1);
});
