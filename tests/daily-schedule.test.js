import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  MIN_DAILY_EXAMS,
  clampDailyScheduleConfig,
  countDailyGeneratedExams,
  generateDailyExamBatch,
  getVietnamDateKey
} from '../public/physics-engine.js';
import { Store } from '../lib/store.js';
import { PeriodicScheduler, runScheduledCycle } from '../lib/scheduler.js';
import { createAppServer } from '../server.js';
import { handleMiniAppLocalRequest, MINIAPP_STORAGE_KEY } from '../public/vux-miniapp-local.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const MINIAPP_DIR = path.resolve(ROOT_DIR, '../../mini-apps/vat-ly-exam-hub');

function withMockLocalStorage(fn) {
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      clear: () => map.clear()
    }
  });
  return Promise.resolve()
    .then(() => fn(map))
    .finally(() => {
      if (prevStorage) Object.defineProperty(globalThis, 'localStorage', prevStorage);
      else delete globalThis.localStorage;
    });
}

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-daily-srv-'));
  const storePath = path.join(tmpDir, 'store.json');
  const { server, store } = createAppServer({ storePath, enableScheduler: false });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        store,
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

test('getVietnamDateKey handles UTC+7 boundary and generateDailyExamBatch produces >= 5 diverse exams', () => {
  assert.equal(getVietnamDateKey('2026-12-18T16:59:59.000Z'), '2026-12-18');
  assert.equal(getVietnamDateKey('2026-12-18T17:05:00.000Z'), '2026-12-19');

  const batch = generateDailyExamBatch({
    count: MIN_DAILY_EXAMS,
    schedule: { levelMode: 'rotate', format: 'mixed', questionCount: 8, rotateIndex: 0 },
    now: new Date('2026-12-18T02:00:00.000Z')
  });

  assert.equal(batch.dateKey, '2026-12-18');
  assert.equal(batch.exams.length, 5);
  assert.equal(batch.nextRotateIndex, 5);

  const titles = new Set(batch.exams.map((e) => e.title));
  const levels = new Set(batch.exams.map((e) => e.level));
  const topicIds = new Set(batch.exams.map((e) => e.topicId));

  assert.equal(titles.size, 5);
  assert.ok(levels.has('cap2') && levels.has('cap3') && levels.has('daihoc'));
  assert.ok(topicIds.size >= 4);

  for (const exam of batch.exams) {
    assert.equal(exam.dailyDateKey, '2026-12-18');
    assert.equal(exam.questions.length, 8);
    assert.ok(exam.scheduleTag.startsWith('daily_2026-12-18_'));
  }

  assert.equal(countDailyGeneratedExams(batch.exams, '2026-12-18'), 5);
  assert.equal(countDailyGeneratedExams(batch.exams, '2026-12-19'), 0);
});

test('clampDailyScheduleConfig and POST /api/schedule enforce >= 5 daily exams even on lower payloads', async () => {
  const clampedDaily = clampDailyScheduleConfig({ preset: 'daily', intervalMinutes: 1440, examsPerRun: 1, minDailyExams: 2 });
  assert.equal(clampedDaily.minDailyExams, 5);
  assert.equal(clampedDaily.examsPerRun, 5);

  const clampedHourly = clampDailyScheduleConfig({ preset: 'hourly', intervalMinutes: 60, examsPerRun: 2, minDailyExams: 3 });
  assert.equal(clampedHourly.minDailyExams, 5);
  assert.equal(clampedHourly.examsPerRun, 2);

  const srv = await startTestServer();
  try {
    const setupRes = await fetch(`${srv.baseUrl}/api/auth/setup-teacher`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'gv_sched', fullName: 'GV Schedule', password: 'pass_sched_123' })
    });
    const { token } = await setupRes.json();

    const saveRes = await fetch(`${srv.baseUrl}/api/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        enabled: true,
        preset: 'daily',
        intervalMinutes: 1440,
        examsPerRun: 1,
        minDailyExams: 1
      })
    });
    assert.equal(saveRes.status, 200);
    const saved = await saveRes.json();
    assert.equal(saved.schedule.minDailyExams, 5);
    assert.equal(saved.schedule.examsPerRun, 5);
  } finally {
    await srv.close();
  }
});

test('PeriodicScheduler.checkAndRun creates 5/day, avoids same-day duplicates, tops up partial counts, rolls to next day, and respects disabled flag', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-sched-loop-'));
  try {
    const storePath = path.join(tmpDir, 'store.json');
    const store = new Store(storePath);
    const scheduler = new PeriodicScheduler(store, 60_000);
    const todayKey = getVietnamDateKey(new Date());

    // 1. Fresh day with 0 daily exams -> creates 5 exams
    await scheduler.checkAndRun();
    assert.equal(countDailyGeneratedExams(store.data.exams, todayKey), 5);

    // 2. Second check same day -> does NOT duplicate
    const beforeCount = store.data.exams.length;
    await scheduler.checkAndRun();
    assert.equal(store.data.exams.length, beforeCount);
    assert.equal(countDailyGeneratedExams(store.data.exams, todayKey), 5);

    // 3. Partial day (only 2 daily exams remain) -> tops up exactly 3 to reach 5
    let removed = 0;
    store.data.exams = store.data.exams.filter((e) => {
      if (e.dailyDateKey === todayKey && removed < 3) {
        removed += 1;
        return false;
      }
      return true;
    });
    store.save();
    assert.equal(countDailyGeneratedExams(store.data.exams, todayKey), 2);
    await scheduler.checkAndRun();
    assert.equal(countDailyGeneratedExams(store.data.exams, todayKey), 5);

    // 4. Next day (+24h) -> creates 5 new exams for the next day
    const tomorrow = new Date(Date.now() + 24 * 3600_000);
    const tomorrowKey = getVietnamDateKey(tomorrow);
    const resNext = await runScheduledCycle(store, { manual: false, quotaOnly: true, now: tomorrow });
    assert.equal(resNext.created.length, 5);
    assert.equal(countDailyGeneratedExams(store.data.exams, tomorrowKey), 5);
    assert.equal(countDailyGeneratedExams(store.data.exams, todayKey), 5);

    // 5. Disabled schedule -> checkAndRun does not auto-generate
    store.data.schedule.enabled = false;
    store.data.exams = store.data.exams.filter((e) => e.dailyDateKey !== todayKey);
    store.save();
    assert.equal(countDailyGeneratedExams(store.data.exams, todayKey), 0);
    await scheduler.checkAndRun();
    assert.equal(countDailyGeneratedExams(store.data.exams, todayKey), 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MiniApp local API and background.js enforce >= 5 daily exams with full parity', async () => {
  await withMockLocalStorage(async () => {
    const teacher = await handleMiniAppLocalRequest('POST', '/api/auth/setup-teacher', {
      username: 'gv_daily_mini',
      fullName: 'GV Daily Mini',
      password: 'mini_daily_pass_123'
    });
    const tToken = teacher.token;

    // 1. GET /api/state auto-tops-up today's daily exams to >= 5 when enabled
    const st = await handleMiniAppLocalRequest('GET', '/api/state', null, tToken);
    const todayKey = getVietnamDateKey(new Date());
    assert.ok(countDailyGeneratedExams(st.exams, todayKey) >= 5);

    // 2. POST /api/schedule clamps daily examsPerRun and minDailyExams to >= 5
    const upd = await handleMiniAppLocalRequest(
      'POST',
      '/api/schedule',
      { enabled: true, preset: 'daily', intervalMinutes: 1440, examsPerRun: 2, minDailyExams: 1 },
      tToken
    );
    assert.equal(upd.schedule.minDailyExams, 5);
    assert.equal(upd.schedule.examsPerRun, 5);

    // 3. POST /api/schedule/run-now creates >= 5 exams
    const runNow = await handleMiniAppLocalRequest('POST', '/api/schedule/run-now', {}, tToken);
    assert.equal(runNow.created.length, 5);
    assert.ok(runNow.todayCount >= 5);

    // 4. background.js generates >= 5 exams when today has 0 daily exams and retains teacher/test exams
    const rawStore = JSON.parse(globalThis.localStorage.getItem(MINIAPP_STORAGE_KEY));
    rawStore.schedule.enabled = true;
    rawStore.schedule.nextRunAt = new Date(Date.now() - 60_000).toISOString();
    rawStore.exams = [
      {
        id: 'teacher_keep_daily',
        title: 'Đề GV bảo vệ',
        kind: 'practice',
        status: 'published',
        createdByRole: 'teacher',
        questions: []
      },
      {
        id: 'test_keep_daily',
        title: 'Bài KT bảo vệ',
        kind: 'test',
        status: 'open',
        createdByRole: 'teacher',
        questions: []
      }
    ];
    globalThis.localStorage.setItem(MINIAPP_STORAGE_KEY, JSON.stringify(rawStore));

    let bgHandler = null;
    const prevAntigem = globalThis.AntiGem;
    globalThis.AntiGem = {
      background: { on: (_name, fn) => { bgHandler = fn; } },
      notify: { show: async () => {} }
    };
    try {
      await import(`${pathToFileURL(path.join(MINIAPP_DIR, 'background.js')).href}?daily=${Date.now()}`);
      assert.equal(typeof bgHandler, 'function');
      await bgHandler();
      const after = JSON.parse(globalThis.localStorage.getItem(MINIAPP_STORAGE_KEY));
      assert.equal(countDailyGeneratedExams(after.exams, todayKey), 5);
      assert.ok(after.exams.some((e) => e.id === 'teacher_keep_daily'));
      assert.ok(after.exams.some((e) => e.id === 'test_keep_daily'));
    } finally {
      if (prevAntigem === undefined) delete globalThis.AntiGem;
      else globalThis.AntiGem = prevAntigem;
    }
  });
});
