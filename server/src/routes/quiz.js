import { Router } from 'express';
import { DIFFICULTIES, QUESTION_TYPES } from '../quiz/engine.js';
import { getQuestionsForScope, getStoreVersion } from '../services/newsStore.js';
import { demoScope } from '../services/pipeline.js';
import { dayKey } from '../util.js';

export const quizRouter = Router();

let catalogCache = null;

function buildCatalog() {
  const scope = demoScope();
  const version = getStoreVersion();
  const now = Date.now();
  if (catalogCache && catalogCache.scope === scope && catalogCache.version === version && now - catalogCache.at < 60_000) {
    return catalogCache.data;
  }
  const questions = getQuestionsForScope(scope === 1);
  const matrixMap = new Map();
  const bySection = {};
  const byType = {};
  const byDifficulty = {};
  for (const q of questions) {
    bySection[q.section] = (bySection[q.section] || 0) + 1;
    byType[q.type] = (byType[q.type] || 0) + 1;
    byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] || 0) + 1;
    const mk = `${q.section}:${q.type}:${q.difficulty}`;
    const m = matrixMap.get(mk) || { section: q.section, type: q.type, difficulty: q.difficulty, count: 0 };
    m.count++;
    matrixMap.set(mk, m);
  }
  const data = {
    total: questions.length,
    bySection,
    byType,
    byDifficulty,
    matrix: [...matrixMap.values()],
    types: QUESTION_TYPES,
    difficulties: DIFFICULTIES,
  };
  catalogCache = { scope, version, at: now, data };
  return data;
}

quizRouter.get('/quiz/catalog', (_req, res) => {
  res.json({
    ...buildCatalog(),
    daily: { day: dayKey(), done: false, inProgress: false, result: null, sessionId: null },
  });
});
