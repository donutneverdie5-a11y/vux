/**
 * Vux — Serverless Shareable Exam Link & Student Score Receipt Codec.
 * Zero external dependencies: works identically in browsers, Mini Apps, and Node.js.
 * Uses deflate-raw via Web Streams CompressionStream / DecompressionStream + base64url + SHA-256.
 */

const MAX_COMPRESSED_BYTES = 180_000;
const MAX_DECOMPRESSED_BYTES = 512_000;

export function sha256HexShare(asciiInput) {
  const bytes = new TextEncoder().encode(String(asciiInput ?? ''));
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
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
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

  return Array.from(H)
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('');
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url) {
  const clean = String(b64url || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (!clean || !/^[A-Za-z0-9+/=]+$/.test(clean)) {
    throw new Error('Mã chia sẻ không hợp lệ.');
  }
  const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
  const binary = atob(clean + pad);
  if (binary.length > MAX_COMPRESSED_BYTES) {
    throw new Error('Dữ liệu chia sẻ vượt quá giới hạn cho phép.');
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function readStreamWithLimit(stream, maxBytes) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        throw new Error('Dữ liệu giải nén vượt quá giới hạn an toàn.');
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.byteLength;
  }
  return merged;
}

async function runTransformStream(stream, inputBytes, maxOutBytes) {
  const writer = stream.writable.getWriter();
  const writePromise = (async () => {
    await writer.write(inputBytes);
    await writer.close();
  })();
  writePromise.catch(() => {});
  const [outBytes] = await Promise.all([
    readStreamWithLimit(stream.readable, maxOutBytes),
    writePromise
  ]);
  return outBytes;
}

async function deflateUtf8ToBase64Url(jsonObj) {
  const rawBytes = new TextEncoder().encode(JSON.stringify(jsonObj));
  const cs = new CompressionStream('deflate-raw');
  const compressed = await runTransformStream(cs, rawBytes, MAX_COMPRESSED_BYTES);
  return bytesToBase64Url(compressed);
}

async function inflateBase64UrlToJson(b64url) {
  const bytes = base64UrlToBytes(b64url);
  const ds = new DecompressionStream('deflate-raw');
  const decompressed = await runTransformStream(ds, bytes, MAX_DECOMPRESSED_BYTES);
  const text = new TextDecoder().decode(decompressed);
  return JSON.parse(text);
}

function sanitizeIdentifier(raw, fallbackPrefix = 'id') {
  const clean = String(raw ?? '').trim().replace(/[^A-Za-z0-9_.:-]+/g, '');
  return clean || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function sanitizeShareQuestion(q, idx) {
  if (!q || typeof q !== 'object') {
    throw new Error(`Câu ${idx + 1} không hợp lệ.`);
  }
  const format = ['mcq', 'tf2025', 'short', 'essay'].includes(q.format) ? q.format : 'mcq';
  const cleanQ = {
    id: sanitizeIdentifier(q.id, `sq_${idx}`),
    level: ['cap2', 'cap3', 'daihoc', 'all'].includes(q.level) ? q.level : 'cap3',
    topicId: String(q.topicId || 'all').trim() || 'all',
    topicName: String(q.topicName || 'Giáo viên chia sẻ').trim(),
    gradeLabel: String(q.gradeLabel || '').trim() || 'THPT',
    format,
    difficulty: ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium',
    prompt: String(q.prompt || q.question || '').trim(),
    solution: String(q.solution || q.explanation || '').trim()
  };
  if (Number.isInteger(Number(q.section)) && Number(q.section) > 0) cleanQ.section = Number(q.section);
  if (Number.isInteger(Number(q.sectionIndex)) && Number(q.sectionIndex) > 0) cleanQ.sectionIndex = Number(q.sectionIndex);

  if (format === 'mcq') {
    cleanQ.choices = Array.isArray(q.choices) ? q.choices.map((c) => String(c ?? '')) : [];
    cleanQ.answerIndex = Number.isInteger(Number(q.answerIndex)) ? Number(q.answerIndex) : 0;
  } else if (format === 'tf2025') {
    const labels = ['a', 'b', 'c', 'd'];
    cleanQ.statements = (Array.isArray(q.statements) ? q.statements : []).map((st, sIdx) => ({
      label: String(st?.label || labels[sIdx] || String(sIdx + 1)).replace(/[<>"']/g, '') || labels[sIdx] || 'a',
      text: String(st?.text ?? ''),
      isTrue: Boolean(st?.isTrue)
    }));
    cleanQ.maxPoints = Number.isFinite(Number(q.maxPoints)) && Number(q.maxPoints) > 0 ? Number(q.maxPoints) : 1;
  } else if (format === 'short') {
    cleanQ.answerValue = Number.isFinite(Number(q.answerValue)) ? Number(q.answerValue) : 0;
    if (q.answerDisplay !== undefined) cleanQ.answerDisplay = String(q.answerDisplay);
    if (q.unit !== undefined) cleanQ.unit = String(q.unit);
    if (q.tolerance !== undefined && Number.isFinite(Number(q.tolerance))) cleanQ.tolerance = Number(q.tolerance);
  } else {
    const maxPts = Number(q.maxPoints);
    cleanQ.maxPoints = Number.isFinite(maxPts) && maxPts > 0 ? maxPts : 2;
    cleanQ.rubric = Array.isArray(q.rubric)
      ? q.rubric.map((r, rIdx) => {
          const pts = Number(r?.points);
          return {
            step: String(r?.step || `Ý ${rIdx + 1}`),
            points: Number.isFinite(pts) && pts >= 0 ? pts : 0
          };
        })
      : [{ step: 'Trình bày phương pháp & đáp án chính xác', points: cleanQ.maxPoints }];
  }
  return cleanQ;
}

export async function encodeShareExamPackage(exam) {
  if (!exam || typeof exam !== 'object' || !Array.isArray(exam.questions) || !exam.questions.length) {
    throw new Error('Đề thi không hợp lệ hoặc chưa có câu hỏi để chia sẻ.');
  }
  const kind = exam.kind === 'test' ? 'test' : 'practice';
  const rawCfg = exam.testConfig && typeof exam.testConfig === 'object' ? exam.testConfig : {};
  const rawAccessCode = String(rawCfg.accessCode || '').trim();
  const accessCodeHash = rawAccessCode
    ? sha256HexShare(rawAccessCode)
    : String(rawCfg.accessCodeHash || '').trim();

  const payload = {
    v: 1,
    exam: {
      id: sanitizeIdentifier(exam.id, 'shared'),
      title: String(exam.title || 'Đề chia sẻ Vux').trim(),
      level: ['cap2', 'cap3', 'daihoc', 'all'].includes(exam.level) ? exam.level : 'cap3',
      topicId: String(exam.topicId || 'all').trim() || 'all',
      format: String(exam.format || 'mixed'),
      scoringMode: String(exam.scoringMode || 'standard'),
      durationMinutes: Number.isFinite(Number(exam.durationMinutes)) && Number(exam.durationMinutes) > 0
        ? Math.round(Number(exam.durationMinutes))
        : 15,
      kind,
      status: kind === 'test' ? 'open' : 'published',
      source: String(exam.source || 'Giáo viên chia sẻ').trim(),
      testConfig: {
        maxAttempts: Number.isFinite(Number(rawCfg.maxAttempts)) ? Math.max(0, Math.floor(Number(rawCfg.maxAttempts))) : (kind === 'test' ? 1 : 0),
        opensAt: rawCfg.opensAt || null,
        closesAt: rawCfg.closesAt || null,
        allowedClasses: Array.isArray(rawCfg.allowedClasses) ? rawCfg.allowedClasses : [],
        hasAccessCode: Boolean(accessCodeHash),
        accessCodeHash: accessCodeHash || '',
        showSolutionsAfterSubmit: typeof rawCfg.showSolutionsAfterSubmit === 'boolean' ? rawCfg.showSolutionsAfterSubmit : true
      },
      questions: exam.questions.map((q, idx) => sanitizeShareQuestion(q, idx))
    }
  };

  const b64url = await deflateUtf8ToBase64Url(payload);
  return `v1.${b64url}`;
}

export async function decodeShareExamPackage(rawToken) {
  let token = String(rawToken || '').trim();
  if (!token) throw new Error('Mã hoặc link chia sẻ đề trống.');
  const hashMatch = token.match(/(?:#|&|\?)share=(v1\.[A-Za-z0-9_-]+)/);
  if (hashMatch) {
    token = hashMatch[1];
  } else if (token.startsWith('#share=')) {
    token = token.slice('#share='.length);
  }
  if (!token.startsWith('v1.')) {
    throw new Error('Link hoặc mã chia sẻ đề không đúng định dạng Vux (v1).');
  }

  const decoded = await inflateBase64UrlToJson(token.slice(3));
  if (!decoded || decoded.v !== 1 || !decoded.exam || !Array.isArray(decoded.exam.questions) || !decoded.exam.questions.length) {
    throw new Error('Gói đề chia sẻ bị hỏng hoặc không có câu hỏi.');
  }

  const ex = decoded.exam;
  const kind = ex.kind === 'test' ? 'test' : 'practice';
  const cfg = ex.testConfig && typeof ex.testConfig === 'object' ? ex.testConfig : {};
  const accessCodeHash = String(cfg.accessCodeHash || '').trim();

  const normalizedExam = {
    id: sanitizeIdentifier(ex.id, 'shared'),
    title: String(ex.title || 'Đề chia sẻ Vux').trim(),
    level: ['cap2', 'cap3', 'daihoc', 'all'].includes(ex.level) ? ex.level : 'cap3',
    topicId: String(ex.topicId || 'all').trim() || 'all',
    format: String(ex.format || 'mixed'),
    scoringMode: String(ex.scoringMode || 'standard'),
    durationMinutes: Number.isFinite(Number(ex.durationMinutes)) && Number(ex.durationMinutes) > 0
      ? Math.round(Number(ex.durationMinutes))
      : 15,
    kind,
    status: kind === 'test' ? 'open' : 'published',
    source: String(ex.source || 'Giáo viên chia sẻ').trim(),
    createdByRole: 'teacher',
    createdAt: new Date().toISOString(),
    testConfig: {
      maxAttempts: Number.isFinite(Number(cfg.maxAttempts)) ? Math.max(0, Math.floor(Number(cfg.maxAttempts))) : (kind === 'test' ? 1 : 0),
      opensAt: cfg.opensAt || null,
      closesAt: cfg.closesAt || null,
      allowedClasses: Array.isArray(cfg.allowedClasses) ? cfg.allowedClasses.map((c) => String(c || '').trim()).filter(Boolean) : [],
      accessCode: '',
      accessCodeHash,
      hasAccessCode: Boolean(accessCodeHash),
      showSolutionsAfterSubmit: typeof cfg.showSolutionsAfterSubmit === 'boolean' ? cfg.showSolutionsAfterSubmit : true
    },
    questions: ex.questions.map((q, idx) => sanitizeShareQuestion(q, idx))
  };

  return { exam: normalizedExam };
}

function buildReceiptSignature(r) {
  return sha256HexShare(
    `vux-kq1|${r.id}|${r.examId}|${r.studentName}|${r.studentClass}|${r.studentCode}|${r.score10}|${r.earnedTotal}|${r.maxTotal}|${r.submittedAt}`
  ).slice(0, 16);
}

export async function encodeResultReceipt({ attempt, user, exam } = {}) {
  if (!attempt || typeof attempt !== 'object') {
    throw new Error('Không có dữ liệu bài nộp để tạo phiếu điểm.');
  }
  const base = {
    v: 1,
    id: sanitizeIdentifier(attempt.id, 'att'),
    examId: sanitizeIdentifier(attempt.examId || exam?.id, 'exam'),
    examTitle: String(attempt.examTitle || exam?.title || 'Đề Vật lý').trim(),
    kind: attempt.kind === 'practice' || exam?.kind === 'practice' ? 'practice' : 'test',
    studentName: String(user?.fullName || attempt.studentName || 'Học sinh').trim(),
    studentClass: String(user?.className ?? attempt.studentClass ?? '').trim(),
    studentCode: String(user?.studentCode ?? attempt.studentCode ?? '').trim(),
    username: String(user?.username || attempt.username || 'hocsinh').trim(),
    score10: Number(attempt.score10) || 0,
    earnedTotal: Number(attempt.earnedTotal) || 0,
    maxTotal: Number(attempt.maxTotal) || 0,
    accuracy: Number(attempt.accuracy) || 0,
    timeSpentSeconds: Number(attempt.timeSpentSeconds) || 0,
    submittedAt: String(attempt.submittedAt || new Date().toISOString()),
    responses: attempt.responses && typeof attempt.responses === 'object' ? attempt.responses : {},
    details: Array.isArray(attempt.details) ? attempt.details : Array.isArray(attempt.items) ? attempt.items : []
  };
  base.sig = buildReceiptSignature(base);
  const b64url = await deflateUtf8ToBase64Url(base);
  return `VUX-KQ1.${b64url}`;
}

export async function extractAndDecodeResultReceipts(rawText) {
  const text = String(rawText || '');
  const matches = text.match(/VUX-KQ1\.[A-Za-z0-9_-]+/g) || [];
  const receipts = [];
  let invalidCount = 0;

  for (const token of matches) {
    try {
      const payload = await inflateBase64UrlToJson(token.slice('VUX-KQ1.'.length));
      if (!payload || payload.v !== 1 || !payload.id || !payload.examId || !payload.sig) {
        invalidCount++;
        continue;
      }
      if (buildReceiptSignature(payload) !== payload.sig) {
        invalidCount++;
        continue;
      }
      receipts.push({
        id: sanitizeIdentifier(payload.id, 'att'),
        examId: sanitizeIdentifier(payload.examId, 'exam'),
        examTitle: String(payload.examTitle || 'Đề Vật lý').trim(),
        kind: payload.kind === 'practice' ? 'practice' : 'test',
        submitterRole: 'student',
        studentId: null,
        studentName: String(payload.studentName || 'Học sinh').trim(),
        studentClass: String(payload.studentClass || '').trim(),
        studentCode: String(payload.studentCode || '').trim(),
        username: String(payload.username || 'hocsinh').trim(),
        score10: Number(payload.score10) || 0,
        earnedTotal: Number(payload.earnedTotal) || 0,
        maxTotal: Number(payload.maxTotal) || 0,
        accuracy: Number(payload.accuracy) || 0,
        timeSpentSeconds: Number(payload.timeSpentSeconds) || 0,
        submittedAt: String(payload.submittedAt || new Date().toISOString()),
        responses: payload.responses && typeof payload.responses === 'object' ? payload.responses : {},
        details: Array.isArray(payload.details) ? payload.details : [],
        items: Array.isArray(payload.details) ? payload.details : []
      });
    } catch {
      invalidCount++;
    }
  }

  return { receipts, invalidCount };
}
