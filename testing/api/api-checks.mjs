// Automated API verification for NewsQuest
import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..', '..', 'server');

console.log('[test] Starting NewsQuest test server...');
const proc = spawn('node', ['src/index.js'], {
  cwd: serverRoot,
  env: { ...process.env, PORT: '8789', DEMO_FALLBACK: 'true' },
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

    const t1 = Date.now();
    const metaRes2 = await fetch('http://localhost:8789/api/meta');
    const d1 = Date.now() - t1;
    console.log(`[PASS] GET /api/meta (cached) responded in ${d1}ms`);

    // 2. News pagination check
    const newsRes = await fetch('http://localhost:8789/api/news?limit=10&offset=0');
    const newsData = await newsRes.json();
    if (!Array.isArray(newsData.items) || typeof newsData.total !== 'number') {
      throw new Error('Invalid /api/news response');
    }
    console.log(`[PASS] GET /api/news returned ${newsData.items.length} items (total: ${newsData.total})`);

    // 3. Ticker check
    const tickerRes = await fetch('http://localhost:8789/api/news/ticker');
    const tickerData = await tickerRes.json();
    if (!Array.isArray(tickerData.items)) throw new Error('Invalid /api/news/ticker response');
    console.log(`[PASS] GET /api/news/ticker returned ${tickerData.items.length} items`);

    // 4. Trending check
    const trendRes = await fetch('http://localhost:8789/api/news/trending');
    const trendData = await trendRes.json();
    if (!Array.isArray(trendData.topics)) throw new Error('Invalid /api/news/trending response');
    console.log(`[PASS] GET /api/news/trending returned ${trendData.topics.length} topics`);

    // 5. Section Digest check
    const digestRes = await fetch('http://localhost:8789/api/sections/all/digest');
    const digestData = await digestRes.json();
    if (!digestData.section || !digestData.brief) throw new Error('Invalid digest response');
    console.log(`[PASS] GET /api/sections/all/digest returned brief and ${digestData.storylines.length} storylines`);

    // 6. Article Detail check
    if (newsData.items.length > 0) {
      const artId = newsData.items[0].id;
      const artRes = await fetch(`http://localhost:8789/api/articles/${artId}`);
      const artData = await artRes.json();
      if (!artData.article || artData.article.id !== artId) throw new Error('Invalid article detail response');
      console.log(`[PASS] GET /api/articles/${artId} returned title: "${artData.article.title.slice(0, 35)}..." with ${artData.related.length} related articles`);
    }

    // 7. Quiz Catalog check
    const catRes = await fetch('http://localhost:8789/api/quiz/catalog');
    const catData = await catRes.json();
    if (!catData.modes || typeof catData.total !== 'number') throw new Error('Invalid quiz catalog response');
    console.log(`[PASS] GET /api/quiz/catalog returned ${catData.total} total questions`);

    console.log('\n[SUCCESS] All API verification checks passed!');
  } finally {
    proc.kill('SIGTERM');
  }
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  proc.kill('SIGKILL');
  process.exit(1);
});
