/**
 * Exports strictly public practice exams (kind='practice', status='published')
 * from data/store.json into public/exams-feed.json for static web real-time sync.
 *
 * Flags:
 *   --sync-miniapp   Sync public/ assets (including exams-feed.json) to ~/mini-apps/vat-ly-exam-hub
 *   --publish        Deploy public/ to gh-pages when the feed changed
 *   --force-publish  Deploy public/ to gh-pages even when the feed rev is unchanged
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Store, exportPublicExamsFeed } from '../lib/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_STORE_PATH = path.join(ROOT_DIR, 'data', 'store.json');
const DEFAULT_FEED_PATH = path.join(ROOT_DIR, 'public', 'exams-feed.json');

export function writePublicExamsFeedFile({
  storePath = DEFAULT_STORE_PATH,
  outPath = DEFAULT_FEED_PATH,
  exams = null
} = {}) {
  const sourceExams = Array.isArray(exams) ? exams : new Store(storePath).data.exams;
  const feed = exportPublicExamsFeed(sourceExams);

  let prevRev = '';
  if (fs.existsSync(outPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      prevRev = String(prev?.rev || '');
    } catch {
      prevRev = '';
    }
  }

  if (prevRev && prevRev === feed.rev) {
    return { changed: false, rev: feed.rev, examCount: feed.examCount, outPath };
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const tmpPath = `${outPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(feed), 'utf8');
  fs.renameSync(tmpPath, outPath);

  return { changed: true, rev: feed.rev, examCount: feed.examCount, outPath };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const shouldSyncMiniApp = process.argv.includes('--sync-miniapp');
  const shouldPublish = process.argv.includes('--publish');
  const forcePublish = process.argv.includes('--force-publish');

  const result = writePublicExamsFeedFile();
  let syncedMiniApp = false;
  let published = false;

  if (shouldSyncMiniApp) {
    execFileSync(process.execPath, [path.join(__dirname, 'sync-miniapp.mjs')], {
      cwd: ROOT_DIR,
      stdio: 'inherit'
    });
    syncedMiniApp = true;
  }

  if (shouldPublish && (result.changed || forcePublish)) {
    execFileSync(process.execPath, [path.join(__dirname, 'deploy-gh-pages.mjs')], {
      cwd: ROOT_DIR,
      stdio: 'inherit'
    });
    published = true;
  }

  console.log(JSON.stringify({ ok: true, ...result, syncedMiniApp, published }));
}
