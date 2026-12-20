/**
 * Ensures at least MIN_DAILY_EXAMS (5) new Vux physics exams exist for today (UTC+7)
 * in data/store.json. Idempotent unless --force is passed.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../lib/store.js';
import { runScheduledCycle } from '../lib/scheduler.js';
import { MIN_DAILY_EXAMS } from '../public/physics-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = path.resolve(__dirname, '../data/store.json');

const force = process.argv.includes('--force');
const store = new Store(STORE_PATH);
const result = await runScheduledCycle(store, {
  manual: false,
  quotaOnly: !force
});

console.log(
  JSON.stringify({
    ok: true,
    dateKey: result.dateKey,
    createdCount: result.created.length,
    todayCount: result.todayCount,
    minDailyExams: result.schedule?.minDailyExams || MIN_DAILY_EXAMS,
    totalExams: store.data.exams.length
  })
);
