/**
 * Publishes public/ (plus .nojekyll and 404.html) to the gh-pages branch
 * using an isolated temporary directory so the working tree stays untouched.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function runGit(args, cwd) {
  return execFileSync('git', args, { cwd, stdio: 'pipe', encoding: 'utf8' }).trim();
}

const remoteUrl = process.env.VUX_PAGES_REMOTE || runGit(['remote', 'get-url', 'origin'], ROOT_DIR);
if (!remoteUrl) {
  throw new Error('Không tìm thấy git remote "origin".');
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-gh-pages-'));
try {
  fs.cpSync(PUBLIC_DIR, tmpDir, { recursive: true });
  fs.copyFileSync(path.join(PUBLIC_DIR, 'index.html'), path.join(tmpDir, '404.html'));
  fs.writeFileSync(path.join(tmpDir, '.nojekyll'), '', 'utf8');

  runGit(['init', '-b', 'gh-pages'], tmpDir);
  const userName = runGit(['config', 'user.name'], ROOT_DIR) || 'Vux Deploy';
  const userEmail = runGit(['config', 'user.email'], ROOT_DIR) || 'vux@users.noreply.github.com';
  runGit(['config', 'user.name', userName], tmpDir);
  runGit(['config', 'user.email', userEmail], tmpDir);

  runGit(['add', '-A'], tmpDir);
  runGit(['commit', '-m', `Deploy Vux static web (${new Date().toISOString()})`], tmpDir);
  runGit(['remote', 'add', 'origin', remoteUrl], tmpDir);
  runGit(['push', '-f', 'origin', 'gh-pages'], tmpDir);

  console.log(`Published public/ to gh-pages on ${remoteUrl}`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
