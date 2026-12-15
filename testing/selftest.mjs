// Quick selftest script for stateless NewsQuest engine
import { seedDemo } from '../server/src/services/pipeline.js';
import { getArticles, getQuestionsForScope } from '../server/src/services/newsStore.js';
import { buildDigest } from '../server/src/nlp/analyze.js';

const seeded = seedDemo();
const demoArticles = getArticles({ isDemo: true });
const demoQuestions = getQuestionsForScope(true);
console.log(`[selftest] In-memory demo archive: ${demoArticles.length} articles (newly seeded: ${seeded}), ${demoQuestions.length} questions`);
if (demoArticles.length === 0 || demoQuestions.length < 100) {
  throw new Error('Demo archive failed to populate in memory');
}

const digest = buildDigest(demoArticles);
if (!digest.brief.length || !digest.storylines.length) {
  throw new Error('Digest generation failed');
}
console.log(`[selftest] Generated digest: ${digest.brief.length} brief items, ${digest.storylines.length} storylines`);
console.log('[selftest] All checks passed cleanly.');
