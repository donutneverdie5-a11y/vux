/**
 * Vux — Offline Local Runtime Store & Auth Adapter for AntiGem Mini App (1-device mode).
 * Mirrors the Node.js server REST API contracts without hardcoding any passwords or credentials.
 */

import {
  MIN_DAILY_EXAMS,
  clampDailyScheduleConfig,
  countDailyGeneratedExams,
  generateDailyExamBatch,
  generateExam,
  getVietnamDateKey,
  upsertCuratedWebExams
} from './physics-engine.js';
import { fetchOnlineExam } from './online-fetcher.js';
import { parseExamText } from './text-parser.js';
import {
  DEFAULT_AI_PROVIDER,
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  normalizeAiProvider,
  formatAiKeyHint,
  redactSecret,
  validateAndNormalizeAiBaseUrl,
  resolveOpenAiChatCompletionsUrl,
  resolveOpenAiModelsUrl,
  extractOpenAiMessageContent,
  buildGeminiPhysicsPrompt,
  parseGeminiExamPayload
} from './ai-helper.js';
import { gradeExam, gradeQuestion, parseNumericInput } from './exam-grader.js';
import {
  decodeShareExamPackage,
  extractAndDecodeResultReceipts,
  sha256HexShare
} from './share-codec.js';
import { MAX_IMPORT_STUDENTS, prepareBulkStudents } from './student-excel.js';

export const MINIAPP_STORAGE_KEY = 'vatly_exam_hub_state_v1';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const VALID_EXAM_KINDS = new Set(['practice', 'test']);
const VALID_EXAM_STATUSES = new Set(['published', 'open', 'closed', 'draft']);
const MAX_AUTO_EXAMS = 80;
const MAX_PRACTICE_ATTEMPTS = 300;
const MAX_TEST_ATTEMPTS = 2000;
const MAX_SCHEDULE_LOGS = 50;

const SECRET_QUESTION_KEYS = new Set([
  'answerIndex',
  'correctIndex',
  'answer',
  'answerValue',
  'answerDisplay',
  'tolerance',
  'solution',
  'explanation',
  'rubric',
  'correctAnswer',
  'expectedAnswer',
  'key'
]);

const DEFAULT_SCHEDULE = {
  enabled: true,
  intervalMinutes: 1440,
  preset: 'daily',
  levelMode: 'rotate',
  format: 'mixed',
  questionCount: 10,
  examsPerRun: MIN_DAILY_EXAMS,
  minDailyExams: MIN_DAILY_EXAMS,
  lastDailyQuotaDate: null,
  includeOnlineFetch: false,
  onlineSourceId: 'vmlu-vi',
  rotateIndex: 0,
  lastRunAt: null,
  nextRunAt: null
};

class LocalHttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Portable SHA-256 & Random Helpers (works in any WebView / HTTP / Node)
// ---------------------------------------------------------------------------
function sha256Hex(asciiInput) {
  const bytes = new TextEncoder().encode(String(asciiInput));
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H, (v) => v.toString(16).padStart(8, '0')).join('');
}

function randomHex(byteCount = 16) {
  const arr = new Uint8Array(byteCount);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < byteCount; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hashPasswordLocal(password) {
  const salt = randomHex(16);
  let digest = sha256Hex(`${salt}:${String(password)}`);
  for (let i = 0; i < 64; i++) {
    digest = sha256Hex(`${digest}:${salt}:${i}`);
  }
  return { passwordSalt: salt, passwordHash: digest };
}

function verifyPasswordLocal(password, salt, expectedHash) {
  if (typeof password !== 'string' || !password || !salt || !expectedHash) return false;
  let digest = sha256Hex(`${salt}:${password}`);
  for (let i = 0; i < 64; i++) {
    digest = sha256Hex(`${digest}:${salt}:${i}`);
  }
  if (digest.length !== String(expectedHash).length) return false;
  let diff = 0;
  for (let i = 0; i < digest.length; i++) {
    diff |= digest.charCodeAt(i) ^ String(expectedHash).charCodeAt(i);
  }
  return diff === 0;
}

// ---------------------------------------------------------------------------
// Metadata, Sanitization & Validation Helpers
// ---------------------------------------------------------------------------
function normalizeIsoOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function normalizeAllowedClasses(raw) {
  if (Array.isArray(raw)) return raw.map((c) => String(c ?? '').trim()).filter(Boolean);
  if (typeof raw === 'string') return raw.split(',').map((c) => c.trim()).filter(Boolean);
  return [];
}

function normalizeTestConfig(rawConfig = {}, kind = 'practice') {
  const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const defaultMaxAttempts = kind === 'test' ? 1 : 0;
  const parsedMax = Number(cfg.maxAttempts);
  const maxAttempts =
    cfg.maxAttempts !== undefined && cfg.maxAttempts !== null && cfg.maxAttempts !== '' && Number.isFinite(parsedMax)
      ? Math.max(0, Math.floor(parsedMax))
      : defaultMaxAttempts;
  return {
    maxAttempts,
    opensAt: normalizeIsoOrNull(cfg.opensAt),
    closesAt: normalizeIsoOrNull(cfg.closesAt),
    allowedClasses: normalizeAllowedClasses(cfg.allowedClasses),
    accessCode: String(cfg.accessCode ?? '').trim(),
    accessCodeHash: String(cfg.accessCodeHash ?? '').trim(),
    showSolutionsAfterSubmit: typeof cfg.showSolutionsAfterSubmit === 'boolean' ? cfg.showSolutionsAfterSubmit : true
  };
}

function normalizeExamMetadata(exam, defaults = {}) {
  const kind = VALID_EXAM_KINDS.has(exam?.kind)
    ? exam.kind
    : VALID_EXAM_KINDS.has(defaults.kind)
      ? defaults.kind
      : 'practice';
  const defaultStatus = kind === 'test' ? 'open' : 'published';
  const status = VALID_EXAM_STATUSES.has(exam?.status)
    ? exam.status
    : VALID_EXAM_STATUSES.has(defaults.status)
      ? defaults.status
      : defaultStatus;
  const createdByRole =
    exam?.createdByRole === 'teacher' || defaults.createdByRole === 'teacher' ? 'teacher' : 'system';
  const rawCreator = exam?.createdBy ?? defaults.createdBy ?? null;
  const createdBy =
    rawCreator && typeof rawCreator === 'object' && rawCreator.id
      ? {
          id: String(rawCreator.id),
          username: String(rawCreator.username || ''),
          fullName: String(rawCreator.fullName || '')
        }
      : null;

  return {
    ...exam,
    kind,
    status,
    createdBy,
    createdByRole,
    testConfig: normalizeTestConfig(exam?.testConfig ?? defaults.testConfig, kind)
  };
}

function sanitizeUser(user) {
  if (!user || typeof user !== 'object') return null;
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName || '',
    className: user.className || '',
    schoolName: user.schoolName || '',
    studentCode: user.studentCode || '',
    role: user.role === 'teacher' ? 'teacher' : 'student',
    locked: Boolean(user.locked),
    createdAt: user.createdAt || null
  };
}

function sanitizeExamForStudent(exam) {
  if (!exam || typeof exam !== 'object') return null;
  const norm = normalizeExamMetadata(exam);
  const { accessCode, accessCodeHash, ...safeTestConfig } = norm.testConfig;
  const sanitizedQuestions = Array.isArray(norm.questions)
    ? norm.questions.map((q) => {
        if (!q || typeof q !== 'object') return q;
        const cleanQ = {};
        for (const [k, v] of Object.entries(q)) {
          if (SECRET_QUESTION_KEYS.has(k)) continue;
          if (k === 'choices' && Array.isArray(v)) {
            cleanQ.choices = [...v];
          } else if (k === 'statements' && Array.isArray(v)) {
            cleanQ.statements = v.map((st, idx) => ({
              label: st?.label || ['a', 'b', 'c', 'd'][idx] || String(idx + 1),
              text: String(st?.text ?? '')
            }));
          } else {
            cleanQ[k] = v;
          }
        }
        return cleanQ;
      })
    : [];

  return {
    ...norm,
    testConfig: {
      ...safeTestConfig,
      hasAccessCode: Boolean(accessCode || accessCodeHash)
    },
    questions: sanitizedQuestions
  };
}

function isClassAllowedForStudent(allowedClasses = [], studentClass = '') {
  if (!Array.isArray(allowedClasses) || allowedClasses.length === 0) return true;
  const normalizedStudentClass = String(studentClass || '').trim().toLowerCase();
  if (!normalizedStudentClass) return false;
  return allowedClasses.some((c) => String(c || '').trim().toLowerCase() === normalizedStudentClass);
}

function isExamVisibleToStudent(exam, user) {
  if (!exam || !user) return false;
  const kind = exam.kind === 'test' ? 'test' : 'practice';
  if (kind === 'practice') return exam.status === 'published';
  if (exam.status !== 'open' && exam.status !== 'closed') return false;
  return isClassAllowedForStudent(exam.testConfig?.allowedClasses || [], user.className);
}

function validateAccountInput({
  username,
  password,
  fullName,
  className = '',
  schoolName = '',
  studentCode = '',
  requirePassword = true
} = {}) {
  const cleanUsername = String(username ?? '').trim();
  if (cleanUsername.length < 3) return { error: 'Tên đăng nhập phải có ít nhất 3 ký tự.' };
  if (/\s/.test(cleanUsername)) return { error: 'Tên đăng nhập không được chứa khoảng trắng.' };
  const rawPassword = password === undefined || password === null ? '' : String(password);
  if (requirePassword || rawPassword.length > 0) {
    if (rawPassword.length < 4) return { error: 'Mật khẩu phải có ít nhất 4 ký tự.' };
  }
  const cleanFullName = String(fullName ?? '').trim();
  if (!cleanFullName) return { error: 'Vui lòng nhập họ và tên.' };
  return {
    error: null,
    value: {
      username: cleanUsername,
      password: rawPassword,
      fullName: cleanFullName,
      className: String(className ?? '').trim(),
      schoolName: String(schoolName ?? '').trim(),
      studentCode: String(studentCode ?? '').trim()
    }
  };
}

// ---------------------------------------------------------------------------
// Store Persistence (localStorage)
// ---------------------------------------------------------------------------
function createMiniAppInitialState() {
  const now = new Date();
  const nextRun = new Date(now.getTime() + DEFAULT_SCHEDULE.intervalMinutes * 60_000);
  const baseSeedExams = [
    generateExam({
      title: 'Đề mẫu Cấp 2 (THCS) · Cơ – Nhiệt – Điện – Quang',
      level: 'cap2',
      topicId: 'all',
      format: 'mixed',
      count: 8,
      source: 'Tự sinh định kỳ (Khởi tạo)',
      scheduleTag: 'seed-cap2'
    }),
    generateExam({
      title: 'Đề thi thử Chuẩn THPT Quốc gia (Bộ GD&ĐT · 28 câu · 50 phút)',
      level: 'cap3',
      topicId: 'all',
      format: 'thpt2025',
      count: 28,
      durationMinutes: 50,
      source: 'Tự sinh định kỳ (Khởi tạo)',
      scheduleTag: 'seed-cap3-thpt2025'
    }),
    generateExam({
      title: 'Đề mẫu Đại học · Cơ – Nhiệt – Điện từ – Lượng tử – Tương đối',
      level: 'daihoc',
      topicId: 'all',
      format: 'mixed',
      count: 8,
      source: 'Tự sinh định kỳ (Khởi tạo)',
      scheduleTag: 'seed-daihoc'
    })
  ].map((e) =>
    normalizeExamMetadata(e, {
      kind: 'practice',
      status: 'published',
      createdBy: null,
      createdByRole: 'system'
    })
  );

  const { exams: seedExams } = upsertCuratedWebExams(baseSeedExams, normalizeExamMetadata);

  return {
    exams: seedExams,
    users: [],
    sessions: [],
    practiceAttempts: [],
    testAttempts: [],
    schedule: {
      ...DEFAULT_SCHEDULE,
      lastRunAt: now.toISOString(),
      nextRunAt: nextRun.toISOString()
    },
    scheduleLogs: [{ at: now.toISOString(), type: 'init', message: 'Khởi tạo bộ đề chuẩn Vux (3 bài kiểm tra & kho ôn tập).' }],
    settings: {
      geminiApiKey: '',
      aiProvider: DEFAULT_AI_PROVIDER,
      aiBaseUrl: DEFAULT_AI_BASE_URL,
      aiApiKey: '',
      aiModel: DEFAULT_AI_MODEL,
      customUrls: []
    }
  };
}

export function loadMiniAppStore() {
  try {
    const raw = localStorage.getItem(MINIAPP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.exams)) {
        const legacyAttempts = Array.isArray(parsed.attempts) ? parsed.attempts : [];
        const hasSplitAttempts = Array.isArray(parsed.practiceAttempts) || Array.isArray(parsed.testAttempts);
        const practiceAttempts = Array.isArray(parsed.practiceAttempts) ? [...parsed.practiceAttempts] : [];
        const testAttempts = Array.isArray(parsed.testAttempts) ? [...parsed.testAttempts] : [];

        if (!hasSplitAttempts && legacyAttempts.length > 0) {
          for (const att of legacyAttempts) {
            if (!att || typeof att !== 'object') continue;
            if (att.kind === 'test') testAttempts.push(att);
            else practiceAttempts.push({ ...att, kind: att.kind || 'practice' });
          }
        }

        let exams = parsed.exams.map((e) =>
          normalizeExamMetadata(e, {
            kind: 'practice',
            status: 'published',
            createdBy: null,
            createdByRole: 'system'
          })
        );

        const totalAttempts = practiceAttempts.length + testAttempts.length;
        const needsUpgrade =
          totalAttempts === 0 &&
          !exams.some((e) => e.scheduleTag === 'seed-cap3-thpt2025') &&
          exams.some((e) => /Đề mẫu Cấp 3/i.test(e.title || '') || e.scheduleTag === 'seed-cap3');
        if (needsUpgrade) {
          const upgraded = normalizeExamMetadata(
            generateExam({
              title: 'Đề thi thử Chuẩn THPT Quốc gia (Bộ GD&ĐT · 28 câu · 50 phút)',
              level: 'cap3',
              topicId: 'all',
              format: 'thpt2025',
              count: 28,
              durationMinutes: 50,
              source: 'Tự sinh định kỳ (Khởi tạo)',
              scheduleTag: 'seed-cap3-thpt2025'
            }),
            { kind: 'practice', status: 'published', createdBy: null, createdByRole: 'system' }
          );
          exams = exams.map((e) =>
            /Đề mẫu Cấp 3/i.test(e.title || '') || e.scheduleTag === 'seed-cap3' ? upgraded : e
          );
        }

        const needsCuratedUpgrade =
          totalAttempts === 0 &&
          exams.some((e) => /^seed-/.test(e.scheduleTag || '')) &&
          !exams.some((e) => e.scheduleTag === 'web-test-thpt2025-01');
        if (needsCuratedUpgrade) {
          exams = upsertCuratedWebExams(exams, normalizeExamMetadata).exams;
        }

        const nowMs = Date.now();
        const sessions = Array.isArray(parsed.sessions)
          ? parsed.sessions.filter((s) => s && s.token && s.userId && Date.parse(s.expiresAt) > nowMs)
          : [];

        const mergedSchedule = { ...DEFAULT_SCHEDULE, ...(parsed.schedule || {}) };
        const clampedSchedule = clampDailyScheduleConfig(mergedSchedule);

        const rawSettings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
        const store = {
          exams,
          users: Array.isArray(parsed.users) ? parsed.users : [],
          sessions,
          practiceAttempts,
          testAttempts,
          schedule: { ...mergedSchedule, ...clampedSchedule },
          scheduleLogs: Array.isArray(parsed.scheduleLogs) ? parsed.scheduleLogs : [],
          settings: {
            geminiApiKey: typeof rawSettings.geminiApiKey === 'string' ? rawSettings.geminiApiKey.trim() : '',
            aiProvider: normalizeAiProvider(rawSettings.aiProvider, '') || DEFAULT_AI_PROVIDER,
            aiBaseUrl:
              (typeof rawSettings.aiBaseUrl === 'string' && rawSettings.aiBaseUrl.trim()) || DEFAULT_AI_BASE_URL,
            aiApiKey: typeof rawSettings.aiApiKey === 'string' ? rawSettings.aiApiKey.trim() : '',
            aiModel: (typeof rawSettings.aiModel === 'string' && rawSettings.aiModel.trim()) || DEFAULT_AI_MODEL,
            customUrls: Array.isArray(rawSettings.customUrls) ? rawSettings.customUrls : []
          }
        };
        if (!hasSplitAttempts || needsUpgrade || needsCuratedUpgrade) saveMiniAppStore(store);
        return store;
      }
    }
  } catch {
    // ignore corrupt storage
  }
  const init = createMiniAppInitialState();
  saveMiniAppStore(init);
  return init;
}

export function saveMiniAppStore(data) {
  let autoCount = 0;
  data.exams = (data.exams || []).filter((exam) => {
    if (exam?.createdByRole === 'teacher' || exam?.kind === 'test') return true;
    autoCount += 1;
    return autoCount <= MAX_AUTO_EXAMS;
  });
  if ((data.practiceAttempts || []).length > MAX_PRACTICE_ATTEMPTS) {
    data.practiceAttempts = data.practiceAttempts.slice(0, MAX_PRACTICE_ATTEMPTS);
  }
  if ((data.testAttempts || []).length > MAX_TEST_ATTEMPTS) {
    data.testAttempts = data.testAttempts.slice(0, MAX_TEST_ATTEMPTS);
  }
  if ((data.scheduleLogs || []).length > MAX_SCHEDULE_LOGS) {
    data.scheduleLogs = data.scheduleLogs.slice(0, MAX_SCHEDULE_LOGS);
  }
  const nowMs = Date.now();
  data.sessions = (data.sessions || []).filter((s) => s && s.token && s.userId && Date.parse(s.expiresAt) > nowMs).slice(0, 200);
  localStorage.setItem(MINIAPP_STORAGE_KEY, JSON.stringify(data));
}

export function mergePublicExamsFeed(feed) {
  const incomingList = Array.isArray(feed?.exams) ? feed.exams : [];
  const rev = String(feed?.rev || '');
  const store = loadMiniAppStore();
  let addedCount = 0;
  let updatedCount = 0;

  const byId = new Map();
  const byTag = new Map();
  store.exams.forEach((e, idx) => {
    if (e?.id) byId.set(e.id, idx);
    if (e?.kind === 'practice' && e?.scheduleTag) byTag.set(e.scheduleTag, idx);
  });

  const toAdd = [];
  for (const raw of incomingList) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.kind !== 'practice' || raw.status !== 'published') continue;
    if (!raw.id || !Array.isArray(raw.questions) || raw.questions.length === 0) continue;

    const clean = normalizeExamMetadata(
      {
        ...raw,
        kind: 'practice',
        status: 'published',
        createdBy: null,
        createdByRole: 'system',
        testConfig: {
          maxAttempts: 0,
          opensAt: null,
          closesAt: null,
          allowedClasses: [],
          accessCode: '',
          showSolutionsAfterSubmit: true
        }
      },
      { kind: 'practice', status: 'published', createdBy: null, createdByRole: 'system' }
    );

    const existingIdx = byId.has(clean.id)
      ? byId.get(clean.id)
      : clean.scheduleTag && byTag.has(clean.scheduleTag)
        ? byTag.get(clean.scheduleTag)
        : -1;

    if (existingIdx >= 0) {
      const existing = store.exams[existingIdx];
      if (existing.kind !== 'practice' || existing.createdByRole === 'teacher') continue;
      const incomingTs = Date.parse(clean.updatedAt || clean.createdAt || 0) || 0;
      const existingTs = Date.parse(existing.updatedAt || existing.createdAt || 0) || 0;
      if (incomingTs > existingTs) {
        store.exams[existingIdx] = clean;
        updatedCount += 1;
      }
      continue;
    }

    toAdd.push(clean);
    addedCount += 1;
  }

  if (addedCount > 0 || updatedCount > 0) {
    store.exams = [...toAdd, ...store.exams].sort(
      (a, b) => (Date.parse(b?.createdAt || 0) || 0) - (Date.parse(a?.createdAt || 0) || 0)
    );
    saveMiniAppStore(store);
  }

  return { addedCount, updatedCount, rev, totalExams: store.exams.length };
}

// ---------------------------------------------------------------------------
// Request Parsing, Grading & State Building Helpers
// ---------------------------------------------------------------------------
function parseExamKindAndStatus(body = {}, defaults = {}) {
  let kind = defaults.kind || 'practice';
  if (body.kind !== undefined) {
    if (!VALID_EXAM_KINDS.has(body.kind)) {
      throw new LocalHttpError(400, 'Loại đề (kind) phải là "practice" hoặc "test".');
    }
    kind = body.kind;
  }
  let status = defaults.status || (kind === 'test' ? 'open' : 'published');
  if (body.status !== undefined) {
    if (!VALID_EXAM_STATUSES.has(body.status)) {
      throw new LocalHttpError(400, 'Trạng thái đề (status) không hợp lệ.');
    }
    status = body.status;
  }
  let durationMinutes = defaults.durationMinutes;
  if (body.durationMinutes !== undefined && body.durationMinutes !== null && body.durationMinutes !== '') {
    const dur = Number(body.durationMinutes);
    if (!Number.isFinite(dur) || dur < 1 || dur > 600) {
      throw new LocalHttpError(400, 'Thời lượng làm bài phải nằm trong khoảng 1–600 phút.');
    }
    durationMinutes = Math.round(dur);
  }
  return { kind, status, durationMinutes };
}

function parseValidatedTestConfig(rawConfig, kind = 'practice', baseConfig = null) {
  if (rawConfig !== undefined && rawConfig !== null && (typeof rawConfig !== 'object' || Array.isArray(rawConfig))) {
    throw new LocalHttpError(400, 'testConfig phải là một object hợp lệ.');
  }

  const incoming = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  if (incoming.opensAt !== undefined && incoming.opensAt !== null && incoming.opensAt !== '') {
    if (!Number.isFinite(Date.parse(incoming.opensAt))) {
      throw new LocalHttpError(400, 'Thời gian mở đề (opensAt) không đúng định dạng ngày giờ.');
    }
  }
  if (incoming.closesAt !== undefined && incoming.closesAt !== null && incoming.closesAt !== '') {
    if (!Number.isFinite(Date.parse(incoming.closesAt))) {
      throw new LocalHttpError(400, 'Thời gian đóng đề (closesAt) không đúng định dạng ngày giờ.');
    }
  }
  if (incoming.maxAttempts !== undefined && incoming.maxAttempts !== null && incoming.maxAttempts !== '') {
    const num = Number(incoming.maxAttempts);
    if (!Number.isFinite(num) || num < 0) {
      throw new LocalHttpError(400, 'Số lượt làm bài tối đa (maxAttempts) không hợp lệ.');
    }
  }

  const merged = baseConfig ? { ...baseConfig, ...incoming } : incoming;
  const normalized = normalizeTestConfig(merged, kind);
  if (normalized.opensAt && normalized.closesAt) {
    if (Date.parse(normalized.opensAt) >= Date.parse(normalized.closesAt)) {
      throw new LocalHttpError(400, 'Thời gian đóng đề (closesAt) phải sau thời gian mở đề (opensAt).');
    }
  }
  return normalized;
}

function validateAndNormalizeManualQuestions(questions, { level = 'cap3', topicId = 'all' } = {}) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new LocalHttpError(400, 'Đề thi phải có ít nhất 1 câu hỏi.');
  }
  if (questions.length > 100) {
    throw new LocalHttpError(400, 'Mỗi đề thi thủ công tối đa 100 câu hỏi.');
  }
  const nowTag = Date.now().toString(36);
  return questions.map((q, idx) => {
    if (!q || typeof q !== 'object' || Array.isArray(q)) {
      throw new LocalHttpError(400, `Câu ${idx + 1}: dữ liệu câu hỏi không hợp lệ.`);
    }
    const prompt = String(q.prompt ?? q.question ?? '').trim();
    if (!prompt) throw new LocalHttpError(400, `Câu ${idx + 1}: thiếu nội dung câu hỏi.`);
    const format = String(q.format || '').trim();
    if (!['mcq', 'tf2025', 'short', 'essay'].includes(format)) {
      throw new LocalHttpError(400, `Câu ${idx + 1}: định dạng "${format}" không hợp lệ.`);
    }
    let maxPoints;
    if (q.maxPoints !== undefined && q.maxPoints !== null && q.maxPoints !== '') {
      const pts = Number(q.maxPoints);
      if (!Number.isFinite(pts) || pts <= 0) throw new LocalHttpError(400, `Câu ${idx + 1}: điểm tối đa phải > 0.`);
      maxPoints = pts;
    }

    const cleanId = String(q.id ?? '').trim().replace(/[^A-Za-z0-9_.:-]+/g, '');
    const base = {
      id: cleanId || `man_${nowTag}_${idx}`,
      level: ['cap2', 'cap3', 'daihoc', 'all'].includes(q.level) ? q.level : level,
      topicId: String(q.topicId || topicId || 'all').trim() || 'all',
      topicName: String(q.topicName || 'Giáo viên biên soạn').trim(),
      gradeLabel: String(q.gradeLabel || '').trim() || (level === 'cap2' ? 'THCS' : level === 'daihoc' ? 'Đại học' : 'THPT'),
      format,
      difficulty: ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium',
      prompt,
      solution: String(q.solution ?? q.explanation ?? '').trim(),
      source: String(q.source || 'Giáo viên biên soạn').trim()
    };
    if (maxPoints !== undefined) base.maxPoints = maxPoints;

    if (format === 'mcq') {
      if (!Array.isArray(q.choices) || q.choices.length < 2) {
        throw new LocalHttpError(400, `Câu ${idx + 1} (MCQ): cần ít nhất 2 phương án.`);
      }
      const choices = q.choices.map((c) => String(c ?? '').trim());
      if (choices.some((c) => !c)) throw new LocalHttpError(400, `Câu ${idx + 1} (MCQ): phương án không được để trống.`);
      let answerIndex = NaN;
      const rawAns = q.answerIndex ?? q.correctIndex ?? q.answer;
      if (typeof rawAns === 'number' && Number.isInteger(rawAns)) {
        answerIndex = rawAns;
      } else if (typeof rawAns === 'string') {
        const trimmed = rawAns.trim().toUpperCase();
        if (/^\d+$/.test(trimmed)) {
          answerIndex = Number(trimmed);
        } else if (/^[A-F]$/.test(trimmed)) {
          answerIndex = trimmed.charCodeAt(0) - 65;
        }
      }
      if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choices.length) {
        throw new LocalHttpError(400, `Câu ${idx + 1} (MCQ): đáp án đúng không hợp lệ.`);
      }
      return { ...base, section: Number(q.section) || 1, choices, answerIndex };
    }

    if (format === 'tf2025') {
      if (!Array.isArray(q.statements) || q.statements.length !== 4) {
        throw new LocalHttpError(400, `Câu ${idx + 1} (Đúng/Sai): cần đủ 4 ý a, b, c, d.`);
      }
      const statements = q.statements.map((st, sIdx) => {
        if (!st || typeof st !== 'object') {
          throw new LocalHttpError(400, `Câu ${idx + 1} (Đúng/Sai): ý ${sIdx + 1} không hợp lệ.`);
        }
        const text = String(st.text ?? '').trim();
        if (!text) throw new LocalHttpError(400, `Câu ${idx + 1} (Đúng/Sai): ý ${sIdx + 1} không được để trống.`);
        if (typeof st.isTrue !== 'boolean') throw new LocalHttpError(400, `Câu ${idx + 1} (Đúng/Sai): thiếu Đúng/Sai ở ý ${sIdx + 1}.`);
        const cleanLabel = String(st.label ?? '').replace(/[<>"']/g, '').trim();
        return { label: cleanLabel || ['a', 'b', 'c', 'd'][sIdx], text, isTrue: st.isTrue };
      });
      return { ...base, section: Number(q.section) || 2, maxPoints: base.maxPoints || 1, statements };
    }

    if (format === 'short') {
      const answerValue =
        typeof q.answerValue === 'number' && Number.isFinite(q.answerValue)
          ? q.answerValue
          : parseNumericInput(q.answerValue ?? q.answer);
      if (!Number.isFinite(answerValue)) throw new LocalHttpError(400, `Câu ${idx + 1} (Trả lời ngắn): đáp án số không hợp lệ.`);
      const rawTol = q.tolerance;
      const tolerance =
        rawTol !== undefined && rawTol !== null && rawTol !== '' && Number.isFinite(Number(rawTol)) && Number(rawTol) >= 0
          ? Number(rawTol)
          : Math.max(Math.abs(answerValue) * 0.025, 0.05);
      return {
        ...base,
        section: Number(q.section) || 3,
        answerValue,
        answerDisplay: String(q.answerDisplay ?? String(answerValue).replace('.', ',')).trim(),
        unit: String(q.unit ?? '').trim(),
        tolerance
      };
    }

    const essayPoints = base.maxPoints || 2;
    const rubric =
      Array.isArray(q.rubric) && q.rubric.length > 0
        ? q.rubric.map((r) => ({
            step: String(r?.step ?? '').trim() || 'Trình bày lời giải',
            points: Number.isFinite(Number(r?.points)) && Number(r?.points) >= 0 ? Number(r.points) : 0
          }))
        : [{ step: 'Trình bày phương pháp & đáp án chính xác', points: essayPoints }];
    return { ...base, rubric, maxPoints: essayPoints };
  });
}

function detectFormatAndScoring(questions, requestedFormat = '', requestedScoringMode = '') {
  const fmts = new Set(questions.map((q) => q.format));
  const hasMoetMix = fmts.has('tf2025') || (fmts.has('short') && fmts.has('mcq'));
  const format =
    requestedFormat ||
    (fmts.size > 1 ? (hasMoetMix && !fmts.has('essay') ? 'thpt2025' : 'mixed') : [...fmts][0] || 'mcq');
  const scoringMode = requestedScoringMode || (hasMoetMix && !fmts.has('essay') ? 'moet2025' : 'standard');
  return { format, scoringMode };
}

function buildQuestionSolutionPayload(q) {
  const base = { questionId: q.id, format: q.format, solution: q.solution || '', explanation: q.explanation || '' };
  if (q.format === 'mcq') return { ...base, answerIndex: q.answerIndex, answer: q.answerIndex };
  if (q.format === 'tf2025') return { ...base, statements: q.statements || [] };
  if (q.format === 'short') {
    return {
      ...base,
      answerValue: q.answerValue,
      answerDisplay: q.answerDisplay,
      answer: q.answerDisplay ?? q.answerValue,
      unit: q.unit || ''
    };
  }
  return { ...base, rubric: q.rubric || [] };
}

function buildExamSolutionsMap(exam) {
  const map = {};
  for (const q of exam.questions || []) {
    map[q.id] = buildQuestionSolutionPayload(q);
  }
  return map;
}

function getUserExamAttemptCount(store, userId, examId, kind = 'test') {
  const list = kind === 'test' ? store.testAttempts : store.practiceAttempts;
  return list.filter((a) => a.examId === examId && a.studentId === userId).length;
}

function authenticateLocal(store, token) {
  if (!token) return { token: null, user: null };
  const session = (store.sessions || []).find((s) => s.token === token && Date.parse(s.expiresAt) > Date.now());
  if (!session) return { token, user: null };
  const user = (store.users || []).find((u) => u.id === session.userId) || null;
  return { token, user };
}

function requireLocalAuth(store, token) {
  const auth = authenticateLocal(store, token);
  if (!auth.user) throw new LocalHttpError(401, 'Vui lòng đăng nhập để sử dụng chức năng này.');
  if (auth.user.locked) throw new LocalHttpError(403, 'Tài khoản đã bị giáo viên khoá.');
  return auth;
}

function requireLocalTeacher(store, token) {
  const auth = requireLocalAuth(store, token);
  if (auth.user.role !== 'teacher') {
    throw new LocalHttpError(403, 'Chỉ giáo viên mới có quyền thực hiện thao tác này.');
  }
  return auth;
}

function getLocalTeacherSettings(s = {}) {
  const geminiApiKey = String(s?.geminiApiKey || '');
  const aiApiKey = String(s?.aiApiKey || '');
  return {
    hasGeminiApiKey: Boolean(geminiApiKey),
    geminiKeyHint: formatAiKeyHint(geminiApiKey),
    aiProvider: normalizeAiProvider(s?.aiProvider, DEFAULT_AI_PROVIDER),
    aiBaseUrl: String(s?.aiBaseUrl || DEFAULT_AI_BASE_URL),
    aiModel: String(s?.aiModel || DEFAULT_AI_MODEL),
    hasAiApiKey: Boolean(aiApiKey),
    aiKeyHint: formatAiKeyHint(aiApiKey),
    customUrls: Array.isArray(s?.customUrls) ? s.customUrls : []
  };
}

function resolveLocalAiRequestConfig(body = {}, settings = {}) {
  const rawProvider = body.provider ?? body.aiProvider;
  let provider;
  if (rawProvider !== undefined && rawProvider !== null && String(rawProvider).trim() !== '') {
    provider = normalizeAiProvider(rawProvider, '');
    if (!provider) {
      throw new LocalHttpError(400, 'aiProvider không hợp lệ (chỉ hỗ trợ gemini, openai hoặc freellmapi).');
    }
  } else {
    provider = normalizeAiProvider(settings?.aiProvider, '') || (settings?.aiApiKey ? 'openai' : 'gemini');
  }

  const model =
    (typeof body.model === 'string' && body.model.trim()) ||
    (typeof body.aiModel === 'string' && body.aiModel.trim()) ||
    settings?.aiModel ||
    DEFAULT_AI_MODEL;

  if (provider === 'openai') {
    const apiKey =
      (typeof body.apiKey === 'string' && body.apiKey.trim()) ||
      (typeof body.aiApiKey === 'string' && body.aiApiKey.trim()) ||
      settings?.aiApiKey ||
      '';
    const baseUrl =
      (typeof body.baseUrl === 'string' && body.baseUrl.trim()) ||
      (typeof body.aiBaseUrl === 'string' && body.aiBaseUrl.trim()) ||
      settings?.aiBaseUrl ||
      DEFAULT_AI_BASE_URL;
    return { provider, apiKey, baseUrl, model };
  }

  const apiKey =
    (typeof body.apiKey === 'string' && body.apiKey.trim()) ||
    (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()) ||
    settings?.geminiApiKey ||
    '';
  return { provider: 'gemini', apiKey, baseUrl: undefined, model };
}

async function ensureLocalAiPermissions(targetUrl) {
  if (typeof window === 'undefined' || !window.AntiGem?.permissions) return;
  const netPerm = await window.AntiGem.permissions.request('network');
  if (netPerm === 'denied') {
    throw new LocalHttpError(403, 'Cần cấp quyền network để gọi AI API.');
  }
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return;
  }
  const host = parsed.hostname.toLowerCase();
  const isLocalHostOrLan =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.startsWith('127.') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  if (isLocalHostOrLan) {
    const localPerm = await window.AntiGem.permissions.request('localhost');
    if (localPerm === 'denied') {
      throw new LocalHttpError(403, 'Cần cấp quyền localhost để kết nối máy chủ AI nội bộ.');
    }
  }
}

export async function runMiniAppPeriodicCycle(manual = false, { quotaOnly = false, now = new Date() } = {}) {
  const store = loadMiniAppStore();
  const s = store.schedule;
  const rawDate = now instanceof Date ? now : new Date(now);
  const dNow = Number.isFinite(rawDate.getTime()) ? rawDate : new Date();
  const dateKey = getVietnamDateKey(dNow);

  const { minDailyExams, examsPerRun, intervalMinutes } = clampDailyScheduleConfig(s);
  s.minDailyExams = minDailyExams;
  s.examsPerRun = examsPerRun;
  s.intervalMinutes = intervalMinutes;

  const existingDailyCount = countDailyGeneratedExams(store.exams, dateKey);
  const neededForQuota = Math.max(0, minDailyExams - existingDailyCount);
  if (quotaOnly && neededForQuota <= 0) {
    return { created: [], schedule: s, scheduleLogs: store.scheduleLogs, todayCount: existingDailyCount, dateKey };
  }

  const targetCount = quotaOnly ? neededForQuota : Math.max(examsPerRun, neededForQuota);
  const batch = generateDailyExamBatch({
    count: targetCount,
    schedule: s,
    now: dNow,
    source: manual ? 'Tự sinh định kỳ (Chạy tay)' : 'Tự sinh định kỳ (Hàng ngày)',
    existingDailyCount
  });

  const created = batch.exams.map((raw) =>
    normalizeExamMetadata(raw, {
      kind: 'practice',
      status: 'published',
      createdBy: null,
      createdByRole: 'system'
    })
  );
  store.exams.unshift(...created);

  let onlineMessage = '';
  if (s.includeOnlineFetch) {
    try {
      const onlineLevel =
        s.levelMode === 'cap2' || s.levelMode === 'cap3' || s.levelMode === 'daihoc' ? s.levelMode : 'all';
      const onl = normalizeExamMetadata(
        {
          ...(await fetchOnlineExam({
            sourceId: s.onlineSourceId || 'vmlu-vi',
            level: onlineLevel,
            count: Math.min(10, s.questionCount || 8)
          })),
          dailyDateKey: dateKey
        },
        { kind: 'practice', status: 'published', createdBy: null, createdByRole: 'system' }
      );
      store.exams.unshift(onl);
      created.push(onl);
      onlineMessage = ` + 1 đề mạng (${onl.questions.length} câu)`;
    } catch {
      // ignore offline error
    }
  }

  s.rotateIndex = batch.nextRotateIndex;
  s.lastRunAt = dNow.toISOString();
  s.lastDailyQuotaDate = dateKey;
  s.nextRunAt = new Date(dNow.getTime() + intervalMinutes * 60_000).toISOString();
  const afterCount = countDailyGeneratedExams(store.exams, dateKey);
  store.scheduleLogs.unshift({
    at: dNow.toISOString(),
    type: manual ? 'manual' : 'auto',
    message: `Đã tạo ${batch.exams.length} đề mới ngày ${dateKey} (tiến độ hôm nay: ${afterCount}/${minDailyExams} đề)${onlineMessage}.`
  });
  saveMiniAppStore(store);
  return { created, schedule: s, scheduleLogs: store.scheduleLogs, todayCount: afterCount, dateKey };
}

export async function syncMiniAppBackgroundTask(schedule) {
  if (typeof window === 'undefined' || !window.AntiGem?.background) return;
  try {
    if (!schedule?.enabled) {
      await window.AntiGem.background.cancel('periodic_physics_exam');
      return;
    }
    await window.AntiGem.permissions.request('background');
    const mins = Math.max(15, Number(schedule.intervalMinutes) || 1440);
    const everyStr = mins >= 1440 ? '24h' : mins >= 60 ? `${Math.round(mins / 60)}h` : `${mins}m`;
    await window.AntiGem.background.register('periodic_physics_exam', { every: everyStr });
  } catch {
    // ignore background permission denial
  }
}

// ---------------------------------------------------------------------------
// Main Local API Dispatcher
// ---------------------------------------------------------------------------
export async function handleMiniAppLocalRequest(method, pathWithQuery, body = null, token = null) {
  const urlObj = new URL(pathWithQuery, 'http://localhost');
  const pathname = urlObj.pathname;
  const store = loadMiniAppStore();
  const payload = body && typeof body === 'object' ? body : {};

  if (pathname === '/api/health' && method === 'GET') {
    return {
      ok: true,
      app: 'Vux',
      now: new Date().toISOString(),
      examCount: store.exams.length,
      attemptCount: store.practiceAttempts.length + store.testAttempts.length,
      practiceAttemptCount: store.practiceAttempts.length,
      testAttemptCount: store.testAttempts.length,
      scheduleEnabled: Boolean(store.schedule?.enabled)
    };
  }

  if (pathname === '/api/auth/status' && method === 'GET') {
    const { user } = authenticateLocal(store, token);
    const hasTeacher = store.users.some((u) => u.role === 'teacher');
    return {
      app: 'Vux',
      needsTeacherSetup: !hasTeacher,
      hasUsers: store.users.length > 0,
      user: user && !user.locked ? sanitizeUser(user) : null
    };
  }

  if (pathname === '/api/auth/setup-teacher' && method === 'POST') {
    if (store.users.some((u) => u.role === 'teacher')) {
      throw new LocalHttpError(403, 'Tài khoản giáo viên đã được khởi tạo trước đó.');
    }
    const { error, value } = validateAccountInput({
      username: payload.username,
      password: payload.password,
      fullName: payload.fullName,
      requirePassword: true
    });
    if (error) throw new LocalHttpError(400, error);
    if (store.users.some((u) => u.username.toLowerCase() === value.username.toLowerCase())) {
      throw new LocalHttpError(409, 'Tên đăng nhập đã tồn tại.');
    }
    const { passwordHash, passwordSalt } = hashPasswordLocal(value.password);
    const teacher = {
      id: `usr_${Date.now().toString(36)}_${randomHex(2)}`,
      username: value.username,
      fullName: value.fullName,
      className: '',
      studentCode: '',
      role: 'teacher',
      locked: false,
      passwordHash,
      passwordSalt,
      createdAt: new Date().toISOString()
    };
    const sessionToken = randomHex(24);
    store.users.push(teacher);
    store.sessions.unshift({
      token: sessionToken,
      userId: teacher.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString()
    });
    saveMiniAppStore(store);
    return { token: sessionToken, user: sanitizeUser(teacher) };
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const { error, value } = validateAccountInput({
      username: payload.username,
      password: payload.password,
      fullName: payload.fullName,
      className: payload.className,
      studentCode: payload.studentCode,
      requirePassword: true
    });
    if (error) throw new LocalHttpError(400, error);
    if (store.users.some((u) => u.username.toLowerCase() === value.username.toLowerCase())) {
      throw new LocalHttpError(409, 'Tên đăng nhập đã được sử dụng.');
    }
    const { passwordHash, passwordSalt } = hashPasswordLocal(value.password);
    const student = {
      id: `usr_${Date.now().toString(36)}_${randomHex(2)}`,
      username: value.username,
      fullName: value.fullName,
      className: value.className,
      studentCode: value.studentCode,
      role: 'student',
      locked: false,
      passwordHash,
      passwordSalt,
      createdAt: new Date().toISOString()
    };
    const sessionToken = randomHex(24);
    store.users.push(student);
    store.sessions.unshift({
      token: sessionToken,
      userId: student.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString()
    });
    saveMiniAppStore(store);
    return { token: sessionToken, user: sanitizeUser(student) };
  }

  if (pathname === '/api/auth/quick-student' && method === 'POST') {
    const fullName = String(payload.fullName ?? '').trim();
    const className = String(payload.className ?? '').trim();
    const studentCode = String(payload.studentCode ?? '').trim();
    if (fullName.length < 2) {
      throw new LocalHttpError(400, 'Vui lòng nhập họ và tên học sinh (ít nhất 2 ký tự).');
    }

    const resumeUsername = String(payload.resumeUsername ?? '').trim();
    const resumeQuickKey = String(payload.resumeQuickKey ?? '').trim();
    if (resumeUsername && resumeQuickKey) {
      const existing = store.users.find((u) => u.username.toLowerCase() === resumeUsername.toLowerCase());
      if (existing && existing.role === 'student' && verifyPasswordLocal(resumeQuickKey, existing.passwordSalt, existing.passwordHash)) {
        if (existing.locked) throw new LocalHttpError(403, 'Tài khoản đã bị giáo viên khoá.');
        existing.fullName = fullName;
        existing.className = className;
        existing.studentCode = studentCode;
        const sessionToken = randomHex(24);
        store.sessions.unshift({
          token: sessionToken,
          userId: existing.id,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString()
        });
        saveMiniAppStore(store);
        return {
          token: sessionToken,
          user: sanitizeUser(existing),
          quickCredentials: { username: existing.username, quickKey: resumeQuickKey }
        };
      }
    }

    const slug =
      fullName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 10) || 'hs';
    let username = `hs_${slug}_${randomHex(2)}`;
    while (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      username = `hs_${slug}_${randomHex(2)}`;
    }
    const quickKey = randomHex(8);
    const { passwordHash, passwordSalt } = hashPasswordLocal(quickKey);
    const student = {
      id: `usr_${Date.now().toString(36)}_${randomHex(2)}`,
      username,
      fullName,
      className,
      studentCode,
      role: 'student',
      locked: false,
      passwordHash,
      passwordSalt,
      createdAt: new Date().toISOString()
    };
    const sessionToken = randomHex(24);
    store.users.push(student);
    store.sessions.unshift({
      token: sessionToken,
      userId: student.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString()
    });
    saveMiniAppStore(store);
    return {
      token: sessionToken,
      user: sanitizeUser(student),
      quickCredentials: { username: student.username, quickKey }
    };
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const username = String(payload.username ?? '').trim();
    const password = payload.password === undefined || payload.password === null ? '' : String(payload.password);
    if (!username || !password) throw new LocalHttpError(400, 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
    const user = store.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (!user || !verifyPasswordLocal(password, user.passwordSalt, user.passwordHash)) {
      throw new LocalHttpError(401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
    }
    if (user.locked) throw new LocalHttpError(403, 'Tài khoản đã bị giáo viên khoá.');
    const sessionToken = randomHex(24);
    store.sessions.unshift({
      token: sessionToken,
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString()
    });
    saveMiniAppStore(store);
    return { token: sessionToken, user: sanitizeUser(user) };
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (token) {
      store.sessions = store.sessions.filter((s) => s.token !== token);
      saveMiniAppStore(store);
    }
    return { ok: true };
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const { user } = requireLocalAuth(store, token);
    return { user: sanitizeUser(user) };
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const { user } = requireLocalAuth(store, token);
    const cur = payload.currentPassword ?? payload.oldPassword ?? '';
    const next = payload.newPassword === undefined || payload.newPassword === null ? '' : String(payload.newPassword);
    if (!verifyPasswordLocal(String(cur), user.passwordSalt, user.passwordHash)) {
      throw new LocalHttpError(400, 'Mật khẩu hiện tại không đúng.');
    }
    if (next.length < 4) throw new LocalHttpError(400, 'Mật khẩu mới phải có ít nhất 4 ký tự.');
    const { passwordHash, passwordSalt } = hashPasswordLocal(next);
    user.passwordHash = passwordHash;
    user.passwordSalt = passwordSalt;
    store.sessions = store.sessions.filter((s) => s.userId !== user.id || s.token === token);
    saveMiniAppStore(store);
    return { ok: true, user: sanitizeUser(user) };
  }

  if (pathname === '/api/state' && method === 'GET') {
    const { user } = requireLocalAuth(store, token);
    if (store.schedule?.enabled) {
      const now = new Date();
      const nowMs = now.getTime();
      const nextMs = store.schedule.nextRunAt ? Date.parse(store.schedule.nextRunAt) : 0;
      const dueByInterval = !Number.isFinite(nextMs) || nowMs >= nextMs;
      const { minDailyExams } = clampDailyScheduleConfig(store.schedule);
      const todayCount = countDailyGeneratedExams(store.exams, getVietnamDateKey(now));
      const dueByQuota = todayCount < minDailyExams;
      if (dueByInterval || dueByQuota) {
        await runMiniAppPeriodicCycle(false, { quotaOnly: !dueByInterval && dueByQuota, now });
      }
    }
    const fresh = loadMiniAppStore();
    if (user.role === 'teacher') {
      const allAttempts = [...fresh.testAttempts, ...fresh.practiceAttempts].sort(
        (a, b) => Date.parse(b.submittedAt || 0) - Date.parse(a.submittedAt || 0)
      );
      return {
        user: sanitizeUser(user),
        exams: fresh.exams,
        attempts: allAttempts,
        practiceAttempts: fresh.practiceAttempts,
        testAttempts: fresh.testAttempts,
        users: fresh.users.filter((u) => u.role === 'student').map(sanitizeUser),
        schedule: fresh.schedule,
        scheduleLogs: fresh.scheduleLogs,
        settings: getLocalTeacherSettings(fresh.settings)
      };
    }

    const practiceAttempts = fresh.practiceAttempts.filter((a) => a.studentId === user.id);
    const testAttempts = fresh.testAttempts.filter((a) => a.studentId === user.id);
    const all = [...testAttempts, ...practiceAttempts].sort(
      (a, b) => Date.parse(b.submittedAt || 0) - Date.parse(a.submittedAt || 0)
    );
    const exams = fresh.exams
      .filter((ex) => isExamVisibleToStudent(ex, user))
      .map((ex) => {
        const sanitized = sanitizeExamForStudent(ex);
        return {
          ...sanitized,
          myAttemptCount: getUserExamAttemptCount(fresh, user.id, ex.id, sanitized.kind)
        };
      });
    return {
      user: sanitizeUser(user),
      exams,
      attempts: all,
      practiceAttempts,
      testAttempts
    };
  }

  if (pathname === '/api/exams/generate' && method === 'POST') {
    const { user } = requireLocalTeacher(store, token);
    const meta = parseExamKindAndStatus(payload, { kind: 'practice' });
    const testConfig = parseValidatedTestConfig(payload.testConfig, meta.kind);
    const rawExam = generateExam({
      ...payload,
      durationMinutes: meta.durationMinutes ?? payload.durationMinutes,
      source: 'Tự sinh theo yêu cầu'
    });
    const exam = normalizeExamMetadata(rawExam, {
      kind: meta.kind,
      status: meta.status,
      createdBy: { id: user.id, username: user.username, fullName: user.fullName },
      createdByRole: 'teacher',
      testConfig
    });
    store.exams.unshift(exam);
    saveMiniAppStore(store);
    return { exam };
  }

  if (pathname === '/api/exams/fetch-online' && method === 'POST') {
    const { user } = requireLocalTeacher(store, token);
    if (typeof window !== 'undefined' && window.AntiGem?.permissions) {
      const perm = await window.AntiGem.permissions.request('network');
      if (perm === 'denied') throw new LocalHttpError(403, 'Bạn cần cấp quyền Internet (network) cho Mini App để lấy đề từ mạng.');
    }
    const meta = parseExamKindAndStatus(payload, { kind: 'practice' });
    const testConfig = parseValidatedTestConfig(payload.testConfig, meta.kind);
    const rawExam = await fetchOnlineExam(payload);
    if (meta.durationMinutes !== undefined) rawExam.durationMinutes = meta.durationMinutes;
    const exam = normalizeExamMetadata(rawExam, {
      kind: meta.kind,
      status: meta.status,
      createdBy: { id: user.id, username: user.username, fullName: user.fullName },
      createdByRole: 'teacher',
      testConfig
    });
    store.exams.unshift(exam);
    saveMiniAppStore(store);
    return { exam };
  }

  if (pathname === '/api/exams/sources-catalog' && method === 'GET') {
    requireLocalTeacher(store, token);
    return {
      sites: [
        { id: 'thuvienvatly', name: 'Thư Viện Vật Lý', domain: 'thuvienvatly.com', supportsSearch: true, supportsUrlImport: true, defaultChecked: true },
        { id: 'tailieuhoc', name: 'Tài Liệu Học', domain: 'tailieuhoc.vn', supportsSearch: true, supportsUrlImport: true, defaultChecked: true },
        { id: 'vietjack', name: 'VietJack', domain: 'vietjack.com', supportsSearch: true, supportsUrlImport: true, defaultChecked: true },
        { id: 'loigiaihay', name: 'Lời Giải Hay', domain: 'loigiaihay.com', supportsSearch: true, supportsUrlImport: true, defaultChecked: true },
        { id: 'hoc247', name: 'HOC247', domain: 'hoc247.net', supportsSearch: true, supportsUrlImport: true, defaultChecked: true },
        { id: 'tuyensinh247', name: 'Tuyển Sinh 247', domain: 'thi.tuyensinh247.com', supportsSearch: true, supportsUrlImport: true, defaultChecked: true },
        { id: 'moon', name: 'Moon.vn', domain: 'moon.vn', supportsSearch: false, supportsUrlImport: false, defaultChecked: false }
      ]
    };
  }

  if (
    (pathname === '/api/exams/search-sources' ||
      pathname === '/api/exams/import-url' ||
      pathname === '/api/exams/parse-file') &&
    method === 'POST'
  ) {
    requireLocalTeacher(store, token);
    throw new LocalHttpError(
      501,
      'Tính năng tìm đề đa nguồn, tải từ link web ngoài và đọc file PDF/Word (.docx) cần kết nối tới Server Vux (chế độ Máy chủ / ?server=) do trình duyệt chặn CORS và bộ đọc tài liệu chạy trên server. Bạn vẫn có thể dán chữ hoặc chọn file .txt/.md/.json ở chế độ offline.'
    );
  }

  if (pathname === '/api/exams/import-text' && method === 'POST') {
    const { user } = requireLocalTeacher(store, token);
    const meta = parseExamKindAndStatus(payload, { kind: 'practice' });
    const testConfig = parseValidatedTestConfig(payload.testConfig, meta.kind);
    const customSource = typeof payload.source === 'string' ? payload.source.trim().slice(0, 240) : '';
    const questions = parseExamText(payload.text, {
      level: payload.level || 'cap3',
      source: customSource || 'Nhập từ văn bản'
    });
    if (!questions.length) {
      throw new LocalHttpError(400, 'Không trích xuất được câu hỏi nào từ văn bản.');
    }
    const { format: detectedFormat, scoringMode } = detectFormatAndScoring(questions);
    const defaultDuration =
      detectedFormat === 'thpt2025' && questions.length === 28 ? 50 : Math.max(10, Math.round(questions.length * 2));
    const exam = normalizeExamMetadata(
      {
        id: `imp_${Date.now().toString(36)}_${randomHex(2)}`,
        title: String(payload.title || '').trim() || `Đề nhập tay (${questions.length} câu)`,
        level: payload.level || 'cap3',
        topicId: 'all',
        format: detectedFormat,
        scoringMode: payload.scoringMode || scoringMode,
        durationMinutes: meta.durationMinutes ?? defaultDuration,
        createdAt: new Date().toISOString(),
        source: customSource || 'Nhập từ văn bản / JSON',
        questions
      },
      {
        kind: meta.kind,
        status: meta.status,
        createdBy: { id: user.id, username: user.username, fullName: user.fullName },
        createdByRole: 'teacher',
        testConfig
      }
    );
    store.exams.unshift(exam);
    saveMiniAppStore(store);
    return { exam };
  }

  if (pathname === '/api/exams/ai-generate' && method === 'POST') {
    const { user } = requireLocalTeacher(store, token);
    const meta = parseExamKindAndStatus(payload, { kind: 'practice' });
    const testConfig = parseValidatedTestConfig(payload.testConfig, meta.kind);
    const aiCfg = resolveLocalAiRequestConfig(payload, store.settings);
    const count = Math.min(15, Math.max(1, Number(payload.count) || 5));
    const level = payload.level || 'cap3';
    const topicDesc = payload.topicDesc || 'Tổng hợp Vật lý';
    const format = payload.format || 'mcq';
    const prompt = buildGeminiPhysicsPrompt({ level, topicDesc, format, count });

    let rawExam;
    if (aiCfg.provider === 'openai') {
      let endpoint;
      try {
        endpoint = resolveOpenAiChatCompletionsUrl(aiCfg.baseUrl || DEFAULT_AI_BASE_URL);
      } catch (err) {
        throw new LocalHttpError(400, err.message);
      }
      await ensureLocalAiPermissions(endpoint);
      const headers = { 'Content-Type': 'application/json' };
      if (aiCfg.apiKey) {
        headers.Authorization = `Bearer ${aiCfg.apiKey}`;
      }
      const resolvedModel = String(aiCfg.model || '').trim() || DEFAULT_AI_MODEL;
      const maxAttempts = resolvedModel === 'auto' || resolvedModel === 'free-router' ? 2 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        let res;
        try {
          res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model: resolvedModel,
              temperature: 0.7,
              messages: [
                {
                  role: 'system',
                  content: 'Bạn là chuyên gia ra đề Vật lý theo Chương trình GDPT 2018. Chỉ trả về mảng JSON hợp lệ theo đúng cấu trúc yêu cầu.'
                },
                { role: 'user', content: prompt }
              ]
            }),
            signal: AbortSignal.timeout(95000)
          });
        } catch (err) {
          const safeMsg = redactSecret(err?.message || 'Lỗi kết nối máy chủ AI.', aiCfg.apiKey);
          throw new LocalHttpError(502, `OpenAI-compatible API lỗi kết nối: ${safeMsg}`);
        }
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const safeErr = redactSecret(errText.slice(0, 180), aiCfg.apiKey);
          throw new LocalHttpError(res.status, `OpenAI-compatible API lỗi (${res.status}): ${safeErr}`);
        }
        const json = await res.json();
        const rawText = extractOpenAiMessageContent(json);
        try {
          if (!rawText || !rawText.trim()) {
            throw new LocalHttpError(502, 'OpenAI-compatible API không trả về nội dung.');
          }
          rawExam = parseGeminiExamPayload({
            rawText,
            level,
            topicDesc,
            format,
            source: 'AI OpenAI'
          });
          break;
        } catch (parseErr) {
          if (attempt < maxAttempts) continue;
          throw parseErr;
        }
      }
    } else {
      if (!aiCfg.apiKey) {
        throw new LocalHttpError(400, 'Chưa cấu hình Gemini API Key trong phần Cài đặt.');
      }
      const resolvedModel = aiCfg.model && aiCfg.model !== 'auto' ? aiCfg.model : 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent?key=${encodeURIComponent(aiCfg.apiKey)}`;
      await ensureLocalAiPermissions('https://generativelanguage.googleapis.com');
      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
          }),
          signal: AbortSignal.timeout(25000)
        });
      } catch (err) {
        const safeMsg = redactSecret(err?.message || 'Lỗi kết nối Gemini API.', aiCfg.apiKey);
        throw new LocalHttpError(502, `Gemini API lỗi kết nối: ${safeMsg}`);
      }
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const safeErr = redactSecret(errText.slice(0, 180), aiCfg.apiKey);
        throw new LocalHttpError(res.status, `Gemini API lỗi (${res.status}): ${safeErr}`);
      }
      const json = await res.json();
      const parts = json?.candidates?.[0]?.content?.parts;
      const rawText = Array.isArray(parts)
        ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n')
        : '';
      if (!rawText) {
        throw new LocalHttpError(502, 'Gemini API không trả về nội dung.');
      }
      rawExam = parseGeminiExamPayload({
        rawText,
        level,
        topicDesc,
        format
      });
    }

    if (meta.durationMinutes !== undefined) rawExam.durationMinutes = meta.durationMinutes;
    const exam = normalizeExamMetadata(rawExam, {
      kind: meta.kind,
      status: meta.status,
      createdBy: { id: user.id, username: user.username, fullName: user.fullName },
      createdByRole: 'teacher',
      testConfig
    });
    store.exams.unshift(exam);
    saveMiniAppStore(store);
    return { exam };
  }

  if (pathname === '/api/exams/manual' && method === 'POST') {
    const { user } = requireLocalTeacher(store, token);
    const title = String(payload.title ?? '').trim();
    if (!title) throw new LocalHttpError(400, 'Vui lòng nhập tiêu đề đề thi.');
    const level = ['cap2', 'cap3', 'daihoc', 'all'].includes(payload.level) ? payload.level : 'cap3';
    const topicId = String(payload.topicId || 'all').trim() || 'all';
    const meta = parseExamKindAndStatus(payload, { kind: 'practice' });
    const testConfig = parseValidatedTestConfig(payload.testConfig, meta.kind);
    const questions = validateAndNormalizeManualQuestions(payload.questions, { level, topicId });
    const { format, scoringMode } = detectFormatAndScoring(questions, payload.format, payload.scoringMode);
    const defaultDuration =
      format === 'thpt2025' && questions.length === 28 ? 50 : Math.max(10, Math.round(questions.length * 2));

    const exam = normalizeExamMetadata(
      {
        id: `man_${Date.now().toString(36)}_${randomHex(2)}`,
        title,
        level,
        topicId,
        format,
        scoringMode,
        durationMinutes: meta.durationMinutes ?? defaultDuration,
        createdAt: new Date().toISOString(),
        source: String(payload.source || 'Giáo viên tạo thủ công').trim(),
        questions
      },
      {
        kind: meta.kind,
        status: meta.status,
        createdBy: { id: user.id, username: user.username, fullName: user.fullName },
        createdByRole: 'teacher',
        testConfig
      }
    );
    store.exams.unshift(exam);
    saveMiniAppStore(store);
    return { exam };
  }

  if (pathname === '/api/exams/import-shared' && method === 'POST') {
    const { user } = requireLocalAuth(store, token);
    const { exam: decodedExam } = await decodeShareExamPackage(payload.shareToken || payload.token || '');
    const normalized = normalizeExamMetadata(decodedExam, {
      kind: decodedExam.kind,
      status: decodedExam.status,
      createdByRole: 'teacher'
    });
    const existingIdx = store.exams.findIndex((e) => e.id === normalized.id);
    if (existingIdx >= 0) {
      store.exams[existingIdx] = normalized;
    } else {
      store.exams.unshift(normalized);
    }
    saveMiniAppStore(store);
    return {
      exam: user.role === 'teacher' ? normalized : sanitizeExamForStudent(normalized)
    };
  }

  const examMatch = pathname.match(/^\/api\/exams\/([^/]+)$/);
  if (examMatch) {
    const id = decodeURIComponent(examMatch[1]);
    const idx = store.exams.findIndex((e) => e.id === id);

    if (method === 'GET') {
      const { user } = requireLocalAuth(store, token);
      if (idx === -1) throw new LocalHttpError(404, 'Không tìm thấy đề thi.');
      const exam = store.exams[idx];
      if (user.role === 'teacher') return { exam };
      if (!isExamVisibleToStudent(exam, user)) throw new LocalHttpError(403, 'Bạn không có quyền truy cập đề thi này.');
      const sanitized = sanitizeExamForStudent(exam);
      return {
        exam: {
          ...sanitized,
          myAttemptCount: getUserExamAttemptCount(store, user.id, exam.id, sanitized.kind)
        }
      };
    }

    if (method === 'PATCH') {
      requireLocalTeacher(store, token);
      if (idx === -1) throw new LocalHttpError(404, 'Không tìm thấy đề thi.');
      const existing = store.exams[idx];
      const nextPatch = { ...existing };

      if (payload.title !== undefined) {
        const title = String(payload.title ?? '').trim();
        if (!title) throw new LocalHttpError(400, 'Tiêu đề đề thi không được để trống.');
        nextPatch.title = title;
      }
      if (payload.level !== undefined) {
        if (!['cap2', 'cap3', 'daihoc', 'all'].includes(payload.level)) throw new LocalHttpError(400, 'Cấp học không hợp lệ.');
        nextPatch.level = payload.level;
      }
      if (payload.topicId !== undefined) nextPatch.topicId = String(payload.topicId || 'all').trim() || 'all';
      let nextKind = existing.kind;
      if (payload.kind !== undefined) {
        if (!VALID_EXAM_KINDS.has(payload.kind)) throw new LocalHttpError(400, 'Loại đề không hợp lệ.');
        nextKind = payload.kind;
        nextPatch.kind = nextKind;
      }
      if (payload.status !== undefined) {
        if (!VALID_EXAM_STATUSES.has(payload.status)) throw new LocalHttpError(400, 'Trạng thái đề không hợp lệ.');
        nextPatch.status = payload.status;
      } else if (payload.kind !== undefined && payload.kind !== existing.kind) {
        if (nextKind === 'test' && existing.status === 'published') nextPatch.status = 'open';
        else if (nextKind === 'practice' && (existing.status === 'open' || existing.status === 'closed')) nextPatch.status = 'published';
      }
      if (payload.durationMinutes !== undefined) {
        const dur = Number(payload.durationMinutes);
        if (!Number.isFinite(dur) || dur < 1 || dur > 600) throw new LocalHttpError(400, 'Thời lượng phải trong khoảng 1–600 phút.');
        nextPatch.durationMinutes = Math.round(dur);
      }
      if (payload.questions !== undefined) {
        const questions = validateAndNormalizeManualQuestions(payload.questions, {
          level: nextPatch.level,
          topicId: nextPatch.topicId
        });
        const detected = detectFormatAndScoring(questions, payload.format, payload.scoringMode);
        nextPatch.questions = questions;
        nextPatch.format = payload.format || detected.format;
        nextPatch.scoringMode = payload.scoringMode || detected.scoringMode;
      } else {
        if (payload.format !== undefined) nextPatch.format = String(payload.format);
        if (payload.scoringMode !== undefined) nextPatch.scoringMode = String(payload.scoringMode);
      }
      if (payload.testConfig !== undefined) {
        nextPatch.testConfig = parseValidatedTestConfig(payload.testConfig, nextKind, existing.testConfig);
      } else if (payload.kind !== undefined && nextKind === 'test' && existing.kind !== 'test' && existing.testConfig?.maxAttempts === 0) {
        nextPatch.testConfig = normalizeTestConfig({ ...existing.testConfig, maxAttempts: 1 }, 'test');
      }
      nextPatch.updatedAt = new Date().toISOString();
      const updated = normalizeExamMetadata(nextPatch);
      store.exams[idx] = updated;
      saveMiniAppStore(store);
      return { exam: updated };
    }

    if (method === 'DELETE') {
      requireLocalTeacher(store, token);
      if (idx === -1) throw new LocalHttpError(404, 'Không tìm thấy đề thi.');
      store.exams.splice(idx, 1);
      saveMiniAppStore(store);
      return { deleted: true, id };
    }
  }

  if (pathname === '/api/practice/check-question' && method === 'POST') {
    const { user } = requireLocalAuth(store, token);
    const exam = store.exams.find((e) => e.id === payload.examId);
    if (!exam) throw new LocalHttpError(404, 'Không tìm thấy đề thi.');
    if (user.role === 'student' && !isExamVisibleToStudent(exam, user)) {
      throw new LocalHttpError(403, 'Bạn không có quyền truy cập đề thi này.');
    }
    if (exam.kind !== 'practice') {
      throw new LocalHttpError(403, 'Không thể kiểm tra đáp án từng câu đối với bài kiểm tra.');
    }
    const question = (exam.questions || []).find((q) => q.id === payload.questionId);
    if (!question) throw new LocalHttpError(404, 'Không tìm thấy câu hỏi trong đề.');
    const scoringMode = exam.scoringMode || (exam.format === 'thpt2025' ? 'moet2025' : 'standard');
    const graded = gradeQuestion(question, payload.response, { scoringMode });
    return { ...graded, result: graded, ...buildQuestionSolutionPayload(question) };
  }

  if (pathname === '/api/attempts' && method === 'POST') {
    const { user } = requireLocalAuth(store, token);
    const exam = store.exams.find((e) => e.id === payload.examId);
    if (!exam) throw new LocalHttpError(404, 'Không tìm thấy đề thi để chấm điểm.');
    const isTest = exam.kind === 'test';
    const cfg = exam.testConfig || normalizeTestConfig({}, exam.kind);

    if (user.role === 'student') {
      if (!isTest) {
        if (exam.status !== 'published') throw new LocalHttpError(403, 'Đề ôn tập này chưa được mở.');
      } else {
        if (exam.status === 'closed') throw new LocalHttpError(403, 'Bài kiểm tra đã đóng.');
        if (exam.status !== 'open') throw new LocalHttpError(403, 'Bài kiểm tra hiện chưa mở.');
        const nowMs = Date.now();
        if (cfg.opensAt && Number.isFinite(Date.parse(cfg.opensAt)) && nowMs < Date.parse(cfg.opensAt)) {
          throw new LocalHttpError(403, 'Bài kiểm tra chưa đến thời gian mở.');
        }
        if (cfg.closesAt && Number.isFinite(Date.parse(cfg.closesAt)) && nowMs > Date.parse(cfg.closesAt)) {
          throw new LocalHttpError(403, 'Bài kiểm tra đã quá hạn nộp bài.');
        }
        if (!isClassAllowedForStudent(cfg.allowedClasses, user.className)) {
          throw new LocalHttpError(403, 'Lớp của bạn không thuộc danh sách được phép làm bài kiểm tra này.');
        }
        const submittedCode = String(payload.accessCode ?? '').trim();
        if (cfg.accessCode && submittedCode !== cfg.accessCode) {
          throw new LocalHttpError(403, 'Mã truy cập bài kiểm tra không đúng.');
        }
        if (!cfg.accessCode && cfg.accessCodeHash && sha256HexShare(submittedCode) !== cfg.accessCodeHash) {
          throw new LocalHttpError(403, 'Mã truy cập bài kiểm tra không đúng.');
        }
        const existingCount = getUserExamAttemptCount(store, user.id, exam.id, 'test');
        if (cfg.maxAttempts > 0 && existingCount >= cfg.maxAttempts) {
          throw new LocalHttpError(403, 'Bạn đã hết lượt làm bài kiểm tra này.');
        }
      }
    }

    const existingCount = getUserExamAttemptCount(store, user.id, exam.id, exam.kind);
    const responses =
      payload.responses && typeof payload.responses === 'object' && !Array.isArray(payload.responses)
        ? payload.responses
        : {};
    const graded = gradeExam(exam, responses);
    const spent = Number(payload.timeSpentSeconds);
    const attempt = {
      id: `att_${Date.now().toString(36)}_${randomHex(2)}`,
      kind: exam.kind,
      submittedAt: new Date().toISOString(),
      timeSpentSeconds: Number.isFinite(spent) ? Math.max(0, spent) : 0,
      studentId: user.id,
      studentName: user.fullName,
      studentClass: user.className || '',
      studentCode: user.studentCode || '',
      username: user.username,
      submitterRole: user.role,
      attemptNumber: existingCount + 1,
      responses,
      ...graded,
      items: graded.details
    };
    if (exam.kind === 'test') store.testAttempts.unshift(attempt);
    else store.practiceAttempts.unshift(attempt);
    saveMiniAppStore(store);

    const hideSolutions = isTest && user.role === 'student' && cfg.showSolutionsAfterSubmit === false;
    if (hideSolutions) {
      return { attempt: { ...attempt, solutionsHidden: true }, solutionsHidden: true };
    }
    return { attempt: { ...attempt, solutionsHidden: false }, solutionsHidden: false, solutions: buildExamSolutionsMap(exam) };
  }

  if (pathname === '/api/schedule' && method === 'POST') {
    requireLocalTeacher(store, token);
    const s = store.schedule;
    if (typeof payload.enabled === 'boolean') s.enabled = payload.enabled;
    if (payload.preset) s.preset = payload.preset;
    if (Number.isFinite(Number(payload.intervalMinutes))) {
      s.intervalMinutes = Math.max(1, Math.min(43200, Number(payload.intervalMinutes)));
    }
    if (payload.levelMode) s.levelMode = payload.levelMode;
    if (payload.format) s.format = payload.format;
    if (Number.isFinite(Number(payload.questionCount))) {
      s.questionCount = Math.max(3, Math.min(40, Number(payload.questionCount)));
    }
    if (payload.examsPerRun !== undefined && Number.isFinite(Number(payload.examsPerRun))) {
      s.examsPerRun = Number(payload.examsPerRun);
    }
    if (payload.minDailyExams !== undefined && Number.isFinite(Number(payload.minDailyExams))) {
      s.minDailyExams = Number(payload.minDailyExams);
    }
    if (typeof payload.includeOnlineFetch === 'boolean') s.includeOnlineFetch = payload.includeOnlineFetch;
    if (payload.onlineSourceId) s.onlineSourceId = payload.onlineSourceId;

    Object.assign(s, clampDailyScheduleConfig(s));
    s.nextRunAt = new Date(Date.now() + s.intervalMinutes * 60_000).toISOString();
    store.scheduleLogs.unshift({
      at: new Date().toISOString(),
      type: 'config',
      message: `Cập nhật lịch định kỳ: mỗi ${s.intervalMinutes} phút · ${s.examsPerRun} đề/đợt · tối thiểu ${s.minDailyExams} đề/ngày (${s.enabled ? 'Đang bật' : 'Tạm tắt'}).`
    });
    saveMiniAppStore(store);
    await syncMiniAppBackgroundTask(s);
    return { schedule: s, scheduleLogs: store.scheduleLogs };
  }

  if (pathname === '/api/schedule/run-now' && method === 'POST') {
    requireLocalTeacher(store, token);
    return runMiniAppPeriodicCycle(true);
  }

  if (pathname === '/api/settings' && method === 'POST') {
    requireLocalTeacher(store, token);
    store.settings = store.settings || {};
    const s = store.settings;

    if (payload.aiProvider !== undefined) {
      const normalized = normalizeAiProvider(payload.aiProvider, '');
      if (!normalized) {
        throw new LocalHttpError(400, 'aiProvider không hợp lệ (chỉ hỗ trợ gemini, openai hoặc freellmapi).');
      }
      s.aiProvider = normalized;
    }

    if (payload.aiBaseUrl !== undefined) {
      if (typeof payload.aiBaseUrl !== 'string') {
        throw new LocalHttpError(400, 'aiBaseUrl phải là chuỗi URL hợp lệ (http:// hoặc https://).');
      }
      try {
        s.aiBaseUrl = validateAndNormalizeAiBaseUrl(payload.aiBaseUrl);
      } catch (err) {
        throw new LocalHttpError(400, err.message);
      }
    }

    if (payload.aiModel !== undefined) {
      if (typeof payload.aiModel !== 'string') {
        throw new LocalHttpError(400, 'aiModel phải là chuỗi hợp lệ.');
      }
      s.aiModel = payload.aiModel.trim() || DEFAULT_AI_MODEL;
    }

    if (payload.clearAiApiKey === true) {
      s.aiApiKey = '';
    } else if (typeof payload.aiApiKey === 'string') {
      const trimmedKey = payload.aiApiKey.trim();
      if (trimmedKey) {
        s.aiApiKey = trimmedKey;
      }
    }

    if (payload.clearGeminiApiKey === true) {
      s.geminiApiKey = '';
    } else if (typeof payload.geminiApiKey === 'string') {
      const trimmedGem = payload.geminiApiKey.trim();
      if (trimmedGem) {
        s.geminiApiKey = trimmedGem;
      }
    }

    if (Array.isArray(payload.customUrls)) {
      s.customUrls = payload.customUrls.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 10);
    }

    saveMiniAppStore(store);
    return getLocalTeacherSettings(s);
  }

  if (pathname === '/api/settings/ai-test' && method === 'POST') {
    requireLocalTeacher(store, token);
    const aiCfg = resolveLocalAiRequestConfig(payload, store.settings);

    if (aiCfg.provider === 'openai') {
      let normalizedBaseUrl;
      let modelsUrl;
      try {
        normalizedBaseUrl = validateAndNormalizeAiBaseUrl(aiCfg.baseUrl);
        modelsUrl = resolveOpenAiModelsUrl(normalizedBaseUrl);
      } catch (err) {
        throw new LocalHttpError(400, err.message);
      }

      await ensureLocalAiPermissions(modelsUrl);
      const headers = {};
      if (aiCfg.apiKey) {
        headers.Authorization = `Bearer ${aiCfg.apiKey}`;
      }

      let upstreamRes;
      try {
        upstreamRes = await fetch(modelsUrl, {
          method: 'GET',
          headers,
          signal: AbortSignal.timeout(15000)
        });
      } catch (err) {
        const safeMsg = redactSecret(err?.message || 'Không thể kết nối máy chủ AI.', aiCfg.apiKey);
        throw new LocalHttpError(502, `Không thể kết nối tới AI endpoint: ${safeMsg}`);
      }

      if (!upstreamRes.ok) {
        const errText = await upstreamRes.text().catch(() => '');
        const safeErr = redactSecret(errText.slice(0, 180), aiCfg.apiKey);
        throw new LocalHttpError(
          502,
          `Kiểm tra kết nối AI thất bại (${upstreamRes.status})${safeErr ? `: ${safeErr}` : ''}`
        );
      }

      const data = await upstreamRes.json().catch(() => ({}));
      const rawModels = Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.models)
          ? data.models
          : Array.isArray(data)
            ? data
            : [];
      const models = rawModels
        .map((m) => (typeof m === 'string' ? m : m?.id || m?.name || ''))
        .filter(Boolean);

      return {
        ok: true,
        provider: 'openai',
        baseUrl: normalizedBaseUrl,
        modelCount: models.length,
        models
      };
    }

    if (!aiCfg.apiKey) {
      throw new LocalHttpError(400, 'Chưa cấu hình Gemini API Key trong phần Cài đặt.');
    }
    const geminiModel = aiCfg.model && aiCfg.model !== 'auto' ? aiCfg.model : 'gemini-2.5-flash';
    return {
      ok: true,
      provider: 'gemini',
      model: geminiModel,
      modelCount: 1,
      models: [geminiModel]
    };
  }

  if (pathname === '/api/teacher/students' && method === 'GET') {
    requireLocalTeacher(store, token);
    return { students: store.users.filter((u) => u.role === 'student').map(sanitizeUser) };
  }

  if (pathname === '/api/teacher/students' && method === 'POST') {
    requireLocalTeacher(store, token);
    const { error, value } = validateAccountInput({
      username: payload.username,
      password: payload.password,
      fullName: payload.fullName,
      className: payload.className,
      schoolName: payload.schoolName,
      studentCode: payload.studentCode,
      requirePassword: true
    });
    if (error) throw new LocalHttpError(400, error);
    if (store.users.some((u) => u.username.toLowerCase() === value.username.toLowerCase())) {
      throw new LocalHttpError(409, 'Tên đăng nhập đã tồn tại.');
    }
    const { passwordHash, passwordSalt } = hashPasswordLocal(value.password);
    const student = {
      id: `usr_${Date.now().toString(36)}_${randomHex(2)}`,
      username: value.username,
      fullName: value.fullName,
      className: value.className,
      schoolName: value.schoolName,
      studentCode: value.studentCode,
      role: 'student',
      locked: Boolean(payload.locked),
      passwordHash,
      passwordSalt,
      createdAt: new Date().toISOString()
    };
    store.users.push(student);
    saveMiniAppStore(store);
    const safe = sanitizeUser(student);
    return { student: safe, user: safe };
  }

  if (pathname === '/api/teacher/students/bulk' && method === 'POST') {
    requireLocalTeacher(store, token);
    const rows = Array.isArray(payload.students) ? payload.students : null;
    if (!rows || !rows.length) {
      throw new LocalHttpError(400, 'Danh sách học sinh trống.');
    }
    if (rows.length > MAX_IMPORT_STUDENTS) {
      throw new LocalHttpError(400, `Mỗi lần chỉ tạo tối đa ${MAX_IMPORT_STUDENTS} học sinh.`);
    }
    const passwordRule = payload.passwordRule === 'stt_school' ? 'stt_school' : 'stt_class';
    const existingUsernames = store.users.map((u) => String(u.username || '').toLowerCase());
    const prepared = prepareBulkStudents({
      rows,
      passwordRule,
      defaultClassName: payload.defaultClassName || '',
      defaultSchoolName: payload.defaultSchoolName || '',
      existingUsernames
    });
    const toCreate = prepared.items.filter((item) => item.status === 'ok');
    const createdAt = new Date().toISOString();
    const created = toCreate.map((item, idx) => {
      const { passwordHash, passwordSalt } = hashPasswordLocal(item.password);
      const student = {
        id: `usr_${Date.now().toString(36)}_${idx.toString(36)}_${randomHex(2)}`,
        username: item.username,
        fullName: item.fullName,
        className: item.className,
        schoolName: item.schoolName,
        studentCode: item.studentCode,
        role: 'student',
        locked: false,
        passwordHash,
        passwordSalt,
        createdAt
      };
      store.users.push(student);
      return {
        ...sanitizeUser(student),
        stt: item.stt,
        initialPassword: item.password
      };
    });
    if (created.length > 0) saveMiniAppStore(store);
    const skipped = prepared.items
      .filter((item) => item.status === 'duplicate')
      .map(({ rowNumber, fullName, username, reason }) => ({ row: rowNumber, fullName, username, reason }));
    const errors = prepared.items
      .filter((item) => item.status === 'error')
      .map(({ rowNumber, fullName, username, reason }) => ({ row: rowNumber, fullName, username, reason }));
    return {
      passwordRule,
      createdCount: created.length,
      skippedCount: skipped.length,
      errorCount: errors.length,
      created,
      skipped,
      errors
    };
  }

  const stuMatch = pathname.match(/^\/api\/teacher\/students\/([^/]+)$/);
  if (stuMatch) {
    requireLocalTeacher(store, token);
    const studentId = decodeURIComponent(stuMatch[1]);
    const target = store.users.find((u) => u.id === studentId && u.role === 'student');
    if (!target) throw new LocalHttpError(404, 'Không tìm thấy học sinh.');

    if (method === 'PATCH') {
      if (payload.fullName !== undefined) {
        const name = String(payload.fullName ?? '').trim();
        if (!name) throw new LocalHttpError(400, 'Họ và tên học sinh không được để trống.');
        target.fullName = name;
      }
      if (payload.className !== undefined) target.className = String(payload.className ?? '').trim();
      if (payload.schoolName !== undefined) target.schoolName = String(payload.schoolName ?? '').trim();
      if (payload.studentCode !== undefined) target.studentCode = String(payload.studentCode ?? '').trim();
      if (payload.locked !== undefined) {
        if (typeof payload.locked !== 'boolean') throw new LocalHttpError(400, 'Trường locked phải là boolean.');
        target.locked = payload.locked;
      }
      const nextPwd = payload.password ?? payload.newPassword;
      if (nextPwd !== undefined && nextPwd !== null && String(nextPwd) !== '') {
        if (String(nextPwd).length < 4) throw new LocalHttpError(400, 'Mật khẩu đặt lại phải có ít nhất 4 ký tự.');
        const { passwordHash, passwordSalt } = hashPasswordLocal(String(nextPwd));
        target.passwordHash = passwordHash;
        target.passwordSalt = passwordSalt;
        store.sessions = store.sessions.filter((s) => s.userId !== studentId);
      }
      saveMiniAppStore(store);
      const safe = sanitizeUser(target);
      return { student: safe, user: safe };
    }

    if (method === 'DELETE') {
      store.users = store.users.filter((u) => u.id !== studentId);
      store.sessions = store.sessions.filter((s) => s.userId !== studentId);
      saveMiniAppStore(store);
      return { deleted: true, id: studentId };
    }
  }

  if (pathname === '/api/teacher/import-receipts' && method === 'POST') {
    requireLocalTeacher(store, token);
    const { receipts, invalidCount } = await extractAndDecodeResultReceipts(payload.text);
    if (!receipts.length) {
      throw new LocalHttpError(400, 'Không tìm thấy mã phiếu điểm VUX-KQ1 hợp lệ nào.');
    }
    const existingIds = new Set([
      ...store.testAttempts.map((a) => a.id),
      ...store.practiceAttempts.map((a) => a.id)
    ]);
    let importedCount = 0;
    let skippedCount = 0;
    for (const r of receipts) {
      if (existingIds.has(r.id)) {
        skippedCount++;
        continue;
      }
      existingIds.add(r.id);
      if (r.kind === 'practice') store.practiceAttempts.unshift(r);
      else store.testAttempts.unshift(r);
      importedCount++;
    }
    if (importedCount > 0) saveMiniAppStore(store);
    return { importedCount, skippedCount, invalidCount };
  }

  if (pathname === '/api/teacher/results' && method === 'GET') {
    requireLocalTeacher(store, token);
    const examId = urlObj.searchParams.get('examId') || '';
    const exam = examId ? store.exams.find((e) => e.id === examId) || null : null;
    const pool = exam && exam.kind === 'practice' ? store.practiceAttempts : store.testAttempts;
    const filtered = pool.filter((a) => a.submitterRole !== 'teacher' && (!examId || a.examId === examId));
    const results = filtered.map((a) => {
      const student = store.users.find((u) => u.id === a.studentId);
      const items = a.items || a.details || [];
      return {
        id: a.id,
        examId: a.examId,
        examTitle: a.examTitle || exam?.title || '',
        kind: a.kind || exam?.kind || 'test',
        studentId: a.studentId || null,
        studentName: student?.fullName || a.studentName || '',
        studentClass: student?.className ?? a.studentClass ?? '',
        studentCode: student?.studentCode ?? a.studentCode ?? '',
        username: student?.username || a.username || '',
        score10: a.score10,
        earnedTotal: a.earnedTotal,
        maxTotal: a.maxTotal,
        accuracy: a.accuracy,
        timeSpentSeconds: a.timeSpentSeconds ?? 0,
        submittedAt: a.submittedAt,
        attemptNumber: a.attemptNumber ?? 1,
        items,
        details: items,
        byTopic: a.byTopic || {},
        bySection: a.bySection || {},
        byDifficulty: a.byDifficulty || {}
      };
    });

    let missingStudents = [];
    if (examId) {
      const submittedIds = new Set(results.map((r) => r.studentId).filter(Boolean));
      const allowedClasses = exam?.testConfig?.allowedClasses || [];
      missingStudents = store.users
        .filter((u) => u.role === 'student' && isClassAllowedForStudent(allowedClasses, u.className) && !submittedIds.has(u.id))
        .map(sanitizeUser);
    }

    return {
      examId: examId || null,
      exam: exam
        ? { id: exam.id, title: exam.title, kind: exam.kind, status: exam.status, testConfig: exam.testConfig }
        : null,
      results,
      missingStudents
    };
  }

  throw new LocalHttpError(404, `Unsupported MiniApp route: ${method} ${pathname}`);
}
