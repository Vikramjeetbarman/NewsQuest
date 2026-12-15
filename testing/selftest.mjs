// Quick selftest script
import { pool, closeDb } from '../server/src/db.js';

console.log('[selftest] Checking database connection...');
const res = await pool.query('SELECT 1 AS ok, current_database() AS db');
if (res.rows[0]?.ok !== 1) throw new Error('Database ping failed');
console.log(`[selftest] Database connected: ${res.rows[0].db}`);

console.log('[selftest] Checking articles table count...');
const artRes = await pool.query('SELECT count(*) AS total FROM articles');
console.log(`[selftest] Articles in DB: ${artRes.rows[0].total}`);

console.log('[selftest] Checking questions table count...');
const qRes = await pool.query('SELECT count(*) AS total FROM questions');
console.log(`[selftest] Questions in DB: ${qRes.rows[0].total}`);

await closeDb();
console.log('[selftest] All checks passed cleanly.');

