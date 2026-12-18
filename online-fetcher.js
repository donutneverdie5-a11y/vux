/**
 * Online Physics Exam Fetcher.
 * Fetches real, open, non-gated physics questions from verified public APIs & datasets:
 *  - VMLU Vietnamese Physics (ura-hcmut/vmlu_vi: prefixes 06, 10, 17)
 *  - MMLU Physics (cais/mmlu: conceptual_physics, high_school_physics, college_physics)
 *  - Physics StackExchange (api.stackexchange.com)
 *  - Custom public URL (JSON / HTML / Text parser, refuses Cloudflare/CAPTCHA-gated sites)
 */

import { detectCloudflareOrCaptcha, parseExamText, stripHtmlToText } from './text-parser.js';

export const ONLINE_SOURCES = [
  {
    id: 'vmlu-vi',
    name: 'VMLU Vật lý Tiếng Việt (HuggingFace Open)',
    description: 'Đề trắc nghiệm Vật lý tiếng Việt chuẩn (Cơ bản, THPT QG & Đại cương), có đáp án chính thức.',
    levels: ['cap2', 'cap3', 'daihoc'],
    language: 'vi'
  },
  {
    id: 'mmlu-physics',
    name: 'MMLU Physics Quốc tế (Conceptual · High School · College)',
    description: 'Kho đề Vật lý tiếng Anh từ Phổ thông đến Đại học (cais/mmlu) kèm đáp án chuẩn.',
    levels: ['cap2', 'cap3', 'daihoc'],
    language: 'en'
  },
  {
    id: 'physics-se',
    name: 'Physics StackExchange (Bài tập Tự luận & Đại học)',
    description: 'Bài toán Vật lý chuyên sâu & Đại học chọn lọc theo lượt vote cao từ cộng đồng Physics SE.',
    levels: ['cap3', 'daihoc'],
    language: 'en'
  }
];

function pickSample(arr, count) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function isBlockedPrivateUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'Chỉ hỗ trợ giao thức http:// hoặc https://.';
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
      h.startsWith('169.254.')
    ) {
      return 'Không cho phép fetch địa chỉ mạng nội bộ/localhost.';
    }
    return null;
  } catch {
    return 'URL không hợp lệ.';
  }
}

async function fetchVmluPhysics({ level = 'all', count = 10 }) {
  const urls = [
    'https://huggingface.co/datasets/ura-hcmut/vmlu_vi/resolve/main/valid.jsonl',
    'https://huggingface.co/datasets/ura-hcmut/vmlu_vi/resolve/main/dev.jsonl'
  ];

  const rows = [];
  for (const url of urls) {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'VatLyExamHub/1.0' },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error(`VMLU trả về mã lỗi HTTP ${res.status}`);
    const text = await res.text();
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const obj = JSON.parse(line);
        if (
          /^(06|10|17)-/.test(String(obj.id || '')) &&
          !/hình bên|hình vẽ bên|đồ thị bên|sơ đồ bên/i.test(String(obj.question || ''))
        ) {
          rows.push(obj);
        }
      } catch {
        // Ignore malformed line
      }
    }
  }

  const mapped = rows.map((r) => {
    const prefix = String(r.id).split('-')[0];
    const qLevel = prefix === '06' ? 'cap2' : prefix === '10' ? 'cap3' : 'daihoc';
    const topicMap = {
      '06': { topicId: 'cap2-co', topicName: 'Vật lý Cơ bản & Động học (VMLU)', gradeLabel: 'THCS–THPT' },
      '10': { topicId: 'cap3-daodong', topicName: 'Vật lý 12 & THPT QG (VMLU)', gradeLabel: 'THPT QG' },
      '17': { topicId: 'dh-tuongdoi', topicName: 'Vật lý Đại cương & Hiện đại (VMLU)', gradeLabel: 'Đại học' }
    };
    const meta = topicMap[prefix];
    const cleanChoices = (r.choices || []).map((c) => String(c).replace(/^[A-D][.):\s]+/, '').trim());
    const ansLetter = String(r.answer || 'A').trim().toUpperCase();
    const ansIdx = Math.max(0, Math.min(3, ansLetter.charCodeAt(0) - 65));

    return {
      id: `vmlu_${r.id}`,
      level: qLevel,
      topicId: meta.topicId,
      topicName: meta.topicName,
      gradeLabel: meta.gradeLabel,
      format: 'mcq',
      difficulty: prefix === '17' ? 'hard' : 'medium',
      prompt: String(r.question || '').trim(),
      choices: cleanChoices.slice(0, 4),
      answerIndex: ansIdx,
      solution: `Đáp án chuẩn theo bộ đề VMLU (${r.id}): **${ansLetter}**.`,
      source: 'Online · VMLU Tiếng Việt'
    };
  });

  const filtered = level === 'all' ? mapped : mapped.filter((q) => q.level === level);
  const chosen = pickSample(filtered.length ? filtered : mapped, count);
  return chosen;
}

async function fetchMmluPhysics({ level = 'all', count = 10 }) {
  const configs =
    level === 'cap2'
      ? [{ cfg: 'conceptual_physics', lv: 'cap2', topicId: 'cap2-co', topicName: 'Conceptual Physics (MMLU)', total: 235 }]
      : level === 'cap3'
        ? [{ cfg: 'high_school_physics', lv: 'cap3', topicId: 'cap3-donghoc', topicName: 'High School Physics (MMLU)', total: 151 }]
        : level === 'daihoc'
          ? [{ cfg: 'college_physics', lv: 'daihoc', topicId: 'dh-co', topicName: 'College Physics (MMLU)', total: 102 }]
          : [
              { cfg: 'conceptual_physics', lv: 'cap2', topicId: 'cap2-co', topicName: 'Conceptual Physics (MMLU)', total: 235 },
              { cfg: 'high_school_physics', lv: 'cap3', topicId: 'cap3-donghoc', topicName: 'High School Physics (MMLU)', total: 151 },
              { cfg: 'college_physics', lv: 'daihoc', topicId: 'dh-co', topicName: 'College Physics (MMLU)', total: 102 }
            ];

  const perCfg = Math.max(3, Math.ceil(count / configs.length));
  const collected = [];

  for (const item of configs) {
    const maxOffset = Math.max(0, item.total - perCfg - 1);
    const offset = Math.floor(Math.random() * Math.max(1, maxOffset));
    const url = `https://datasets-server.huggingface.co/rows?dataset=cais/mmlu&config=${item.cfg}&split=test&offset=${offset}&length=${perCfg}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'VatLyExamHub/1.0' },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error(`MMLU (${item.cfg}) trả về mã lỗi HTTP ${res.status}`);
    const data = await res.json();
    for (const r of data.rows || []) {
      const row = r.row || {};
      const ansIdx = Number(row.answer) || 0;
      const letter = String.fromCharCode(65 + ansIdx);
      collected.push({
        id: `mmlu_${item.cfg}_${r.row_idx}`,
        level: item.lv,
        topicId: item.topicId,
        topicName: item.topicName,
        gradeLabel: item.lv === 'cap2' ? 'Cơ bản (EN)' : item.lv === 'cap3' ? 'THPT (EN)' : 'Đại học (EN)',
        format: 'mcq',
        difficulty: item.lv === 'daihoc' ? 'hard' : 'medium',
        prompt: String(row.question || '').trim(),
        choices: (row.choices || []).map((c) => String(c).trim()).slice(0, 4),
        answerIndex: ansIdx,
        solution: `Official MMLU (${item.cfg}) Answer: **${letter}** — ${row.choices?.[ansIdx] || ''}`,
        source: `Online · MMLU (${item.cfg})`
      });
    }
  }

  return pickSample(collected, count);
}

async function fetchPhysicsStackExchange({ level = 'daihoc', count = 6 }) {
  const tagMap = {
    cap2: 'kinematics',
    cap3: 'newtonian-mechanics',
    daihoc: pickSample(['quantum-mechanics', 'electromagnetism', 'thermodynamics', 'special-relativity'], 1)[0],
    all: 'homework-and-exercises'
  };
  const tag = tagMap[level] || 'homework-and-exercises';
  const page = Math.floor(Math.random() * 5) + 1;
  const url = `https://api.stackexchange.com/2.3/questions?page=${page}&pagesize=${Math.min(15, count + 4)}&order=desc&sort=votes&tagged=${encodeURIComponent(tag)}&site=physics&filter=withbody`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'VatLyExamHub/1.0' },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`Physics StackExchange trả về lỗi HTTP ${res.status}`);
  const json = await res.json();
  const items = (json.items || []).filter((q) => q.is_answered && q.body);

  return items.slice(0, count).map((q) => {
    const bodyText = stripHtmlToText(q.body).slice(0, 750);
    return {
      id: `pse_${q.question_id}`,
      level: level === 'cap2' ? 'cap3' : level === 'all' ? 'daihoc' : level,
      topicId: level === 'cap3' ? 'cap3-donghoc' : 'dh-co',
      topicName: `Physics StackExchange · #${tag}`,
      gradeLabel: level === 'cap3' ? 'Nâng cao' : 'Đại học',
      format: 'essay',
      difficulty: 'hard',
      prompt: `**[${q.title}]**\n${bodyText}${q.body.length > 750 ? '...' : ''}`,
      rubric: [
        { step: 'Thiết lập đúng mô hình vật lý và các định luật chi phối', points: 1.5 },
        { step: 'Giải biến đổi toán học và biện luận kết quả cuối', points: 1.5 }
      ],
      maxPoints: 3,
      solution: `Bài thảo luận chuẩn (Score: ${q.score}, ${q.answer_count} câu trả lời) tại nguồn gốc:\n${q.link}`,
      source: 'Online · Physics StackExchange'
    };
  });
}

async function fetchCustomUrl({ customUrl, level = 'cap3', count = 15 }) {
  const err = isBlockedPrivateUrl(customUrl);
  if (err) throw new Error(err);

  const res = await fetch(customUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; VatLyExamHub/1.0)',
      Accept: 'text/html,application/json,text/plain,*/*'
    },
    signal: AbortSignal.timeout(12000)
  });
  const body = await res.text();
  if (detectCloudflareOrCaptcha(res.status, body)) {
    throw new Error(
      'Trang web đích được bảo vệ bởi Cloudflare/CAPTCHA (chống bot). Hệ thống tôn trọng quy tắc bảo mật và không vượt rào; vui lòng chọn nguồn mở khác hoặc copy nội dung đề vào mục "Nhập đề từ văn bản".'
    );
  }
  if (!res.ok) {
    throw new Error(`Không tải được URL (HTTP ${res.status}).`);
  }

  const host = new URL(customUrl).hostname;
  const parsed = parseExamText(body, { level, source: `Online · ${host}` });
  if (!parsed.length) {
    throw new Error(
      'Đã tải được trang nhưng không nhận diện thấy cấu trúc câu hỏi Vật lý ("Câu 1...", "A. B. C. D.", hoặc JSON). Hãy thử URL chứa đề trực tiếp hoặc copy-paste vào mục Nhập văn bản.'
    );
  }
  return parsed.slice(0, count);
}

/**
 * Unified online exam fetcher.
 */
export async function fetchOnlineExam({
  sourceId = 'vmlu-vi',
  level = 'all',
  count = 10,
  customUrl = '',
  title
} = {}) {
  const safeCount = Math.max(1, Math.min(30, Number(count) || 10));
  let questions = [];
  let sourceLabel = '';

  if (sourceId === 'custom-url') {
    if (!customUrl) throw new Error('Vui lòng nhập URL nguồn đề hợp lệ.');
    questions = await fetchCustomUrl({ customUrl, level: level === 'all' ? 'cap3' : level, count: safeCount });
    sourceLabel = `URL: ${new URL(customUrl).hostname}`;
  } else if (sourceId === 'vmlu-vi') {
    questions = await fetchVmluPhysics({ level, count: safeCount });
    sourceLabel = 'VMLU Tiếng Việt';
  } else if (sourceId === 'mmlu-physics') {
    questions = await fetchMmluPhysics({ level, count: safeCount });
    sourceLabel = 'MMLU Physics';
  } else if (sourceId === 'physics-se') {
    questions = await fetchPhysicsStackExchange({ level, count: safeCount });
    sourceLabel = 'Physics StackExchange';
  } else {
    throw new Error(`Nguồn online không hợp lệ: ${sourceId}`);
  }

  if (!questions.length) {
    throw new Error('Nguồn hiện tại không trả về câu hỏi nào phù hợp bộ lọc.');
  }

  const levelLabel =
    level === 'cap2' ? 'Cấp 2' : level === 'cap3' ? 'Cấp 3' : level === 'daihoc' ? 'Đại học' : 'Tổng hợp';

  return {
    id: `online_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: title || `Đề lấy từ mạng · ${sourceLabel} (${levelLabel})`,
    level,
    topicId: 'all',
    format: questions.every((q) => q.format === 'essay') ? 'essay' : 'mcq',
    durationMinutes: Math.max(10, Math.round(questions.length * 2.5)),
    createdAt: new Date().toISOString(),
    source: `Online · ${sourceLabel}`,
    questions
  };
}
