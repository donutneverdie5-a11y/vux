import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createAppServer } from '../server.js';
import { parseExamText } from '../public/text-parser.js';
import { renderPhysicsText, escapeHtml } from '../public/math-render.js';
import { handleMiniAppLocalRequest, MINIAPP_STORAGE_KEY } from '../public/vux-miniapp-local.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const MINIAPP_DIR = path.resolve(ROOT_DIR, '../../mini-apps/vat-ly-exam-hub');

const SYNCED_FILES = [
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
  'server-discovery.json'
];

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-qa-'));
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

async function apiJson(baseUrl, urlPath, { method = 'GET', token = null, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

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

test('QA Branding & Mini-App parity: Vux rename across HTML, manifests, sw.js, and synced files', () => {
  const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  assert.match(indexHtml, /<title>Vux\b/);
  assert.match(indexHtml, /class="brand-title">Vux<\/h1>/);
  assert.doesNotMatch(indexHtml, /VatLyExamHub|Vật Lý Exam Hub/i);

  const webManifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), 'utf8'));
  assert.equal(webManifest.name, 'Vux');
  assert.equal(webManifest.short_name, 'Vux');
  assert.ok(String(webManifest.description || '').startsWith('Vux'));

  const miniManifest = JSON.parse(fs.readFileSync(path.join(MINIAPP_DIR, 'manifest.json'), 'utf8'));
  assert.equal(miniManifest.name, 'Vux');
  assert.ok(String(miniManifest.description || '').startsWith('Vux'));

  const swJs = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
  assert.match(swJs, /CACHE_NAME\s*=\s*['"]vux-v\d+['"]/);
  for (const requiredAsset of ['/vux-auth.js', '/vux-teacher.js', '/vux-miniapp-local.js', '/app.js', '/index.html']) {
    assert.ok(swJs.includes(requiredAsset), `sw.js should precache ${requiredAsset}`);
  }
  const arrayMatch = swJs.match(/APP_SHELL_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(arrayMatch, 'APP_SHELL_ASSETS array found in sw.js');
  for (const m of arrayMatch[1].matchAll(/['"]\/([^'"]+)['"]/g)) {
    assert.ok(fs.existsSync(path.join(PUBLIC_DIR, m[1])), `sw.js asset public/${m[1]} exists`);
  }

  for (const file of [...SYNCED_FILES, 'icon.png']) {
    const pubBytes = fs.readFileSync(path.join(PUBLIC_DIR, file));
    const miniBytes = fs.readFileSync(path.join(MINIAPP_DIR, file));
    assert.ok(pubBytes.equals(miniBytes), `Synced parity mismatch for ${file}`);
  }
});

test('QA Static Security & Syntax: no hardcoded passwords/teacher codes and clean JS syntax in public/*', () => {
  const jsFiles = fs.readdirSync(PUBLIC_DIR).filter((f) => f.endsWith('.js'));
  for (const file of jsFiles) {
    const fullPath = path.join(PUBLIC_DIR, file);
    execFileSync(process.execPath, ['--check', fullPath], { stdio: 'pipe' });

    const src = fs.readFileSync(fullPath, 'utf8');
    // Check no hardcoded literal credentials, teacher codes, or PINs
    assert.doesNotMatch(
      src,
      /\b(?:teacherCode|teacherPin|adminPassword|defaultPassword|masterPassword|passcode)\s*[:=]\s*['"][^'"]{2,}['"]/i,
      `Hardcoded credential/code detected in public/${file}`
    );
    assert.doesNotMatch(
      src,
      /\bpassword\s*===\s*['"][^'"]+['"]/i,
      `Hardcoded password comparison detected in public/${file}`
    );
  }
});

test('QA Server E2E Edge Cases: auth, RBAC, anti-leak, manual test lifecycle, locking, expiry & retention', async () => {
  const srv = await startTestServer();
  try {
    // 1. Setup teacher once; 2nd setup returns 403
    const setup1 = await apiJson(srv.baseUrl, '/api/auth/setup-teacher', {
      method: 'POST',
      body: { username: 'gv_qa', fullName: 'Thầy QA', password: 'qa_teacher_pass' }
    });
    assert.equal(setup1.status, 201);
    const gvToken = setup1.data.token;

    const setup2 = await apiJson(srv.baseUrl, '/api/auth/setup-teacher', {
      method: 'POST',
      body: { username: 'gv_qa_2', fullName: 'Hack', password: 'hack' }
    });
    assert.equal(setup2.status, 403);

    // 2. Register student attempting privilege escalation -> forced student, unlocked
    const stuReg = await apiJson(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        username: 'hs_qa_1',
        password: 'qa_student_pass',
        fullName: 'Nguyễn Minh QA',
        className: '12A1',
        studentCode: 'QA001',
        role: 'teacher',
        locked: true
      }
    });
    assert.equal(stuReg.status, 201);
    assert.equal(stuReg.data.user.role, 'student');
    assert.equal(stuReg.data.user.locked, false);
    const stuId = stuReg.data.user.id;
    let stuToken = stuReg.data.token;

    // 3. Every teacher API returns 403 for student
    const existingExamId = srv.store.data.exams[0].id;
    for (const [method, endpoint, body] of [
      ['POST', '/api/exams/generate', { level: 'cap3' }],
      ['POST', '/api/exams/fetch-online', { sourceId: 'vmlu-vi' }],
      ['GET', '/api/exams/sources-catalog', undefined],
      ['POST', '/api/exams/search-sources', { query: 'vật lý 12' }],
      ['POST', '/api/exams/import-url', { url: 'https://example.com' }],
      ['POST', '/api/exams/parse-file', { fileName: 'a.txt', dataBase64: 'YQ==' }],
      ['POST', '/api/exams/import-text', { text: 'Câu 1: Test?\nA. 1\nB. 2\nC. 3\nD. 4' }],
      ['POST', '/api/exams/ai-generate', { topicDesc: 'Nhiệt' }],
      ['POST', '/api/exams/manual', { title: 'Blocked', questions: [] }],
      ['PATCH', `/api/exams/${existingExamId}`, { title: 'Blocked' }],
      ['DELETE', `/api/exams/${existingExamId}`, undefined],
      ['POST', '/api/schedule', { enabled: false }],
      ['POST', '/api/schedule/run-now', {}],
      ['POST', '/api/settings', { geminiApiKey: 'AIzaBlocked' }],
      ['POST', '/api/settings/ai-test', {}],
      ['GET', '/api/teacher/students', undefined],
      ['POST', '/api/teacher/students', { username: 'x', password: '1234', fullName: 'X' }],
      ['PATCH', `/api/teacher/students/${stuId}`, { locked: true }],
      ['DELETE', `/api/teacher/students/${stuId}`, undefined],
      ['GET', '/api/teacher/results', undefined]
    ]) {
      const r = await apiJson(srv.baseUrl, endpoint, { method, token: stuToken, body });
      assert.equal(r.status, 403, `Student must get 403 on ${method} ${endpoint}`);
    }

    // 4. Manual test creation + imported exam + opening test + anti-leak check
    const manRes = await apiJson(srv.baseUrl, '/api/exams/manual', {
      method: 'POST',
      token: gvToken,
      body: {
        title: 'Kiểm tra QA thủ công',
        level: 'cap3',
        kind: 'test',
        status: 'open',
        durationMinutes: 20,
        testConfig: {
          maxAttempts: 1,
          allowedClasses: ['12A1'],
          accessCode: 'QA2026',
          showSolutionsAfterSubmit: false
        },
        questions: [
          {
            format: 'mcq',
            prompt: 'Chọn đáp án đúng?',
            choices: ['Đúng', 'Sai 1', 'Sai 2', 'Sai 3'],
            answer: 'A',
            solution: 'SECRET_SOL_MCQ'
          },
          {
            format: 'tf2025',
            prompt: 'Đúng sai?',
            statements: [
              { label: 'a', text: 'Ý a', isTrue: true },
              { label: 'b', text: 'Ý b', isTrue: false },
              { label: 'c', text: 'Ý c', isTrue: true },
              { label: 'd', text: 'Ý d', isTrue: false }
            ],
            solution: 'SECRET_SOL_TF'
          },
          {
            format: 'short',
            prompt: 'Giá trị 12,5?',
            answerValue: '12,5',
            tolerance: 0.05,
            solution: 'SECRET_SOL_SHORT'
          },
          {
            format: 'short',
            prompt: 'Giá trị 0?',
            answerValue: 0,
            tolerance: 0.01,
            solution: 'SECRET_SOL_ZERO'
          }
        ]
      }
    });
    assert.equal(manRes.status, 201);
    const testExam = manRes.data.exam;

    const impRes = await apiJson(srv.baseUrl, '/api/exams/import-text', {
      method: 'POST',
      token: gvToken,
      body: {
        title: 'Đề gửi ôn tập QA',
        level: 'cap3',
        kind: 'practice',
        text: 'Câu 1: Đơn vị lực là gì?\nA. Newton\nB. Joule\nC. Watt\nD. Pascal\nĐáp án: A\nLời giải: SECRET_PRAC_SOL'
      }
    });
    assert.equal(impRes.status, 201);
    const pracExam = impRes.data.exam;

    // Student /api/state must never leak answers, solutions, or accessCode
    const stuState = await apiJson(srv.baseUrl, '/api/state', { token: stuToken });
    assert.equal(stuState.status, 200);
    const rawStuState = JSON.stringify(stuState.data);
    for (const secret of ['SECRET_SOL_MCQ', 'SECRET_SOL_TF', 'SECRET_SOL_SHORT', 'SECRET_SOL_ZERO', 'SECRET_PRAC_SOL', 'QA2026']) {
      assert.ok(!rawStuState.includes(secret), `Student /api/state leaked secret: ${secret}`);
    }
    const stuTest = stuState.data.exams.find((e) => e.id === testExam.id);
    assert.ok(stuTest);
    assert.equal(stuTest.testConfig.hasAccessCode, true);
    assert.equal(stuTest.testConfig.accessCode, undefined);
    for (const q of stuTest.questions) {
      assert.equal('answerIndex' in q, false);
      assert.equal('answerValue' in q, false);
      assert.equal('tolerance' in q, false);
      assert.equal('solution' in q, false);
      if (q.statements) {
        for (const st of q.statements) assert.equal('isTrue' in st, false);
      }
    }

    // 5. Student submits test -> Teacher sees identified result
    const subOk = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: stuToken,
      body: {
        examId: testExam.id,
        accessCode: 'QA2026',
        timeSpentSeconds: 185,
        responses: {
          [testExam.questions[0].id]: 0,
          [testExam.questions[1].id]: { a: true, b: false, c: true, d: false },
          [testExam.questions[2].id]: '12,5',
          [testExam.questions[3].id]: '0'
        }
      }
    });
    assert.equal(subOk.status, 201);
    assert.equal(subOk.data.attempt.score10, 10);
    assert.equal(subOk.data.solutionsHidden, true);

    const results = await apiJson(srv.baseUrl, `/api/teacher/results?examId=${encodeURIComponent(testExam.id)}`, {
      token: gvToken
    });
    assert.equal(results.status, 200);
    assert.equal(results.data.results.length, 1);
    assert.equal(results.data.results[0].studentId, stuId);
    assert.equal(results.data.results[0].studentName, 'Nguyễn Minh QA');
    assert.equal(results.data.results[0].studentClass, '12A1');
    assert.equal(results.data.results[0].studentCode, 'QA001');
    assert.equal(results.data.results[0].score10, 10);

    // 6. Exhausted maxAttempts -> 403
    const subAgain = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: stuToken,
      body: { examId: testExam.id, accessCode: 'QA2026', responses: {} }
    });
    assert.equal(subAgain.status, 403);

    // Increase maxAttempts to 5 to test closed/expired/locked gates independently
    await apiJson(srv.baseUrl, `/api/exams/${testExam.id}`, {
      method: 'PATCH',
      token: gvToken,
      body: { testConfig: { maxAttempts: 5 } }
    });

    // Closed test -> 403
    await apiJson(srv.baseUrl, `/api/exams/${testExam.id}`, {
      method: 'PATCH',
      token: gvToken,
      body: { status: 'closed' }
    });
    const closedRes = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: stuToken,
      body: { examId: testExam.id, accessCode: 'QA2026', responses: {} }
    });
    assert.equal(closedRes.status, 403);

    // Expired test -> 403
    await apiJson(srv.baseUrl, `/api/exams/${testExam.id}`, {
      method: 'PATCH',
      token: gvToken,
      body: {
        status: 'open',
        testConfig: {
          opensAt: new Date(Date.now() - 7200_000).toISOString(),
          closesAt: new Date(Date.now() - 10_000).toISOString()
        }
      }
    });
    const expRes = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: stuToken,
      body: { examId: testExam.id, accessCode: 'QA2026', responses: {} }
    });
    assert.equal(expRes.status, 403);

    // Lock student -> login, /api/state, /api/auth/me, /api/attempts all blocked 403
    await apiJson(srv.baseUrl, `/api/teacher/students/${stuId}`, {
      method: 'PATCH',
      token: gvToken,
      body: { locked: true }
    });
    assert.equal(
      (await apiJson(srv.baseUrl, '/api/auth/login', {
        method: 'POST',
        body: { username: 'hs_qa_1', password: 'qa_student_pass' }
      })).status,
      403
    );
    assert.equal((await apiJson(srv.baseUrl, '/api/state', { token: stuToken })).status, 403);
    assert.equal((await apiJson(srv.baseUrl, '/api/auth/me', { token: stuToken })).status, 403);
    assert.equal(
      (await apiJson(srv.baseUrl, '/api/attempts', {
        method: 'POST',
        token: stuToken,
        body: { examId: pracExam.id, responses: {} }
      })).status,
      403
    );

    // Unlock and flood practiceAttempts -> testAttempts never evicted
    await apiJson(srv.baseUrl, `/api/teacher/students/${stuId}`, {
      method: 'PATCH',
      token: gvToken,
      body: { locked: false }
    });
    for (let i = 0; i < 310; i++) {
      srv.store.data.practiceAttempts.unshift({
        id: `prac_flood_${i}`,
        kind: 'practice',
        studentId: stuId,
        examId: pracExam.id,
        score10: 8
      });
    }
    srv.store.save();
    assert.equal(srv.store.data.practiceAttempts.length, 300);
    assert.equal(srv.store.data.testAttempts.length, 1);

    // Malformed percent encoding & non-finite timeSpentSeconds edge cases
    const badUri = await apiJson(srv.baseUrl, '/api/exams/%E0%A4%A', { token: gvToken });
    assert.equal(badUri.status, 400);

    const infTimeRes = await fetch(`${srv.baseUrl}/api/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${stuToken}` },
      body: `{"examId":"${pracExam.id}","timeSpentSeconds":1e309,"responses":{}}`
    });
    assert.equal(infTimeRes.status, 201);
    const infData = await infTimeRes.json();
    assert.equal(Number.isFinite(infData.attempt.timeSpentSeconds), true);
  } finally {
    await srv.close();
  }
});

test('QA MiniApp Offline Parity: PATCH kind conversion, validation parity & background.js retention', async () => {
  await withMockLocalStorage(async () => {
    const teacher = await handleMiniAppLocalRequest('POST', '/api/auth/setup-teacher', {
      username: 'gv_mini',
      fullName: 'GV Mini',
      password: 'mini_pass_123'
    });
    const tToken = teacher.token;

    // 1. Converting practice -> test via PATCH without testConfig must default maxAttempts to 1 (matching server.js)
    const prac = await handleMiniAppLocalRequest('POST', '/api/exams/generate', {
      title: 'Practice Local',
      level: 'cap3',
      kind: 'practice',
      count: 3
    }, tToken);
    const converted = await handleMiniAppLocalRequest('PATCH', `/api/exams/${prac.exam.id}`, {
      kind: 'test'
    }, tToken);
    assert.equal(converted.exam.kind, 'test');
    assert.equal(converted.exam.status, 'open');
    assert.equal(converted.exam.testConfig.maxAttempts, 1);

    // 2. Invalid opensAt throws 400 (matching server.js)
    await assert.rejects(
      () => handleMiniAppLocalRequest('POST', '/api/exams/manual', {
        title: 'Bad Date',
        kind: 'test',
        testConfig: { opensAt: 'not-a-date' },
        questions: [{ format: 'short', prompt: '1+1?', answerValue: 2 }]
      }, tToken),
      (err) => err.status === 400
    );

    // 3. Manual MCQ supports letter answer "B" (matching server.js)
    const mcqLetter = await handleMiniAppLocalRequest('POST', '/api/exams/manual', {
      title: 'MCQ Letter',
      questions: [{ format: 'mcq', prompt: 'Q?', choices: ['A', 'B'], answer: 'B' }]
    }, tToken);
    assert.equal(mcqLetter.exam.questions[0].answerIndex, 1);

    // 4. Local manual exam endpoint sanitizes unsafe q.id and st.label
    const localXss = await handleMiniAppLocalRequest('POST', '/api/exams/manual', {
      title: 'Local XSS',
      questions: [
        {
          id: 'bad"><img src=x>',
          format: 'tf2025',
          prompt: 'Q?',
          statements: [
            { label: 'a<script>', text: 'A', isTrue: true },
            { label: 'b', text: 'B', isTrue: false },
            { label: 'c', text: 'C', isTrue: true },
            { label: 'd', text: 'D', isTrue: false }
          ]
        }
      ]
    }, tToken);
    assert.match(localXss.exam.questions[0].id, /^[A-Za-z0-9_.:-]+$/);
    assert.doesNotMatch(localXss.exam.questions[0].statements[0].label, /[<>"']/);

    // 5. background.js periodic cycle must retain teacher/test exams when exams.length > 100
    const store = JSON.parse(globalThis.localStorage.getItem(MINIAPP_STORAGE_KEY));
    store.schedule.enabled = true;
    const autoList = Array.from({ length: 100 }, (_, i) => ({
      id: `auto_${i}`,
      title: `Auto ${i}`,
      kind: 'practice',
      status: 'published',
      createdByRole: 'system',
      questions: []
    }));
    const protectedTeacher = {
      id: 'teacher_keep_me',
      title: 'Đề GV bảo vệ',
      kind: 'practice',
      status: 'published',
      createdByRole: 'teacher',
      questions: []
    };
    const protectedTest = {
      id: 'test_keep_me',
      title: 'Bài kiểm tra bảo vệ',
      kind: 'test',
      status: 'open',
      createdByRole: 'teacher',
      questions: []
    };
    store.exams = [...autoList, protectedTeacher, protectedTest];
    globalThis.localStorage.setItem(MINIAPP_STORAGE_KEY, JSON.stringify(store));

    let bgHandler = null;
    const prevAntigem = globalThis.AntiGem;
    globalThis.AntiGem = {
      background: { on: (_name, fn) => { bgHandler = fn; } },
      notify: { show: async () => {} }
    };
    try {
      await import(`${pathToFileURL(path.join(MINIAPP_DIR, 'background.js')).href}?qa=${Date.now()}`);
      assert.equal(typeof bgHandler, 'function');
      await bgHandler();
      const after = JSON.parse(globalThis.localStorage.getItem(MINIAPP_STORAGE_KEY));
      assert.ok(after.exams.some((e) => e.id === 'teacher_keep_me'), 'background.js must not drop teacher exams');
      assert.ok(after.exams.some((e) => e.id === 'test_keep_me'), 'background.js must not drop test exams');
    } finally {
      if (prevAntigem === undefined) delete globalThis.AntiGem;
      else globalThis.AntiGem = prevAntigem;
    }
  });
});

test('QA XSS & Sanitization: student names, exam titles, imported JSON fields & frontend templates', async () => {
  // 1. renderPhysicsText & escapeHtml neutralize XSS payloads
  for (const payload of [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '" onclick="alert(1)',
    'Nguyễn <svg onload=alert(1)> An',
    '$<img src=x onerror=alert(1)>$'
  ]) {
    const out = renderPhysicsText(payload);
    assert.doesNotMatch(out, /<(script|img|svg)\b/i);
    assert.doesNotMatch(escapeHtml(payload), /[<>"']/);
  }

  // 2. parseExamText (JSON import) sanitizes id, statement labels, maxPoints, rubric.points
  const maliciousJson = JSON.stringify({
    title: 'Đề XSS <script>alert(1)</script>',
    questions: [
      {
        id: 'q1"><img src=x onerror=alert(1)>',
        format: 'tf2025',
        prompt: 'Câu Đ/S?',
        statements: [
          { label: 'a<img src=x onerror=alert(1)>', text: 'Ý a', isTrue: true },
          { label: 'b', text: 'Ý b', isTrue: false },
          { label: 'c', text: 'Ý c', isTrue: true },
          { label: 'd', text: 'Ý d', isTrue: false }
        ]
      },
      {
        id: 'q2',
        format: 'essay',
        prompt: 'Tự luận?',
        maxPoints: '2" onfocus="alert(1)',
        rubric: [{ step: 'Bước 1 <img src=x>', points: '<img src=x onerror=alert(1)>' }]
      }
    ]
  });
  const parsed = parseExamText(maliciousJson);
  assert.equal(parsed.length, 2);
  assert.match(parsed[0].id, /^[A-Za-z0-9_.:-]+$/);
  for (const st of parsed[0].statements) {
    assert.doesNotMatch(st.label, /[<>"']/);
  }
  assert.equal(typeof parsed[1].maxPoints, 'number');
  assert.ok(Number.isFinite(parsed[1].maxPoints));
  assert.equal(typeof parsed[1].rubric[0].points, 'number');
  assert.ok(Number.isFinite(parsed[1].rubric[0].points));

  // 3. Server manual exam endpoint sanitizes/rejects unsafe q.id and st.label
  const srv = await startTestServer();
  try {
    const setup = await apiJson(srv.baseUrl, '/api/auth/setup-teacher', {
      method: 'POST',
      body: { username: 'gv_xss', fullName: 'GV XSS', password: 'pass_xss_123' }
    });
    const token = setup.data.token;
    const res = await apiJson(srv.baseUrl, '/api/exams/manual', {
      method: 'POST',
      token,
      body: {
        title: 'Test XSS <img src=x onerror=alert(1)>',
        questions: [
          {
            id: 'bad"><img src=x>',
            format: 'tf2025',
            prompt: 'Q?',
            statements: [
              { label: 'a<script>', text: 'A', isTrue: true },
              { label: 'b', text: 'B', isTrue: false },
              { label: 'c', text: 'C', isTrue: true },
              { label: 'd', text: 'D', isTrue: false }
            ]
          }
        ]
      }
    });
    assert.equal(res.status, 201);
    const q = res.data.exam.questions[0];
    assert.match(q.id, /^[A-Za-z0-9_.:-]+$/);
    assert.doesNotMatch(q.statements[0].label, /[<>"']/);
  } finally {
    await srv.close();
  }

  // 4. Frontend HTML templates escape exam.id, q.id, st.label, r.points, q.maxPoints
  const appJs = fs.readFileSync(path.join(PUBLIC_DIR, 'app.js'), 'utf8');
  const teacherJs = fs.readFileSync(path.join(PUBLIC_DIR, 'vux-teacher.js'), 'utf8');
  for (const [name, src] of [['public/app.js', appJs], ['public/vux-teacher.js', teacherJs]]) {
    assert.doesNotMatch(src, /="[^"]*\$\{(?:e|exam)\.id\}/, `Unescaped exam.id in HTML attribute in ${name}`);
    assert.doesNotMatch(src, /="[^"]*\$\{(?:q|item)\.id\}/, `Unescaped q.id in HTML attribute in ${name}`);
    assert.doesNotMatch(src, /="[^"]*\$\{(?:st|s)\.label\}/, `Unescaped label in HTML attribute in ${name}`);
    assert.doesNotMatch(src, />\$\{(?:st|s)\.label\}/, `Unescaped statement label in HTML text in ${name}`);
    assert.doesNotMatch(src, /\$\{r\.points\}/, `Unescaped rubric points interpolation in ${name}`);
    assert.doesNotMatch(src, /="[^"]*\$\{q\.maxPoints\b/, `Unescaped q.maxPoints in HTML attribute in ${name}`);
  }
});

test('QA Manual Builder & Practice Draft Reset invariants', () => {
  const teacherJs = fs.readFileSync(path.join(PUBLIC_DIR, 'vux-teacher.js'), 'utf8');
  const resetFnMatch = teacherJs.match(/function resetManualBuilder\(\)\s*\{([\s\S]*?)\n  \}/);
  assert.ok(resetFnMatch, 'resetManualBuilder found in vux-teacher.js');
  assert.match(
    resetFnMatch[1],
    /manPracticeStatus/,
    'resetManualBuilder must reset #manPracticeStatus back to published'
  );
});

test('QA AI UI DOM IDs & Zero Leaked FreeLLMAPI Secret Tokens across codebase', () => {
  const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const requiredAiDomIds = [
    'aiConfigAccordion',
    'aiProviderSelect',
    'aiBaseUrlWrap',
    'aiBaseUrlInput',
    'aiModelInput',
    'aiApiKeyInput',
    'btnSaveApiKey',
    'btnTestAiConn',
    'btnClearAiKey',
    'aiKeyStatus',
    'aiTestResult',
    'formAiGenerate',
    'aiCount',
    'aiKind'
  ];
  for (const id of requiredAiDomIds) {
    assert.ok(indexHtml.includes(`id="${id}"`), `Missing #${id} in public/index.html`);
  }

  const secretTokenRe = /freellmapi-[0-9a-f]{20,}/i;
  const targets = [
    path.join(ROOT_DIR, 'server.js'),
    path.join(ROOT_DIR, 'README.md'),
    ...['lib', 'public', 'tests', 'scripts'].flatMap((dir) => {
      const fullDir = path.join(ROOT_DIR, dir);
      return fs.readdirSync(fullDir).map((f) => path.join(fullDir, f));
    }),
    ...fs.readdirSync(MINIAPP_DIR).map((f) => path.join(MINIAPP_DIR, f))
  ];

  for (const filePath of targets) {
    if (!fs.statSync(filePath).isFile()) continue;
    if (filePath.endsWith('.png')) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    assert.doesNotMatch(content, secretTokenRe, `Raw FreeLLMAPI token must not appear in ${filePath}`);
  }
});
