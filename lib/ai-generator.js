/**
 * Optional AI Physics Exam Generator supporting Gemini API & OpenAI-compatible endpoints (e.g. FreeLLMAPI).
 */

import {
  buildGeminiPhysicsPrompt,
  extractOpenAiMessageContent,
  parseGeminiExamPayload,
  redactSecret,
  resolveOpenAiChatCompletionsUrl,
  resolveOpenAiModelsUrl,
  validateAndNormalizeAiBaseUrl
} from '../public/ai-helper.js';
import { DEFAULT_AI_BASE_URL, DEFAULT_AI_MODEL, normalizeAiProvider } from './store.js';

export {
  extractOpenAiMessageContent,
  redactSecret,
  resolveOpenAiChatCompletionsUrl,
  resolveOpenAiModelsUrl,
  validateAndNormalizeAiBaseUrl
};

async function generateWithOpenAiCompatible({
  apiKey = '',
  baseUrl = DEFAULT_AI_BASE_URL,
  model = DEFAULT_AI_MODEL,
  level = 'cap3',
  topicDesc = 'Tổng hợp Vật lí',
  format = 'mcq',
  count = 5
}) {
  const endpoint = resolveOpenAiChatCompletionsUrl(baseUrl || DEFAULT_AI_BASE_URL);
  const cleanKey = String(apiKey || '').trim();
  const resolvedModel = String(model || '').trim() || DEFAULT_AI_MODEL;
  const prompt = buildGeminiPhysicsPrompt({ level, topicDesc, format, count });

  const headers = { 'Content-Type': 'application/json' };
  if (cleanKey) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }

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
      const safeMsg = redactSecret(err?.message || 'Lỗi kết nối máy chủ AI.', cleanKey);
      throw new Error(`OpenAI-compatible API lỗi kết nối: ${safeMsg}`);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const safeErr = redactSecret(errText.slice(0, 180), cleanKey);
      throw new Error(`OpenAI-compatible API lỗi (${res.status}): ${safeErr}`);
    }

    const json = await res.json();
    const rawText = extractOpenAiMessageContent(json);
    try {
      if (!rawText || !rawText.trim()) {
        throw new Error('OpenAI-compatible API không trả về nội dung.');
      }

      return parseGeminiExamPayload({
        rawText,
        level,
        topicDesc,
        format,
        source: 'AI OpenAI'
      });
    } catch (parseErr) {
      if (attempt < maxAttempts) continue;
      throw parseErr;
    }
  }
}

async function generateWithGeminiBranch({
  apiKey,
  model = 'gemini-2.5-flash',
  level = 'cap3',
  topicDesc = 'Tổng hợp Vật lí',
  format = 'mcq',
  count = 5
}) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('Chưa cấu hình Gemini API Key trong phần Cài đặt.');
  }

  const prompt = buildGeminiPhysicsPrompt({ level, topicDesc, format, count });
  const resolvedModel = model && model !== 'auto' ? String(model).trim() : 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`;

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
    const safeMsg = redactSecret(err?.message || 'Lỗi kết nối Gemini API.', cleanKey);
    throw new Error(`Gemini API lỗi kết nối: ${safeMsg}`);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const safeErr = redactSecret(errText.slice(0, 180), cleanKey);
    throw new Error(`Gemini API lỗi (${res.status}): ${safeErr}`);
  }

  const json = await res.json();
  const parts = json?.candidates?.[0]?.content?.parts;
  const rawText = Array.isArray(parts)
    ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n')
    : '';
  if (!rawText) {
    throw new Error('Gemini API không trả về nội dung.');
  }

  return parseGeminiExamPayload({ rawText, level, topicDesc, format });
}

export async function generateExamWithAI({
  provider = 'gemini',
  apiKey = '',
  baseUrl = DEFAULT_AI_BASE_URL,
  model = DEFAULT_AI_MODEL,
  level = 'cap3',
  topicDesc = 'Tổng hợp Vật lí',
  format = 'mcq',
  count = 5
}) {
  const normalizedProvider = normalizeAiProvider(provider, '');
  if (!normalizedProvider) {
    throw new Error('Nhà cung cấp AI không hợp lệ (chỉ hỗ trợ gemini hoặc openai).');
  }

  if (normalizedProvider === 'openai') {
    return generateWithOpenAiCompatible({
      apiKey,
      baseUrl,
      model,
      level,
      topicDesc,
      format,
      count
    });
  }

  return generateWithGeminiBranch({
    apiKey,
    model,
    level,
    topicDesc,
    format,
    count
  });
}

export async function generateExamWithGemini({
  apiKey,
  model = 'gemini-2.5-flash',
  level = 'cap3',
  topicDesc = 'Tổng hợp Vật lí',
  format = 'mcq',
  count = 5
}) {
  return generateExamWithAI({
    provider: 'gemini',
    apiKey,
    model,
    level,
    topicDesc,
    format,
    count
  });
}
