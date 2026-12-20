/**
 * Syncs shared frontend/engine ES modules from ~/projects/vat-ly-exam-hub/public
 * into ~/mini-apps/vat-ly-exam-hub so there is a single source of truth.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const MINIAPP_DIR = path.resolve(process.env.HOME || '/data/user/0/ai.antigem/files/home', 'mini-apps/vat-ly-exam-hub');

const FILES_TO_SYNC = [
  'index.html',
  'huong-dan.html',
  'huong-dan.js',
  'huong-dan-ket-noi.vtt',
  'huong-dan-poster.webp',
  'huong-dan-ket-noi.webm',
  'style.css',
  'app.js',
  'vux-auth.js',
  'vux-teacher.js',
  'vux-miniapp-local.js',
  'physics-engine.js',
  'exam-grader.js',
  'exam-session.js',
  'math-render.js',
  'online-fetcher.js',
  'text-parser.js',
  'ai-helper.js',
  'share-codec.js',
  'server-discovery.json',
  'exams-feed.json'
];

fs.mkdirSync(MINIAPP_DIR, { recursive: true });
for (const file of FILES_TO_SYNC) {
  const src = path.join(PUBLIC_DIR, file);
  const dst = path.join(MINIAPP_DIR, file);
  fs.copyFileSync(src, dst);
}
console.log(`Synced ${FILES_TO_SYNC.length} files to ${MINIAPP_DIR}`);
