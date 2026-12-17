/**
 * Shared AI physics prompt builder, JSON normalizer, provider/URL helpers for both Node.js server and Mini App runtime.
 * Enforces MOET GDPT 2018 THPT Quốc gia structure (Phần I MCQ, Phần II Đúng/Sai, Phần III Trả lời ngắn).
 */

export const DEFAULT_AI_PROVIDER = 'gemini';
export const DEFAULT_AI_BASE_URL = 'http://localhost:3001/v1';
export const DEFAULT_AI_MODEL = 'auto';

export function normalizeAiProvider(raw, fallback = DEFAULT_AI_PROVIDER) {
  if (raw === undefined || raw === null) return fallback;
  const val = String(raw).trim().toLowerCase();
  if (!val) return fallback;
  if (val === 'freellmapi' || val === 'openai') return 'openai';
  if (val === 'gemini') return 'gemini';
  return fallback;
}

export function formatAiKeyHint(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 4) return '••••';
  return `...${s.slice(-4)}`;
}

export function redactSecret(text, secret) {
  const s = String(text ?? '');
  const key = String(secret || '').trim();
  if (!key || !s) return s;
  let out = s.split(key).join('***');
  const encoded = encodeURIComponent(key);
  if (encoded && encoded !== key) {
    out = out.split(encoded).join('***');
  }
  return out;
}

export function validateAndNormalizeAiBaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('AI Base URL không được để trống.');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('AI Base URL không phải là URL hợp lệ.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('AI Base URL chỉ hỗ trợ giao thức http:// hoặc https://.');
  }
  if (!parsed.hostname) {
    throw new Error('AI Base URL thiếu tên miền hoặc địa chỉ máy chủ.');
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function resolveOpenAiChatCompletionsUrl(rawBaseUrl) {
  const normalized = validateAndNormalizeAiBaseUrl(rawBaseUrl);
  const parsed = new URL(normalized);
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath.endsWith('/chat/completions')) {
    return `${parsed.origin}${cleanPath}`;
  }
  if (!cleanPath) {
    return `${parsed.origin}/v1/chat/completions`;
  }
  return `${parsed.origin}${cleanPath}/chat/completions`;
}

export function resolveOpenAiModelsUrl(rawBaseUrl) {
  const normalized = validateAndNormalizeAiBaseUrl(rawBaseUrl);
  const parsed = new URL(normalized);
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath.endsWith('/models')) {
    return `${parsed.origin}${cleanPath}`;
  }
  if (cleanPath.endsWith('/chat/completions')) {
    return `${parsed.origin}${cleanPath.slice(0, -'/chat/completions'.length)}/models`;
  }
  if (!cleanPath) {
    return `${parsed.origin}/v1/models`;
  }
  return `${parsed.origin}${cleanPath}/models`;
}

export function extractOpenAiMessageContent(json) {
  const content = json?.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          if (typeof part.text === 'string') return part.text;
          if (part.text && typeof part.text === 'object' && typeof part.text.value === 'string') {
            return part.text.value;
          }
          if (typeof part.content === 'string') return part.content;
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

export function buildGeminiPhysicsPrompt({
  level = 'cap3',
  topicDesc = 'Tổng hợp Vật lí',
  format = 'mcq',
  count = 5
}) {
  const levelName =
    level === 'cap2'
      ? 'Cấp 2 (THCS lớp 6–9)'
      : level === 'cap3'
        ? 'Cấp 3 (THPT · Chương trình GDPT 2018, trọng tâm Vật lí nhiệt, Khí lí tưởng, Từ trường & Cảm ứng điện từ, Vật lí hạt nhân)'
        : 'Đại học (Vật lý đại cương & chuyên ngành)';

  const formatGuide =
    format === 'thpt2025'
      ? `Hỗn hợp chuẩn đề thi Tốt nghiệp THPT của Bộ GD&ĐT gồm cả 3 phần theo tỉ lệ:
- "mcq": trắc nghiệm 4 lựa chọn (choices: 4 chuỗi, answerIndex: 0..3)
- "tf2025": Đúng/Sai 4 ý a,b,c,d (statements: [{label:"a", text:"...", isTrue:true/false}, ...])
- "short": Trả lời ngắn (answerValue: số, tối đa 4 ký tự như 12 hoặc -1.5, unit: "...")`
      : format === 'tf2025'
        ? 'Trắc nghiệm Đúng/Sai 4 ý (format: "tf2025", statements: [{label:"a", text:"...", isTrue:true}, {label:"b", ...}, {label:"c", ...}, {label:"d", ...}])'
        : format === 'short'
          ? 'Trả lời ngắn dạng số tối đa 4 ký tự (format: "short", answerValue: number, unit: "...")'
          : format === 'essay'
            ? 'Tự luận kèm lời giải chi tiết (format: "essay")'
            : 'Trắc nghiệm 4 lựa chọn (format: "mcq", choices: 4 phương án, answerIndex: 0..3)';

  return `Bạn là chuyên gia ra đề Vật lý theo Chương trình GDPT 2018 của Bộ GD&ĐT Việt Nam.
Hãy tạo ${count} câu hỏi Vật lý bằng tiếng Việt cho cấp học: ${levelName}, chủ đề: ${topicDesc}.
Định dạng yêu cầu: ${formatGuide}.
Dùng ký hiệu LaTeX trong $...$ cho công thức.
Trả về DUY NHẤT một mảng JSON hợp lệ (không markdown fence), mỗi phần tử có dạng:
{
  "format": "mcq | tf2025 | short | essay",
  "question": "Nội dung câu hỏi...",
  "choices": ["Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D"],
  "answerIndex": 0,
  "statements": [{"label": "a", "text": "...", "isTrue": true}],
  "answerValue": 12.5,
  "unit": "cm",
  "solution": "Lời giải từng bước...",
  "difficulty": "easy | medium | hard"
}`;
}

export const buildAiPhysicsPrompt = buildGeminiPhysicsPrompt;

function unwrapQuestionArray(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.questions)) return parsed.questions;
    if (Array.isArray(parsed.items)) return parsed.items;
    if (Array.isArray(parsed.data)) return parsed.data;
    if (parsed.exam && typeof parsed.exam === 'object' && Array.isArray(parsed.exam.questions)) {
      return parsed.exam.questions;
    }
  }
  return null;
}

function isLikelyQuestionArray(arr) {
  return (
    Array.isArray(arr) &&
    arr.length > 0 &&
    arr.every((item) => item && typeof item === 'object' && !Array.isArray(item)) &&
    arr.some(
      (item) =>
        'question' in item ||
        'prompt' in item ||
        'format' in item ||
        'choices' in item ||
        'statements' in item ||
        'answerValue' in item
    )
  );
}

function tryParseQuestionsFromText(candidateText) {
  try {
    const parsed = JSON.parse(candidateText);
    return unwrapQuestionArray(parsed);
  } catch {
    return null;
  }
}

function extractQuestionsPayload(rawText) {
  if (Array.isArray(rawText) || (rawText && typeof rawText === 'object')) {
    const direct = unwrapQuestionArray(rawText);
    if (isLikelyQuestionArray(direct)) return direct;
    throw new Error('Dữ liệu AI trả về không đúng định dạng mảng câu hỏi.');
  }

  const text = String(rawText || '').trim();
  if (!text) {
    throw new Error('Dữ liệu AI trả về không đúng định dạng mảng câu hỏi.');
  }

  // 1. Direct JSON parse (array or { questions } / { items } wrapper)
  const direct = tryParseQuestionsFromText(text);
  if (isLikelyQuestionArray(direct)) return direct;

  // 2. Markdown code fences (```json ... ``` or ``` ... ```) anywhere in text
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  for (const match of text.matchAll(fenceRegex)) {
    const inner = String(match[1] || '').trim();
    if (!inner) continue;
    const list = tryParseQuestionsFromText(inner);
    if (isLikelyQuestionArray(list)) return list;
  }

  // 3. Balanced JSON structure scanner (ignores brackets inside JSON strings)
  const len = text.length;
  for (let start = 0; start < len; start++) {
    const opener = text[start];
    if (opener !== '{' && opener !== '[') continue;
    const stack = [opener === '{' ? '}' : ']'];
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let i = start + 1; i < len; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        stack.push('}');
      } else if (ch === '[') {
        stack.push(']');
      } else if (ch === '}' || ch === ']') {
        if (stack[stack.length - 1] !== ch) break;
        stack.pop();
        if (stack.length === 0) {
          end = i;
          break;
        }
      }
    }

    if (end !== -1) {
      const list = tryParseQuestionsFromText(text.slice(start, end + 1));
      if (isLikelyQuestionArray(list)) return list;
    }
  }

  throw new Error('Dữ liệu AI trả về không đúng định dạng mảng câu hỏi.');
}

export function parseGeminiExamPayload({
  rawText,
  level = 'cap3',
  topicDesc = 'Tổng hợp Vật lí',
  format = 'mcq',
  source = ''
}) {
  const parsed = extractQuestionsPayload(rawText);
  if (!Array.isArray(parsed) || !parsed.length) {
    throw new Error('Dữ liệu AI trả về không đúng định dạng mảng câu hỏi.');
  }

  const levelName =
    level === 'cap2' ? 'Cấp 2 (THCS)' : level === 'cap3' ? 'Cấp 3 (THPT · GDPT 2018)' : 'Đại học';
  const defaultTopicId = level === 'cap2' ? 'cap2-co' : level === 'daihoc' ? 'dh-co' : 'cap3-nhiet12';
  const questionSource = source || 'AI Gemini';
  const examSource = source ? `${source} (Tùy chọn)` : 'AI Gemini (Tùy chọn)';

  const questions = parsed.map((q, idx) => {
    const inferredFmt =
      q.format && ['mcq', 'tf2025', 'short', 'essay'].includes(q.format)
        ? q.format
        : Array.isArray(q.statements) && q.statements.length === 4
          ? 'tf2025'
          : Number.isFinite(Number(q.answerValue)) && !Array.isArray(q.choices)
            ? 'short'
            : Array.isArray(q.choices) && q.choices.length >= 2 && format !== 'essay'
              ? 'mcq'
              : 'essay';

    const base = {
      id: `ai_${Date.now().toString(36)}_${idx}`,
      level,
      topicId: defaultTopicId,
      topicName: `${topicDesc} (AI)`,
      gradeLabel: level === 'cap2' ? 'THCS' : level === 'daihoc' ? 'Đại học' : 'THPT',
      format: inferredFmt,
      difficulty: q.difficulty || 'medium',
      prompt: String(q.question || q.prompt || '').trim(),
      solution: String(q.solution || ''),
      source: questionSource
    };

    if (inferredFmt === 'tf2025') {
      const statements = (q.statements || []).slice(0, 4).map((st, i) => ({
        label: st.label || ['a', 'b', 'c', 'd'][i],
        text: String(st.text || '').trim(),
        isTrue:
          typeof st.isTrue === 'string'
            ? ['true', '1', 'đ', 'd', 'đúng', 'yes'].includes(st.isTrue.trim().toLowerCase())
            : Boolean(st.isTrue)
      }));
      return { ...base, section: 2, maxPoints: 1, statements };
    }

    if (inferredFmt === 'short') {
      const val = Number(q.answerValue);
      const safeVal = Number.isFinite(val) ? val : 0;
      return {
        ...base,
        section: 3,
        maxPoints: format === 'thpt2025' ? 0.25 : undefined,
        answerValue: safeVal,
        answerDisplay: String(safeVal).replace('.', ','),
        unit: String(q.unit || ''),
        tolerance: Math.max(Math.abs(safeVal) * 0.025, 0.05)
      };
    }

    if (inferredFmt === 'mcq') {
      let ansIdx = 0;
      if (Number.isInteger(q.answerIndex)) {
        ansIdx = q.answerIndex;
      } else if (typeof q.answerIndex === 'string') {
        const trimmed = q.answerIndex.trim().toUpperCase();
        if (/^\d+$/.test(trimmed)) ansIdx = Number(trimmed);
        else if (/^[A-D]$/.test(trimmed)) ansIdx = trimmed.charCodeAt(0) - 65;
      }
      return {
        ...base,
        section: 1,
        maxPoints: format === 'thpt2025' ? 0.25 : undefined,
        choices: Array.isArray(q.choices) ? q.choices.slice(0, 4).map((c) => String(c)) : ['A', 'B', 'C', 'D'],
        answerIndex: Math.max(0, Math.min(3, ansIdx))
      };
    }

    return {
      ...base,
      rubric: [{ step: 'Trình bày phương pháp & tính toán chính xác', points: 2 }],
      maxPoints: 2
    };
  });

  const isMoet = format === 'thpt2025' || questions.some((q) => q.format === 'tf2025' || q.format === 'short');
  return {
    id: `ai_exam_${Date.now().toString(36)}`,
    title: `Đề AI (${levelName}) · ${topicDesc}`,
    level,
    topicId: defaultTopicId,
    format,
    scoringMode: isMoet ? 'moet2025' : 'standard',
    durationMinutes: Math.max(10, questions.length * (isMoet ? 2 : 3)),
    createdAt: new Date().toISOString(),
    source: examSource,
    questions
  };
}

export const parseAiExamPayload = parseGeminiExamPayload;
