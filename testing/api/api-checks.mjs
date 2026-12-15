// Automated API verification for stateless NewsQuest Render server (demo-free + Free AI)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..', '..', 'server');

console.log('[test] Starting NewsQuest stateless API test server...');
const proc = spawn('node', ['src/index.js'], {
  cwd: serverRoot,
  env: { ...process.env, PORT: '8789', FETCH_INTERVAL_MINUTES: '60', AI_AUTO_ENHANCE: 'false' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverOutput = '';
proc.stdout.on('data', (d) => (serverOutput += d.toString()));
proc.stderr.on('data', (d) => (serverOutput += d.toString()));

async function waitReady(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch('http://localhost:8789/api/meta');
      if (res.ok) {
        const meta = await res.json();
        if (meta?.status?.liveCount > 0 || Date.now() - start > 10000) return;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server did not become ready within ${timeoutMs}ms:\n${serverOutput}`);
}

async function runTests() {
  try {
    await waitReady();
    console.log('[test] Server is ready on http://localhost:8789');

    // 0. Healthcheck check
    const healthRes = await fetch('http://localhost:8789/healthz');
    const healthData = await healthRes.json();
    if (!healthRes.ok || healthData.ok !== true || typeof healthData.uptime !== 'number') {
      throw new Error(`Invalid /healthz response: ${healthRes.status} ${JSON.stringify(healthData)}`);
    }
    console.log(`[PASS] GET /healthz returned ok=true (uptime=${healthData.uptime})`);

    // 1. Meta check (must have demo=false and aiEnabled=true)
    const t0 = Date.now();
    const meta1 = await (await fetch('http://localhost:8789/api/meta')).json();
    const d0 = Date.now() - t0;
    if (!meta1.sections || !meta1.status || meta1.demo !== false || meta1.aiEnabled !== true) {
      throw new Error(`Invalid /api/meta response: demo=${meta1.demo}, aiEnabled=${meta1.aiEnabled}`);
    }
    console.log(`[PASS] GET /api/meta responded in ${d0}ms (demo=${meta1.demo}, aiEnabled=${meta1.aiEnabled}, mode=${meta1.status.mode})`);

    // 2. Mobile Sync Bundle check
    const bundle = await (await fetch('http://localhost:8789/api/bundle')).json();
    if (bundle.demo !== false || !Array.isArray(bundle.articles) || !Array.isArray(bundle.questions)) {
      throw new Error('Invalid /api/bundle response');
    }
    console.log(`[PASS] GET /api/bundle returned demo=${bundle.demo}, ${bundle.articles.length} live articles, ${bundle.questions.length} MCQs`);

    // 3. Capacitor CORS preflight check
    const corsRes = await fetch('http://localhost:8789/api/bundle', {
      method: 'OPTIONS',
      headers: { Origin: 'https://localhost' },
    });
    if (corsRes.status !== 204 || corsRes.headers.get('access-control-allow-origin') !== 'https://localhost') {
      throw new Error(`Unexpected Capacitor CORS response: ${corsRes.status}`);
    }
    console.log('[PASS] Capacitor CORS headers verified for https://localhost');

    // 4. News, Ticker, Trending, Digest
    const newsData = await (await fetch('http://localhost:8789/api/news?limit=10&offset=0')).json();
    if (!Array.isArray(newsData.items) || typeof newsData.total !== 'number') {
      throw new Error('Invalid /api/news response');
    }
    const tickerData = await (await fetch('http://localhost:8789/api/news/ticker')).json();
    if (!Array.isArray(tickerData.items)) throw new Error('Invalid /api/news/ticker response');
    const trendData = await (await fetch('http://localhost:8789/api/news/trending')).json();
    if (!Array.isArray(trendData.topics)) throw new Error('Invalid /api/news/trending response');
    const digestData = await (await fetch('http://localhost:8789/api/sections/all/digest')).json();
    if (!digestData.section || !Array.isArray(digestData.brief)) throw new Error('Invalid digest response');
    console.log(`[PASS] News (${newsData.total}), Ticker, Trending, and Digest endpoints verified`);

    // 5. Article Detail & Zero-Key Free AI Enhancement
    if (newsData.items.length > 0) {
      const artId = newsData.items[0].id;
      const artData = await (await fetch(`http://localhost:8789/api/articles/${artId}`)).json();
      if (!artData.article || artData.article.id !== artId || artData.canAi !== true) {
        throw new Error('Invalid article detail or canAi response');
      }
      const aiRes = await fetch(`http://localhost:8789/api/articles/${artId}/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const aiData = await aiRes.json();
      if (!aiRes.ok || !aiData.ok || !aiData.article?.ai) {
        throw new Error(`Free AI enhance failed: ${aiRes.status} ${JSON.stringify(aiData)}`);
      }
      console.log(`[PASS] GET /api/articles/${artId} & Free AI POST /ai verified (added=${aiData.added})`);
    }

    // 6. Quiz Catalog & Privacy checks
    const catData = await (await fetch('http://localhost:8789/api/quiz/catalog')).json();
    if (!catData.types || typeof catData.total !== 'number') throw new Error('Invalid quiz catalog response');
    const privRes = await fetch('http://localhost:8789/privacy');
    const privHtml = await privRes.text();
    if (!privRes.ok || !privHtml.includes('NewsQuest Privacy Policy')) throw new Error('Invalid /privacy page');
    console.log(`[PASS] Quiz Catalog (${catData.total} questions) & /privacy HTML verified`);

    // 7. Historical calendar date fetch, AI enhancement on historical article, & validation
    const badDateRes = await fetch('http://localhost:8789/api/news/by-date?day=not-a-date');
    if (badDateRes.status !== 400) throw new Error(`Expected 400 for invalid date, got ${badDateRes.status}`);
    const oldDay = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
    const oldDateRes = await fetch(`http://localhost:8789/api/news/by-date?day=${oldDay}`);
    const oldDateJson = await oldDateRes.json();
    if (oldDateRes.status !== 400 || !/coming soon/i.test(String(oldDateJson?.error || ''))) {
      throw new Error(`Expected 400 Coming soon for >1yr date, got ${oldDateRes.status} ${JSON.stringify(oldDateJson)}`);
    }
    console.log(`[PASS] >1 year archive date (${oldDay}) cleanly returns Coming soon message`);
    const pastDay = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
    const byDateRes = await fetch(`http://localhost:8789/api/news/by-date?day=${pastDay}`);
    const byDate = await byDateRes.json();
    if (!byDateRes.ok || byDate.day !== pastDay || !Array.isArray(byDate.articles) || !Array.isArray(byDate.questions)) {
      throw new Error(`Invalid /api/news/by-date response: ${byDateRes.status}`);
    }
    if (byDate.articles.length > 0) {
      const histId = byDate.articles[0].id;
      const histArtRes = await fetch(`http://localhost:8789/api/articles/${histId}`);
      const histArt = await histArtRes.json();
      if (!histArtRes.ok || histArt.article?.id !== histId || histArt.canAi !== true) {
        throw new Error(`Failed loading historical article ${histId}: ${histArtRes.status}`);
      }
      const histAiRes = await fetch(`http://localhost:8789/api/articles/${histId}/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const histAi = await histAiRes.json();
      if (!histAiRes.ok || !histAi.ok) throw new Error(`Historical AI enhance failed: ${histAiRes.status}`);
      console.log(
        `[PASS] GET /api/news/by-date?day=${pastDay} (${byDate.articles.length} stories, ${byDate.questions.length} MCQs) + Free AI on historical story (added=${histAi.added})`,
      );
    }

    console.log('\n[SUCCESS] All demo-free + Free AI API checks passed!');
  } finally {
    proc.kill('SIGTERM');
  }
}

runTests().catch((err) => {
  console.error('[FAIL]', err);
  proc.kill('SIGKILL');
  process.exit(1);
});
