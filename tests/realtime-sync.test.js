import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.js';
import { Store, exportPublicExamsFeed } from '../lib/store.js';

function createTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vux-realtime-test-'));
}

async function startTempServer() {
  const tmpDir = createTempDir();
  const storePath = path.join(tmpDir, 'store.json');
  const { server, store } = createAppServer({ storePath, enableScheduler: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    store,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

function makeSampleExam(overrides = {}) {
  return {
    id: `exam_rt_${Math.random().toString(36).slice(2, 8)}`,
    title: 'Đề luyện tập realtime',
    level: 'cap3',
    topicId: 'dao-dong',
    format: 'mcq',
    durationMinutes: 15,
    kind: 'practice',
    status: 'published',
    createdAt: '2026-12-20T10:00:00.000Z',
    questions: [
      {
        id: 'q1',
        format: 'mcq',
        prompt: 'Chu kỳ dao động con lắc lò xo là gì?',
        choices: ['T = 2π√(m/k)', 'T = 2π√(k/m)', 'T = √(m/k)', 'T = 1/(2π)√(m/k)'],
        answerIndex: 0,
        solution: 'Công thức chuẩn.'
      }
    ],
    ...overrides
  };
}

test('store.getStateRev changes when editing a non-first exam', () => {
  const tmpDir = createTempDir();
  try {
    const store = new Store(path.join(tmpDir, 'store.json'));
    const revBefore = store.getStateRev();
    const lastExam = store.data.exams[store.data.exams.length - 1];
    assert.ok(lastExam && lastExam.id !== store.data.exams[0].id);

    store.updateExam(lastExam.id, {
      title: `${lastExam.title} (đã sửa)`,
      updatedAt: '2026-12-20T16:00:00.000Z'
    });
    const revAfter = store.getStateRev();
    assert.notEqual(revAfter, revBefore, 'stateRev must change even when editing non-first exam');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('exportPublicExamsFeed exports only published practice exams without PII or secrets', () => {
  const practice = makeSampleExam({
    id: 'pub_1',
    createdBy: { id: 'u1', username: 'gv1', fullName: 'Thầy A' },
    createdByRole: 'teacher'
  });
  const secretTest = makeSampleExam({
    id: 'test_1',
    kind: 'test',
    status: 'open',
    testConfig: { accessCode: 'SECRET123', allowedClasses: ['12A1'], maxAttempts: 1 }
  });
  const draftPractice = makeSampleExam({ id: 'draft_1', kind: 'practice', status: 'draft' });

  const feed1 = exportPublicExamsFeed([practice, secretTest, draftPractice]);
  const feed2 = exportPublicExamsFeed([practice, secretTest, draftPractice]);

  assert.equal(feed1.rev, feed2.rev, 'rev must be deterministic');
  assert.equal(feed1.examCount, 1);
  assert.equal(feed1.exams[0].id, 'pub_1');
  assert.equal(feed1.exams[0].createdBy, null);
  assert.equal(feed1.exams[0].createdByRole, 'system');
  assert.equal(feed1.exams[0].testConfig.accessCode, '');
  assert.doesNotMatch(JSON.stringify(feed1), /SECRET123|gv1|Thầy A|test_1|draft_1/);
});

test('GET /api/events streams SSE state updates immediately when exams change', async () => {
  const srv = await startTempServer();
  const abort = new AbortController();
  try {
    const res = await fetch(`${srv.baseUrl}/api/events`, { signal: abort.signal });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.match(res.headers.get('content-type') || '', /^text\/event-stream/i);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const readNextEvent = async () => {
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline) {
        const idx = buffer.indexOf('\n\n');
        if (idx >= 0) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
          if (dataLine) return JSON.parse(dataLine.slice(6));
        }
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
      }
      throw new Error('Timed out waiting for SSE event');
    };

    const initial = await readNextEvent();
    assert.equal(initial.type, 'state');
    assert.equal(initial.examCount, srv.store.data.exams.length);
    assert.equal('questions' in initial, false);
    assert.equal('users' in initial, false);

    // Mutate store -> expect SSE push right away
    srv.store.addExam(makeSampleExam({ id: 'exam_sse_live' }));
    const updated = await readNextEvent();
    assert.equal(updated.type, 'state');
    assert.notEqual(updated.stateRev, initial.stateRev);
    assert.equal(updated.examCount, initial.examCount + 1);
  } finally {
    abort.abort();
    await srv.close();
  }
});

test('mergePublicExamsFeed merges only newer public practice exams and keeps local teacher/test exams', async () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };

  const { loadMiniAppStore, saveMiniAppStore, mergePublicExamsFeed } = await import(
    '../public/vux-miniapp-local.js'
  );
  const store = loadMiniAppStore();
  const localTeacherTest = makeSampleExam({
    id: 'local_teacher_test',
    kind: 'test',
    status: 'open',
    createdByRole: 'teacher',
    title: 'Bài kiểm tra cục bộ của GV'
  });
  store.exams.unshift(localTeacherTest);
  saveMiniAppStore(store);
  const initialCount = loadMiniAppStore().exams.length;

  const firstMerge = mergePublicExamsFeed({
    rev: 'rev_a',
    exams: [
      makeSampleExam({ id: 'feed_1', title: 'Đề Feed v1', createdAt: '2026-12-20T12:00:00.000Z' }),
      makeSampleExam({ id: 'feed_test_ignored', kind: 'test', status: 'open' }),
      makeSampleExam({ id: 'feed_draft_ignored', kind: 'practice', status: 'draft' })
    ]
  });
  assert.equal(firstMerge.addedCount, 1);
  assert.equal(firstMerge.updatedCount, 0);
  assert.equal(loadMiniAppStore().exams.length, initialCount + 1);

  // Older/same version should be skipped; newer version updates in place
  const dupMerge = mergePublicExamsFeed({
    rev: 'rev_a',
    exams: [makeSampleExam({ id: 'feed_1', title: 'Đề Feed v1', createdAt: '2026-12-20T12:00:00.000Z' })]
  });
  assert.equal(dupMerge.addedCount, 0);
  assert.equal(dupMerge.updatedCount, 0);

  const updMerge = mergePublicExamsFeed({
    rev: 'rev_b',
    exams: [
      makeSampleExam({
        id: 'feed_1',
        title: 'Đề Feed v2',
        createdAt: '2026-12-20T12:00:00.000Z',
        updatedAt: '2026-12-20T15:00:00.000Z'
      })
    ]
  });
  assert.equal(updMerge.addedCount, 0);
  assert.equal(updMerge.updatedCount, 1);

  const after = loadMiniAppStore().exams;
  assert.equal(after.find((e) => e.id === 'feed_1')?.title, 'Đề Feed v2');
  assert.ok(after.some((e) => e.id === 'local_teacher_test'), 'local teacher test must stay intact');
  assert.ok(!after.some((e) => e.id === 'feed_test_ignored' || e.id === 'feed_draft_ignored'));
});
