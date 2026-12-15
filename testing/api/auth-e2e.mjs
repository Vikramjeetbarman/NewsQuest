// Automated Auth & Quiz E2E verification
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..', '..', 'server');

console.log('[test] Starting NewsQuest auth E2E test server...');
const proc = spawn('node', ['src/index.js'], {
  cwd: serverRoot,
  env: { ...process.env, PORT: '8790', DEMO_FALLBACK: 'true' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverOutput = '';
proc.stdout.on('data', (d) => (serverOutput += d.toString()));
proc.stderr.on('data', (d) => (serverOutput += d.toString()));

async function waitReady(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch('http://localhost:8790/api/meta');
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not become ready within ${timeoutMs}ms:\n${serverOutput}`);
}

async function runE2E() {
  try {
    await waitReady();

    // 1. Create Guest User
    const guestRes = await fetch('http://localhost:8790/api/auth/guest', { method: 'POST' });
    if (!guestRes.ok) throw new Error(`Guest auth failed with status ${guestRes.status}`);
    const cookieHeader = guestRes.headers.get('set-cookie');
    const cookie = cookieHeader ? cookieHeader.split(';')[0] : '';
    const guestData = await guestRes.json();
    if (!guestData.user || !guestData.user.isGuest) throw new Error('Invalid guest user response');
    console.log(`[PASS] POST /api/auth/guest created user "${guestData.user.displayName}" (id: ${guestData.user.id})`);

    const authHeaders = { Cookie: cookie, 'Content-Type': 'application/json' };

    // 2. Auth /me check (and cache test)
    const meRes = await fetch('http://localhost:8790/api/auth/me', { headers: authHeaders });
    const meData = await meRes.json();
    if (!meData.user || meData.user.id !== guestData.user.id) throw new Error('Invalid /api/auth/me response');
    console.log(`[PASS] GET /api/auth/me verified session for user ${meData.user.id}`);

    // 3. Admin Security Check: Guest user MUST be rejected from /api/admin/refresh
    const adminRes = await fetch('http://localhost:8790/api/admin/refresh', {
      method: 'POST',
      headers: authHeaders,
    });
    if (adminRes.status === 403) {
      console.log('[PASS] POST /api/admin/refresh correctly returned 403 Forbidden for guest user');
    } else {
      throw new Error(`Expected 403 Forbidden for guest on /admin/refresh, got ${adminRes.status}`);
    }

    // 4. Start Quiz
    const quizStartRes = await fetch('http://localhost:8790/api/quiz/start', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'classic', count: 5 }),
    });
    const quizView = await quizStartRes.json();
    if (!quizView.sessionId || !quizView.question) throw new Error('Failed to start quiz');
    console.log(`[PASS] POST /api/quiz/start initialized session ${quizView.sessionId} with question: "${quizView.question.prompt.slice(0, 40)}..."`);

    // 5. Answer Question
    const ansRes = await fetch(`http://localhost:8790/api/quiz/${quizView.sessionId}/answer`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ questionId: quizView.question.id, choice: 0 }),
    });
    const ansData = await ansRes.json();
    if (ansData.correct === undefined || typeof ansData.xpGained !== 'number') throw new Error('Invalid answer response');
    console.log(`[PASS] POST /api/quiz/:sid/answer processed (correct: ${ansData.correct}, xpGained: ${ansData.xpGained})`);

    // 6. Next Question
    const nextRes = await fetch(`http://localhost:8790/api/quiz/${quizView.sessionId}/next`, {
      method: 'POST',
      headers: authHeaders,
    });
    const nextView = await nextRes.json();
    if (nextView.index !== 1) throw new Error('Next question did not advance index');
    console.log(`[PASS] POST /api/quiz/:sid/next advanced to question index ${nextView.index}`);

    // 7. Finish Quiz
    const finishRes = await fetch(`http://localhost:8790/api/quiz/${quizView.sessionId}/finish`, {
      method: 'POST',
      headers: authHeaders,
    });
    const summary = await finishRes.json();
    if (summary.mode !== 'classic' || typeof summary.xp !== 'number') throw new Error('Invalid finish summary');
    console.log(`[PASS] POST /api/quiz/:sid/finish completed quiz with ${summary.xp} XP total`);

    // 8. Vault Save
    const saveRes = await fetch('http://localhost:8790/api/vault', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ questionId: quizView.question.id, note: 'Practice later' }),
    });
    const saveData = await saveRes.json();
    if (!saveData.ok) throw new Error('Failed to save question to vault');
    console.log('[PASS] POST /api/vault saved question successfully');

    // 9. Vault List
    const vaultRes = await fetch('http://localhost:8790/api/vault', { headers: authHeaders });
    const vaultData = await vaultRes.json();
    if (!Array.isArray(vaultData.items) || vaultData.total < 1) throw new Error('Vault list invalid');
    console.log(`[PASS] GET /api/vault returned ${vaultData.items.length} items (total: ${vaultData.total})`);

    // 10. Logout
    const logoutRes = await fetch('http://localhost:8790/api/auth/logout', { method: 'POST', headers: authHeaders });
    if (!logoutRes.ok) throw new Error('Logout failed');
    console.log('[PASS] POST /api/auth/logout succeeded');

    console.log('\n[SUCCESS] All Auth & Quiz E2E verification checks passed!');
  } finally {
    proc.kill('SIGTERM');
  }
}

runE2E().catch((err) => {
  console.error('[FAIL]', err);
  proc.kill('SIGKILL');
  process.exit(1);
});
