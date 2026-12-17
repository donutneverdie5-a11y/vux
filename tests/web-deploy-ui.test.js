import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../server.js';
import {
  isStaticWebHost,
  getMiniAppRuntimeMode,
  setRuntimeMode,
  getRuntimeServerUrl,
  setRuntimeServerUrl
} from '../public/vux-auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function startCorsTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-cors-'));
  const storePath = path.join(tmpDir, 'store.json');
  const { server } = createAppServer({ storePath, enableScheduler: false });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((r) => {
            server.close(() => {
              fs.rmSync(tmpDir, { recursive: true, force: true });
              r();
            });
          })
      });
    });
  });
}

function withMockBrowserEnv(locationObj, fn) {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storeMap = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
      setItem: (k, v) => storeMap.set(k, String(v)),
      removeItem: (k) => storeMap.delete(k),
      clear: () => storeMap.clear()
    }
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: locationObj }
  });
  return Promise.resolve()
    .then(() => fn(storeMap))
    .finally(() => {
      if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
      else delete globalThis.window;
      if (prevStorage) Object.defineProperty(globalThis, 'localStorage', prevStorage);
      else delete globalThis.localStorage;
    });
}

test('Server CORS headers on API JSON responses and OPTIONS preflight', async () => {
  const srv = await startCorsTestServer();
  try {
    const getRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get('access-control-allow-origin'), '*');
    assert.match(getRes.headers.get('access-control-allow-methods') || '', /GET/);
    assert.match(getRes.headers.get('access-control-allow-headers') || '', /Authorization/);

    const optRes = await fetch(`${srv.baseUrl}/api/auth/status`, { method: 'OPTIONS' });
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), '*');
    assert.match(optRes.headers.get('access-control-allow-methods') || '', /POST/);
    assert.match(optRes.headers.get('access-control-allow-headers') || '', /Content-Type/);
  } finally {
    await srv.close();
  }
});

test('Web & MiniApp dual runtime detection and explicit server/offline overrides', async () => {
  assert.equal(isStaticWebHost({ protocol: 'https:', hostname: 'donutneverdie5-a11y.github.io' }), true);
  assert.equal(isStaticWebHost({ protocol: 'https:', hostname: 'vux.pages.dev' }), true);
  assert.equal(isStaticWebHost({ protocol: 'http:', hostname: 'localhost' }), false);
  assert.equal(isStaticWebHost({ protocol: 'file:', hostname: '' }), true);

  // GitHub Pages defaults to standalone offline mode unless user picks server
  await withMockBrowserEnv({ protocol: 'https:', hostname: 'donutneverdie5-a11y.github.io' }, async () => {
    assert.equal(getMiniAppRuntimeMode(false), 'offline');
    setRuntimeMode(false, 'server');
    assert.equal(getMiniAppRuntimeMode(false), 'server');
    setRuntimeServerUrl(false, 'http://localhost:3456/');
    assert.equal(getRuntimeServerUrl(false), 'http://localhost:3456');
  });

  // Localhost Web defaults to server mode, can switch to offline
  await withMockBrowserEnv({ protocol: 'http:', hostname: 'localhost' }, async () => {
    assert.equal(getMiniAppRuntimeMode(false), 'server');
    setRuntimeMode(false, 'offline');
    assert.equal(getMiniAppRuntimeMode(false), 'offline');
    // MiniApp keeps independent storage key & defaults to offline
    assert.equal(getMiniAppRuntimeMode(true), 'offline');
  });
});

test('Subpath-safe PWA manifest, Service Worker v3 & upgraded UI DOM invariants', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');

  const swJs = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
  assert.match(swJs, /CACHE_NAME\s*=\s*'vux-v3'/);
  assert.match(swJs, /resolveScopeUrl/);
  assert.match(swJs, /url\.pathname\.includes\('\/api\/'\)/);

  const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  assert.doesNotMatch(indexHtml, /navigator\.serviceWorker\.register\(['"]\/sw\.js['"]\)/);
  for (const id of [
    'activeDraftBanner',
    'btnResumeActiveDraft',
    'heroStatExams',
    'heroStatTests',
    'heroStatAvg',
    'filterSort',
    'btnClearSearch',
    'btnResetFilters',
    'importDropZone',
    'teacherResultsDist',
    'recentScoreSparkBars',
    'examTopProgressBar',
    'examTopProgressFill',
    'btnExamFocusMode',
    'btnOpenShortcutsModal',
    'shortcutsModal'
  ]) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Expected upgraded UI element #${id} in public/index.html`);
  }
});
