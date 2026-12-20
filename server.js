/**
 * Vux — Standalone Node.js HTTP Server & Periodic Scheduler.
 * Zero external dependencies.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writePublicExamsFeedFile } from './scripts/sync-exams-web.mjs';
import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  Store,
  VALID_EXAM_KINDS,
  VALID_EXAM_STATUSES,
  isClassAllowedForStudent,
  isExamVisibleToStudent,
  normalizeAiProvider,
  normalizeExamMetadata,
  normalizeTestConfig,
  sanitizeExamForStudent
} from './lib/store.js';
import {
  extractTokenFromRequest,
  sanitizeUser,
  validateAccountInput,
  verifyPassword
} from './lib/auth.js';
import { PeriodicScheduler, runScheduledCycle } from './lib/scheduler.js';
import { clampDailyScheduleConfig, generateExam } from './public/physics-engine.js';
import { fetchOnlineExam } from './public/online-fetcher.js';
import { parseExamText } from './public/text-parser.js';
import { gradeExam, gradeQuestion, parseNumericInput } from './public/exam-grader.js';
import { extractAndDecodeResultReceipts } from './public/share-codec.js';
import {
  getExamSourcesCatalog,
  previewImportFromFile,
  previewImportFromUrl,
  searchExamSources
} from './lib/exam-sources/index.js';
import {
  generateExamWithAI,
  generateExamWithGemini,
  redactSecret,
  resolveOpenAiModelsUrl,
  validateAndNormalizeAiBaseUrl
} from './lib/ai-generator.js';

export { sanitizeExamForStudent };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8'
};

const MEDIA_BINARY_EXTS = new Set(['.webm', '.mp4', '.webp', '.png']);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, If-None-Match');
  res.setHeader('Access-Control-Expose-Headers', 'ETag');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(res, status, data) {
  const rawBuf = Buffer.from(JSON.stringify(data), 'utf8');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, If-None-Match',
    'Access-Control-Expose-Headers': 'ETag',
    'Access-Control-Max-Age': '86400'
  };

  if (status === 200 && res._reqMethod === 'GET' && rawBuf.length >= 1024) {
    const etag = `W/"${crypto.createHash('sha1').update(rawBuf).digest('hex').slice(0, 20)}"`;
    headers.ETag = etag;
    if (res._ifNoneMatch && res._ifNoneMatch === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
  }

  if (res._reqMethod === 'HEAD') {
    res.writeHead(status, headers);
    res.end();
    return;
  }

  let outBuf = rawBuf;
  const ae = String(res._acceptEncoding || '');
  if (rawBuf.length >= 1024) {
    if (/\bbr\b/i.test(ae)) {
      outBuf = zlib.brotliCompressSync(rawBuf, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 }
      });
      headers['Content-Encoding'] = 'br';
      headers.Vary = 'Accept-Encoding';
    } else if (/\bgzip\b/i.test(ae)) {
      outBuf = zlib.gzipSync(rawBuf, { level: 6 });
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    }
  }
  headers['Content-Length'] = outBuf.length;
  res.writeHead(status, headers);
  res.end(outBuf);
}

async function readJsonBody(req, maxBytes = 1_048_576) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new HttpError(413, 'Dữ liệu gửi lên vượt quá giới hạn 1MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new HttpError(400, 'Dữ liệu JSON phải là một object hợp lệ.'));
        }
        resolve(parsed);
      } catch {
        reject(new HttpError(400, 'JSON không hợp lệ.'));
      }
    });
    req.on('error', reject);
  });
}

function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader || typeof rangeHeader !== 'string') return null;
  const trimmed = rangeHeader.trim();
  if (!/^bytes=/i.test(trimmed)) return null;
  const match = trimmed.match(/^bytes=(\d*)-(\d*)$/i);
  if (!match) return { valid: false };

  const [, startStr, endStr] = match;
  if (totalSize <= 0 || (!startStr && !endStr)) return { valid: false };

  let start;
  let end;
  if (!startStr) {
    const suffixLen = Number(endStr);
    if (!Number.isSafeInteger(suffixLen) || suffixLen <= 0) return { valid: false };
    start = Math.max(0, totalSize - suffixLen);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr ? Math.min(Number(endStr), totalSize - 1) : totalSize - 1;
  }

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= totalSize ||
    start > end
  ) {
    return { valid: false };
  }
  return { valid: true, start, end };
}

function serveStaticFile(reqPath, res, req) {
  const cleanRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, cleanRel);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== path.join(PUBLIC_DIR, 'index.html')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let targetFile = resolved;
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    targetFile = path.join(PUBLIC_DIR, 'index.html');
  }

  const stat = fs.statSync(targetFile);
  const totalSize = stat.size;
  const ext = path.extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isHead = req?.method === 'HEAD';
  const isMediaBinary = MEDIA_BINARY_EXTS.has(ext);
  const range = parseByteRange(req?.headers?.range, totalSize);

  if (range) {
    if (!range.valid) {
      res.writeHead(416, {
        'Content-Range': `bytes */${totalSize}`,
        'Accept-Ranges': 'bytes'
      });
      res.end();
      return;
    }

    const chunkSize = range.end - range.start + 1;
    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Range': `bytes ${range.start}-${range.end}/${totalSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize
    });
    if (isHead) {
      res.end();
      return;
    }
    fs.createReadStream(targetFile, { start: range.start, end: range.end }).pipe(res);
    return;
  }

  const headers = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Content-Length': totalSize
  };
  if (isMediaBinary) {
    headers['X-Content-Type-Options'] = 'nosniff';
  }
  res.writeHead(200, headers);
  if (isHead) {
    res.end();
    return;
  }
  fs.createReadStream(targetFile).pipe(res);
}

function authenticateRequest(req, store) {
  const token = extractTokenFromRequest(req);
  if (!token) return { token: null, session: null, user: null };
  const session = store.getSession(token);
  if (!session) return { token, session: null, user: null };
  const user = store.findUserById(session.userId);
  if (!user) return { token, session, user: null };
  return { token, session, user };
}

function requireAuth(req, store) {
  const auth = authenticateRequest(req, store);
  if (!auth.user) {
    throw new HttpError(401, 'Vui lòng đăng nhập để sử dụng chức năng này.');
  }
  if (auth.user.locked) {
    throw new HttpError(403, 'Tài khoản đã bị giáo viên khoá.');
  }
  return auth;
}

function requireTeacher(req, store) {
  const auth = requireAuth(req, store);
  if (auth.user.role !== 'teacher') {
    throw new HttpError(403, 'Chỉ giáo viên mới có quyền thực hiện thao tác này.');
  }
  return auth;
}

function resolveAiRequestConfig(body = {}, settings = {}) {
  const rawProvider = body.provider ?? body.aiProvider;
  let provider;
  if (rawProvider !== undefined && rawProvider !== null && String(rawProvider).trim() !== '') {
    provider = normalizeAiProvider(rawProvider, '');
    if (!provider) {
      throw new HttpError(400, 'aiProvider không hợp lệ (chỉ hỗ trợ gemini, openai hoặc freellmapi).');
    }
  } else {
    provider =
      normalizeAiProvider(settings.aiProvider, '') ||
      (settings.aiApiKey ? 'openai' : 'gemini');
  }

  const model =
    (typeof body.model === 'string' && body.model.trim()) ||
    (typeof body.aiModel === 'string' && body.aiModel.trim()) ||
    settings.aiModel ||
    DEFAULT_AI_MODEL;

  if (provider === 'openai') {
    const apiKey =
      (typeof body.apiKey === 'string' && body.apiKey.trim()) ||
      (typeof body.aiApiKey === 'string' && body.aiApiKey.trim()) ||
      settings.aiApiKey ||
      '';
    const baseUrl =
      (typeof body.baseUrl === 'string' && body.baseUrl.trim()) ||
      (typeof body.aiBaseUrl === 'string' && body.aiBaseUrl.trim()) ||
      settings.aiBaseUrl ||
      DEFAULT_AI_BASE_URL;
    return { provider, apiKey, baseUrl, model };
  }

  const apiKey =
    (typeof body.apiKey === 'string' && body.apiKey.trim()) ||
    (typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()) ||
    settings.geminiApiKey ||
    '';
  return { provider: 'gemini', apiKey, baseUrl: undefined, model };
}

function parseExamKindAndStatus(body, defaults = {}) {
  let kind = defaults.kind || 'practice';
  if (body.kind !== undefined) {
    if (!VALID_EXAM_KINDS.has(body.kind)) {
      throw new HttpError(400, 'Loại đề (kind) phải là "practice" hoặc "test".');
    }
    kind = body.kind;
  }

  let status = defaults.status || (kind === 'test' ? 'open' : 'published');
  if (body.status !== undefined) {
    if (!VALID_EXAM_STATUSES.has(body.status)) {
      throw new HttpError(400, 'Trạng thái đề (status) không hợp lệ.');
    }
    status = body.status;
  }

  let durationMinutes = defaults.durationMinutes;
  if (body.durationMinutes !== undefined && body.durationMinutes !== null && body.durationMinutes !== '') {
    const dur = Number(body.durationMinutes);
    if (!Number.isFinite(dur) || dur < 1 || dur > 600) {
      throw new HttpError(400, 'Thời lượng làm bài phải nằm trong khoảng 1–600 phút.');
    }
    durationMinutes = Math.round(dur);
  }

  return { kind, status, durationMinutes };
}

function parseValidatedTestConfig(rawConfig, kind = 'practice', baseConfig = null) {
  if (rawConfig !== undefined && rawConfig !== null && (typeof rawConfig !== 'object' || Array.isArray(rawConfig))) {
    throw new HttpError(400, 'testConfig phải là một object hợp lệ.');
  }

  const incoming = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  if (incoming.opensAt !== undefined && incoming.opensAt !== null && incoming.opensAt !== '') {
    if (!Number.isFinite(Date.parse(incoming.opensAt))) {
      throw new HttpError(400, 'Thời gian mở đề (opensAt) không đúng định dạng ngày giờ.');
    }
  }
  if (incoming.closesAt !== undefined && incoming.closesAt !== null && incoming.closesAt !== '') {
    if (!Number.isFinite(Date.parse(incoming.closesAt))) {
      throw new HttpError(400, 'Thời gian đóng đề (closesAt) không đúng định dạng ngày giờ.');
    }
  }
  if (incoming.maxAttempts !== undefined && incoming.maxAttempts !== null && incoming.maxAttempts !== '') {
    const num = Number(incoming.maxAttempts);
    if (!Number.isFinite(num) || num < 0) {
      throw new HttpError(400, 'Số lượt làm bài tối đa (maxAttempts) không hợp lệ.');
    }
  }

  const merged = baseConfig ? { ...baseConfig, ...incoming } : incoming;
  const normalized = normalizeTestConfig(merged, kind);
  if (normalized.opensAt && normalized.closesAt) {
    if (Date.parse(normalized.opensAt) >= Date.parse(normalized.closesAt)) {
      throw new HttpError(400, 'Thời gian đóng đề (closesAt) phải sau thời gian mở đề (opensAt).');
    }
  }
  return normalized;
}

function validateAndNormalizeManualQuestions(questions, { level = 'cap3', topicId = 'all' } = {}) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new HttpError(400, 'Đề thi phải có ít nhất 1 câu hỏi.');
  }
  if (questions.length > 100) {
    throw new HttpError(400, 'Mỗi đề thi thủ công tối đa 100 câu hỏi.');
  }

  const nowTag = Date.now().toString(36);
  return questions.map((q, idx) => {
    if (!q || typeof q !== 'object' || Array.isArray(q)) {
      throw new HttpError(400, `Câu ${idx + 1}: dữ liệu câu hỏi không hợp lệ.`);
    }

    const prompt = String(q.prompt ?? q.question ?? '').trim();
    if (!prompt) {
      throw new HttpError(400, `Câu ${idx + 1}: thiếu nội dung câu hỏi (prompt).`);
    }

    const format = String(q.format || '').trim();
    if (!['mcq', 'tf2025', 'short', 'essay'].includes(format)) {
      throw new HttpError(400, `Câu ${idx + 1}: định dạng "${format}" không hợp lệ (chỉ hỗ trợ mcq, tf2025, short, essay).`);
    }

    let maxPoints;
    if (q.maxPoints !== undefined && q.maxPoints !== null && q.maxPoints !== '') {
      const pts = Number(q.maxPoints);
      if (!Number.isFinite(pts) || pts <= 0) {
        throw new HttpError(400, `Câu ${idx + 1}: điểm tối đa (maxPoints) phải lớn hơn 0.`);
      }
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
    if (Number.isInteger(Number(q.section)) && Number(q.section) > 0) base.section = Number(q.section);
    if (Number.isInteger(Number(q.sectionIndex)) && Number(q.sectionIndex) > 0) base.sectionIndex = Number(q.sectionIndex);

    if (format === 'mcq') {
      if (!Array.isArray(q.choices) || q.choices.length < 2) {
        throw new HttpError(400, `Câu ${idx + 1} (MCQ): cần ít nhất 2 phương án lựa chọn.`);
      }
      const choices = q.choices.map((c) => String(c ?? '').trim());
      if (choices.some((c) => !c)) {
        throw new HttpError(400, `Câu ${idx + 1} (MCQ): các phương án lựa chọn không được để trống.`);
      }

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
        throw new HttpError(400, `Câu ${idx + 1} (MCQ): đáp án đúng (answerIndex) không hợp lệ.`);
      }

      return {
        ...base,
        section: base.section || 1,
        choices,
        answerIndex
      };
    }

    if (format === 'tf2025') {
      if (!Array.isArray(q.statements) || q.statements.length !== 4) {
        throw new HttpError(400, `Câu ${idx + 1} (Đúng/Sai): cần đủ 4 ý a, b, c, d.`);
      }
      const statements = q.statements.map((st, sIdx) => {
        if (!st || typeof st !== 'object') {
          throw new HttpError(400, `Câu ${idx + 1} (Đúng/Sai): ý ${sIdx + 1} không hợp lệ.`);
        }
        const text = String(st.text ?? '').trim();
        if (!text) {
          throw new HttpError(400, `Câu ${idx + 1} (Đúng/Sai): nội dung ý ${sIdx + 1} không được để trống.`);
        }
        if (typeof st.isTrue !== 'boolean') {
          throw new HttpError(400, `Câu ${idx + 1} (Đúng/Sai): thiếu giá trị boolean isTrue ở ý ${sIdx + 1}.`);
        }
        const cleanLabel = String(st.label ?? '').replace(/[<>"']/g, '').trim();
        return {
          label: cleanLabel || ['a', 'b', 'c', 'd'][sIdx],
          text,
          isTrue: st.isTrue
        };
      });

      return {
        ...base,
        section: base.section || 2,
        maxPoints: base.maxPoints || 1,
        statements
      };
    }

    if (format === 'short') {
      let answerValue = NaN;
      if (typeof q.answerValue === 'number' && Number.isFinite(q.answerValue)) {
        answerValue = q.answerValue;
      } else if (q.answerValue !== undefined && q.answerValue !== null && String(q.answerValue).trim() !== '') {
        answerValue = parseNumericInput(q.answerValue);
      } else if (q.answer !== undefined && q.answer !== null && String(q.answer).trim() !== '') {
        answerValue = parseNumericInput(q.answer);
      }
      if (!Number.isFinite(answerValue)) {
        throw new HttpError(400, `Câu ${idx + 1} (Trả lời ngắn): đáp án số không hợp lệ.`);
      }

      const rawTol = q.tolerance;
      const tolerance =
        rawTol !== undefined && rawTol !== null && rawTol !== '' && Number.isFinite(Number(rawTol)) && Number(rawTol) >= 0
          ? Number(rawTol)
          : Math.max(Math.abs(answerValue) * 0.025, 0.05);

      return {
        ...base,
        section: base.section || 3,
        answerValue,
        answerDisplay: String(q.answerDisplay ?? String(answerValue).replace('.', ',')).trim(),
        unit: String(q.unit ?? '').trim(),
        tolerance
      };
    }

    // Essay
    const essayPoints = base.maxPoints || 2;
    let rubric = [{ step: 'Trình bày phương pháp & đáp án chính xác', points: essayPoints }];
    if (q.rubric !== undefined) {
      if (!Array.isArray(q.rubric) || q.rubric.length === 0) {
        throw new HttpError(400, `Câu ${idx + 1} (Tự luận): rubric phải là mảng khác rỗng.`);
      }
      rubric = q.rubric.map((r, rIdx) => {
        const step = String(r?.step ?? '').trim();
        const points = Number(r?.points);
        if (!step || !Number.isFinite(points) || points < 0) {
          throw new HttpError(400, `Câu ${idx + 1} (Tự luận): mục rubric ${rIdx + 1} không hợp lệ.`);
        }
        return { step, points };
      });
    }

    return {
      ...base,
      rubric,
      maxPoints: essayPoints
    };
  });
}

function detectFormatAndScoring(questions, requestedFormat = '', requestedScoringMode = '') {
  const fmts = new Set(questions.map((q) => q.format));
  const hasMoetMix = fmts.has('tf2025') || (fmts.has('short') && fmts.has('mcq'));
  const format =
    requestedFormat ||
    (fmts.size > 1 ? (hasMoetMix && !fmts.has('essay') ? 'thpt2025' : 'mixed') : [...fmts][0] || 'mcq');
  const scoringMode =
    requestedScoringMode || (hasMoetMix && !fmts.has('essay') ? 'moet2025' : 'standard');
  return { format, scoringMode };
}

function buildQuestionSolutionPayload(q) {
  const base = {
    questionId: q.id,
    format: q.format,
    solution: q.solution || '',
    explanation: q.explanation || ''
  };
  if (q.format === 'mcq') {
    return { ...base, answerIndex: q.answerIndex, answer: q.answerIndex };
  }
  if (q.format === 'tf2025') {
    return { ...base, statements: q.statements || [] };
  }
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

function buildQuickStudentUsername(fullName) {
  const slug = String(fullName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 10) || 'hs';
  return `hs_${slug}_${crypto.randomBytes(2).toString('hex')}`;
}

export function createAppServer({
  storePath = path.join(__dirname, 'data', 'store.json'),
  schedulerCheckMs = 30_000,
  enableScheduler = true
} = {}) {
  const store = new Store(storePath);
  const scheduler = new PeriodicScheduler(store, schedulerCheckMs);
  if (enableScheduler) scheduler.start();

  const sseClients = new Set();
  const buildRealtimePayload = () => ({
    type: 'state',
    stateRev: store.getStateRev(),
    examCount: store.data.exams.length,
    scheduleEnabled: Boolean(store.data.schedule?.enabled),
    at: new Date().toISOString()
  });
  const writeSseStateEvent = (client, payload) => {
    try {
      client.write(`event: state\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  };
  let lastBroadcastRev = store.getStateRev();
  const unsubscribeStore = store.onChange(() => {
    const nextRev = store.getStateRev();
    if (nextRev === lastBroadcastRev) return;
    lastBroadcastRev = nextRev;
    if (sseClients.size === 0) return;
    const payload = buildRealtimePayload();
    for (const client of sseClients) {
      writeSseStateEvent(client, payload);
    }
  });
  const sseHeartbeat = setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(': ping\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 25_000);
  sseHeartbeat.unref?.();

  const server = http.createServer(async (req, res) => {
    res._acceptEncoding = String(req.headers['accept-encoding'] || '');
    res._ifNoneMatch = String(req.headers['if-none-match'] || '');
    res._reqMethod = req.method || 'GET';
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    if (method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      // ---------------------------------------------------------------------
      // Public Health & Auth Endpoints
      // ---------------------------------------------------------------------

      if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
        const stateRev = store.getStateRev();
        return sendJson(res, 200, {
          ok: true,
          app: 'Vux',
          now: new Date().toISOString(),
          stateRev,
          examCount: store.data.exams.length,
          attemptCount: store.data.practiceAttempts.length + store.data.testAttempts.length,
          practiceAttemptCount: store.data.practiceAttempts.length,
          testAttemptCount: store.data.testAttempts.length,
          scheduleEnabled: store.data.schedule.enabled
        });
      }

      if (pathname === '/api/events' && method === 'GET') {
        setCorsHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no'
        });
        res.flushHeaders?.();
        sseClients.add(res);
        writeSseStateEvent(res, buildRealtimePayload());
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      if (pathname === '/api/auth/status' && method === 'GET') {
        store.pruneExpiredSessions();
        const { user } = authenticateRequest(req, store);
        return sendJson(res, 200, {
          app: 'Vux',
          needsTeacherSetup: !store.hasTeacher(),
          hasUsers: store.data.users.length > 0,
          user: user && !user.locked ? sanitizeUser(user) : null
        });
      }

      if (pathname === '/api/auth/setup-teacher' && method === 'POST') {
        if (store.hasTeacher()) {
          throw new HttpError(403, 'Tài khoản giáo viên đã được khởi tạo trước đó.');
        }
        const body = await readJsonBody(req);
        const { error, value } = validateAccountInput({
          username: body.username,
          password: body.password,
          fullName: body.fullName,
          requirePassword: true
        });
        if (error) throw new HttpError(400, error);
        if (store.findUserByUsername(value.username)) {
          throw new HttpError(409, 'Tên đăng nhập đã tồn tại.');
        }
        const teacher = store.addUser({
          username: value.username,
          password: value.password,
          fullName: value.fullName,
          role: 'teacher',
          locked: false
        });
        const session = store.createSession(teacher.id);
        return sendJson(res, 201, {
          token: session.token,
          user: sanitizeUser(teacher)
        });
      }

      if (pathname === '/api/auth/register' && method === 'POST') {
        const body = await readJsonBody(req);
        const { error, value } = validateAccountInput({
          username: body.username,
          password: body.password,
          fullName: body.fullName,
          className: body.className,
          studentCode: body.studentCode,
          requirePassword: true
        });
        if (error) throw new HttpError(400, error);
        if (store.findUserByUsername(value.username)) {
          throw new HttpError(409, 'Tên đăng nhập đã được sử dụng.');
        }
        // Always enforce role: 'student' and locked: false on public registration
        const student = store.addUser({
          username: value.username,
          password: value.password,
          fullName: value.fullName,
          className: value.className,
          studentCode: value.studentCode,
          role: 'student',
          locked: false
        });
        const session = store.createSession(student.id);
        return sendJson(res, 201, {
          token: session.token,
          user: sanitizeUser(student)
        });
      }

      if (pathname === '/api/auth/quick-student' && method === 'POST') {
        const body = await readJsonBody(req);
        const fullName = String(body.fullName ?? '').trim();
        const className = String(body.className ?? '').trim();
        const studentCode = String(body.studentCode ?? '').trim();
        if (fullName.length < 2) {
          throw new HttpError(400, 'Vui lòng nhập họ và tên học sinh (ít nhất 2 ký tự).');
        }

        const resumeUsername = String(body.resumeUsername ?? '').trim();
        const resumeQuickKey = String(body.resumeQuickKey ?? '').trim();
        if (resumeUsername && resumeQuickKey) {
          const existing = store.findUserByUsername(resumeUsername);
          if (existing && existing.role === 'student' && verifyPassword(resumeQuickKey, existing.passwordSalt, existing.passwordHash)) {
            if (existing.locked) {
              throw new HttpError(403, 'Tài khoản đã bị giáo viên khoá.');
            }
            const updated = store.updateUser(existing.id, { fullName, className, studentCode });
            const session = store.createSession(updated.id);
            return sendJson(res, 200, {
              token: session.token,
              user: sanitizeUser(updated),
              quickCredentials: { username: updated.username, quickKey: resumeQuickKey }
            });
          }
        }

        let username = buildQuickStudentUsername(fullName);
        while (store.findUserByUsername(username)) {
          username = buildQuickStudentUsername(fullName);
        }
        const quickKey = crypto.randomBytes(8).toString('hex');
        const student = store.addUser({
          username,
          password: quickKey,
          fullName,
          className,
          studentCode,
          role: 'student',
          locked: false
        });
        const session = store.createSession(student.id);
        return sendJson(res, 201, {
          token: session.token,
          user: sanitizeUser(student),
          quickCredentials: { username: student.username, quickKey }
        });
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await readJsonBody(req);
        const username = String(body.username ?? '').trim();
        const password = body.password === undefined || body.password === null ? '' : String(body.password);
        if (!username || !password) {
          throw new HttpError(400, 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
        }
        const user = store.findUserByUsername(username);
        if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
          throw new HttpError(401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
        }
        if (user.locked) {
          throw new HttpError(403, 'Tài khoản đã bị giáo viên khoá.');
        }
        const session = store.createSession(user.id);
        return sendJson(res, 200, {
          token: session.token,
          user: sanitizeUser(user)
        });
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        const token = extractTokenFromRequest(req);
        if (token) store.removeSession(token);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/auth/me' && method === 'GET') {
        const { user } = requireAuth(req, store);
        return sendJson(res, 200, { user: sanitizeUser(user) });
      }

      if (pathname === '/api/auth/change-password' && method === 'POST') {
        const { token, user } = requireAuth(req, store);
        const body = await readJsonBody(req);
        const currentPassword = body.currentPassword ?? body.oldPassword ?? '';
        const newPassword = body.newPassword === undefined || body.newPassword === null ? '' : String(body.newPassword);

        if (!verifyPassword(String(currentPassword), user.passwordSalt, user.passwordHash)) {
          throw new HttpError(400, 'Mật khẩu hiện tại không đúng.');
        }
        if (newPassword.length < 4) {
          throw new HttpError(400, 'Mật khẩu mới phải có ít nhất 4 ký tự.');
        }

        const updated = store.updateUser(user.id, { password: newPassword });
        store.removeUserSessions(user.id, token);
        return sendJson(res, 200, { ok: true, user: sanitizeUser(updated) });
      }

      // ---------------------------------------------------------------------
      // Authenticated State & Exam Viewing
      // ---------------------------------------------------------------------

      if (pathname === '/api/state' && method === 'GET') {
        const { user } = requireAuth(req, store);
        if (user.role === 'teacher') {
          return sendJson(res, 200, store.getTeacherState(user));
        }
        return sendJson(res, 200, store.getStudentState(user));
      }

      // ---------------------------------------------------------------------
      // Teacher Exam Creation & Management
      // ---------------------------------------------------------------------

      if (pathname === '/api/exams/generate' && method === 'POST') {
        const { user } = requireTeacher(req, store);
        const body = await readJsonBody(req);
        const meta = parseExamKindAndStatus(body, { kind: 'practice' });
        const testConfig = parseValidatedTestConfig(body.testConfig, meta.kind);
        const rawExam = generateExam({
          title: body.title,
          level: body.level || 'cap3',
          topicId: body.topicId || 'all',
          format: body.format || 'mixed',
          count: body.count,
          durationMinutes: meta.durationMinutes ?? body.durationMinutes,
          scoringMode: body.scoringMode,
          source: 'Tự sinh theo yêu cầu'
        });
        const exam = store.addExam(
          normalizeExamMetadata(rawExam, {
            kind: meta.kind,
            status: meta.status,
            createdBy: { id: user.id, username: user.username, fullName: user.fullName },
            createdByRole: 'teacher',
            testConfig
          })
        );
        return sendJson(res, 201, { exam });
      }

      if (pathname === '/api/exams/fetch-online' && method === 'POST') {
        const { user } = requireTeacher(req, store);
        const body = await readJsonBody(req);
        const meta = parseExamKindAndStatus(body, { kind: 'practice' });
        const testConfig = parseValidatedTestConfig(body.testConfig, meta.kind);
        let rawExam;
        if (body.sourceId === 'custom-url') {
          const customUrl = String(body.customUrl || '').trim();
          if (!customUrl) {
            throw new HttpError(400, 'Vui lòng nhập URL nguồn đề hợp lệ.');
          }
          const aiCfg = resolveAiRequestConfig(body, store.data.settings);
          const level = body.level && body.level !== 'all' ? body.level : 'cap3';
          const preview = await previewImportFromUrl({
            url: customUrl,
            level,
            count: body.count || 15,
            useAiFallback: body.useAiFallback !== false,
            aiConfig: aiCfg
          });
          const { format, scoringMode } = detectFormatAndScoring(preview.questions);
          rawExam = {
            id: `online_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            title: String(body.title || '').trim() || preview.title,
            level,
            topicId: 'all',
            format,
            scoringMode,
            durationMinutes: Math.max(10, Math.round(preview.questions.length * 2.5)),
            createdAt: new Date().toISOString(),
            source: preview.sourceLabel,
            questions: preview.questions
          };
        } else {
          rawExam = await fetchOnlineExam({
            sourceId: body.sourceId || 'vmlu-vi',
            level: body.level || 'all',
            count: body.count || 10,
            customUrl: body.customUrl || '',
            title: body.title
          });
        }
        if (meta.durationMinutes !== undefined) {
          rawExam.durationMinutes = meta.durationMinutes;
        }
        const exam = store.addExam(
          normalizeExamMetadata(rawExam, {
            kind: meta.kind,
            status: meta.status,
            createdBy: { id: user.id, username: user.username, fullName: user.fullName },
            createdByRole: 'teacher',
            testConfig
          })
        );
        if (body.customUrl && !store.data.settings.customUrls.includes(body.customUrl)) {
          store.data.settings.customUrls.unshift(body.customUrl);
          store.data.settings.customUrls = store.data.settings.customUrls.slice(0, 10);
          store.save();
        }
        return sendJson(res, 201, { exam });
      }

      if (pathname === '/api/exams/sources-catalog' && method === 'GET') {
        requireTeacher(req, store);
        return sendJson(res, 200, { sites: getExamSourcesCatalog() });
      }

      if (pathname === '/api/exams/search-sources' && method === 'POST') {
        requireTeacher(req, store);
        const body = await readJsonBody(req);
        const result = await searchExamSources({
          query: body.query,
          sites: Array.isArray(body.sites) ? body.sites : undefined
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/exams/import-url' && method === 'POST') {
        const { user } = requireTeacher(req, store);
        const body = await readJsonBody(req);
        const url = String(body.url || '').trim();
        if (!url) {
          throw new HttpError(400, 'Vui lòng nhập URL đề thi hoặc file PDF/DOCX.');
        }
        const level = body.level && body.level !== 'all' ? body.level : 'cap3';
        const aiCfg = resolveAiRequestConfig(body, store.data.settings);
        const preview = await previewImportFromUrl({
          url,
          level,
          count: body.count || 45,
          useAiFallback: body.useAiFallback !== false,
          aiConfig: aiCfg
        });

        if (!store.data.settings.customUrls.includes(url)) {
          store.data.settings.customUrls.unshift(url);
          store.data.settings.customUrls = store.data.settings.customUrls.slice(0, 10);
          store.save();
        }

        if (body.save === true) {
          const meta = parseExamKindAndStatus(body, { kind: 'practice' });
          const testConfig = parseValidatedTestConfig(body.testConfig, meta.kind);
          const { format: detectedFormat, scoringMode } = detectFormatAndScoring(preview.questions);
          const defaultDuration =
            detectedFormat === 'thpt2025' && preview.questions.length === 28
              ? 50
              : Math.max(10, Math.round(preview.questions.length * 2));
          const exam = store.addExam(
            normalizeExamMetadata(
              {
                id: `url_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                title: String(body.title || '').trim() || preview.title,
                level,
                topicId: 'all',
                format: detectedFormat,
                scoringMode: body.scoringMode || scoringMode,
                durationMinutes: meta.durationMinutes ?? defaultDuration,
                createdAt: new Date().toISOString(),
                source: preview.sourceLabel,
                questions: preview.questions
              },
              {
                kind: meta.kind,
                status: meta.status,
                createdBy: { id: user.id, username: user.username, fullName: user.fullName },
                createdByRole: 'teacher',
                testConfig
              }
            )
          );
          return sendJson(res, 201, {
            exam,
            parserUsed: preview.parserUsed,
            attachments: preview.attachments,
            warnings: preview.warnings
          });
        }

        return sendJson(res, 200, { preview: true, ...preview });
      }

      if (pathname === '/api/exams/parse-file' && method === 'POST') {
        requireTeacher(req, store);
        const body = await readJsonBody(req, 22 * 1024 * 1024);
        const fileName = String(body.fileName || '').trim() || 'upload.txt';
        const rawB64 = String(body.dataBase64 || '').trim();
        if (!rawB64) {
          throw new HttpError(400, 'Thiếu dữ liệu file (dataBase64).');
        }
        const cleanB64 = rawB64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
        const buffer = Buffer.from(cleanB64, 'base64');
        if (!buffer.length) {
          throw new HttpError(400, 'Tệp tin rỗng hoặc mã hóa base64 không hợp lệ.');
        }
        if (buffer.length > 15 * 1024 * 1024) {
          throw new HttpError(413, 'Dung lượng file tối đa là 15 MB.');
        }
        const level = body.level && body.level !== 'all' ? body.level : 'cap3';
        const aiCfg = resolveAiRequestConfig(body, store.data.settings);
        const preview = await previewImportFromFile({
          buffer,
          fileName,
          mimeType: String(body.mimeType || ''),
          level,
          count: body.count || 45,
          useAiFallback: body.useAiFallback !== false,
          aiConfig: aiCfg
        });
        return sendJson(res, 200, { preview: true, ...preview });
      }

      if (pathname === '/api/exams/import-text' && method === 'POST') {
        const { user } = requireTeacher(req, store);
        const body = await readJsonBody(req);
        const meta = parseExamKindAndStatus(body, { kind: 'practice' });
        const testConfig = parseValidatedTestConfig(body.testConfig, meta.kind);
        const customSource = typeof body.source === 'string' ? body.source.trim().slice(0, 240) : '';
        const questions = parseExamText(body.text, {
          level: body.level || 'cap3',
          source: customSource || 'Nhập từ văn bản'
        });
        if (!questions.length) {
          return sendJson(res, 400, {
            error: 'Không trích xuất được câu hỏi nào. Hãy đảm bảo mỗi câu bắt đầu bằng "Câu 1:" hoặc là JSON hợp lệ.'
          });
        }
        const { format: detectedFormat, scoringMode } = detectFormatAndScoring(questions);
        const defaultDuration =
          detectedFormat === 'thpt2025' && questions.length === 28 ? 50 : Math.max(10, Math.round(questions.length * 2));
        const exam = store.addExam(
          normalizeExamMetadata(
            {
              id: `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
              title: String(body.title || '').trim() || `Đề nhập tay (${questions.length} câu)`,
              level: body.level || 'cap3',
              topicId: 'all',
              format: detectedFormat,
              scoringMode: body.scoringMode || scoringMode,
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
          )
        );
        return sendJson(res, 201, { exam });
      }

      if (pathname === '/api/exams/ai-generate' && method === 'POST') {
        const { user } = requireTeacher(req, store);
        const body = await readJsonBody(req);
        const meta = parseExamKindAndStatus(body, { kind: 'practice' });
        const testConfig = parseValidatedTestConfig(body.testConfig, meta.kind);
        const aiCfg = resolveAiRequestConfig(body, store.data.settings);
        const rawExam = await generateExamWithAI({
          provider: aiCfg.provider,
          apiKey: aiCfg.apiKey,
          baseUrl: aiCfg.baseUrl,
          model: aiCfg.model,
          level: body.level || 'cap3',
          topicDesc: body.topicDesc || 'Tổng hợp Vật lý',
          format: body.format || 'mcq',
          count: Math.min(15, Math.max(1, Number(body.count) || 5))
        });
        if (meta.durationMinutes !== undefined) {
          rawExam.durationMinutes = meta.durationMinutes;
        }
        const exam = store.addExam(
          normalizeExamMetadata(rawExam, {
            kind: meta.kind,
            status: meta.status,
            createdBy: { id: user.id, username: user.username, fullName: user.fullName },
            createdByRole: 'teacher',
            testConfig
          })
        );
        return sendJson(res, 201, { exam });
      }

      if (pathname === '/api/exams/manual' && method === 'POST') {
        const { user } = requireTeacher(req, store);
        const body = await readJsonBody(req);
        const title = String(body.title ?? '').trim();
        if (!title) {
          throw new HttpError(400, 'Vui lòng nhập tiêu đề đề thi.');
        }

        const level = ['cap2', 'cap3', 'daihoc', 'all'].includes(body.level) ? body.level : 'cap3';
        const topicId = String(body.topicId || 'all').trim() || 'all';
        const meta = parseExamKindAndStatus(body, { kind: 'practice' });
        const testConfig = parseValidatedTestConfig(body.testConfig, meta.kind);
        const questions = validateAndNormalizeManualQuestions(body.questions, { level, topicId });
        const { format, scoringMode } = detectFormatAndScoring(questions, body.format, body.scoringMode);
        const defaultDuration =
          format === 'thpt2025' && questions.length === 28 ? 50 : Math.max(10, Math.round(questions.length * 2));

        const exam = store.addExam(
          normalizeExamMetadata(
            {
              id: `man_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              title,
              level,
              topicId,
              format,
              scoringMode,
              durationMinutes: meta.durationMinutes ?? defaultDuration,
              createdAt: new Date().toISOString(),
              source: String(body.source || 'Giáo viên tạo thủ công').trim(),
              questions
            },
            {
              kind: meta.kind,
              status: meta.status,
              createdBy: { id: user.id, username: user.username, fullName: user.fullName },
              createdByRole: 'teacher',
              testConfig
            }
          )
        );
        return sendJson(res, 201, { exam });
      }

      const examItemMatch = pathname.match(/^\/api\/exams\/([^/]+)$/);
      if (examItemMatch) {
        const id = decodeURIComponent(examItemMatch[1]);

        if (method === 'GET') {
          const { user } = requireAuth(req, store);
          const exam = store.getExam(id);
          if (!exam) return sendJson(res, 404, { error: 'Không tìm thấy đề thi.' });
          if (user.role === 'teacher') {
            return sendJson(res, 200, { exam });
          }
          if (!isExamVisibleToStudent(exam, user)) {
            return sendJson(res, 403, { error: 'Bạn không có quyền truy cập đề thi này.' });
          }
          const sanitized = sanitizeExamForStudent(exam);
          return sendJson(res, 200, {
            exam: {
              ...sanitized,
              myAttemptCount: store.getUserExamAttemptCount(user.id, exam.id, sanitized.kind)
            }
          });
        }

        if (method === 'PATCH') {
          requireTeacher(req, store);
          const existing = store.getExam(id);
          if (!existing) return sendJson(res, 404, { error: 'Không tìm thấy đề thi.' });

          const body = await readJsonBody(req);
          const nextPatch = { ...existing };

          if (body.title !== undefined) {
            const title = String(body.title ?? '').trim();
            if (!title) throw new HttpError(400, 'Tiêu đề đề thi không được để trống.');
            nextPatch.title = title;
          }

          if (body.level !== undefined) {
            if (!['cap2', 'cap3', 'daihoc', 'all'].includes(body.level)) {
              throw new HttpError(400, 'Cấp học (level) không hợp lệ.');
            }
            nextPatch.level = body.level;
          }

          if (body.topicId !== undefined) {
            nextPatch.topicId = String(body.topicId || 'all').trim() || 'all';
          }

          let nextKind = existing.kind;
          if (body.kind !== undefined) {
            if (!VALID_EXAM_KINDS.has(body.kind)) {
              throw new HttpError(400, 'Loại đề (kind) phải là "practice" hoặc "test".');
            }
            nextKind = body.kind;
            nextPatch.kind = nextKind;
          }

          if (body.status !== undefined) {
            if (!VALID_EXAM_STATUSES.has(body.status)) {
              throw new HttpError(400, 'Trạng thái đề (status) không hợp lệ.');
            }
            nextPatch.status = body.status;
          } else if (body.kind !== undefined && body.kind !== existing.kind) {
            if (nextKind === 'test' && existing.status === 'published') {
              nextPatch.status = 'open';
            } else if (nextKind === 'practice' && (existing.status === 'open' || existing.status === 'closed')) {
              nextPatch.status = 'published';
            }
          }

          if (body.durationMinutes !== undefined) {
            const dur = Number(body.durationMinutes);
            if (!Number.isFinite(dur) || dur < 1 || dur > 600) {
              throw new HttpError(400, 'Thời lượng làm bài phải nằm trong khoảng 1–600 phút.');
            }
            nextPatch.durationMinutes = Math.round(dur);
          }

          if (body.questions !== undefined) {
            const questions = validateAndNormalizeManualQuestions(body.questions, {
              level: nextPatch.level,
              topicId: nextPatch.topicId
            });
            const detected = detectFormatAndScoring(questions, body.format, body.scoringMode);
            nextPatch.questions = questions;
            nextPatch.format = body.format || detected.format;
            nextPatch.scoringMode = body.scoringMode || detected.scoringMode;
          } else {
            if (body.format !== undefined) nextPatch.format = String(body.format);
            if (body.scoringMode !== undefined) nextPatch.scoringMode = String(body.scoringMode);
          }

          if (body.testConfig !== undefined) {
            nextPatch.testConfig = parseValidatedTestConfig(body.testConfig, nextKind, existing.testConfig);
          } else if (body.kind !== undefined && nextKind === 'test' && existing.kind !== 'test' && existing.testConfig?.maxAttempts === 0) {
            nextPatch.testConfig = normalizeTestConfig({ ...existing.testConfig, maxAttempts: 1 }, 'test');
          }

          nextPatch.updatedAt = new Date().toISOString();
          const updated = store.updateExam(id, nextPatch);
          return sendJson(res, 200, { exam: updated });
        }

        if (method === 'DELETE') {
          requireTeacher(req, store);
          const ok = store.removeExam(id);
          return ok
            ? sendJson(res, 200, { deleted: true, id })
            : sendJson(res, 404, { error: 'Không tìm thấy đề thi.' });
        }
      }

      // ---------------------------------------------------------------------
      // Practice Check & Exam Submission
      // ---------------------------------------------------------------------

      if (pathname === '/api/practice/check-question' && method === 'POST') {
        const { user } = requireAuth(req, store);
        const body = await readJsonBody(req);
        const exam = store.getExam(body.examId);
        if (!exam) return sendJson(res, 404, { error: 'Không tìm thấy đề thi.' });

        if (user.role === 'student' && !isExamVisibleToStudent(exam, user)) {
          throw new HttpError(403, 'Bạn không có quyền truy cập đề thi này.');
        }
        if (exam.kind !== 'practice') {
          throw new HttpError(403, 'Không thể kiểm tra đáp án từng câu đối với bài kiểm tra.');
        }

        const question = (exam.questions || []).find((q) => q.id === body.questionId);
        if (!question) {
          return sendJson(res, 404, { error: 'Không tìm thấy câu hỏi trong đề.' });
        }

        const scoringMode = exam.scoringMode || (exam.format === 'thpt2025' ? 'moet2025' : 'standard');
        const graded = gradeQuestion(question, body.response, { scoringMode });
        return sendJson(res, 200, {
          ...graded,
          result: graded,
          ...buildQuestionSolutionPayload(question)
        });
      }

      if (pathname === '/api/attempts' && method === 'POST') {
        const { user } = requireAuth(req, store);
        if (user.locked) {
          throw new HttpError(403, 'Tài khoản đã bị giáo viên khoá.');
        }

        const body = await readJsonBody(req);
        const exam = store.getExam(body.examId);
        if (!exam) return sendJson(res, 404, { error: 'Không tìm thấy đề thi để chấm điểm.' });

        const isTest = exam.kind === 'test';
        const cfg = exam.testConfig || normalizeTestConfig({}, exam.kind);

        if (user.role === 'student') {
          if (!isTest) {
            if (exam.status !== 'published') {
              throw new HttpError(403, 'Đề ôn tập này chưa được mở.');
            }
          } else {
            if (exam.status === 'closed') {
              throw new HttpError(403, 'Bài kiểm tra đã đóng.');
            }
            if (exam.status !== 'open') {
              throw new HttpError(403, 'Bài kiểm tra hiện chưa mở.');
            }

            const nowMs = Date.now();
            if (cfg.opensAt) {
              const openMs = Date.parse(cfg.opensAt);
              if (Number.isFinite(openMs) && nowMs < openMs) {
                throw new HttpError(403, 'Bài kiểm tra chưa đến thời gian mở.');
              }
            }
            if (cfg.closesAt) {
              const closeMs = Date.parse(cfg.closesAt);
              if (Number.isFinite(closeMs) && nowMs > closeMs) {
                throw new HttpError(403, 'Bài kiểm tra đã quá hạn nộp bài.');
              }
            }

            if (!isClassAllowedForStudent(cfg.allowedClasses, user.className)) {
              throw new HttpError(403, 'Lớp của bạn không thuộc danh sách được phép làm bài kiểm tra này.');
            }

            if (cfg.accessCode && String(body.accessCode ?? '').trim() !== cfg.accessCode) {
              throw new HttpError(403, 'Mã truy cập bài kiểm tra không đúng.');
            }

            const existingCount = store.getUserExamAttemptCount(user.id, exam.id, 'test');
            if (cfg.maxAttempts > 0 && existingCount >= cfg.maxAttempts) {
              throw new HttpError(403, 'Bạn đã hết lượt làm bài kiểm tra này.');
            }
          }
        }

        const existingCount = store.getUserExamAttemptCount(user.id, exam.id, exam.kind);
        const responses = body.responses && typeof body.responses === 'object' && !Array.isArray(body.responses)
          ? body.responses
          : {};
        const graded = gradeExam(exam, responses);

        const spent = Number(body.timeSpentSeconds);
        const attempt = {
          id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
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
        store.addAttempt(attempt);

        const hideSolutions =
          isTest && user.role === 'student' && cfg.showSolutionsAfterSubmit === false;

        if (hideSolutions) {
          return sendJson(res, 201, {
            attempt: {
              ...attempt,
              solutionsHidden: true
            },
            solutionsHidden: true
          });
        }

        return sendJson(res, 201, {
          attempt: {
            ...attempt,
            solutionsHidden: false
          },
          solutionsHidden: false,
          solutions: buildExamSolutionsMap(exam)
        });
      }

      // ---------------------------------------------------------------------
      // Teacher Schedule, Settings, Students & Results
      // ---------------------------------------------------------------------

      if (pathname === '/api/schedule' && method === 'POST') {
        requireTeacher(req, store);
        const body = await readJsonBody(req);
        const s = store.data.schedule;
        if (typeof body.enabled === 'boolean') s.enabled = body.enabled;
        if (body.preset) s.preset = body.preset;
        if (Number.isFinite(Number(body.intervalMinutes))) {
          s.intervalMinutes = Math.max(1, Math.min(43200, Number(body.intervalMinutes)));
        }
        if (body.levelMode) s.levelMode = body.levelMode;
        if (body.format) s.format = body.format;
        if (Number.isFinite(Number(body.questionCount))) {
          s.questionCount = Math.max(3, Math.min(40, Number(body.questionCount)));
        }
        if (body.examsPerRun !== undefined && Number.isFinite(Number(body.examsPerRun))) {
          s.examsPerRun = Number(body.examsPerRun);
        }
        if (body.minDailyExams !== undefined && Number.isFinite(Number(body.minDailyExams))) {
          s.minDailyExams = Number(body.minDailyExams);
        }
        if (typeof body.includeOnlineFetch === 'boolean') s.includeOnlineFetch = body.includeOnlineFetch;
        if (body.onlineSourceId) s.onlineSourceId = body.onlineSourceId;

        Object.assign(s, clampDailyScheduleConfig(s));
        s.nextRunAt = new Date(Date.now() + s.intervalMinutes * 60_000).toISOString();
        store.addLog(
          'config',
          `Cập nhật lịch định kỳ: mỗi ${s.intervalMinutes} phút · ${s.examsPerRun} đề/đợt · tối thiểu ${s.minDailyExams} đề/ngày (${s.enabled ? 'Đang bật' : 'Tạm tắt'}).`
        );
        return sendJson(res, 200, { schedule: s, scheduleLogs: store.data.scheduleLogs });
      }

      if (pathname === '/api/schedule/run-now' && method === 'POST') {
        requireTeacher(req, store);
        const result = await runScheduledCycle(store, { manual: true });
        return sendJson(res, 201, {
          created: result.created,
          schedule: result.schedule,
          scheduleLogs: store.data.scheduleLogs
        });
      }

      if (pathname === '/api/settings' && method === 'POST') {
        requireTeacher(req, store);
        const body = await readJsonBody(req);
        const s = store.data.settings;

        if (body.aiProvider !== undefined) {
          const normalized = normalizeAiProvider(body.aiProvider, '');
          if (!normalized) {
            throw new HttpError(400, 'aiProvider không hợp lệ (chỉ hỗ trợ gemini, openai hoặc freellmapi).');
          }
          s.aiProvider = normalized;
        }

        if (body.aiBaseUrl !== undefined) {
          if (typeof body.aiBaseUrl !== 'string') {
            throw new HttpError(400, 'aiBaseUrl phải là chuỗi URL hợp lệ (http:// hoặc https://).');
          }
          try {
            s.aiBaseUrl = validateAndNormalizeAiBaseUrl(body.aiBaseUrl);
          } catch (err) {
            throw new HttpError(400, err.message);
          }
        }

        if (body.aiModel !== undefined) {
          if (typeof body.aiModel !== 'string') {
            throw new HttpError(400, 'aiModel phải là chuỗi hợp lệ.');
          }
          s.aiModel = body.aiModel.trim() || DEFAULT_AI_MODEL;
        }

        if (body.clearAiApiKey === true) {
          s.aiApiKey = '';
        } else if (typeof body.aiApiKey === 'string') {
          const trimmedKey = body.aiApiKey.trim();
          if (trimmedKey) {
            s.aiApiKey = trimmedKey;
          }
        }

        if (body.clearGeminiApiKey === true) {
          s.geminiApiKey = '';
        } else if (typeof body.geminiApiKey === 'string') {
          const trimmedGem = body.geminiApiKey.trim();
          if (trimmedGem) {
            s.geminiApiKey = trimmedGem;
          }
        }

        if (Array.isArray(body.customUrls)) {
          s.customUrls = body.customUrls.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 10);
        }
        store.save();
        return sendJson(res, 200, store.getTeacherSettings());
      }

      if (pathname === '/api/settings/ai-test' && method === 'POST') {
        requireTeacher(req, store);
        const body = await readJsonBody(req);
        const aiCfg = resolveAiRequestConfig(body, store.data.settings);

        if (aiCfg.provider === 'openai') {
          let normalizedBaseUrl;
          let modelsUrl;
          try {
            normalizedBaseUrl = validateAndNormalizeAiBaseUrl(aiCfg.baseUrl);
            modelsUrl = resolveOpenAiModelsUrl(normalizedBaseUrl);
          } catch (err) {
            throw new HttpError(400, err.message);
          }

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
            throw new HttpError(502, `Không thể kết nối tới AI endpoint: ${safeMsg}`);
          }

          if (!upstreamRes.ok) {
            const errText = await upstreamRes.text().catch(() => '');
            const safeErr = redactSecret(errText.slice(0, 180), aiCfg.apiKey);
            throw new HttpError(
              502,
              `Kiểm tra kết nối AI thất bại (${upstreamRes.status})${safeErr ? `: ${safeErr}` : ''}`
            );
          }

          const payload = await upstreamRes.json().catch(() => ({}));
          const rawModels = Array.isArray(payload?.data)
            ? payload.data
            : Array.isArray(payload?.models)
              ? payload.models
              : Array.isArray(payload)
                ? payload
                : [];
          const models = rawModels
            .map((m) => (typeof m === 'string' ? m : m?.id || m?.name || ''))
            .filter(Boolean);

          return sendJson(res, 200, {
            ok: true,
            provider: 'openai',
            baseUrl: normalizedBaseUrl,
            modelCount: models.length,
            models
          });
        }

        if (!aiCfg.apiKey) {
          throw new HttpError(400, 'Chưa cấu hình Gemini API Key trong phần Cài đặt.');
        }
        const geminiModel = aiCfg.model && aiCfg.model !== 'auto' ? aiCfg.model : 'gemini-2.5-flash';
        return sendJson(res, 200, {
          ok: true,
          provider: 'gemini',
          model: geminiModel,
          modelCount: 1,
          models: [geminiModel]
        });
      }

      if (pathname === '/api/teacher/students' && method === 'GET') {
        requireTeacher(req, store);
        return sendJson(res, 200, { students: store.getStudents() });
      }

      if (pathname === '/api/teacher/students' && method === 'POST') {
        requireTeacher(req, store);
        const body = await readJsonBody(req);
        const { error, value } = validateAccountInput({
          username: body.username,
          password: body.password,
          fullName: body.fullName,
          className: body.className,
          studentCode: body.studentCode,
          requirePassword: true
        });
        if (error) throw new HttpError(400, error);
        if (store.findUserByUsername(value.username)) {
          throw new HttpError(409, 'Tên đăng nhập đã tồn tại.');
        }

        const created = store.addUser({
          username: value.username,
          password: value.password,
          fullName: value.fullName,
          className: value.className,
          studentCode: value.studentCode,
          role: 'student',
          locked: Boolean(body.locked)
        });
        const safe = sanitizeUser(created);
        return sendJson(res, 201, { student: safe, user: safe });
      }

      const studentItemMatch = pathname.match(/^\/api\/teacher\/students\/([^/]+)$/);
      if (studentItemMatch) {
        const studentId = decodeURIComponent(studentItemMatch[1]);
        requireTeacher(req, store);
        const target = store.findUserById(studentId);
        if (!target || target.role !== 'student') {
          return sendJson(res, 404, { error: 'Không tìm thấy học sinh.' });
        }

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const patch = {};
          if (body.fullName !== undefined) {
            const name = String(body.fullName ?? '').trim();
            if (!name) throw new HttpError(400, 'Họ và tên học sinh không được để trống.');
            patch.fullName = name;
          }
          if (body.className !== undefined) {
            patch.className = String(body.className ?? '').trim();
          }
          if (body.studentCode !== undefined) {
            patch.studentCode = String(body.studentCode ?? '').trim();
          }
          if (body.locked !== undefined) {
            if (typeof body.locked !== 'boolean') {
              throw new HttpError(400, 'Trường locked phải là boolean.');
            }
            patch.locked = body.locked;
          }
          const nextPwd = body.password ?? body.newPassword;
          if (nextPwd !== undefined && nextPwd !== null && String(nextPwd) !== '') {
            if (String(nextPwd).length < 4) {
              throw new HttpError(400, 'Mật khẩu đặt lại phải có ít nhất 4 ký tự.');
            }
            patch.password = String(nextPwd);
          }

          const updated = store.updateUser(studentId, patch);
          if (patch.password) {
            store.removeUserSessions(studentId);
          }
          const safe = sanitizeUser(updated);
          return sendJson(res, 200, { student: safe, user: safe });
        }

        if (method === 'DELETE') {
          store.removeUser(studentId);
          return sendJson(res, 200, { deleted: true, id: studentId });
        }
      }

      if (pathname === '/api/teacher/import-receipts' && method === 'POST') {
        requireTeacher(req, store);
        const body = await readJsonBody(req);
        const { receipts, invalidCount } = await extractAndDecodeResultReceipts(body.text);
        if (!receipts.length) {
          throw new HttpError(400, 'Không tìm thấy mã phiếu điểm VUX-KQ1 hợp lệ nào.');
        }

        const existingIds = new Set([
          ...store.data.testAttempts.map((a) => a.id),
          ...store.data.practiceAttempts.map((a) => a.id)
        ]);
        let importedCount = 0;
        let skippedCount = 0;

        for (const r of receipts) {
          if (existingIds.has(r.id)) {
            skippedCount++;
            continue;
          }
          existingIds.add(r.id);
          if (r.kind === 'practice') store.data.practiceAttempts.unshift(r);
          else store.data.testAttempts.unshift(r);
          importedCount++;
        }
        if (importedCount > 0) store.save();
        return sendJson(res, 200, { importedCount, skippedCount, invalidCount });
      }

      if (pathname === '/api/teacher/results' && method === 'GET') {
        requireTeacher(req, store);
        const examId = urlObj.searchParams.get('examId') || '';
        const exam = examId ? store.getExam(examId) : null;
        const pool =
          exam && exam.kind === 'practice'
            ? store.data.practiceAttempts
            : store.data.testAttempts;

        const filtered = pool.filter((a) => {
          if (a.submitterRole === 'teacher') return false;
          if (examId && a.examId !== examId) return false;
          return true;
        });

        const results = filtered.map((a) => {
          const student = store.findUserById(a.studentId);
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
          missingStudents = store.data.users
            .filter(
              (u) =>
                u.role === 'student' &&
                isClassAllowedForStudent(allowedClasses, u.className) &&
                !submittedIds.has(u.id)
            )
            .map(sanitizeUser);
        }

        return sendJson(res, 200, {
          examId: examId || null,
          exam: exam
            ? {
                id: exam.id,
                title: exam.title,
                kind: exam.kind,
                status: exam.status,
                testConfig: exam.testConfig
              }
            : null,
          results,
          missingStudents
        });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'Endpoint không tồn tại.' });
      }

      if (method === 'GET' || method === 'HEAD') {
        return serveStaticFile(pathname, res, req);
      }
      res.writeHead(405);
      res.end('Method Not Allowed');
    } catch (err) {
      const status = Number.isInteger(err?.status) ? err.status : 400;
      const msg = err?.message || 'Lỗi máy chủ nội bộ.';
      return sendJson(res, status, { error: msg });
    }
  });

  server.on('close', () => {
    scheduler.stop();
    unsubscribeStore();
    clearInterval(sseHeartbeat);
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore closed sockets
      }
    }
    sseClients.clear();
  });
  return { server, store, scheduler };
}

function attachAutoPublishWeb(store, { debounceMs = 8_000 } = {}) {
  let timer = null;
  let inFlight = false;
  let dirty = false;

  const runSync = () => {
    if (inFlight) {
      dirty = true;
      return;
    }
    let feedResult;
    try {
      feedResult = writePublicExamsFeedFile({ exams: store.data.exams });
    } catch (err) {
      console.error(`[Vux auto-publish] Lỗi xuất exams-feed.json: ${err?.message || err}`);
      return;
    }
    if (!feedResult.changed) return;

    inFlight = true;
    const syncScript = path.join(__dirname, 'scripts', 'sync-exams-web.mjs');
    execFile(process.execPath, [syncScript, '--sync-miniapp', '--publish', '--force-publish'], { cwd: __dirname }, (err) => {
      inFlight = false;
      if (err) {
        console.error(`[Vux auto-publish] Chưa đẩy được lên web: ${err?.message || err}`);
      } else {
        console.log(`[Vux auto-publish] Đã đồng bộ ${feedResult.examCount} đề công khai (rev=${feedResult.rev}) lên web.`);
      }
      if (dirty) {
        dirty = false;
        schedule();
      }
    });
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      runSync();
    }, debounceMs);
    timer.unref?.();
  };

  return store.onChange(schedule);
}

// Run when executed directly (`node server.js`)
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 3456;
  const host = process.env.HOST || '0.0.0.0';
  const { server, store } = createAppServer();
  if (process.env.VUX_AUTO_PUBLISH_WEB === '1') {
    attachAutoPublishWeb(store);
  }
  server.listen(port, host, () => {
    console.log(`Vux — Hệ thống học & kiểm tra Vật lý đang chạy tại: http://localhost:${port}`);
  });
}
