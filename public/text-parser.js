/**
 * Parses HTML, JSON, Markdown, or pasted Vietnamese/English exam text into structured Physics questions.
 * Supports all MOET 2025-2026 THPT formats:
 *  - Phần I: MCQ (A. B. C. D.)
 *  - Phần II: True/False 4 statements (a) b) c) d) with Đ/S keys)
 *  - Phần III: Short numeric answer (Đáp án / Đáp số: numeric value, comma or dot)
 *  - Tự luận (Essay)
 */

const ENTITY_MAP = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  apos: "'",
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  pi: 'π',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'Δ',
  Delta: 'Δ',
  lambda: 'λ',
  omega: 'ω',
  Omega: 'Ω',
  mu: 'μ',
  theta: 'θ',
  rho: 'ρ',
  sigma: 'σ',
  le: '≤',
  ge: '≥',
  ne: '≠',
  approx: '≈',
  rarr: '→',
  ndash: '–',
  mdash: '—'
};

export function decodeHtmlEntities(str) {
  if (!str) return '';
  return str.replace(/&([a-zA-Z0-9#]+);/g, (m, code) => {
    if (ENTITY_MAP[code]) return ENTITY_MAP[code];
    if (code.startsWith('#x') || code.startsWith('#X')) {
      const n = parseInt(code.slice(2), 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    if (code.startsWith('#')) {
      const n = parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return m;
  });
}

export function stripHtmlToText(html) {
  if (!html) return '';
  let s = String(html);
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  s = s.replace(/<(br|p|div|li|tr|h[1-6]|section|article)\b[^>]*>/gi, '\n');
  s = s.replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n');
  s = s.replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, '^$1');
  s = s.replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi, '_$1');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeHtmlEntities(s);
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

export function detectCloudflareOrCaptcha(status, text) {
  if (status === 403 || status === 429 || status === 503) {
    if (/cloudflare|turnstile|captcha|cf-browser-verification|just a moment|attention required/i.test(text || '')) {
      return true;
    }
  }
  if (/cf-browser-verification|challenge-platform|g-recaptcha|hcaptcha/i.test(text || '')) {
    return true;
  }
  return false;
}

function guessLevelAndTopic(text, fallbackLevel = 'cap3') {
  const t = text.toLowerCase();
  if (/lorentz|schrödinger|giếng thế|entropy|carnot|maxwell|poynting|compton|lagrange|mô-men quán tính|quantum|relativistic|thermodynamic/.test(t)) {
    return { level: 'daihoc', topicId: 'dh-luongtu', topicName: 'Vật lý Đại học (Tổng hợp)', gradeLabel: 'Đại học' };
  }
  if (/khí lí tưởng|khí lý tưởng|boyle|charles|clapeyron|đẳng nhiệt|đẳng áp|đẳng tích|boltzmann|căn quân phương/.test(t)) {
    return { level: 'cap3', topicId: 'cap3-khi12', topicName: 'Khí lí tưởng (Lớp 12)', gradeLabel: 'Lớp 12 · C2' };
  }
  if (/nhiệt nóng chảy|nhiệt hóa hơi|nhiệt dung riêng|định luật i nhiệt|nguyên lý i|nội năng|thang nhiệt độ|kelvin/.test(t)) {
    return { level: 'cap3', topicId: 'cap3-nhiet12', topicName: 'Vật lí Nhiệt (Lớp 12)', gradeLabel: 'Lớp 12 · C1' };
  }
  if (/cảm ứng từ|lực từ|từ thông|faraday|lenz|xoay chiều|máy biến áp|máy phát điện|tesla|weber/.test(t)) {
    return { level: 'cap3', topicId: 'cap3-dienxc', topicName: 'Từ trường & Cảm ứng điện từ (Lớp 12)', gradeLabel: 'Lớp 12 · C3' };
  }
  if (/hạt nhân|phóng xạ|độ hụt khối|năng lượng liên kết|chu kì bán rã|chu kỳ bán rã|phân hạch|nhiệt hạch|becquerel/.test(t)) {
    return { level: 'cap3', topicId: 'cap3-hatnhan', topicName: 'Vật lí Hạt nhân (Lớp 12)', gradeLabel: 'Lớp 12 · C4' };
  }
  if (/dao động điều hòa|con lắc|cộng hưởng/.test(t)) {
    return { level: 'cap3', topicId: 'cap3-daodong', topicName: 'Dao động điều hòa (Lớp 11)', gradeLabel: 'Lớp 11' };
  }
  if (/sóng dừng|y-âng|giao thoa|bước sóng|sóng điện từ/.test(t)) {
    return { level: 'cap3', topicId: 'cap3-song', topicName: 'Sóng cơ & Ánh sáng (Lớp 11)', gradeLabel: 'Lớp 11' };
  }
  if (/coulomb|điện trường|tụ điện|suất điện động|định luật ôm/.test(t)) {
    return { level: 'cap3', topicId: 'cap3-dientu11', topicName: 'Điện trường & Dòng điện (Lớp 11)', gradeLabel: 'Lớp 11' };
  }
  if (/archimedes|áp suất|đòn bẩy|gương phẳng|thấu kính hội tụ|lớp 6|lớp 7|lớp 8|lớp 9/.test(t)) {
    return { level: 'cap2', topicId: 'cap2-co', topicName: 'Vật lý THCS (Tổng hợp)', gradeLabel: 'THCS' };
  }
  return {
    level: fallbackLevel,
    topicId: fallbackLevel === 'cap2' ? 'cap2-co' : fallbackLevel === 'daihoc' ? 'dh-co' : 'cap3-nhiet12',
    topicName: 'Đề tổng hợp từ nguồn ngoài',
    gradeLabel: fallbackLevel === 'cap2' ? 'THCS' : fallbackLevel === 'daihoc' ? 'Đại học' : 'THPT'
  };
}

function parseBoolToken(tok) {
  const s = String(tok || '').trim().toLowerCase();
  if (/^(đ|đúng|true|t|1|x)$/.test(s)) return true;
  if (/^(s|sai|false|f|0)$/.test(s)) return false;
  return null;
}

function parseNumericAnswer(raw) {
  if (raw === null || raw === undefined) return NaN;
  const norm = String(raw)
    .trim()
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/^-\s+/, '-')
    .replace(/,/g, '.');
  const m = norm.match(/[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
  if (!m) return NaN;
  const val = Number(m[0]);
  return Number.isFinite(val) ? val : NaN;
}

function sanitizeImportedQuestionId(rawId, nowTag, idx) {
  const clean = String(rawId ?? '').trim().replace(/[^A-Za-z0-9_.:-]+/g, '');
  return clean || `imp_${nowTag}_${idx}`;
}

function sanitizePositivePoints(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function normalizeJsonQuestions(arr, { level = 'cap3', source = 'Nhập JSON' } = {}) {
  const nowTag = Date.now().toString(36);
  return arr
    .filter((item) => item && (item.question || item.prompt))
    .map((item, idx) => {
      const prompt = String(item.question || item.prompt).trim();
      const guessed = guessLevelAndTopic(prompt, item.level || level);
      const common = {
        id: sanitizeImportedQuestionId(item.id, nowTag, idx),
        level: ['cap2', 'cap3', 'daihoc', 'all'].includes(item.level) ? item.level : guessed.level,
        topicId: String(item.topicId || guessed.topicId || 'all').trim() || 'all',
        topicName: String(item.topicName || guessed.topicName).trim(),
        gradeLabel: String(item.gradeLabel || guessed.gradeLabel).trim(),
        difficulty: ['easy', 'medium', 'hard'].includes(item.difficulty) ? item.difficulty : 'medium',
        prompt,
        source
      };
      const sectionNum = Number.isInteger(Number(item.section)) && Number(item.section) > 0 ? Number(item.section) : null;

      // 1. TF2025 JSON
      if (item.format === 'tf2025' || (Array.isArray(item.statements) && item.statements.length === 4)) {
        const statements = (item.statements || []).slice(0, 4).map((st, i) => {
          const cleanLabel = String(st?.label ?? '').replace(/[<>"']/g, '').trim();
          return {
            label: cleanLabel || ['a', 'b', 'c', 'd'][i],
            text: String(st?.text || '').trim(),
            isTrue: Boolean(st?.isTrue)
          };
        });
        return {
          ...common,
          format: 'tf2025',
          section: sectionNum || 2,
          statements,
          maxPoints: sanitizePositivePoints(item.maxPoints, 1),
          solution: String(item.solution || 'Tham khảo đáp án từng ý Đúng/Sai từ đề gốc.')
        };
      }

      // 2. Short numeric JSON
      const numAns = Number(item.answerValue);
      if (item.format === 'short' || (Number.isFinite(numAns) && !Array.isArray(item.choices))) {
        const val = Number.isFinite(numAns) ? numAns : parseNumericAnswer(item.answer);
        if (Number.isFinite(val)) {
          const rawTol = item.tolerance;
          const tolerance =
            rawTol !== undefined && rawTol !== null && rawTol !== '' && Number.isFinite(Number(rawTol)) && Number(rawTol) >= 0
              ? Number(rawTol)
              : Math.max(Math.abs(val) * 0.02, 0.05);
          return {
            ...common,
            format: 'short',
            section: sectionNum || 3,
            difficulty: ['easy', 'medium', 'hard'].includes(item.difficulty) ? item.difficulty : 'hard',
            answerValue: val,
            answerDisplay: String(val).replace('.', ','),
            unit: String(item.unit || '').trim(),
            tolerance,
            maxPoints: sanitizePositivePoints(item.maxPoints, 0.25),
            solution: String(item.solution || `Đáp số: ${String(val).replace('.', ',')}`)
          };
        }
      }

      // 3. MCQ JSON
      const choices = Array.isArray(item.choices)
        ? item.choices.map((c) => String(c).replace(/^[A-D][.):\s]+/i, '').trim())
        : null;

      let answerIndex = 0;
      if (typeof item.answerIndex === 'number' && Number.isInteger(item.answerIndex)) answerIndex = item.answerIndex;
      else if (typeof item.answer === 'number' && Number.isInteger(item.answer)) answerIndex = item.answer;
      else if (typeof item.answer === 'string') {
        const m = item.answer.trim().toUpperCase().match(/^([A-D])/);
        if (m) answerIndex = m[1].charCodeAt(0) - 65;
      }

      if (choices && choices.length >= 2) {
        const slicedChoices = choices.slice(0, 4);
        const clampedAns = Math.max(0, Math.min(slicedChoices.length - 1, answerIndex));
        const mcqMaxPoints = sanitizePositivePoints(item.maxPoints, undefined);
        const mcqQuestion = {
          ...common,
          format: 'mcq',
          section: sectionNum || 1,
          choices: slicedChoices,
          answerIndex: clampedAns,
          solution: String(item.solution || `Đáp án đúng là ${String.fromCharCode(65 + clampedAns)}.`)
        };
        if (mcqMaxPoints !== undefined) mcqQuestion.maxPoints = mcqMaxPoints;
        return mcqQuestion;
      }

      // 4. Essay fallback
      const essayMaxPoints = sanitizePositivePoints(item.maxPoints, 2);
      const rubric =
        Array.isArray(item.rubric) && item.rubric.length > 0
          ? item.rubric.map((r) => ({
              step: String(r?.step ?? '').trim() || 'Trình bày phương pháp & kết quả chính xác',
              points: Number.isFinite(Number(r?.points)) && Number(r?.points) >= 0 ? Number(r.points) : 0
            }))
          : [{ step: 'Trình bày phương pháp & kết quả chính xác', points: essayMaxPoints }];
      return {
        ...common,
        format: 'essay',
        rubric,
        maxPoints: essayMaxPoints,
        solution: String(item.solution || 'Tham khảo lời giải chuẩn từ nguồn gốc.')
      };
    });
}

function parseTfAnswerKeys(rawKeyStr) {
  if (!rawKeyStr) return null;
  const map = {};
  // Pattern 1: "a-Đ, b-S, c-Đ, d-S" or "a) Đúng, b) Sai..." (Unicode-safe boundaries for Vietnamese Đ/đ)
  const pairRe = /(?<![\p{L}\p{N}_])([a-d])\s*[:.)\-]?\s*(đúng|sai|đ|s|true|false|t|f)(?![\p{L}\p{N}_])/giu;
  let m;
  while ((m = pairRe.exec(rawKeyStr)) !== null) {
    const b = parseBoolToken(m[2]);
    if (b !== null) map[m[1].toLowerCase()] = b;
  }
  if (Object.keys(map).length >= 2) return map;

  // Pattern 2: sequential "Đ - S - Đ - S" or "Đ S Đ S"
  const tokens = rawKeyStr
    .split(/[\s,\-;|/]+/)
    .map((t) => parseBoolToken(t))
    .filter((b) => b !== null);
  if (tokens.length === 4) {
    return { a: tokens[0], b: tokens[1], c: tokens[2], d: tokens[3] };
  }
  return null;
}

function parseBlockIntoQuestion(block, idx, { level, source, sectionHint = null }) {
  const clean = block.replace(/^(?:Câu|Bài|Question)\s+\d+\s*[:.)\-]?\s*/i, '').trim();
  if (clean.length < 10) return null;

  let solution = '';
  let body = clean;

  const solMatch = body.match(/(?:\n|^)\s*(?:Lời giải|Hướng dẫn(?:\s+giải)?|Giải|Solution)\s*[:.]\s*([\s\S]+)$/i);
  if (solMatch) {
    solution = solMatch[1].trim();
    body = body.slice(0, solMatch.index).trim();
  }

  // Extract raw Đáp án / Đáp số line (may be A-D, Đ-S-Đ-S, or numeric)
  let rawAnsLine = '';
  const ansLineMatch = body.match(/(?:\n|^)\s*(?:Đáp án(?:\s+đúng)?|Đáp số|Kết quả|Chọn|Answer)\s*[:.]?\s*([^\n]+)\s*$/i);
  if (ansLineMatch) {
    rawAnsLine = ansLineMatch[1].trim();
    body = body.slice(0, ansLineMatch.index).trim();
  } else {
    const inlineMcqAns = body.match(/\s+(?:Đáp án(?:\s+đúng)?|Chọn|Answer)\s*[:.]?\s*([A-D])\b\s*$/i);
    if (inlineMcqAns) {
      rawAnsLine = inlineMcqAns[1].toUpperCase();
      body = body.slice(0, inlineMcqAns.index).trim();
    } else if (solution) {
      const ansInSol = solution.match(/(?:Đáp án|Đáp số|Chọn)\s*[:.]?\s*([^\n]+)/i);
      if (ansInSol) rawAnsLine = ansInSol[1].trim();
    }
  }

  const guessed = guessLevelAndTopic(body, level);

  // 1. Check MCQ (uppercase A. B. C. D.)
  const optRe = /(?:^|\n|\s{2,})([A-D])\s*[.)]\s+/g;
  const matches = [...body.matchAll(optRe)];
  if (matches.length >= 4) {
    const aIdx = matches.findIndex((m) => m[1] === 'A');
    if (aIdx !== -1 && matches.length - aIdx >= 4) {
      const m4 = matches.slice(aIdx, aIdx + 4);
      if (m4.map((m) => m[1]).join('') === 'ABCD') {
        const prompt = body.slice(0, m4[0].index).trim();
        const choices = [];
        for (let k = 0; k < 4; k++) {
          const start = m4[k].index + m4[k][0].length;
          const end = k < 3 ? m4[k + 1].index : body.length;
          choices.push(body.slice(start, end).replace(/\s+/g, ' ').trim());
        }
        const letterMatch = rawAnsLine.toUpperCase().match(/^([A-D])\b/);
        const ansIndex = letterMatch ? letterMatch[1].charCodeAt(0) - 65 : 0;
        return {
          id: `txt_${Date.now().toString(36)}_${idx}`,
          ...guessed,
          format: 'mcq',
          section: sectionHint || 1,
          difficulty: 'medium',
          prompt: prompt || body,
          choices,
          answerIndex: ansIndex,
          solution:
            solution ||
            (letterMatch
              ? `Đáp án ghi nhận từ đề: **${letterMatch[1]}**.`
              : 'Đề trích xuất chưa kèm khóa đáp án — mặc định hiển thị A, bạn có thể tự đối chiếu.'),
          source
        };
      }
    }
  }

  // 2. Check TF2025 (lowercase a) b) c) d) or a. b. c. d.)
  const tfRe = /(?:^|\n|\s{2,})([a-d])\s*[.)]\s+/g;
  const tfMatches = [...body.matchAll(tfRe)];
  if (tfMatches.length >= 4) {
    const aIdx = tfMatches.findIndex((m) => m[1] === 'a');
    if (aIdx !== -1 && tfMatches.length - aIdx >= 4) {
      const m4 = tfMatches.slice(aIdx, aIdx + 4);
      if (m4.map((m) => m[1]).join('') === 'abcd') {
        const prompt = body.slice(0, m4[0].index).trim();
        const parsedKeys = parseTfAnswerKeys(rawAnsLine) || {};
        const statements = [];
        for (let k = 0; k < 4; k++) {
          const label = m4[k][1];
          const start = m4[k].index + m4[k][0].length;
          const end = k < 3 ? m4[k + 1].index : body.length;
          let stText = body.slice(start, end).replace(/\s+/g, ' ').trim();
          const inlineFlag = stText.match(/\s*[\[(]\s*(đúng|sai|đ|s)\s*[\])]\s*$/i);
          let isTrue = parsedKeys[label];
          if (inlineFlag) {
            isTrue = parseBoolToken(inlineFlag[1]);
            stText = stText.slice(0, inlineFlag.index).trim();
          }
          statements.push({
            label,
            text: stText,
            isTrue: typeof isTrue === 'boolean' ? isTrue : k % 2 === 0
          });
        }
        return {
          id: `txt_${Date.now().toString(36)}_${idx}`,
          ...guessed,
          format: 'tf2025',
          section: sectionHint || 2,
          maxPoints: 1,
          difficulty: 'medium',
          prompt: prompt || body,
          statements,
          solution:
            solution ||
            `Đáp án câu Đúng/Sai: ${statements.map((s) => `${s.label}) ${s.isTrue ? 'Đúng' : 'Sai'}`).join(' · ')}`,
          source
        };
      }
    }
  }

  // 3. Check Short numeric answer (Phần III or explicit numeric answer)
  if (rawAnsLine || sectionHint === 3) {
    const numVal = parseNumericAnswer(rawAnsLine);
    if (Number.isFinite(numVal)) {
      const display = String(numVal).replace('.', ',');
      return {
        id: `txt_${Date.now().toString(36)}_${idx}`,
        ...guessed,
        format: 'short',
        section: sectionHint || 3,
        difficulty: 'hard',
        prompt: body,
        answerValue: numVal,
        answerDisplay: display,
        unit: '',
        tolerance: Math.max(Math.abs(numVal) * 0.02, 0.05),
        solution: solution || `Đáp số ghi nhận từ đề: **${display}**.`,
        source
      };
    }
  }

  // 4. Essay fallback
  return {
    id: `txt_${Date.now().toString(36)}_${idx}`,
    ...guessed,
    format: 'essay',
    difficulty: 'medium',
    prompt: body,
    rubric: [{ step: 'Phân tích hiện tượng & lập luận đúng công thức Vật lý', points: 2 }],
    maxPoints: 2,
    solution: solution || 'Bài tự luận trích xuất từ văn bản/nguồn web.',
    source
  };
}

/**
 * Main parser: accepts JSON string, HTML string, or plain text exam (including MOET 3-part format).
 */
export function parseExamText(rawInput, { level = 'cap3', source = 'Trích xuất văn bản' } = {}) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return [];

  // 1. Try JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : parsed.questions || parsed.items || [];
      if (Array.isArray(arr) && arr.length > 0) {
        return normalizeJsonQuestions(arr, { level, source });
      }
    } catch {
      // Not valid JSON, fall through to text parsing
    }
  }

  // 2. If HTML, strip to clean text
  const text = /<[a-z][\s\S]*>/i.test(trimmed) ? stripHtmlToText(trimmed) : trimmed;

  // 3. Detect MOET section chunks ("PHẦN I", "PHẦN II", "PHẦN III")
  const secRe = /(?:^|\n)\s*PHẦN\s+(III|II|I|3|2|1)\b[^\n]*/gi;
  const secMatches = [...text.matchAll(secRe)];
  const chunks = [];
  if (secMatches.length > 0) {
    for (let i = 0; i < secMatches.length; i++) {
      const start = secMatches[i].index + secMatches[i][0].length;
      const end = i + 1 < secMatches.length ? secMatches[i + 1].index : text.length;
      const tag = secMatches[i][1].toUpperCase();
      const secNum = tag === 'I' || tag === '1' ? 1 : tag === 'II' || tag === '2' ? 2 : 3;
      chunks.push({ sectionHint: secNum, content: text.slice(start, end).trim() });
    }
  } else {
    chunks.push({ sectionHint: null, content: text });
  }

  const questions = [];
  for (const chunk of chunks) {
    const splitRe = /(?=(?:^|\n)\s*(?:Câu|Bài|Question)\s+\d+\s*[:.)\-])/gi;
    let blocks = chunk.content.split(splitRe).map((b) => b.trim()).filter(Boolean);
    const markedBlocks = blocks.filter((b) => /^(?:Câu|Bài|Question)\s+\d+/i.test(b));
    if (markedBlocks.length > 0) {
      blocks = markedBlocks;
    } else {
      const numSplit = chunk.content
        .split(/(?=(?:^|\n)\s*\d{1,2}\.\s+)/g)
        .map((b) => b.trim())
        .filter((b) => /^\d{1,2}\.\s+/.test(b));
      if (numSplit.length > 0) blocks = numSplit;
    }

    for (let i = 0; i < blocks.length && questions.length < 45; i++) {
      const q = parseBlockIntoQuestion(blocks[i], questions.length, {
        level,
        source,
        sectionHint: chunk.sectionHint
      });
      if (q) questions.push(q);
    }
  }
  return questions;
}
