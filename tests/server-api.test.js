import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer, sanitizeExamForStudent } from '../server.js';
import { Store } from '../lib/store.js';
import { runScheduledCycle } from '../lib/scheduler.js';
import { generateExam } from '../public/physics-engine.js';

function startTestServer({ storePath = null, seedLegacyData = null } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-test-'));
  const resolvedStorePath = storePath || path.join(tmpDir, 'store.json');
  if (seedLegacyData) {
    fs.writeFileSync(resolvedStorePath, JSON.stringify(seedLegacyData, null, 2), 'utf8');
  }
  const { server, store } = createAppServer({ storePath: resolvedStorePath, enableScheduler: false });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        store,
        storePath: resolvedStorePath,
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

async function apiJson(baseUrl, urlPath, { method = 'GET', token = null, headerType = 'bearer', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) {
    if (headerType === 'x-vux') headers['X-Vux-Token'] = token;
    else headers.Authorization = `Bearer ${token}`;
  }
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

test('Env teacher seeding: VUX_TEACHER_USERNAME & VUX_TEACHER_PASSWORD auto-seed once and block setup-teacher', async () => {
  const prevUser = process.env.VUX_TEACHER_USERNAME;
  const prevPass = process.env.VUX_TEACHER_PASSWORD;
  process.env.VUX_TEACHER_USERNAME = 'gv_env';
  process.env.VUX_TEACHER_PASSWORD = 'env_password_123';

  let srv;
  try {
    srv = await startTestServer();
    const st = await apiJson(srv.baseUrl, '/api/auth/status');
    assert.equal(st.status, 200);
    assert.equal(st.data.needsTeacherSetup, false);
    assert.equal(st.data.hasUsers, true);
    assert.equal(st.data.user, null);

    // setup-teacher must be blocked with 403
    const setupRes = await apiJson(srv.baseUrl, '/api/auth/setup-teacher', {
      method: 'POST',
      body: { username: 'other_gv', fullName: 'Other', password: 'password123' }
    });
    assert.equal(setupRes.status, 403);

    // Seeded teacher can login
    const loginRes = await apiJson(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'gv_env', password: 'env_password_123' }
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.role, 'teacher');
    assert.equal(loginRes.data.user.passwordHash, undefined);
    assert.equal(loginRes.data.user.passwordSalt, undefined);
  } finally {
    if (prevUser === undefined) delete process.env.VUX_TEACHER_USERNAME;
    else process.env.VUX_TEACHER_USERNAME = prevUser;
    if (prevPass === undefined) delete process.env.VUX_TEACHER_PASSWORD;
    else process.env.VUX_TEACHER_PASSWORD = prevPass;
    if (srv) await srv.close();
  }
});

test('Auth, RBAC, anti-leak sanitization, manual exam CRUD, practice check & test enforcement', async () => {
  const srv = await startTestServer();
  try {
    // 1. Health & initial auth status (no teacher yet)
    const health = await apiJson(srv.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.app, 'Vux');
    assert.equal(health.data.examCount, 3);
    assert.equal(health.data.attemptCount, 0);
    assert.equal(health.data.scheduleEnabled, true);

    const statusBefore = await apiJson(srv.baseUrl, '/api/auth/status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.data.needsTeacherSetup, true);
    assert.equal(statusBefore.data.hasUsers, false);
    assert.equal(statusBefore.data.user, null);

    // 2. Unauthenticated requests blocked with 401
    for (const [method, endpoint] of [
      ['GET', '/api/state'],
      ['GET', `/api/exams/${srv.store.data.exams[0].id}`],
      ['POST', '/api/exams/manual'],
      ['POST', '/api/attempts'],
      ['POST', '/api/practice/check-question'],
      ['GET', '/api/teacher/students'],
      ['GET', '/api/teacher/results'],
      ['POST', '/api/schedule'],
      ['POST', '/api/settings'],
      ['POST', '/api/settings/ai-test']
    ]) {
      const unauth = await apiJson(srv.baseUrl, endpoint, { method, body: method === 'POST' ? {} : undefined });
      assert.equal(unauth.status, 401, `Expected 401 for ${method} ${endpoint}`);
    }

    // 3. Teacher first-time setup + block second setup-teacher
    const teacherSetup = await apiJson(srv.baseUrl, '/api/auth/setup-teacher', {
      method: 'POST',
      body: { username: 'teacher_vux', fullName: 'Thầy Vũ Vật Lý', password: 'teachpass' }
    });
    assert.equal(teacherSetup.status, 201);
    assert.ok(teacherSetup.data.token);
    assert.equal(teacherSetup.data.user.role, 'teacher');
    assert.equal(teacherSetup.data.user.passwordHash, undefined);
    assert.equal(teacherSetup.data.user.passwordSalt, undefined);
    const teacherToken = teacherSetup.data.token;

    const secondSetup = await apiJson(srv.baseUrl, '/api/auth/setup-teacher', {
      method: 'POST',
      body: { username: 'hacker_teacher', fullName: 'Hacker', password: 'hackpass' }
    });
    assert.equal(secondSetup.status, 403);

    // 4. Student registration enforces role='student' and validates inputs
    const badReg = await apiJson(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'ab', password: '123', fullName: '' }
    });
    assert.equal(badReg.status, 400);

    const regStudent1 = await apiJson(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        username: 'hs_an',
        password: 'pass_an',
        fullName: 'Nguyễn Văn An',
        className: '12A1',
        studentCode: 'HS001',
        role: 'teacher',
        locked: true
      }
    });
    assert.equal(regStudent1.status, 201);
    assert.equal(regStudent1.data.user.role, 'student');
    assert.equal(regStudent1.data.user.locked, false);
    assert.equal(regStudent1.data.user.passwordHash, undefined);
    assert.equal(regStudent1.data.user.passwordSalt, undefined);
    let student1Token = regStudent1.data.token;

    // Duplicate registration blocked
    const dupReg = await apiJson(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'HS_AN', password: 'pass_an', fullName: 'Duplicate' }
    });
    assert.equal(dupReg.status, 409);

    // Test X-Vux-Token header, change-password, logout
    const meX = await apiJson(srv.baseUrl, '/api/auth/me', { token: student1Token, headerType: 'x-vux' });
    assert.equal(meX.status, 200);
    assert.equal(meX.data.user.username, 'hs_an');

    const badChg = await apiJson(srv.baseUrl, '/api/auth/change-password', {
      method: 'POST',
      token: student1Token,
      body: { currentPassword: 'wrong', newPassword: 'new_pass_an' }
    });
    assert.equal(badChg.status, 400);

    const okChg = await apiJson(srv.baseUrl, '/api/auth/change-password', {
      method: 'POST',
      token: student1Token,
      body: { currentPassword: 'pass_an', newPassword: 'new_pass_an' }
    });
    assert.equal(okChg.status, 200);

    const logoutRes = await apiJson(srv.baseUrl, '/api/auth/logout', {
      method: 'POST',
      token: student1Token
    });
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await apiJson(srv.baseUrl, '/api/auth/me', { token: student1Token });
    assert.equal(meAfterLogout.status, 401);

    const oldPwdLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'hs_an', password: 'pass_an' }
    });
    assert.equal(oldPwdLogin.status, 401);

    const newPwdLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'hs_an', password: 'new_pass_an' }
    });
    assert.equal(newPwdLogin.status, 200);
    student1Token = newPwdLogin.data.token;

    // 5. Teacher creates another student and a student from a different class
    const createStudent2 = await apiJson(srv.baseUrl, '/api/teacher/students', {
      method: 'POST',
      token: teacherToken,
      body: {
        username: 'hs_binh',
        password: 'pass_binh',
        fullName: 'Trần Thị Bình',
        className: '12A1',
        studentCode: 'HS002'
      }
    });
    assert.equal(createStudent2.status, 201);
    const student2Id = createStudent2.data.student.id;

    const regStudentOtherClass = await apiJson(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        username: 'hs_cuong',
        password: 'pass_cuong',
        fullName: 'Lê Cường',
        className: '12A2',
        studentCode: 'HS003'
      }
    });
    assert.equal(regStudentOtherClass.status, 201);
    const studentOtherToken = regStudentOtherClass.data.token;

    // 6. Student blocked (403) from all teacher endpoints
    const seedExamId = srv.store.data.exams[0].id;
    for (const [method, endpoint, body] of [
      ['POST', '/api/exams/generate', { level: 'cap3' }],
      ['POST', '/api/exams/fetch-online', { sourceId: 'vmlu-vi' }],
      ['POST', '/api/exams/import-text', { text: 'Câu 1: Test?\nA. 1\nB. 2\nC. 3\nD. 4' }],
      ['POST', '/api/exams/ai-generate', { topicDesc: 'Nhiệt' }],
      ['POST', '/api/exams/manual', { title: 'Test', questions: [] }],
      ['PATCH', `/api/exams/${seedExamId}`, { title: 'Hack' }],
      ['DELETE', `/api/exams/${seedExamId}`, undefined],
      ['POST', '/api/schedule', { enabled: false }],
      ['POST', '/api/schedule/run-now', {}],
      ['POST', '/api/settings', { geminiApiKey: 'AIzaTest' }],
      ['POST', '/api/settings/ai-test', {}],
      ['GET', '/api/teacher/students', undefined],
      ['POST', '/api/teacher/students', { username: 'x', password: '1234', fullName: 'X' }],
      ['PATCH', `/api/teacher/students/${student2Id}`, { locked: true }],
      ['DELETE', `/api/teacher/students/${student2Id}`, undefined],
      ['GET', '/api/teacher/results', undefined]
    ]) {
      const forbidden = await apiJson(srv.baseUrl, endpoint, { method, token: student1Token, body });
      assert.equal(forbidden.status, 403, `Expected 403 for student calling ${method} ${endpoint}`);
    }

    // Teacher saves settings (Gemini key) to ensure student state won't leak it
    const saveSettings = await apiJson(srv.baseUrl, '/api/settings', {
      method: 'POST',
      token: teacherToken,
      body: { geminiApiKey: 'AIzaSecretTeacherKey9999' }
    });
    assert.equal(saveSettings.status, 200);
    assert.equal(saveSettings.data.geminiKeyHint, '...9999');

    // 7. Manual exam validation errors & successful creation with all 4 formats
    const invalidManual = await apiJson(srv.baseUrl, '/api/exams/manual', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Đề lỗi',
        questions: [{ format: 'mcq', prompt: '', choices: ['A', 'B'], answerIndex: 5 }]
      }
    });
    assert.equal(invalidManual.status, 400);

    const invalidTf = await apiJson(srv.baseUrl, '/api/exams/manual', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Đề lỗi TF',
        questions: [{ format: 'tf2025', prompt: 'Nhận định?', statements: [{ label: 'a', text: 'A', isTrue: true }] }]
      }
    });
    assert.equal(invalidTf.status, 400);

    const manualTestRes = await apiJson(srv.baseUrl, '/api/exams/manual', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Kiểm tra 15 phút Vật lí Nhiệt',
        level: 'cap3',
        kind: 'test',
        status: 'open',
        durationMinutes: 15,
        testConfig: {
          maxAttempts: 1,
          allowedClasses: ['12A1'],
          accessCode: 'VUX12A1',
          showSolutionsAfterSubmit: false
        },
        questions: [
          {
            id: 'mq_1',
            format: 'mcq',
            prompt: 'Đơn vị của nhiệt dung riêng trong hệ SI là?',
            choices: ['J/(kg.K)', 'J/kg', 'J/K', 'W/(m.K)'],
            answerIndex: 0,
            solution: 'c = Q/(m.ΔT) nên đơn vị là J/(kg.K).'
          },
          {
            id: 'mq_2',
            format: 'tf2025',
            prompt: 'Xét quá trình đun nóng nước:',
            statements: [
              { label: 'a', text: 'Nhiệt độ nước tăng dần trước khi sôi.', isTrue: true },
              { label: 'b', text: 'Nội năng của nước giảm khi đun nóng.', isTrue: false },
              { label: 'c', text: 'Trong khi sôi, nhiệt độ nước tinh khiết không đổi.', isTrue: true },
              { label: 'd', text: 'Nước nhận nhiệt lượng từ bếp.', isTrue: true }
            ],
            solution: 'a, c, d đúng; b sai vì nội năng tăng.'
          },
          {
            id: 'mq_3',
            format: 'short',
            prompt: 'Nhiệt độ 27 độ C tương ứng bao nhiêu Kelvin?',
            answerValue: 300,
            unit: 'K',
            solution: 'T(K) = 27 + 273 = 300 K.'
          },
          {
            id: 'mq_4',
            format: 'essay',
            prompt: 'Phát biểu nguyên lí I nhiệt động lực học.',
            maxPoints: 2,
            rubric: [{ step: 'Nêu đúng ΔU = A + Q và quy ước dấu', points: 2 }],
            solution: 'Độ biến thiên nội năng bằng tổng công và nhiệt lượng.'
          }
        ]
      }
    });
    assert.equal(manualTestRes.status, 201);
    const manualTest = manualTestRes.data.exam;
    assert.equal(manualTest.kind, 'test');
    assert.equal(manualTest.status, 'open');
    assert.equal(manualTest.createdByRole, 'teacher');
    assert.equal(manualTest.createdBy.username, 'teacher_vux');
    assert.equal(manualTest.questions.length, 4);

    // Teacher also creates a draft test (must stay hidden from students) & an imported practice exam
    const draftTestRes = await apiJson(srv.baseUrl, '/api/exams/manual', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Đề nháp chưa mở',
        kind: 'test',
        status: 'draft',
        questions: [{ format: 'short', prompt: '1+1=?', answerValue: 2 }]
      }
    });
    assert.equal(draftTestRes.status, 201);
    const draftTestId = draftTestRes.data.exam.id;

    const impRes = await apiJson(srv.baseUrl, '/api/exams/import-text', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Đề import ôn tập',
        level: 'cap3',
        kind: 'practice',
        status: 'published',
        durationMinutes: 25,
        text: 'PHẦN I\nCâu 1: Đơn vị cảm ứng từ là gì?\nA. Tesla\nB. Newton\nC. Watt\nD. Pascal\nĐáp án: A\n\nPHẦN III\nCâu 1: Nhiệt độ 27 độ C bằng bao nhiêu Kelvin?\nĐáp số: 300'
      }
    });
    assert.equal(impRes.status, 201);
    assert.equal(impRes.data.exam.kind, 'practice');
    assert.equal(impRes.data.exam.durationMinutes, 25);
    const impPracticeExam = impRes.data.exam;

    // 8. Anti-leak verification on GET /api/state and GET /api/exams/:id
    const studentState = await apiJson(srv.baseUrl, '/api/state', { token: student1Token });
    assert.equal(studentState.status, 200);
    assert.equal(studentState.data.users, undefined);
    assert.equal(studentState.data.scheduleLogs, undefined);
    assert.equal(studentState.data.settings, undefined);
    assert.ok(!JSON.stringify(studentState.data).includes('AIzaSecretTeacherKey9999'));
    assert.ok(!JSON.stringify(studentState.data).includes('9999'));
    assert.ok(!studentState.data.exams.some((e) => e.id === draftTestId));

    const studentTestView = studentState.data.exams.find((e) => e.id === manualTest.id);
    assert.ok(studentTestView);
    assert.equal(studentTestView.myAttemptCount, 0);
    assert.equal(studentTestView.testConfig.accessCode, undefined);
    assert.equal('accessCode' in studentTestView.testConfig, false);
    assert.equal(studentTestView.testConfig.hasAccessCode, true);

    for (const q of studentTestView.questions) {
      assert.equal('answerIndex' in q, false);
      assert.equal('correctIndex' in q, false);
      assert.equal('answer' in q, false);
      assert.equal('answerValue' in q, false);
      assert.equal('answerDisplay' in q, false);
      assert.equal('tolerance' in q, false);
      assert.equal('solution' in q, false);
      assert.equal('explanation' in q, false);
      assert.equal('rubric' in q, false);
      if (q.statements) {
        for (const st of q.statements) {
          assert.equal('isTrue' in st, false);
          assert.ok(st.text);
        }
      }
    }

    // Direct sanitizeExamForStudent test + immutability check on store
    const storedOriginal = srv.store.getExam(manualTest.id);
    assert.equal(storedOriginal.questions[0].answerIndex, 0);
    assert.ok(storedOriginal.questions[0].solution);
    assert.equal(storedOriginal.questions[1].statements[0].isTrue, true);
    assert.equal(storedOriginal.testConfig.accessCode, 'VUX12A1');

    const directSanitized = sanitizeExamForStudent(storedOriginal);
    assert.equal('answerIndex' in directSanitized.questions[0], false);
    assert.equal(storedOriginal.questions[0].answerIndex, 0);

    // Student from 12A2 cannot see or access 12A1-only test
    const otherState = await apiJson(srv.baseUrl, '/api/state', { token: studentOtherToken });
    assert.equal(otherState.data.exams.some((e) => e.id === manualTest.id), false);
    const otherExamGet = await apiJson(srv.baseUrl, `/api/exams/${manualTest.id}`, { token: studentOtherToken });
    assert.equal(otherExamGet.status, 403);
    const draftExamGet = await apiJson(srv.baseUrl, `/api/exams/${draftTestId}`, { token: student1Token });
    assert.equal(draftExamGet.status, 403);

    // Teacher state has full answers, student list without hash/salt, logs, and settings
    const teacherState = await apiJson(srv.baseUrl, '/api/state', { token: teacherToken });
    assert.equal(teacherState.status, 200);
    assert.ok(teacherState.data.exams.some((e) => e.id === draftTestId));
    assert.equal(teacherState.data.exams.find((e) => e.id === manualTest.id).questions[0].answerIndex, 0);
    assert.ok(teacherState.data.users.length >= 3);
    for (const u of teacherState.data.users) {
      assert.equal(u.passwordHash, undefined);
      assert.equal(u.passwordSalt, undefined);
    }
    assert.ok(Array.isArray(teacherState.data.scheduleLogs));
    assert.equal(teacherState.data.settings.geminiKeyHint, '...9999');

    // 9. POST /api/practice/check-question: allowed for practice, blocked (403) for test
    const checkTestBlocked = await apiJson(srv.baseUrl, '/api/practice/check-question', {
      method: 'POST',
      token: student1Token,
      body: { examId: manualTest.id, questionId: 'mq_1', response: 0 }
    });
    assert.equal(checkTestBlocked.status, 403);

    const checkPracticeOk = await apiJson(srv.baseUrl, '/api/practice/check-question', {
      method: 'POST',
      token: student1Token,
      body: { examId: impPracticeExam.id, questionId: impPracticeExam.questions[0].id, response: 0 }
    });
    assert.equal(checkPracticeOk.status, 200);
    assert.equal(checkPracticeOk.data.isCorrect, true);
    assert.equal(checkPracticeOk.data.answerIndex, 0);
    assert.ok(checkPracticeOk.data.solution);

    // 10. Test submission gates: accessCode, allowedClasses, closed, schedule window, maxAttempts, locked user
    const wrongCode = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: student1Token,
      body: { examId: manualTest.id, accessCode: 'WRONG', responses: { mq_1: 0 } }
    });
    assert.equal(wrongCode.status, 403);

    const wrongClass = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: studentOtherToken,
      body: { examId: manualTest.id, accessCode: 'VUX12A1', responses: { mq_1: 0 } }
    });
    assert.equal(wrongClass.status, 403);

    // Patch test to closed -> submit blocked 403
    const closePatch = await apiJson(srv.baseUrl, `/api/exams/${manualTest.id}`, {
      method: 'PATCH',
      token: teacherToken,
      body: { status: 'closed' }
    });
    assert.equal(closePatch.status, 200);
    const closedSubmit = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: student1Token,
      body: { examId: manualTest.id, accessCode: 'VUX12A1', responses: { mq_1: 0 } }
    });
    assert.equal(closedSubmit.status, 403);

    // Patch test open with expired closesAt -> submit blocked 403
    const expiredPatch = await apiJson(srv.baseUrl, `/api/exams/${manualTest.id}`, {
      method: 'PATCH',
      token: teacherToken,
      body: {
        status: 'open',
        testConfig: {
          opensAt: new Date(Date.now() - 3600_000).toISOString(),
          closesAt: new Date(Date.now() - 60_000).toISOString()
        }
      }
    });
    assert.equal(expiredPatch.status, 200);
    const expiredSubmit = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: student1Token,
      body: { examId: manualTest.id, accessCode: 'VUX12A1', responses: { mq_1: 0 } }
    });
    assert.equal(expiredSubmit.status, 403);

    // Patch test open with opensAt in the future -> submit blocked 403
    const futurePatch = await apiJson(srv.baseUrl, `/api/exams/${manualTest.id}`, {
      method: 'PATCH',
      token: teacherToken,
      body: {
        status: 'open',
        testConfig: {
          opensAt: new Date(Date.now() + 3600_000).toISOString(),
          closesAt: new Date(Date.now() + 7200_000).toISOString()
        }
      }
    });
    assert.equal(futurePatch.status, 200);
    const futureSubmit = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: student1Token,
      body: { examId: manualTest.id, accessCode: 'VUX12A1', responses: { mq_1: 0 } }
    });
    assert.equal(futureSubmit.status, 403);

    // Teacher test-try on POST /api/attempts is allowed regardless of student gates and doesn't pollute student results
    const teacherTry = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: teacherToken,
      body: { examId: manualTest.id, responses: { mq_1: 0 } }
    });
    assert.equal(teacherTry.status, 201);
    assert.equal(teacherTry.data.solutionsHidden, false);
    assert.ok(teacherTry.data.solutions);

    // Patch test open with valid time window -> student1 submits successfully!
    const validWindowPatch = await apiJson(srv.baseUrl, `/api/exams/${manualTest.id}`, {
      method: 'PATCH',
      token: teacherToken,
      body: {
        status: 'open',
        testConfig: {
          opensAt: new Date(Date.now() - 60_000).toISOString(),
          closesAt: new Date(Date.now() + 3600_000).toISOString()
        }
      }
    });
    assert.equal(validWindowPatch.status, 200);

    // Student attempts to spoof identity in body; server must ignore body.studentId/studentName
    const validSubmit = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: student1Token,
      body: {
        examId: manualTest.id,
        accessCode: 'VUX12A1',
        studentId: 'spoofed_id',
        studentName: 'Hacker Spoofed',
        timeSpentSeconds: 420,
        responses: {
          mq_1: 0,
          mq_2: { a: true, b: false, c: true, d: true },
          mq_3: '300',
          mq_4: { text: 'ΔU = A + Q', selfPoints: 2 }
        }
      }
    });
    assert.equal(validSubmit.status, 201);
    assert.equal(validSubmit.data.attempt.score10, 10);
    assert.equal(validSubmit.data.attempt.studentName, 'Nguyễn Văn An');
    assert.equal(validSubmit.data.attempt.studentClass, '12A1');
    assert.equal(validSubmit.data.attempt.studentCode, 'HS001');
    assert.equal(validSubmit.data.attempt.attemptNumber, 1);
    // showSolutionsAfterSubmit is false -> solutions hidden!
    assert.equal(validSubmit.data.solutionsHidden, true);
    assert.equal(validSubmit.data.solutions, undefined);

    // Second attempt blocked because maxAttempts = 1
    const secondAttempt = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: student1Token,
      body: {
        examId: manualTest.id,
        accessCode: 'VUX12A1',
        responses: { mq_1: 0 }
      }
    });
    assert.equal(secondAttempt.status, 403);

    // Student1's myAttemptCount in state is now 1
    const studentStateAfter = await apiJson(srv.baseUrl, '/api/state', { token: student1Token });
    assert.equal(studentStateAfter.data.exams.find((e) => e.id === manualTest.id).myAttemptCount, 1);
    assert.equal(studentStateAfter.data.testAttempts.length, 1);

    // 11. Lock student1 -> login and submit both return 403
    const lockStudent1 = await apiJson(srv.baseUrl, `/api/teacher/students/${regStudent1.data.user.id}`, {
      method: 'PATCH',
      token: teacherToken,
      body: { locked: true }
    });
    assert.equal(lockStudent1.status, 200);
    assert.equal(lockStudent1.data.student.locked, true);

    const lockedLogin = await apiJson(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'hs_an', password: 'new_pass_an' }
    });
    assert.equal(lockedLogin.status, 403);

    const lockedSubmit = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: student1Token,
      body: { examId: impPracticeExam.id, responses: {} }
    });
    assert.equal(lockedSubmit.status, 403);

    // Unlock student1, update class/code/name, reset password, and test practice submission returns solutions
    const unlockAndEdit = await apiJson(srv.baseUrl, `/api/teacher/students/${regStudent1.data.user.id}`, {
      method: 'PATCH',
      token: teacherToken,
      body: {
        locked: false,
        fullName: 'Nguyễn Văn An (Updated)',
        className: '12A1',
        studentCode: 'HS001-VIP',
        password: 'reset_pass_1'
      }
    });
    assert.equal(unlockAndEdit.status, 200);
    assert.equal(unlockAndEdit.data.student.locked, false);
    assert.equal(unlockAndEdit.data.student.studentCode, 'HS001-VIP');

    const relogin = await apiJson(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'hs_an', password: 'reset_pass_1' }
    });
    assert.equal(relogin.status, 200);
    const practiceSubmit = await apiJson(srv.baseUrl, '/api/attempts', {
      method: 'POST',
      token: relogin.data.token,
      body: {
        examId: impPracticeExam.id,
        responses: {
          [impPracticeExam.questions[0].id]: 0,
          [impPracticeExam.questions[1].id]: '300'
        }
      }
    });
    assert.equal(practiceSubmit.status, 201);
    assert.equal(practiceSubmit.data.solutionsHidden, false);
    assert.ok(practiceSubmit.data.solutions[impPracticeExam.questions[0].id]);

    // 12. Teacher results endpoint shows submitted student identity + missing student (hs_binh in 12A1, NOT hs_cuong in 12A2)
    const resultsRes = await apiJson(srv.baseUrl, `/api/teacher/results?examId=${encodeURIComponent(manualTest.id)}`, {
      token: teacherToken
    });
    assert.equal(resultsRes.status, 200);
    assert.equal(resultsRes.data.results.length, 1);
    const r0 = resultsRes.data.results[0];
    assert.equal(r0.studentId, regStudent1.data.user.id);
    assert.equal(r0.studentName, 'Nguyễn Văn An (Updated)');
    assert.equal(r0.studentClass, '12A1');
    assert.equal(r0.studentCode, 'HS001-VIP');
    assert.equal(r0.username, 'hs_an');
    assert.equal(r0.score10, 10);
    assert.equal(r0.timeSpentSeconds, 420);
    assert.equal(r0.attemptNumber, 1);
    assert.ok(r0.submittedAt);
    assert.equal(r0.items.length, 4);

    assert.equal(resultsRes.data.missingStudents.length, 1);
    assert.equal(resultsRes.data.missingStudents[0].username, 'hs_binh');

    // 13. Teacher schedule run-now & delete student & delete exam
    const schRes = await apiJson(srv.baseUrl, '/api/schedule', {
      method: 'POST',
      token: teacherToken,
      body: { enabled: true, intervalMinutes: 60, levelMode: 'rotate', questionCount: 5 }
    });
    assert.equal(schRes.status, 200);

    const runRes = await apiJson(srv.baseUrl, '/api/schedule/run-now', {
      method: 'POST',
      token: teacherToken
    });
    assert.equal(runRes.status, 201);
    assert.equal(runRes.data.created[0].kind, 'practice');
    assert.equal(runRes.data.created[0].createdByRole, 'system');

    const delStudentRes = await apiJson(srv.baseUrl, `/api/teacher/students/${student2Id}`, {
      method: 'DELETE',
      token: teacherToken
    });
    assert.equal(delStudentRes.status, 200);

    const delExamRes = await apiJson(srv.baseUrl, `/api/exams/${encodeURIComponent(draftTestId)}`, {
      method: 'DELETE',
      token: teacherToken
    });
    assert.equal(delExamRes.status, 200);

    // 14. Path traversal protection intact
    const travRes = await fetch(`${srv.baseUrl}/../package.json`);
    assert.ok(travRes.status === 403 || travRes.status === 200);
    const travText = await travRes.text();
    assert.ok(!travText.includes('"vat-ly-exam-hub"'));
  } finally {
    await srv.close();
  }
});

test('Store migration from legacy store.json & retention isolation (practiceAttempts vs testAttempts, teacher/test exams)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-store-test-'));
  try {
    const storePath = path.join(tmpDir, 'store.json');
    const legacySeed = {
      exams: [
        generateExam({
          title: 'Đề cũ chưa có metadata',
          level: 'cap3',
          format: 'mcq',
          count: 4,
          source: 'Legacy'
        })
      ],
      attempts: [
        {
          id: 'legacy_att_1',
          examId: 'old_exam',
          score10: 8.5,
          submittedAt: '2026-12-01T00:00:00.000Z'
        }
      ],
      schedule: { enabled: false },
      scheduleLogs: [],
      settings: { geminiApiKey: '', customUrls: [] }
    };
    fs.writeFileSync(storePath, JSON.stringify(legacySeed, null, 2), 'utf8');

    const store = new Store(storePath);

    // Legacy attempt migrated to practiceAttempts; legacy exam normalized
    assert.equal(store.data.practiceAttempts.length, 1);
    assert.equal(store.data.practiceAttempts[0].id, 'legacy_att_1');
    assert.equal(store.data.testAttempts.length, 0);
    assert.equal(store.data.exams[0].kind, 'practice');
    assert.equal(store.data.exams[0].status, 'published');
    assert.equal(store.data.exams[0].createdByRole, 'system');

    // Add 3 testAttempts, then flood 350 practiceAttempts -> testAttempts MUST remain intact
    for (let i = 0; i < 3; i++) {
      store.data.testAttempts.unshift({ id: `test_att_${i}`, kind: 'test', score10: 9 });
    }
    for (let i = 0; i < 350; i++) {
      store.data.practiceAttempts.unshift({ id: `prac_att_${i}`, kind: 'practice', score10: 7 });
    }

    // Add 2 protected exams (teacher/test) + 95 auto/periodic exams
    store.data.exams.push({
      id: 'teacher_protected_1',
      title: 'Đề GV giữ lại',
      kind: 'practice',
      status: 'published',
      createdByRole: 'teacher',
      questions: []
    });
    store.data.exams.push({
      id: 'test_protected_2',
      title: 'Bài kiểm tra giữ lại',
      kind: 'test',
      status: 'open',
      createdByRole: 'system',
      questions: []
    });
    for (let i = 0; i < 95; i++) {
      store.data.exams.unshift({
        id: `auto_${i}`,
        title: `Đề tự động ${i}`,
        kind: 'practice',
        status: 'published',
        createdByRole: 'system',
        questions: []
      });
    }
    store.save();

    assert.equal(store.data.practiceAttempts.length, 300);
    assert.equal(store.data.testAttempts.length, 3);
    assert.ok(store.getExam('teacher_protected_1'));
    assert.ok(store.getExam('test_protected_2'));
    const autoCount = store.data.exams.filter((e) => e.createdByRole !== 'teacher' && e.kind !== 'test').length;
    assert.equal(autoCount, 80);

    // Also test scheduler cycle creates normalized practice exams (>= 5/day)
    const schResult = await runScheduledCycle(store, { manual: true });
    assert.equal(schResult.created.length, 5);
    for (const ex of schResult.created) {
      assert.equal(ex.kind, 'practice');
      assert.equal(ex.status, 'published');
      assert.equal(ex.createdByRole, 'system');
    }

    // Also test expired session cleanup
    store.data.sessions.push({
      token: 'expired_tok',
      userId: 'u_1',
      createdAt: '2020-01-01T00:00:00.000Z',
      expiresAt: '2020-01-02T00:00:00.000Z'
    });
    assert.equal(store.getSession('expired_tok'), null);
    assert.equal(store.data.sessions.some((s) => s.token === 'expired_tok'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
