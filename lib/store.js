/**
 * Persistent JSON store for Vux (Node.js server).
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { generateExam, MIN_DAILY_EXAMS, clampDailyScheduleConfig } from '../public/physics-engine.js';
import {
  SESSION_TTL_MS,
  generateSessionToken,
  hashPassword,
  sanitizeUser
} from './auth.js';

export const DEFAULT_SCHEDULE = {
  enabled: true,
  intervalMinutes: 1440, // Daily by default
  preset: 'daily', // 'hourly' | 'daily' | 'weekly' | 'custom'
  levelMode: 'rotate', // 'rotate' | 'cap2' | 'cap3' | 'daihoc' | 'all'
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

export const VALID_EXAM_KINDS = new Set(['practice', 'test']);
export const VALID_EXAM_STATUSES = new Set(['published', 'open', 'closed', 'draft']);
export const MAX_AUTO_EXAMS = 80;
export const MAX_PRACTICE_ATTEMPTS = 300;
export const MAX_TEST_ATTEMPTS = 2000;
export const MAX_SCHEDULE_LOGS = 50;

export const DEFAULT_AI_PROVIDER = 'gemini';
export const DEFAULT_AI_BASE_URL = 'http://localhost:3001/v1';
export const DEFAULT_AI_MODEL = 'auto';

export const DEFAULT_SETTINGS = {
  geminiApiKey: '',
  aiProvider: DEFAULT_AI_PROVIDER,
  aiBaseUrl: DEFAULT_AI_BASE_URL,
  aiApiKey: '',
  aiModel: DEFAULT_AI_MODEL,
  customUrls: []
};

export function normalizeAiProvider(raw, fallback = DEFAULT_AI_PROVIDER) {
  if (raw === undefined || raw === null) return fallback;
  const val = String(raw).trim().toLowerCase();
  if (!val) return fallback;
  if (val === 'freellmapi' || val === 'openai') return 'openai';
  if (val === 'gemini') return 'gemini';
  return fallback;
}

function formatKeyHint(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '••••';
  return `...${s.slice(-4)}`;
}

function resolveStoreSettings(rawSettings = {}) {
  const s = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  const envProvider = normalizeAiProvider(process.env.VUX_AI_PROVIDER, '');
  const envBaseUrl = String(process.env.VUX_AI_BASE_URL || '').trim();
  const envApiKey = String(process.env.VUX_AI_API_KEY || '').trim();
  const envModel = String(process.env.VUX_AI_MODEL || '').trim();

  const storedProvider = normalizeAiProvider(s.aiProvider, '');
  const storedBaseUrl = typeof s.aiBaseUrl === 'string' ? s.aiBaseUrl.trim() : '';
  const storedApiKey = typeof s.aiApiKey === 'string' ? s.aiApiKey.trim() : '';
  const storedModel = typeof s.aiModel === 'string' ? s.aiModel.trim() : '';

  return {
    geminiApiKey: typeof s.geminiApiKey === 'string' ? s.geminiApiKey.trim() : '',
    aiProvider: storedProvider || envProvider || DEFAULT_SETTINGS.aiProvider,
    aiBaseUrl: storedBaseUrl || envBaseUrl || DEFAULT_SETTINGS.aiBaseUrl,
    aiApiKey: storedApiKey || envApiKey || DEFAULT_SETTINGS.aiApiKey,
    aiModel: storedModel || envModel || DEFAULT_SETTINGS.aiModel,
    customUrls: Array.isArray(s.customUrls) ? s.customUrls : []
  };
}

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

function normalizeIsoOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function normalizeAllowedClasses(raw) {
  if (Array.isArray(raw)) {
    return raw.map((c) => String(c ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
  }
  return [];
}

export function normalizeTestConfig(rawConfig = {}, kind = 'practice') {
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
    showSolutionsAfterSubmit:
      typeof cfg.showSolutionsAfterSubmit === 'boolean' ? cfg.showSolutionsAfterSubmit : true
  };
}

export function normalizeExamMetadata(exam, defaults = {}) {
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
    exam?.createdByRole === 'teacher' || defaults.createdByRole === 'teacher'
      ? 'teacher'
      : 'system';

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

/**
 * Strips all answer keys, solutions, explanations, rubrics, statement truth flags,
 * and test access codes from an exam object before sending to a student.
 * Never mutates the original stored exam.
 */
export function sanitizeExamForStudent(exam) {
  if (!exam || typeof exam !== 'object') return null;
  const norm = normalizeExamMetadata(exam);
  const { accessCode, ...safeTestConfig } = norm.testConfig;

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
      hasAccessCode: Boolean(accessCode)
    },
    questions: sanitizedQuestions
  };
}

export function isClassAllowedForStudent(allowedClasses = [], studentClass = '') {
  if (!Array.isArray(allowedClasses) || allowedClasses.length === 0) return true;
  const normalizedStudentClass = String(studentClass || '').trim().toLowerCase();
  if (!normalizedStudentClass) return false;
  return allowedClasses.some((c) => String(c || '').trim().toLowerCase() === normalizedStudentClass);
}

export function isExamVisibleToStudent(exam, user) {
  if (!exam || !user) return false;
  const kind = exam.kind === 'test' ? 'test' : 'practice';
  if (kind === 'practice') {
    return exam.status === 'published';
  }
  if (exam.status !== 'open' && exam.status !== 'closed') {
    return false;
  }
  return isClassAllowedForStudent(exam.testConfig?.allowedClasses || [], user.className);
}

function isProtectedExam(exam) {
  return exam?.createdByRole === 'teacher' || exam?.kind === 'test';
}

export function createInitialData() {
  const now = new Date();
  const nextRun = new Date(now.getTime() + DEFAULT_SCHEDULE.intervalMinutes * 60_000);

  const seedExams = [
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
    scheduleLogs: [
      {
        at: now.toISOString(),
        type: 'init',
        message: 'Khởi tạo 3 bộ đề mẫu tự sinh (Cấp 2, Cấp 3, Đại học).'
      }
    ],
    settings: resolveStoreSettings()
  };
}

export function exportPublicExamsFeed(exams = [], { updatedAt = new Date().toISOString() } = {}) {
  const publicExams = (Array.isArray(exams) ? exams : [])
    .filter((exam) => exam && exam.kind === 'practice' && exam.status === 'published' && Array.isArray(exam.questions) && exam.questions.length > 0)
    .map((exam) => {
      const norm = normalizeExamMetadata(exam, { kind: 'practice', status: 'published', createdBy: null, createdByRole: 'system' });
      return {
        ...norm,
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
      };
    });

  const digest = publicExams
    .map((e) => `${e.id}|${e.updatedAt || e.createdAt || ''}|${e.title || ''}|${e.questions.length}`)
    .join('\n');
  const rev = crypto.createHash('sha1').update(digest).digest('hex').slice(0, 12);

  return {
    rev,
    updatedAt,
    examCount: publicExams.length,
    exams: publicExams
  };
}

export class Store {
  constructor(filePath) {
    this.filePath = filePath;
    this._listeners = new Set();
    this.data = this._load();
    this.ensureEnvTeacher();
  }

  onChange(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  getStateRev() {
    const examsSig = (this.data.exams || [])
      .map((e) => `${e.id}|${e.kind}|${e.status}|${e.updatedAt || e.createdAt || ''}|${e.title || ''}|${e.questions?.length || 0}`)
      .join(';');
    const sched = this.data.schedule || {};
    return crypto
      .createHash('sha1')
      .update(
        `${examsSig}#${this.data.users.length}:${this.data.practiceAttempts.length}:${this.data.testAttempts.length}:${sched.lastRunAt || ''}:${sched.enabled ? 1 : 0}`
      )
      .digest('hex')
      .slice(0, 12);
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.exams)) {
          const legacyAttempts = Array.isArray(parsed.attempts) ? parsed.attempts : [];
          const hasSplitAttempts = Array.isArray(parsed.practiceAttempts) || Array.isArray(parsed.testAttempts);
          const practiceAttempts = Array.isArray(parsed.practiceAttempts) ? [...parsed.practiceAttempts] : [];
          const testAttempts = Array.isArray(parsed.testAttempts) ? [...parsed.testAttempts] : [];

          let migratedLegacy = false;
          if (!hasSplitAttempts && legacyAttempts.length > 0) {
            migratedLegacy = true;
            for (const att of legacyAttempts) {
              if (!att || typeof att !== 'object') continue;
              if (att.kind === 'test') {
                testAttempts.push(att);
              } else {
                practiceAttempts.push({ ...att, kind: att.kind || 'practice' });
              }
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

          // Upgrade untouched legacy seed-cap3 -> official 28-question MOET THPT exam
          const totalAttempts = practiceAttempts.length + testAttempts.length;
          const hasLegacyOnly =
            totalAttempts === 0 &&
            exams.some((e) => e.scheduleTag === 'seed-cap3') &&
            !exams.some((e) => e.scheduleTag === 'seed-cap3-thpt2025');
          if (hasLegacyOnly) {
            const upgradedCap3 = normalizeExamMetadata(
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
            exams = exams.map((e) => (e.scheduleTag === 'seed-cap3' ? upgradedCap3 : e));
          }

          const nowMs = Date.now();
          const sessions = Array.isArray(parsed.sessions)
            ? parsed.sessions.filter((s) => s && s.token && s.userId && Date.parse(s.expiresAt) > nowMs)
            : [];

          const mergedSchedule = { ...DEFAULT_SCHEDULE, ...(parsed.schedule || {}) };
          const clampedSchedule = clampDailyScheduleConfig(mergedSchedule);

          const loaded = {
            exams,
            users: Array.isArray(parsed.users) ? parsed.users : [],
            sessions,
            practiceAttempts,
            testAttempts,
            schedule: { ...mergedSchedule, ...clampedSchedule },
            scheduleLogs: Array.isArray(parsed.scheduleLogs) ? parsed.scheduleLogs : [],
            settings: resolveStoreSettings(parsed.settings)
          };

          if (hasLegacyOnly || migratedLegacy) {
            this._saveData(loaded);
          }
          return loaded;
        }
      }
    } catch {
      // Corrupt or unreadable file -> recreate cleanly
    }
    const init = createInitialData();
    this._saveData(init);
    return init;
  }

  _saveData(data) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  pruneExpiredSessions() {
    const nowMs = Date.now();
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((s) => {
      if (!s || !s.token || !s.userId) return false;
      const exp = Date.parse(s.expiresAt);
      return Number.isFinite(exp) && exp > nowMs;
    });
    return this.data.sessions.length !== before;
  }

  save() {
    this.pruneExpiredSessions();

    // Always retain teacher-created and test exams; cap auto-generated exams at MAX_AUTO_EXAMS
    let autoCount = 0;
    this.data.exams = this.data.exams.filter((exam) => {
      if (isProtectedExam(exam)) return true;
      autoCount += 1;
      return autoCount <= MAX_AUTO_EXAMS;
    });

    // Separate retention limits so practiceAttempts never evict testAttempts
    if (this.data.practiceAttempts.length > MAX_PRACTICE_ATTEMPTS) {
      this.data.practiceAttempts = this.data.practiceAttempts.slice(0, MAX_PRACTICE_ATTEMPTS);
    }
    if (this.data.testAttempts.length > MAX_TEST_ATTEMPTS) {
      this.data.testAttempts = this.data.testAttempts.slice(0, MAX_TEST_ATTEMPTS);
    }
    if (this.data.scheduleLogs.length > MAX_SCHEDULE_LOGS) {
      this.data.scheduleLogs = this.data.scheduleLogs.slice(0, MAX_SCHEDULE_LOGS);
    }
    if (this.data.sessions.length > 500) {
      this.data.sessions = this.data.sessions.slice(0, 500);
    }

    this._saveData(this.data);
    for (const listener of this._listeners) {
      try {
        listener(this);
      } catch {
        // never break persistence on observer failure
      }
    }
  }

  // -------------------------------------------------------------------------
  // Users & Sessions
  // -------------------------------------------------------------------------

  hasTeacher() {
    return this.data.users.some((u) => u.role === 'teacher');
  }

  findUserByUsername(username) {
    const needle = String(username || '').trim().toLowerCase();
    if (!needle) return null;
    return this.data.users.find((u) => String(u.username || '').trim().toLowerCase() === needle) || null;
  }

  findUserById(userId) {
    if (!userId) return null;
    return this.data.users.find((u) => u.id === userId) || null;
  }

  ensureEnvTeacher() {
    const username = String(process.env.VUX_TEACHER_USERNAME || '').trim();
    const password = String(process.env.VUX_TEACHER_PASSWORD || '');
    if (!username || !password || this.hasTeacher()) return null;
    if (this.findUserByUsername(username)) return null;

    const { passwordHash, passwordSalt } = hashPassword(password);
    const teacher = {
      id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      username,
      fullName: String(process.env.VUX_TEACHER_FULLNAME || 'Giáo viên Vux').trim() || 'Giáo viên Vux',
      className: '',
      studentCode: '',
      role: 'teacher',
      locked: false,
      passwordHash,
      passwordSalt,
      createdAt: new Date().toISOString()
    };
    this.data.users.push(teacher);
    this.save();
    return teacher;
  }

  addUser({ username, password, fullName, className = '', studentCode = '', role = 'student', locked = false }) {
    const { passwordHash, passwordSalt } = hashPassword(password);
    const user = {
      id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      username: String(username).trim(),
      fullName: String(fullName).trim(),
      className: String(className || '').trim(),
      studentCode: String(studentCode || '').trim(),
      role: role === 'teacher' ? 'teacher' : 'student',
      locked: Boolean(locked),
      passwordHash,
      passwordSalt,
      createdAt: new Date().toISOString()
    };
    this.data.users.push(user);
    this.save();
    return user;
  }

  updateUser(userId, patch = {}) {
    const user = this.findUserById(userId);
    if (!user) return null;
    if (typeof patch.fullName === 'string') user.fullName = patch.fullName.trim();
    if (typeof patch.className === 'string') user.className = patch.className.trim();
    if (typeof patch.studentCode === 'string') user.studentCode = patch.studentCode.trim();
    if (typeof patch.locked === 'boolean') user.locked = patch.locked;
    if (typeof patch.password === 'string' && patch.password.length > 0) {
      const { passwordHash, passwordSalt } = hashPassword(patch.password);
      user.passwordHash = passwordHash;
      user.passwordSalt = passwordSalt;
    }
    this.save();
    return user;
  }

  removeUser(userId) {
    const before = this.data.users.length;
    this.data.users = this.data.users.filter((u) => u.id !== userId);
    if (this.data.users.length === before) return false;
    this.data.sessions = this.data.sessions.filter((s) => s.userId !== userId);
    this.save();
    return true;
  }

  getStudents() {
    return this.data.users.filter((u) => u.role === 'student').map(sanitizeUser);
  }

  createSession(userId, ttlMs = SESSION_TTL_MS) {
    this.pruneExpiredSessions();
    const now = Date.now();
    const session = {
      token: generateSessionToken(),
      userId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString()
    };
    this.data.sessions.unshift(session);
    this.save();
    return session;
  }

  getSession(token) {
    if (!token) return null;
    const session = this.data.sessions.find((s) => s.token === token);
    if (!session) return null;
    const exp = Date.parse(session.expiresAt);
    if (!Number.isFinite(exp) || exp <= Date.now()) {
      this.pruneExpiredSessions();
      this.save();
      return null;
    }
    return session;
  }

  removeSession(token) {
    if (!token) return false;
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((s) => s.token !== token);
    const changed = this.data.sessions.length !== before;
    if (changed) this.save();
    return changed;
  }

  removeUserSessions(userId, keepToken = null) {
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(
      (s) => s.userId !== userId || (keepToken && s.token === keepToken)
    );
    if (this.data.sessions.length !== before) {
      this.save();
    }
  }

  // -------------------------------------------------------------------------
  // Exams & Attempts
  // -------------------------------------------------------------------------

  addExam(exam) {
    const normalized = normalizeExamMetadata(exam);
    this.data.exams.unshift(normalized);
    this.save();
    return normalized;
  }

  updateExam(examId, updater) {
    const idx = this.data.exams.findIndex((e) => e.id === examId);
    if (idx === -1) return null;
    const current = this.data.exams[idx];
    const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
    const normalized = normalizeExamMetadata(next);
    this.data.exams[idx] = normalized;
    this.save();
    return normalized;
  }

  removeExam(examId) {
    const before = this.data.exams.length;
    this.data.exams = this.data.exams.filter((e) => e.id !== examId);
    if (this.data.exams.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  getExam(examId) {
    return this.data.exams.find((e) => e.id === examId) || null;
  }

  addAttempt(attempt) {
    if (attempt.kind === 'test') {
      this.data.testAttempts.unshift(attempt);
    } else {
      this.data.practiceAttempts.unshift(attempt);
    }
    this.save();
    return attempt;
  }

  getUserExamAttemptCount(userId, examId, kind = 'test') {
    const list = kind === 'test' ? this.data.testAttempts : this.data.practiceAttempts;
    return list.filter((a) => a.examId === examId && a.studentId === userId).length;
  }

  getUserAttempts(userId) {
    const practiceAttempts = this.data.practiceAttempts.filter((a) => a.studentId === userId);
    const testAttempts = this.data.testAttempts.filter((a) => a.studentId === userId);
    const all = [...testAttempts, ...practiceAttempts].sort(
      (a, b) => Date.parse(b.submittedAt || 0) - Date.parse(a.submittedAt || 0)
    );
    return { practiceAttempts, testAttempts, all };
  }

  addLog(type, message) {
    this.data.scheduleLogs.unshift({
      at: new Date().toISOString(),
      type,
      message
    });
    this.save();
  }

  // -------------------------------------------------------------------------
  // Role-Scoped State Views
  // -------------------------------------------------------------------------

  getTeacherSettings() {
    const s = this.data.settings || {};
    const geminiApiKey = String(s.geminiApiKey || '');
    const aiApiKey = String(s.aiApiKey || '');
    return {
      hasGeminiApiKey: Boolean(geminiApiKey),
      geminiKeyHint: formatKeyHint(geminiApiKey),
      aiProvider: normalizeAiProvider(s.aiProvider, DEFAULT_AI_PROVIDER),
      aiBaseUrl: String(s.aiBaseUrl || DEFAULT_AI_BASE_URL),
      aiModel: String(s.aiModel || DEFAULT_AI_MODEL),
      hasAiApiKey: Boolean(aiApiKey),
      aiKeyHint: formatKeyHint(aiApiKey),
      customUrls: Array.isArray(s.customUrls) ? s.customUrls : []
    };
  }

  getTeacherState(currentUser = null) {
    const allAttempts = [...this.data.testAttempts, ...this.data.practiceAttempts].sort(
      (a, b) => Date.parse(b.submittedAt || 0) - Date.parse(a.submittedAt || 0)
    );
    return {
      user: currentUser ? sanitizeUser(currentUser) : null,
      exams: this.data.exams,
      attempts: allAttempts,
      practiceAttempts: this.data.practiceAttempts,
      testAttempts: this.data.testAttempts,
      users: this.getStudents(),
      schedule: this.data.schedule,
      scheduleLogs: this.data.scheduleLogs,
      settings: this.getTeacherSettings()
    };
  }

  getStudentState(user) {
    const { practiceAttempts, testAttempts, all } = this.getUserAttempts(user.id);
    const exams = this.data.exams
      .filter((exam) => isExamVisibleToStudent(exam, user))
      .map((exam) => {
        const sanitized = sanitizeExamForStudent(exam);
        return {
          ...sanitized,
          myAttemptCount: this.getUserExamAttemptCount(user.id, exam.id, sanitized.kind)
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

  getPublicState() {
    return {
      exams: this.data.exams
        .filter((e) => e.kind === 'practice' && e.status === 'published')
        .map(sanitizeExamForStudent),
      attempts: [],
      practiceAttempts: [],
      testAttempts: []
    };
  }
}
