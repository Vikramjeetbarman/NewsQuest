// Selftest script for stateless NewsQuest engine & Zero-Key Free AI
import { ingest } from '../server/src/services/pipeline.js';
import { getArticles, getQuestionsForScope } from '../server/src/services/newsStore.js';
import { buildDigest } from '../server/src/nlp/analyze.js';
import { aiEnabled, aiEnhance } from '../server/src/services/ai.js';
import { hash } from '../server/src/util.js';
import { normKey } from '../server/src/nlp/text.js';

const now = Date.now();
const samples = [
  {
    source: 'pib',
    section: 'business',
    title: 'Reserve Bank of India keeps repo rate unchanged at 6.5 percent to keep inflation anchored',
    link: 'https://pib.gov.in/sample-1',
    description:
      'The Monetary Policy Committee of the Reserve Bank of India voted by a majority to hold the benchmark repo rate at 6.5 percent while retaining the GDP growth projection at 7.2 percent for the current financial year.',
    content: '',
  },
  {
    source: 'hindu',
    section: 'national',
    title: 'Sixteenth Finance Commission begins consultations with states on horizontal tax devolution',
    link: 'https://www.thehindu.com/sample-2',
    description:
      'Headed by Arvind Panagariya, the Sixteenth Finance Commission held wide-ranging discussions on Article 280 fiscal transfers, urban local body grants, and disaster response funds.',
    content: '',
  },
  {
    source: 'toi',
    section: 'scitech',
    title: 'ISRO completes hot test of cryogenic engine for Gaganyaan human spaceflight mission',
    link: 'https://timesofindia.indiatimes.com/sample-3',
    description:
      'Scientists at the ISRO Propulsion Complex in Mahendragiri conducted a 720-second endurance hot test of the human-rated CE20 cryogenic engine for the upcoming Gaganyaan orbital mission.',
    content: '',
  },
  {
    source: 'hindu',
    section: 'world',
    title: 'India and ASEAN review trade agreement at annual economic summit',
    link: 'https://www.thehindu.com/sample-4',
    description:
      'Delegates from India and the ten-member ASEAN bloc met to modernize tariff schedules, digital customs clearance, and supply chain resilience.',
    content: '',
  },
].map((s, i) => ({
  ...s,
  id: hash(`selftest:${s.link}`),
  feedId: 'selftest',
  titleKey: normKey(s.title).slice(0, 120),
  image: null,
  author: null,
  publishedAt: now - i * 3_600_000,
}));

const added = ingest(samples);
const articles = getArticles({ isDemo: false });
const questions = getQuestionsForScope(false);
console.log(`[selftest] Live pipeline ingested ${articles.length} articles (added: ${added.length}), ${questions.length} MCQs`);
if (articles.length < 4 || questions.length < 10) {
  throw new Error('Live ingestion or MCQ generation failed');
}

const digest = buildDigest(articles);
if (!digest.brief.length || !digest.storylines.length) {
  throw new Error('Digest generation failed');
}
console.log(`[selftest] Generated digest: ${digest.brief.length} brief items, ${digest.storylines.length} storylines`);

if (!aiEnabled()) throw new Error('Free AI should always be enabled');
const aiOut = await aiEnhance(articles[0], articles);
if (!aiOut.tldr || !aiOut.points.length || !aiOut.questions.length) {
  throw new Error('Free AI synthesis failed to enhance article');
}
console.log(`[selftest] Free AI engine generated ${aiOut.points.length} insights & ${aiOut.questions.length} AI MCQs`);
console.log('[selftest] All checks passed cleanly.');
