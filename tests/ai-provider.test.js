import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.js';
import { Store, DEFAULT_AI_BASE_URL, DEFAULT_AI_MODEL, normalizeAiProvider } from '../lib/store.js';
import {
  generateExamWithAI,
  generateExamWithGemini,
  resolveOpenAiChatCompletionsUrl,
  resolveOpenAiModelsUrl,
  validateAndNormalizeAiBaseUrl
} from '../lib/ai-generator.js';
import { parseAiExamPayload, parseGeminiExamPayload } from '../public/ai-helper.js';
import { handleMiniAppLocalRequest } from '../public/vux-miniapp-local.js';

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

function withMockWindowAntiGem(permissionsMap, fn) {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const requested = [];
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      AntiGem: {
        permissions: {
          request: async (perm) => {
            requested.push(perm);
            return permissionsMap[perm] ?? 'granted';
          }
        }
      }
    }
  });
  return Promise.resolve()
    .then(() => fn(requested))
    .finally(() => {
      if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
      else delete globalThis.window;
    });
}

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-ai-srv-'));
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

function startMockOpenAiServer(handler) {
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks).toString('utf8');
    let body = null;
    try {
      body = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      body = rawBody;
    }
    await handler({ req, res, method: req.method, url: req.url, headers: req.headers, body });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r()))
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

test('ai-helper parseGeminiExamPayload & parseAiExamPayload handle fences, padding, LaTeX brackets, and {questions}/{items}', () => {
  assert.equal(parseAiExamPayload, parseGeminiExamPayload);

  // 1. Markdown fence with leading and trailing prose
  const fencedWithProse = String.raw`Dưới đây là đề thi Vật lí [Phần I] chuẩn [1, 2]:
` + '```json\n' + JSON.stringify([
    {
      format: 'mcq',
      question: 'Công thức tính lực đàn hồi với $x \\in [-A, A]$ là gì?',
      choices: ['$F = -kx$', '$F = kx^2$', '$F = m/x$', '$F = k/x$'],
      answerIndex: 0,
      solution: 'Theo định luật Hooke.'
    }
  ], null, 2) + '\n```\nChúc các em làm bài tốt!';
  const exam1 = parseAiExamPayload({ rawText: fencedWithProse, level: 'cap3', topicDesc: 'Dao động', format: 'mcq' });
  assert.equal(exam1.questions.length, 1);
  assert.equal(exam1.questions[0].format, 'mcq');
  assert.equal(exam1.questions[0].answerIndex, 0);
  assert.ok(exam1.questions[0].prompt.includes('[-A, A]'));

  // 2. Unfenced array surrounded by prose and unrelated brackets
  const paddedArray = `Ghi chú [tham khảo]: đây là 1 câu trả lời ngắn:
[
  { "format": "short", "question": "Nhiệt độ 27°C theo thang Kelvin?", "answerValue": 300, "unit": "K" }
]
[Hết đề]`;
  const exam2 = parseGeminiExamPayload({ rawText: paddedArray, level: 'cap3', topicDesc: 'Nhiệt', format: 'short' });
  assert.equal(exam2.questions.length, 1);
  assert.equal(exam2.questions[0].format, 'short');
  assert.equal(exam2.questions[0].answerValue, 300);

  // 3. Object wrapper { questions: [...] } inside plain ``` fence
  const wrappedQuestions = `Đây là JSON:\n\`\`\`\n${JSON.stringify({
    questions: [
      {
        format: 'tf2025',
        question: 'Xét khí lí tưởng:',
        statements: [
          { label: 'a', text: 'Ý a', isTrue: true },
          { label: 'b', text: 'Ý b', isTrue: 'false' },
          { label: 'c', text: 'Ý c', isTrue: true },
          { label: 'd', text: 'Ý d', isTrue: false }
        ]
      }
    ]
  })}\n\`\`\``;
  const exam3 = parseAiExamPayload({ rawText: wrappedQuestions, level: 'cap3', topicDesc: 'Khí', format: 'thpt2025' });
  assert.equal(exam3.scoringMode, 'moet2025');
  assert.equal(exam3.questions[0].format, 'tf2025');
  assert.deepEqual(
    exam3.questions[0].statements.map((s) => s.isTrue),
    [true, false, true, false]
  );

  // 4. Object wrapper { items: [...] } with prose
  const wrappedItems = `Kết quả: ${JSON.stringify({
    items: [{ format: 'mcq', question: 'Đơn vị từ thông?', choices: ['Wb', 'T', 'V', 'A'], answerIndex: 'A' }]
  })}`;
  const exam4 = parseAiExamPayload({ rawText: wrappedItems, level: 'cap3', topicDesc: 'Từ trường', format: 'mcq' });
  assert.equal(exam4.questions.length, 1);
  assert.equal(exam4.questions[0].answerIndex, 0);

  // 5. Invalid payload throws
  assert.throws(() => parseAiExamPayload({ rawText: 'Không có JSON nào ở đây cả' }));
  assert.throws(() => parseAiExamPayload({ rawText: '{"questions": []}' }));
  assert.throws(() => parseAiExamPayload({ rawText: 'Thang điểm [1, 2, 3]' }));
});

test('Store defaults, freellmapi normalization, env fallback (only when unset in store), and no key leakage', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-store-ai-'));
  const prevEnv = {
    VUX_AI_PROVIDER: process.env.VUX_AI_PROVIDER,
    VUX_AI_BASE_URL: process.env.VUX_AI_BASE_URL,
    VUX_AI_API_KEY: process.env.VUX_AI_API_KEY,
    VUX_AI_MODEL: process.env.VUX_AI_MODEL
  };

  try {
    // 1. Clean defaults when no env vars
    delete process.env.VUX_AI_PROVIDER;
    delete process.env.VUX_AI_BASE_URL;
    delete process.env.VUX_AI_API_KEY;
    delete process.env.VUX_AI_MODEL;

    const s1 = new Store(path.join(tmpDir, 's1.json'));
    const ts1 = s1.getTeacherSettings();
    assert.equal(ts1.aiProvider, 'gemini');
    assert.equal(ts1.aiBaseUrl, DEFAULT_AI_BASE_URL);
    assert.equal(ts1.aiModel, DEFAULT_AI_MODEL);
    assert.equal(ts1.hasAiApiKey, false);
    assert.equal(ts1.aiKeyHint, '');
    assert.equal('aiApiKey' in ts1, false);
    assert.equal('geminiApiKey' in ts1, false);

    // 2. Legacy store without AI settings picks up VUX_AI_* env vars and normalizes freellmapi -> openai
    const legacyPath = path.join(tmpDir, 's2.json');
    fs.writeFileSync(
      legacyPath,
      JSON.stringify({ exams: [], attempts: [], schedule: {}, scheduleLogs: [], settings: { geminiApiKey: '', customUrls: [] } }),
      'utf8'
    );
    process.env.VUX_AI_PROVIDER = 'freellmapi';
    process.env.VUX_AI_BASE_URL = 'http://127.0.0.1:4100/v1';
    process.env.VUX_AI_API_KEY = 'env-secret-key-9876';
    process.env.VUX_AI_MODEL = 'qwen-plus';

    const s2 = new Store(legacyPath);
    assert.equal(s2.data.settings.aiProvider, 'openai');
    assert.equal(s2.data.settings.aiBaseUrl, 'http://127.0.0.1:4100/v1');
    assert.equal(s2.data.settings.aiApiKey, 'env-secret-key-9876');
    assert.equal(s2.data.settings.aiModel, 'qwen-plus');

    const ts2 = s2.getTeacherSettings();
    assert.equal(ts2.aiProvider, 'openai');
    assert.equal(ts2.hasAiApiKey, true);
    assert.equal(ts2.aiKeyHint, '...9876');
    assert.ok(!JSON.stringify(ts2).includes('env-secret-key-9876'));
    assert.ok(!JSON.stringify(s2.getTeacherState()).includes('env-secret-key-9876'));

    // 3. Explicit store values override env vars and normalize freellmapi
    const explicitPath = path.join(tmpDir, 's3.json');
    fs.writeFileSync(
      explicitPath,
      JSON.stringify({
        exams: [],
        settings: {
          geminiApiKey: 'gem-secret-1111',
          aiProvider: 'freellmapi',
          aiBaseUrl: 'http://localhost:3001/v1',
          aiApiKey: 'store-secret-2222',
          aiModel: 'auto',
          customUrls: []
        }
      }),
      'utf8'
    );
    const s3 = new Store(explicitPath);
    assert.equal(s3.data.settings.aiProvider, 'openai');
    assert.equal(s3.data.settings.aiBaseUrl, 'http://localhost:3001/v1');
    assert.equal(s3.data.settings.aiApiKey, 'store-secret-2222');
    assert.equal(s3.data.settings.aiModel, 'auto');
    assert.equal(normalizeAiProvider('FreeLLMAPI'), 'openai');
    assert.equal(normalizeAiProvider('gemini'), 'gemini');
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ai-generator URL validation, /chat/completions & /models normalization, OpenAI-compatible & Gemini execution', async () => {
  assert.equal(validateAndNormalizeAiBaseUrl('http://localhost:3001/v1/'), 'http://localhost:3001/v1');
  assert.equal(resolveOpenAiChatCompletionsUrl('http://localhost:3001/v1'), 'http://localhost:3001/v1/chat/completions');
  assert.equal(resolveOpenAiChatCompletionsUrl('http://localhost:3001'), 'http://localhost:3001/v1/chat/completions');
  assert.equal(resolveOpenAiChatCompletionsUrl('http://localhost:3001/v1/chat/completions'), 'http://localhost:3001/v1/chat/completions');
  assert.equal(resolveOpenAiModelsUrl('http://localhost:3001/v1'), 'http://localhost:3001/v1/models');
  assert.equal(resolveOpenAiModelsUrl('http://localhost:3001'), 'http://localhost:3001/v1/models');

  for (const badUrl of ['', 'ftp://localhost:3001/v1', 'javascript:alert(1)', 'not-a-url', 'file:///etc/passwd']) {
    assert.throws(() => validateAndNormalizeAiBaseUrl(badUrl));
  }

  // Verify generateExamWithGemini missing key error backwards compatibility
  await assert.rejects(() => generateExamWithGemini({ apiKey: '' }), /Gemini API Key/);

  const seenRequests = [];
  let autoDrawCount = 0;
  const mockSrv = await startMockOpenAiServer(({ method, url, headers, body, res }) => {
    seenRequests.push({ method, url, headers, body });
    if (url === '/v1/chat/completions' && method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      // Return array parts content for test 1, string fenced content for test 2, and non-JSON -> JSON retry for test 3
      const useParts = body?.model === 'parts-model';
      const isRetryModel = body?.model === 'auto' && body?.messages?.[1]?.content?.includes('Dao động cơ retry');
      const jsonContent = JSON.stringify({
        questions: [
          {
            format: 'mcq',
            question: 'Đơn vị của công cơ học là gì?',
            choices: ['Joule (J)', 'Watt (W)', 'Newton (N)', 'Pascal (Pa)'],
            answerIndex: 0,
            solution: 'Công có đơn vị là Joule.'
          }
        ]
      });
      let content;
      if (isRetryModel) {
        autoDrawCount += 1;
        content = autoDrawCount === 1 ? 'Safety: Safe' : jsonContent;
      } else {
        content = useParts
          ? [{ type: 'text', text: `\`\`\`json\n${jsonContent}\n\`\`\`` }]
          : `Đây là đề:\n\`\`\`json\n${jsonContent}\n\`\`\``;
      }
      res.end(
        JSON.stringify({
          id: 'chatcmpl-test',
          choices: [
            {
              message: {
                role: 'assistant',
                content
              }
            }
          ]
        })
      );
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  try {
    // 1. Base URL without /v1 (should auto-normalize to /v1/chat/completions) + array parts content
    const examA = await generateExamWithAI({
      provider: 'openai',
      apiKey: 'mock-openai-key-1234',
      baseUrl: mockSrv.baseUrl,
      model: 'parts-model',
      level: 'cap3',
      topicDesc: 'Cơ năng',
      format: 'mcq',
      count: 1
    });
    assert.equal(examA.questions.length, 1);
    assert.equal(examA.questions[0].answerIndex, 0);
    assert.equal(seenRequests[0].url, '/v1/chat/completions');
    assert.equal(seenRequests[0].headers.authorization, 'Bearer mock-openai-key-1234');

    // 2. Base URL with /v1 + 'freellmapi' alias + string content
    const examB = await generateExamWithAI({
      provider: 'freellmapi',
      apiKey: 'mock-openai-key-5678',
      baseUrl: `${mockSrv.baseUrl}/v1`,
      model: 'auto',
      level: 'cap3',
      topicDesc: 'Công cơ học',
      format: 'mcq',
      count: 1
    });
    assert.equal(examB.questions.length, 1);
    assert.equal(seenRequests[1].url, '/v1/chat/completions');
    assert.equal(seenRequests[1].body.model, 'auto');
    assert.equal(seenRequests[1].headers.authorization, 'Bearer mock-openai-key-5678');

    // 3. model='auto' retries once on non-JSON prose (e.g. guard output) and succeeds on retry
    const examC = await generateExamWithAI({
      provider: 'openai',
      apiKey: 'mock-openai-key-retry',
      baseUrl: `${mockSrv.baseUrl}/v1`,
      model: 'auto',
      level: 'cap3',
      topicDesc: 'Dao động cơ retry',
      format: 'mcq',
      count: 1
    });
    assert.equal(examC.questions.length, 1);
    assert.equal(autoDrawCount, 2);
  } finally {
    await mockSrv.close();
  }
});

test('Server endpoints: /api/settings, /api/settings/ai-test, /api/exams/ai-generate with FreeLLMAPI/OpenAI + no key leak', async () => {
  const seenUpstream = [];
  const mockAi = await startMockOpenAiServer(({ method, url, headers, body, res }) => {
    seenUpstream.push({ method, url, headers, body });
    if (headers.authorization !== 'Bearer mock-free-key-9988') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Unauthorized for token ${headers.authorization || 'none'}` }));
      return;
    }
    if (url === '/v1/models' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          object: 'list',
          data: [{ id: 'auto' }, { id: 'gemini-2.5-flash' }, { id: 'gpt-4o-mini' }]
        })
      );
      return;
    }
    if (url === '/v1/chat/completions' && method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify([
                  {
                    format: 'mcq',
                    question: 'Tần số góc dao động điều hòa con lắc lò xo là?',
                    choices: ['$\\omega = \\sqrt{k/m}$', '$\\omega = \\sqrt{m/k}$', '$\\omega = 2\\pi\\sqrt{k/m}$', '$\\omega = k/m$'],
                    answerIndex: 0,
                    solution: 'Công thức chuẩn $\\omega = \\sqrt{k/m}$.'
                  }
                ])
              }
            }
          ]
        })
      );
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  const srv = await startTestServer();
  try {
    // Setup teacher & student
    const setupTeacher = await apiJson(srv.baseUrl, '/api/auth/setup-teacher', {
      method: 'POST',
      body: { username: 'gv_ai', fullName: 'Cô AI', password: 'teacher_ai_pass' }
    });
    assert.equal(setupTeacher.status, 201);
    const teacherToken = setupTeacher.data.token;

    const regStudent = await apiJson(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'hs_ai', password: 'student_ai_pass', fullName: 'Học sinh AI', className: '12A1' }
    });
    assert.equal(regStudent.status, 201);
    const studentToken = regStudent.data.token;

    // 1. Validation errors on POST /api/settings
    const badProvider = await apiJson(srv.baseUrl, '/api/settings', {
      method: 'POST',
      token: teacherToken,
      body: { aiProvider: 'unknown_provider' }
    });
    assert.equal(badProvider.status, 400);

    const badUrl = await apiJson(srv.baseUrl, '/api/settings', {
      method: 'POST',
      token: teacherToken,
      body: { aiBaseUrl: 'ftp://localhost:3001/v1' }
    });
    assert.equal(badUrl.status, 400);

    // 2. Save FreeLLMAPI settings (normalizing freellmapi -> openai) and verify no raw key leak
    const saveOpenAi = await apiJson(srv.baseUrl, '/api/settings', {
      method: 'POST',
      token: teacherToken,
      body: {
        aiProvider: 'freellmapi',
        aiBaseUrl: `${mockAi.baseUrl}/v1/`,
        aiModel: 'auto',
        aiApiKey: 'mock-free-key-9988'
      }
    });
    assert.equal(saveOpenAi.status, 200);
    assert.equal(saveOpenAi.data.aiProvider, 'openai');
    assert.equal(saveOpenAi.data.aiBaseUrl, `${mockAi.baseUrl}/v1`);
    assert.equal(saveOpenAi.data.aiModel, 'auto');
    assert.equal(saveOpenAi.data.hasAiApiKey, true);
    assert.equal(saveOpenAi.data.aiKeyHint, '...9988');
    assert.ok(!JSON.stringify(saveOpenAi.data).includes('mock-free-key-9988'));

    // 3. Updating other settings with empty/omitted aiApiKey preserves existing key
    const updateModelOnly = await apiJson(srv.baseUrl, '/api/settings', {
      method: 'POST',
      token: teacherToken,
      body: { aiModel: 'gpt-4o-mini', aiApiKey: '' }
    });
    assert.equal(updateModelOnly.status, 200);
    assert.equal(updateModelOnly.data.aiModel, 'gpt-4o-mini');
    assert.equal(updateModelOnly.data.hasAiApiKey, true);
    assert.equal(updateModelOnly.data.aiKeyHint, '...9988');

    // Reset aiModel back to auto
    await apiJson(srv.baseUrl, '/api/settings', {
      method: 'POST',
      token: teacherToken,
      body: { aiModel: 'auto' }
    });

    // 4. POST /api/settings/ai-test with saved OpenAI config
    const testSaved = await apiJson(srv.baseUrl, '/api/settings/ai-test', {
      method: 'POST',
      token: teacherToken,
      body: {}
    });
    assert.equal(testSaved.status, 200);
    assert.equal(testSaved.data.ok, true);
    assert.equal(testSaved.data.provider, 'openai');
    assert.equal(testSaved.data.modelCount, 3);
    assert.deepEqual(testSaved.data.models, ['auto', 'gemini-2.5-flash', 'gpt-4o-mini']);
    assert.ok(!JSON.stringify(testSaved.data).includes('mock-free-key-9988'));

    // 5. POST /api/settings/ai-test with wrong key override redacts secret in error
    const testBadKey = await apiJson(srv.baseUrl, '/api/settings/ai-test', {
      method: 'POST',
      token: teacherToken,
      body: { aiProvider: 'openai', aiBaseUrl: mockAi.baseUrl, aiApiKey: 'wrong-secret-key-xyz' }
    });
    assert.ok(testBadKey.status >= 400);
    assert.ok(!JSON.stringify(testBadKey.data).includes('wrong-secret-key-xyz'));

    // 6. POST /api/settings/ai-test for Gemini (fails without key, succeeds with key override)
    const testGemEmpty = await apiJson(srv.baseUrl, '/api/settings/ai-test', {
      method: 'POST',
      token: teacherToken,
      body: { provider: 'gemini' }
    });
    assert.equal(testGemEmpty.status, 400);

    const testGemOverride = await apiJson(srv.baseUrl, '/api/settings/ai-test', {
      method: 'POST',
      token: teacherToken,
      body: { provider: 'gemini', geminiApiKey: 'AIzaOverrideKey7777' }
    });
    assert.equal(testGemOverride.status, 200);
    assert.equal(testGemOverride.data.ok, true);
    assert.equal(testGemOverride.data.provider, 'gemini');
    assert.ok(!JSON.stringify(testGemOverride.data).includes('AIzaOverrideKey7777'));

    // 7. POST /api/exams/ai-generate using saved FreeLLMAPI settings
    const genRes = await apiJson(srv.baseUrl, '/api/exams/ai-generate', {
      method: 'POST',
      token: teacherToken,
      body: { level: 'cap3', topicDesc: 'Dao động điều hòa', format: 'mcq', count: 1 }
    });
    assert.equal(genRes.status, 201);
    assert.equal(genRes.data.exam.questions.length, 1);
    assert.equal(genRes.data.exam.questions[0].answerIndex, 0);

    // Student state sees sanitized exam (no answers) and no settings/keys
    const studentState = await apiJson(srv.baseUrl, '/api/state', { token: studentToken });
    assert.equal(studentState.status, 200);
    assert.equal(studentState.data.settings, undefined);
    assert.ok(!JSON.stringify(studentState.data).includes('mock-free-key-9988'));
    assert.ok(!JSON.stringify(studentState.data).includes('9988'));
    const studentViewExam = studentState.data.exams.find((e) => e.id === genRes.data.exam.id);
    assert.ok(studentViewExam);
    assert.equal('answerIndex' in studentViewExam.questions[0], false);

    // 8. clearAiApiKey === true clears the saved key
    const cleared = await apiJson(srv.baseUrl, '/api/settings', {
      method: 'POST',
      token: teacherToken,
      body: { clearAiApiKey: true }
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.hasAiApiKey, false);
    assert.equal(cleared.data.aiKeyHint, '');
    assert.ok(seenUpstream.some((r) => r.url === '/v1/models'));
    assert.ok(seenUpstream.some((r) => r.url === '/v1/chat/completions'));
  } finally {
    await srv.close();
    await mockAi.close();
  }
});

test('MiniApp Offline Parity: FreeLLMAPI/OpenAI & Gemini settings, /api/settings/ai-test, /api/exams/ai-generate, RBAC & AntiGem permissions', async () => {
  const seenUpstream = [];
  const mockAi = await startMockOpenAiServer(({ method, url, headers, body, res }) => {
    seenUpstream.push({ method, url, headers, body });
    if (headers.authorization !== 'Bearer mini-free-key-9988') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Unauthorized token ${headers.authorization || 'none'}` }));
      return;
    }
    if (url === '/v1/models' && method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          object: 'list',
          data: [{ id: 'auto' }, { id: 'gemini-2.5-flash' }, { id: 'gpt-4o-mini' }]
        })
      );
      return;
    }
    if (url === '/v1/chat/completions' && method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify([
                  {
                    format: 'mcq',
                    question: 'Chu kì dao động con lắc đơn chiều dài $\\ell$ là?',
                    choices: ['$T = 2\\pi\\sqrt{\\ell/g}$', '$T = 2\\pi\\sqrt{g/\\ell}$', '$T = \\sqrt{\\ell/g}$', '$T = 2\\pi\\ell/g$'],
                    answerIndex: 0,
                    solution: 'Công thức chuẩn $T = 2\\pi\\sqrt{\\ell/g}$.'
                  }
                ])
              }
            }
          ]
        })
      );
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  try {
    await withMockLocalStorage(async () => {
      const teacher = await handleMiniAppLocalRequest('POST', '/api/auth/setup-teacher', {
        username: 'gv_mini_ai',
        fullName: 'GV Mini AI',
        password: 'mini_ai_pass_123'
      });
      const tToken = teacher.token;

      const student = await handleMiniAppLocalRequest('POST', '/api/auth/register', {
        username: 'hs_mini_ai',
        password: 'stu_ai_pass_123',
        fullName: 'HS Mini AI',
        className: '12A2'
      });
      const sToken = student.token;

      // 1. Student RBAC on AI endpoints
      for (const [m, ep, body] of [
        ['POST', '/api/settings', { aiProvider: 'openai', aiApiKey: 'blocked' }],
        ['POST', '/api/settings/ai-test', {}],
        ['POST', '/api/exams/ai-generate', { topicDesc: 'Nhiệt' }]
      ]) {
        await assert.rejects(
          () => handleMiniAppLocalRequest(m, ep, body, sToken),
          (err) => err.status === 403
        );
      }

      // 2. Save FreeLLMAPI & Gemini keys, preserve keys on empty string update
      const saved = await handleMiniAppLocalRequest(
        'POST',
        '/api/settings',
        {
          aiProvider: 'freellmapi',
          aiBaseUrl: `${mockAi.baseUrl}/v1/`,
          aiModel: 'auto',
          aiApiKey: 'mini-free-key-9988',
          geminiApiKey: 'AIzaMiniGem1122'
        },
        tToken
      );
      assert.equal(saved.aiProvider, 'openai');
      assert.equal(saved.aiBaseUrl, `${mockAi.baseUrl}/v1`);
      assert.equal(saved.aiModel, 'auto');
      assert.equal(saved.hasAiApiKey, true);
      assert.equal(saved.aiKeyHint, '...9988');
      assert.equal(saved.hasGeminiApiKey, true);
      assert.equal(saved.geminiKeyHint, '...1122');
      assert.ok(!JSON.stringify(saved).includes('mini-free-key-9988'));
      assert.ok(!JSON.stringify(saved).includes('AIzaMiniGem1122'));

      const preserved = await handleMiniAppLocalRequest(
        'POST',
        '/api/settings',
        { aiModel: 'gpt-4o-mini', aiApiKey: '', geminiApiKey: '' },
        tToken
      );
      assert.equal(preserved.aiModel, 'gpt-4o-mini');
      assert.equal(preserved.hasAiApiKey, true);
      assert.equal(preserved.aiKeyHint, '...9988');
      assert.equal(preserved.hasGeminiApiKey, true);
      assert.equal(preserved.geminiKeyHint, '...1122');

      await handleMiniAppLocalRequest('POST', '/api/settings', { aiModel: 'auto' }, tToken);

      const teacherState = await handleMiniAppLocalRequest('GET', '/api/state', null, tToken);
      assert.equal(teacherState.settings.aiProvider, 'openai');
      assert.equal(teacherState.settings.hasAiApiKey, true);
      assert.ok(!JSON.stringify(teacherState).includes('mini-free-key-9988'));

      // 3. Test AI connection with AntiGem network + localhost permission enforcement
      await withMockWindowAntiGem({ network: 'granted', localhost: 'granted' }, async (requested) => {
        const testRes = await handleMiniAppLocalRequest('POST', '/api/settings/ai-test', {}, tToken);
        assert.equal(testRes.ok, true);
        assert.equal(testRes.provider, 'openai');
        assert.equal(testRes.modelCount, 3);
        assert.deepEqual(testRes.models, ['auto', 'gemini-2.5-flash', 'gpt-4o-mini']);
        assert.ok(requested.includes('network'));
        assert.ok(requested.includes('localhost'));
      });

      await withMockWindowAntiGem({ network: 'granted', localhost: 'denied' }, async () => {
        await assert.rejects(
          () => handleMiniAppLocalRequest('POST', '/api/settings/ai-test', {}, tToken),
          (err) => err.status === 403
        );
        await assert.rejects(
          () => handleMiniAppLocalRequest('POST', '/api/exams/ai-generate', { topicDesc: 'Dao động' }, tToken),
          (err) => err.status === 403
        );
      });

      // 4. Secret redaction on 401 & Gemini test override
      await assert.rejects(
        () =>
          handleMiniAppLocalRequest(
            'POST',
            '/api/settings/ai-test',
            { aiProvider: 'openai', aiBaseUrl: mockAi.baseUrl, aiApiKey: 'wrong-mini-key-xyz' },
            tToken
          ),
        (err) => err.status >= 400 && !err.message.includes('wrong-mini-key-xyz')
      );

      const gemOverride = await handleMiniAppLocalRequest(
        'POST',
        '/api/settings/ai-test',
        { provider: 'gemini', geminiApiKey: 'AIzaOverrideMini7777' },
        tToken
      );
      assert.equal(gemOverride.ok, true);
      assert.equal(gemOverride.provider, 'gemini');
      assert.ok(!JSON.stringify(gemOverride).includes('AIzaOverrideMini7777'));

      // 5. Generate practice & test exams via OpenAI-compatible endpoint
      const pracGen = await handleMiniAppLocalRequest(
        'POST',
        '/api/exams/ai-generate',
        { level: 'cap3', topicDesc: 'Con lắc đơn', format: 'mcq', count: 1, kind: 'practice' },
        tToken
      );
      assert.equal(pracGen.exam.kind, 'practice');
      assert.equal(pracGen.exam.questions.length, 1);
      assert.equal(pracGen.exam.questions[0].answerIndex, 0);

      const testGen = await handleMiniAppLocalRequest(
        'POST',
        '/api/exams/ai-generate',
        { level: 'cap3', topicDesc: 'Con lắc đơn KT', format: 'mcq', count: 1, kind: 'test' },
        tToken
      );
      assert.equal(testGen.exam.kind, 'test');
      assert.equal(testGen.exam.status, 'open');
      assert.equal(testGen.exam.testConfig.maxAttempts, 1);

      const stuState = await handleMiniAppLocalRequest('GET', '/api/state', null, sToken);
      assert.equal(stuState.settings, undefined);
      assert.ok(!JSON.stringify(stuState).includes('mini-free-key-9988'));
      const stuTest = stuState.exams.find((e) => e.id === testGen.exam.id);
      assert.ok(stuTest);
      assert.equal('answerIndex' in stuTest.questions[0], false);

      // 6. Clear keys explicitly
      const afterClearAi = await handleMiniAppLocalRequest(
        'POST',
        '/api/settings',
        { clearAiApiKey: true },
        tToken
      );
      assert.equal(afterClearAi.hasAiApiKey, false);
      assert.equal(afterClearAi.aiKeyHint, '');
      assert.equal(afterClearAi.hasGeminiApiKey, true);

      const afterClearGem = await handleMiniAppLocalRequest(
        'POST',
        '/api/settings',
        { clearGeminiApiKey: true },
        tToken
      );
      assert.equal(afterClearGem.hasGeminiApiKey, false);
      assert.equal(afterClearGem.geminiKeyHint, '');
      assert.ok(seenUpstream.some((r) => r.url === '/v1/models'));
      assert.ok(seenUpstream.some((r) => r.url === '/v1/chat/completions'));
    });
  } finally {
    await mockAi.close();
  }
});
