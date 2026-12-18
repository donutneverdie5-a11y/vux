/**
 * Upserts curated open Teacher Tests & Practice Exams into data/store.json
 * without overwriting existing users, sessions, attempts, settings, or API keys.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, normalizeExamMetadata } from '../lib/store.js';
import { upsertCuratedWebExams } from '../public/physics-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORE_PATH = path.resolve(__dirname, '../data/store.json');

const store = new Store(STORE_PATH);
const { exams, addedCount } = upsertCuratedWebExams(store.data.exams, normalizeExamMetadata);
store.data.exams = exams;
store.save();

const testCount = store.data.exams.filter((e) => e.kind === 'test' && e.status === 'open').length;
const practiceCount = store.data.exams.filter((e) => e.kind !== 'test').length;

console.log(
  JSON.stringify({
    ok: true,
    addedCount,
    openTestsCount: testCount,
    practiceCount,
    totalExams: store.data.exams.length
  })
);
