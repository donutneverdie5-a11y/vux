/**
 * Structures extracted raw exam text using Vux's built-in parseExamText first,
 * falling back to configured AI provider (FreeLLMAPI/OpenAI-compatible or Gemini)
 * only when the built-in parser yields zero questions or a single unsplit essay blob.
 */

import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  extractOpenAiMessageContent,
  normalizeAiProvider,
  parseGeminiExamPayload,
  redactSecret,
  resolveOpenAiChatCompletionsUrl,
  validateAndNormalizeAiBaseUrl
} from '../../public/ai-helper.js';
import { parseExamText } from '../../public/text-parser.js';

function buildExtractionPrompt({ rawText, level = 'cap3', maxQuestions = 40 }) {
  const levelName =
    level === 'cap2' ? 'Cấp 2 (THCS)' : level === 'daihoc' ? 'Đại học' : 'Cấp 3 (THPT · GDPT 2018)';
  const clipped = String(rawText || '').slice(0, 18000);

  return `Bạn là chuyên gia trích xuất và chuẩn hoá đề thi Vật lý (${levelName}).
Hãy đọc văn bản đề thi thô dưới đây và TÁCH ĐÚNG CÁC CÂU HỎI CÓ TRONG VĂN BẢN (không tự bịa thêm câu hỏi ngoài văn bản, giữ nguyên công thức LaTeX hoặc ký hiệu nếu có, tối đa ${maxQuestions} câu).
Nếu trong văn bản có bảng đáp án hoặc lời giải kèm theo, hãy gắn đúng answerIndex / statements.isTrue / answerValue / solution cho từng câu.

Trả về DUY NHẤT một mảng JSON hợp lệ (không markdown fence, không giải thích ngoài JSON), mỗi phần tử theo đúng định dạng:
{
  "format": "mcq | tf2025 | short | essay",
  "question": "Nội dung câu hỏi...",
  "choices": ["A...", "B...", "C...", "D..."],
  "answerIndex": 0,
  "statements": [{"label": "a", "text": "...", "isTrue": true}],
  "answerValue": 12.5,
  "unit": "",
  "solution": "Lời giải hoặc đáp án nếu có trong văn bản",
  "difficulty": "easy | medium | hard"
}

VĂN BẢN NGUỒN:
"""
${clipped}
"""`;
}

function isAiConfigured(aiConfig) {
  if (!aiConfig || typeof aiConfig !== 'object') return false;
  const provider = normalizeAiProvider(aiConfig.provider, '');
  if (provider === 'openai') {
    try {
      validateAndNormalizeAiBaseUrl(aiConfig.baseUrl || DEFAULT_AI_BASE_URL);
      return true;
    } catch {
      return false;
    }
  }
  if (provider === 'gemini') {
    return Boolean(String(aiConfig.apiKey || '').trim());
  }
  return false;
}

async function callAiExtraction({ rawText, level, sourceLabel, aiConfig, fetchImpl = fetch }) {
  const provider = normalizeAiProvider(aiConfig.provider, 'gemini');
  const prompt = buildExtractionPrompt({ rawText, level });
  let rawAiReply = '';

  if (provider === 'openai') {
    const cleanKey = String(aiConfig.apiKey || '').trim();
    const endpoint = resolveOpenAiChatCompletionsUrl(aiConfig.baseUrl || DEFAULT_AI_BASE_URL);
    const model = String(aiConfig.model || '').trim() || DEFAULT_AI_MODEL;
    const headers = { 'Content-Type': 'application/json' };
    if (cleanKey) headers.Authorization = `Bearer ${cleanKey}`;

    let res;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content:
                'Bạn là trợ lý tách đề thi Vật lý sang mảng JSON chuẩn cho Vux. Chỉ xuất mảng JSON hợp lệ từ văn bản được cung cấp.'
            },
            { role: 'user', content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(60000)
      });
    } catch (err) {
      const safe = redactSecret(err?.message || 'Lỗi kết nối AI.', cleanKey);
      throw new Error(`AI (OpenAI/FreeLLMAPI) không phản hồi: ${safe}`);
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`AI lỗi HTTP ${res.status}: ${redactSecret(txt.slice(0, 160), cleanKey)}`);
    }
    const json = await res.json();
    rawAiReply = extractOpenAiMessageContent(json);
  } else {
    const cleanKey = String(aiConfig.apiKey || '').trim();
    const rawModel = String(aiConfig.model || '').trim();
    const model = rawModel && rawModel !== 'auto' ? rawModel : 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cleanKey)}`;

    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
        }),
        signal: AbortSignal.timeout(30000)
      });
    } catch (err) {
      const safe = redactSecret(err?.message || 'Lỗi kết nối Gemini.', cleanKey);
      throw new Error(`Gemini API lỗi kết nối: ${safe}`);
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Gemini API lỗi HTTP ${res.status}: ${redactSecret(txt.slice(0, 160), cleanKey)}`);
    }
    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts;
    rawAiReply = Array.isArray(parts)
      ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n')
      : '';
  }

  const parsedExam = parseGeminiExamPayload({
    rawText: rawAiReply,
    level,
    topicDesc: 'Trích xuất từ nguồn ngoài',
    format: 'thpt2025',
    source: sourceLabel
  });
  return parsedExam.questions.map((q) => ({
    ...q,
    source: sourceLabel
  }));
}

export function shouldUseAiFallback(directQuestions, rawText) {
  if (!Array.isArray(directQuestions) || directQuestions.length === 0) return true;
  const raw = String(rawText || '').trim();
  if (directQuestions.length === 1 && directQuestions[0]?.format === 'essay') {
    if (raw.length >= 1200) return true;
    if (!/^\s*(?:Câu|Bài|Question)\s+\d+\s*[:.)\-]|^\s*\d{1,2}\.\s+/im.test(raw)) {
      return true;
    }
  }
  return false;
}

/**
 * Parses raw text via built-in parser first, falling back to AI if configured and needed.
 */
export async function structureExamTextWithFallback({
  rawText,
  level = 'cap3',
  sourceLabel = 'Trích xuất văn bản',
  useAiFallback = true,
  aiConfig = null,
  fetchImpl = fetch
} = {}) {
  const cleanRaw = String(rawText || '').trim();
  if (!cleanRaw) {
    const err = new Error('Không có văn bản nội dung để phân tích câu hỏi.');
    err.status = 422;
    throw err;
  }

  const direct = parseExamText(cleanRaw, { level, source: sourceLabel });
  const warnings = [];

  if (!shouldUseAiFallback(direct, cleanRaw)) {
    return {
      questions: direct,
      parserUsed: 'builtin',
      warnings
    };
  }

  if (useAiFallback && isAiConfigured(aiConfig)) {
    try {
      const aiQuestions = await callAiExtraction({
        rawText: cleanRaw,
        level,
        sourceLabel,
        aiConfig,
        fetchImpl
      });
      if (aiQuestions.length > 0) {
        return {
          questions: aiQuestions,
          parserUsed: 'ai-fallback',
          warnings: ['Bộ tách chuẩn không nhận diện đủ cấu trúc nên Vux đã nhờ AI sắp xếp lại câu hỏi.']
        };
      }
    } catch (aiErr) {
      warnings.push(`Không thể nhờ AI tách lại (${aiErr.message}).`);
    }
  } else if (useAiFallback) {
    warnings.push('Chưa cấu hình AI (FreeLLMAPI hoặc Gemini Key) để hỗ trợ tách đề không theo mẫu "Câu 1:".');
  }

  if (direct.length > 0) {
    return {
      questions: direct,
      parserUsed: 'builtin',
      warnings
    };
  }

  const err = new Error(
    `Đã đọc được văn bản (${cleanRaw.length} ký tự) nhưng chưa tách được câu hỏi theo mẫu "Câu 1: ... A. B. C. D.". ${warnings[0] || 'Bạn có thể copy văn bản và chỉnh lại ở khung Xem trước.'}`
  );
  err.status = 422;
  throw err;
}
