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
import {
  encodeShareExamPackage,
  decodeShareExamPackage,
  encodeResultReceipt,
  extractAndDecodeResultReceipts
} from '../public/share-codec.js';
import { generateExam } from '../public/physics-engine.js';
import { handleMiniAppLocalRequest } from '../public/vux-miniapp-local.js';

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

test('Subpath-safe PWA manifest, Service Worker & upgraded UI DOM invariants', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');

  const swJs = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
  assert.match(swJs, /CACHE_NAME\s*=\s*'vux-v\d+'/);
  assert.match(swJs, /resolveScopeUrl/);
  assert.match(swJs, /url\.pathname\.includes\('\/api\/'\)/);
  assert.ok(swJs.includes('/share-codec.js'));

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
    'shortcutsModal',
    'authRoleSwitch',
    'btnGateStudent',
    'btnGateTeacher',
    'formQuickStudent',
    'btnSwitchRoleQuick',
    'shareExamModal',
    'importReceiptsModal'
  ]) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Expected upgraded UI element #${id} in public/index.html`);
  }
});

test('Quick Student Join, Shareable Exam Codec (#share=) & Score Receipt Import (server + local)', async () => {
  // 1. Server quick-student without prior teacher setup + session resumption + import-receipts RBAC
  const srv = await startCorsTestServer();
  try {
    const quickRes = await fetch(`${srv.baseUrl}/api/auth/quick-student`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Trần Minh Học Sinh',
        className: '12A2',
        studentCode: 'HS102',
        role: 'teacher'
      })
    });
    assert.equal(quickRes.status, 201);
    const quickData = await quickRes.json();
    assert.equal(quickData.user.role, 'student');
    assert.equal(quickData.user.fullName, 'Trần Minh Học Sinh');
    assert.ok(quickData.token);
    assert.ok(quickData.quickCredentials?.username && quickData.quickCredentials?.quickKey);

    // Resume same quick student account
    const resumeRes = await fetch(`${srv.baseUrl}/api/auth/quick-student`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Trần Minh Học Sinh',
        className: '12A2',
        studentCode: 'HS102',
        resumeUsername: quickData.quickCredentials.username,
        resumeQuickKey: quickData.quickCredentials.quickKey
      })
    });
    assert.equal(resumeRes.status, 200);
    const resumeData = await resumeRes.json();
    assert.equal(resumeData.user.id, quickData.user.id);

    // Student blocked (403) from /api/teacher/import-receipts
    const stuForbidden = await fetch(`${srv.baseUrl}/api/teacher/import-receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resumeData.token}` },
      body: JSON.stringify({ text: 'VUX-KQ1.invalid' })
    });
    assert.equal(stuForbidden.status, 403);

    // Setup teacher and import valid + tampered receipts
    const gvRes = await fetch(`${srv.baseUrl}/api/auth/setup-teacher`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'gv_share', fullName: 'Thầy Share', password: 'pass_share_123' })
    });
    const gvData = await gvRes.json();

    const receipt1 = await encodeResultReceipt({
      attempt: {
        id: 'att_rcp_1',
        examId: 'ex_shared_test',
        examTitle: 'Kiểm tra Nhiệt học',
        kind: 'test',
        score10: 9.25,
        earnedTotal: 9.25,
        maxTotal: 10,
        accuracy: 92,
        timeSpentSeconds: 320,
        submittedAt: '2026-12-17T10:00:00.000Z',
        responses: { q1: 0 },
        details: [{ questionId: 'q1', status: 'correct', earned: 1, max: 1 }]
      },
      user: quickData.user
    });
    const tamperedReceipt = `${receipt1.slice(0, -4)}AAAA`;

    const impRes = await fetch(`${srv.baseUrl}/api/teacher/import-receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gvData.token}` },
      body: JSON.stringify({ text: `Gửi thầy kết quả:\n${receipt1}\n${receipt1}\n${tamperedReceipt}` })
    });
    assert.equal(impRes.status, 200);
    const impJson = await impRes.json();
    assert.equal(impJson.importedCount, 1);
    assert.equal(impJson.skippedCount, 1);
    assert.equal(impJson.invalidCount, 1);

    const resultsRes = await fetch(`${srv.baseUrl}/api/teacher/results?examId=ex_shared_test`, {
      headers: { Authorization: `Bearer ${gvData.token}` }
    });
    const resultsData = await resultsRes.json();
    assert.equal(resultsData.results.length, 1);
    assert.equal(resultsData.results[0].studentName, 'Trần Minh Học Sinh');
    assert.equal(resultsData.results[0].score10, 9.25);
  } finally {
    await srv.close();
  }

  // 2. Round-trip 28-question THPT QG exam share codec + accessCodeHash + local import & submit
  const full28 = generateExam({ title: 'Đề chuẩn THPT 28 câu', level: 'cap3', format: 'thpt2025', count: 28 });
  const testExam28 = {
    ...full28,
    kind: 'test',
    status: 'open',
    testConfig: { maxAttempts: 1, accessCode: 'VUX99', showSolutionsAfterSubmit: true }
  };
  const token = await encodeShareExamPackage(testExam28);
  assert.ok(token.startsWith('v1.'));
  assert.ok(!token.includes('VUX99'));

  const decoded = await decodeShareExamPackage(`https://donutneverdie5-a11y.github.io/vux/#share=${token}`);
  assert.equal(decoded.exam.questions.length, 28);
  assert.equal(decoded.exam.testConfig.hasAccessCode, true);
  assert.equal(decoded.exam.testConfig.accessCode, '');
  assert.ok(decoded.exam.testConfig.accessCodeHash);

  await withMockBrowserEnv({ protocol: 'https:', hostname: 'donutneverdie5-a11y.github.io' }, async () => {
    const stu = await handleMiniAppLocalRequest('POST', '/api/auth/quick-student', {
      fullName: 'Nguyễn Lê Thảo',
      className: '12A5',
      studentCode: 'HS555'
    });
    assert.equal(stu.user.role, 'student');

    const imported = await handleMiniAppLocalRequest(
      'POST',
      '/api/exams/import-shared',
      { shareToken: token },
      stu.token
    );
    assert.equal(imported.exam.questions.length, 28);
    assert.equal(imported.exam.testConfig.hasAccessCode, true);
    assert.equal(imported.exam.testConfig.accessCodeHash, undefined);
    assert.equal('answerIndex' in imported.exam.questions[0], false);

    // Wrong access code -> 403
    await assert.rejects(
      () =>
        handleMiniAppLocalRequest(
          'POST',
          '/api/attempts',
          { examId: imported.exam.id, accessCode: 'WRONG', responses: {} },
          stu.token
        ),
      (err) => err.status === 403
    );

    // Correct access code -> 201 + receipt verification
    const submitOk = await handleMiniAppLocalRequest(
      'POST',
      '/api/attempts',
      { examId: imported.exam.id, accessCode: 'VUX99', timeSpentSeconds: 90, responses: {} },
      stu.token
    );
    assert.ok(submitOk.attempt.id);

    const rcp = await encodeResultReceipt({ attempt: submitOk.attempt, user: stu.user, exam: imported.exam });
    const parsedRcp = await extractAndDecodeResultReceipts(rcp);
    assert.equal(parsedRcp.receipts.length, 1);
    assert.equal(parsedRcp.receipts[0].studentName, 'Nguyễn Lê Thảo');
  });
});
