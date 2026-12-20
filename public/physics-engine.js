/**
 * Parametric Physics Exam Generator Engine (Cấp 2 -> Đại học).
 * Updated to the latest MOET (Bộ GD&ĐT) GDPT 2018 THPT Quốc gia specification:
 *  - thpt2025: 28 questions (40 commands), 50 minutes, 3 official sections:
 *      Phần I (18 MCQ × 0.25đ = 4.5đ), Phần II (4 TF2025 × 1.0đ = 4.0đ), Phần III (6 Short × 0.25đ = 1.5đ)
 *  - GDPT 2018 Grade 12 core focus (~85%): Vật lí nhiệt, Khí lí tưởng, Từ trường & Cảm ứng điện từ, Vật lí hạt nhân
 *  - GDPT 2018 Grade 10-11 foundation (~15%): Động học/Bảo toàn, Dao động, Sóng, Điện trường & Dòng điện
 *  - MOET Phần III short-answer rule: ≤ 4 characters (0-9, '-', ',') with explicit rounding instructions
 * Zero external dependencies. Runs identically in Node.js, Browser, and AntiGem Mini Apps.
 */

export const LEVELS = [
  {
    id: 'cap2',
    name: 'Cấp 2 (THCS · Lớp 6–9)',
    shortName: 'Cấp 2 (THCS)',
    description: 'Cơ học, Nhiệt học, Điện học, Quang-Âm học & Ôn thi vào 10 Chuyên Lý',
    badge: 'THCS'
  },
  {
    id: 'cap3',
    name: 'Cấp 3 (THPT · GDPT 2018)',
    shortName: 'Cấp 3 (THPT)',
    description: 'Chuẩn Bộ GD&ĐT (GDPT 2018): Vật lí nhiệt, Khí lí tưởng, Từ trường, Hạt nhân & Lớp 10–11',
    badge: 'THPT'
  },
  {
    id: 'daihoc',
    name: 'Đại học (Đại cương & Chuyên ngành)',
    shortName: 'Đại học',
    description: 'Vật lý đại cương, Cơ giải tích, Maxwell, Quang lượng tử, Cơ học lượng tử, Tương đối',
    badge: 'ĐH'
  }
];

export const FORMATS = [
  { id: 'thpt2025', name: 'Chuẩn THPT Quốc gia (Bộ GD&ĐT: 28 câu · 50 phút · 3 Phần)', shortName: 'Chuẩn THPT QG' },
  { id: 'mixed', name: 'Hỗn hợp đủ 4 dạng (Luyện tổng quát)', shortName: 'Hỗn hợp' },
  { id: 'mcq', name: 'Phần I · Trắc nghiệm 4 lựa chọn (A/B/C/D)', shortName: 'Trắc nghiệm' },
  { id: 'tf2025', name: 'Phần II · Đúng / Sai 4 ý (Thang 0,1–1,0đ)', shortName: 'Đúng/Sai' },
  { id: 'short', name: 'Phần III · Trả lời ngắn (Tối đa 4 ký tự)', shortName: 'Trả lời ngắn' },
  { id: 'essay', name: 'Tự luận (Kèm thang điểm chi tiết)', shortName: 'Tự luận' }
];

export const TOPICS = [
  // Cấp 2
  { id: 'cap2-co', level: 'cap2', grade: 'Lớp 8', name: 'Cơ học & Áp suất – Archimedes' },
  { id: 'cap2-nhiet', level: 'cap2', grade: 'Lớp 8', name: 'Nhiệt học & Cân bằng nhiệt' },
  { id: 'cap2-dien', level: 'cap2', grade: 'Lớp 9', name: 'Điện học – Định luật Ôm & Công suất' },
  { id: 'cap2-quang', level: 'cap2', grade: 'Lớp 7–9', name: 'Quang học & Âm học THCS' },
  { id: 'cap2-chuyen10', level: 'cap2', grade: 'Thi vào 10', name: 'Tổng hợp nâng cao Ôn thi vào 10' },

  // Cấp 3 (GDPT 2018)
  { id: 'cap3-donghoc', level: 'cap3', grade: 'Lớp 10', name: 'Động học, Động lực học & Bảo toàn', coreThpt: true },
  { id: 'cap3-daodong', level: 'cap3', grade: 'Lớp 11', name: 'Dao động điều hòa & Năng lượng dao động', coreThpt: true },
  { id: 'cap3-song', level: 'cap3', grade: 'Lớp 11', name: 'Sóng cơ, Sóng dừng & Giao thoa ánh sáng', coreThpt: true },
  { id: 'cap3-dientu11', level: 'cap3', grade: 'Lớp 11', name: 'Điện trường, Tụ điện & Dòng điện không đổi', coreThpt: true },
  { id: 'cap3-nhiet12', level: 'cap3', grade: 'Lớp 12 · C1', name: 'Vật lí Nhiệt (Nội năng, Nhiệt dung & Chuyển thể)', coreThpt: true },
  { id: 'cap3-khi12', level: 'cap3', grade: 'Lớp 12 · C2', name: 'Khí lí tưởng (Đẳng quá trình, Clapeyron & Động học)', coreThpt: true },
  { id: 'cap3-dienxc', level: 'cap3', grade: 'Lớp 12 · C3', name: 'Từ trường, Cảm ứng điện từ & Điện xoay chiều', coreThpt: true },
  { id: 'cap3-hatnhan', level: 'cap3', grade: 'Lớp 12 · C4', name: 'Vật lí Hạt nhân & Phóng xạ', coreThpt: true },
  { id: 'cap3-chuyende', level: 'cap3', grade: 'Lớp 12 · CĐ', name: 'Chuyên đề Tự chọn (RLC, Lượng tử & Hấp dẫn)', coreThpt: false },

  // Đại học
  { id: 'dh-co', level: 'daihoc', grade: 'ĐH Năm 1', name: 'Cơ học Vật rắn & Cơ Giải tích' },
  { id: 'dh-nhiet', level: 'daihoc', grade: 'ĐH Năm 1', name: 'Nhiệt động lực học & Entropy' },
  { id: 'dh-dientu', level: 'daihoc', grade: 'ĐH Năm 1–2', name: 'Điện từ học Maxwell & Poynting' },
  { id: 'dh-quang', level: 'daihoc', grade: 'ĐH Năm 2', name: 'Quang học Sóng & Tán xạ Compton' },
  { id: 'dh-luongtu', level: 'daihoc', grade: 'ĐH Năm 2–3', name: 'Cơ học Lượng tử (Giếng thế, de Broglie)' },
  { id: 'dh-tuongdoi', level: 'daihoc', grade: 'ĐH Năm 2–3', name: 'Thuyết Tương đối Hẹp' }
];

const TOPIC_MAP = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

// --- Math & Utility Helpers ---
function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function roundTo(num, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((num + Number.EPSILON) * factor) / factor;
}

export function fmt(num, decimals = 2) {
  if (!Number.isFinite(num)) return '0';
  const r = roundTo(num, decimals);
  return Number.isInteger(r) ? String(r) : String(r);
}

export function fmtVi(num, decimals = 2) {
  return fmt(num, decimals).replace('.', ',');
}

/**
 * Formats a numeric answer so it complies with MOET Phần III (≤ 4 chars: digits, '-', ',').
 */
export function fitMoetShort(rawVal, preferredDecimals = 2) {
  const startDec = Math.max(0, Math.min(2, Number(preferredDecimals) || 0));
  for (let d = startDec; d >= 0; d--) {
    const v = roundTo(rawVal, d);
    const display = (Number.isInteger(v) ? String(v) : String(v)).replace('.', ',');
    if (display.length <= 4) {
      const wasRounded = Math.abs(rawVal - v) > 1e-6;
      return { value: v, decimals: d, display, wasRounded };
    }
  }
  const v = roundTo(rawVal, 0);
  return {
    value: v,
    decimals: 0,
    display: String(v).replace('.', ','),
    wasRounded: Math.abs(rawVal - v) > 1e-6
  };
}

function uid(prefix = 'q') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Builds 4 strictly distinct formatted options from a numeric correct value and candidate distractors.
 */
function buildNumericChoices(correctVal, unit, rawDistractors, decimals = 2) {
  const formatOpt = (v) => (unit ? `${fmtVi(v, decimals)} ${unit}` : fmtVi(v, decimals));
  const correctStr = formatOpt(correctVal);
  const seen = new Set([correctStr]);
  const distractors = [];

  for (const d of rawDistractors) {
    if (!Number.isFinite(d)) continue;
    const s = formatOpt(d);
    if (!seen.has(s)) {
      seen.add(s);
      distractors.push(s);
    }
    if (distractors.length === 3) break;
  }

  const multipliers = [0.5, 2, 1.5, 0.25, 4, 1.2, 0.8, 10, 0.1];
  let idx = 0;
  while (distractors.length < 3 && idx < multipliers.length) {
    const candidate = correctVal === 0 ? idx + 1 : correctVal * multipliers[idx];
    const s = formatOpt(candidate);
    if (!seen.has(s)) {
      seen.add(s);
      distractors.push(s);
    }
    idx++;
  }
  let bump = 1;
  while (distractors.length < 3) {
    const s = formatOpt(correctVal + bump);
    if (!seen.has(s)) {
      seen.add(s);
      distractors.push(s);
    }
    bump++;
  }

  const items = shuffle([
    { text: correctStr, correct: true },
    ...distractors.slice(0, 3).map((text) => ({ text, correct: false }))
  ]);
  return {
    choices: items.map((x) => x.text),
    answerIndex: items.findIndex((x) => x.correct)
  };
}

function buildDefaultTfPrompt(mcqPrompt) {
  const s = String(mcqPrompt || '').trim();
  let inMath = false;
  let lastDot = -1;
  for (let i = 0; i < s.length - 1; i++) {
    if (s[i] === '$') inMath = !inMath;
    else if (!inMath && s[i] === '.' && s[i + 1] === ' ') lastDot = i;
  }
  if (lastDot !== -1) {
    const setup = s.slice(0, lastDot + 1).trim();
    const tail = s.slice(lastDot + 2).trim();
    if (!/\d/.test(tail)) {
      return `${setup} Xác định tính đúng/sai của các nhận định sau:`;
    }
  }
  const cleaned = s
    .replace(/\s*(?:xấp xỉ\s+)?(?:là|bằng)\s*(?:bao nhiêu)?\s*[:?]*\s*$/i, '')
    .replace(/[.?!:]+$/, '');
  return `${cleaned}. Xác định tính đúng/sai của các nhận định sau:`;
}

/**
 * Creates a question object for any of the 4 formats (mcq, tf2025, short, essay).
 */
function makeNumericProblem({
  topicId,
  difficulty = 'medium',
  prompt,
  answer,
  unit = '',
  decimals = 2,
  distractors = [],
  solution,
  tfPrompt = null,
  tfStatements = null,
  essayRubric = null,
  essayPrompt = null,
  preferredFormat = 'mcq',
  shortPrompt = null,
  shortAnswer = null,
  shortUnit = null,
  shortDecimals = null
}) {
  const meta = TOPIC_MAP[topicId];
  const base = {
    id: uid('gen'),
    level: meta.level,
    topicId,
    topicName: meta.name,
    gradeLabel: meta.grade,
    difficulty,
    source: 'Tự sinh (Thuật toán)'
  };

  if (preferredFormat === 'tf2025' && tfStatements) {
    return {
      ...base,
      format: 'tf2025',
      prompt: tfPrompt || buildDefaultTfPrompt(prompt),
      statements: tfStatements,
      solution
    };
  }

  if (preferredFormat === 'essay' && essayRubric) {
    return {
      ...base,
      format: 'essay',
      prompt: essayPrompt || prompt,
      rubric: essayRubric,
      maxPoints: roundTo(essayRubric.reduce((s, r) => s + r.points, 0), 2),
      solution
    };
  }

  if (preferredFormat === 'short') {
    const rawAns = shortAnswer !== null ? shortAnswer : answer;
    const u = shortUnit !== null ? shortUnit : unit;
    const dec = shortDecimals !== null ? shortDecimals : decimals;
    const fit = fitMoetShort(rawAns, dec);
    const roundingHint =
      fit.wasRounded && fit.decimals === 0
        ? 'Làm tròn kết quả đến hàng đơn vị'
        : fit.wasRounded && fit.decimals === 1
          ? 'Làm tròn kết quả đến chữ số hàng phần mười'
          : fit.wasRounded && fit.decimals === 2
            ? 'Làm tròn kết quả đến chữ số hàng phần trăm'
            : 'Chỉ nhập giá trị số';
    const unitNote = u ? `, đơn vị ${u}` : '';
    const tol = fit.decimals === 0 && !fit.wasRounded ? 0.01 : Math.max(0.55 * 10 ** -fit.decimals, Math.abs(fit.value) * 0.01);
    return {
      ...base,
      format: 'short',
      prompt: `${shortPrompt || prompt} *(${roundingHint}${unitNote}; tối đa 4 ký tự)*`,
      answerValue: fit.value,
      answerDisplay: fit.display,
      unit: u,
      tolerance: roundTo(tol, 4),
      solution
    };
  }

  // Default: MCQ
  const { choices, answerIndex } = buildNumericChoices(answer, unit, distractors, decimals);
  return {
    ...base,
    format: 'mcq',
    prompt,
    choices,
    answerIndex,
    solution
  };
}

/**
 * Helper to create conceptual MCQ/TF/Short/Essay items cleanly (e.g. Nhận biết GDPT 2018).
 */
function makeConceptualProblem({
  topicId,
  difficulty = 'easy',
  preferredFormat = 'mcq',
  mcqPrompt,
  correctChoice,
  wrongChoices,
  shortPrompt,
  shortAnswer,
  shortUnit = '',
  shortDecimals = 0,
  tfPrompt,
  tfStatements,
  essayPrompt,
  essayRubric,
  solution
}) {
  if (preferredFormat === 'tf2025' && tfStatements) {
    const meta = TOPIC_MAP[topicId];
    return {
      id: uid('gen'),
      level: meta.level,
      topicId,
      topicName: meta.name,
      gradeLabel: meta.grade,
      difficulty,
      source: 'Tự sinh (Thuật toán)',
      format: 'tf2025',
      prompt: tfPrompt || mcqPrompt,
      statements: tfStatements,
      solution
    };
  }
  if (preferredFormat === 'short' && Number.isFinite(shortAnswer)) {
    return makeNumericProblem({
      topicId,
      difficulty,
      preferredFormat: 'short',
      prompt: shortPrompt || mcqPrompt,
      answer: shortAnswer,
      unit: shortUnit,
      decimals: shortDecimals,
      solution
    });
  }
  if (preferredFormat === 'essay' && essayRubric) {
    const meta = TOPIC_MAP[topicId];
    return {
      id: uid('gen'),
      level: meta.level,
      topicId,
      topicName: meta.name,
      gradeLabel: meta.grade,
      difficulty,
      source: 'Tự sinh (Thuật toán)',
      format: 'essay',
      prompt: essayPrompt || mcqPrompt,
      rubric: essayRubric,
      maxPoints: roundTo(essayRubric.reduce((s, r) => s + r.points, 0), 2),
      solution
    };
  }

  const meta = TOPIC_MAP[topicId];
  const items = shuffle([
    { text: correctChoice, correct: true },
    ...wrongChoices.slice(0, 3).map((text) => ({ text, correct: false }))
  ]);
  return {
    id: uid('gen'),
    level: meta.level,
    topicId,
    topicName: meta.name,
    gradeLabel: meta.grade,
    difficulty,
    source: 'Tự sinh (Thuật toán)',
    format: 'mcq',
    prompt: mcqPrompt,
    choices: items.map((x) => x.text),
    answerIndex: items.findIndex((x) => x.correct),
    solution
  };
}

// =====================================================================
// PARAMETRIC GENERATORS BY TOPIC (ALL 20 TOPICS COVERED)
// =====================================================================

const GENERATORS = {
  // ---------------- CẤP 2 ----------------
  'cap2-co': [
    (fmtReq) => {
      const v1 = pick([30, 36, 40, 45, 54]);
      const t1 = pick([1, 2]);
      const v2 = pick([20, 30, 50, 60]);
      const t2 = pick([1, 2, 3]);
      const s1 = v1 * t1;
      const s2 = v2 * t2;
      const vtb = (s1 + s2) / (t1 + t2);
      const wrongAvg = (v1 + v2) / 2;
      return makeNumericProblem({
        topicId: 'cap2-co',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `Một ô tô đi trên đoạn đường đầu dài $${s1}\\text{ km}$ với tốc độ $${v1}\\text{ km/h}$, sau đó đi tiếp đoạn đường thứ hai dài $${s2}\\text{ km}$ với tốc độ $${v2}\\text{ km/h}$. Tốc độ trung bình của ô tô trên cả quãng đường là bao nhiêu?`,
        answer: vtb,
        unit: 'km/h',
        decimals: 1,
        distractors: [wrongAvg, (s1 + s2) / t1, v1 + v2],
        solution: `Thời gian đi đoạn 1: $t_1 = \\frac{s_1}{v_1} = \\frac{${s1}}{${v1}} = ${t1}\\text{ h}$.\nThời gian đi đoạn 2: $t_2 = \\frac{s_2}{v_2} = \\frac{${s2}}{${v2}} = ${t2}\\text{ h}$.\nTốc độ trung bình: $v_{tb} = \\frac{s_1 + s_2}{t_1 + t_2} = \\frac{${s1}+${s2}}{${t1}+${t2}} = ${fmtVi(vtb, 1)}\\text{ km/h}$.`,
        tfStatements: [
          { label: 'a', text: `Thời gian ô tô đi hết đoạn đường đầu tiên là $${t1}\\text{ giờ}$.`, isTrue: true },
          { label: 'b', text: `Tổng quãng đường ô tô đã đi là $${s1 + s2}\\text{ km}$.`, isTrue: true },
          { label: 'c', text: `Tốc độ trung bình luôn bằng trung bình cộng $\\frac{v_1+v_2}{2} = ${fmtVi(wrongAvg, 1)}\\text{ km/h}$.`, isTrue: false },
          { label: 'd', text: `Tốc độ trung bình trên cả hai đoạn đường là $${fmtVi(vtb, 1)}\\text{ km/h}$.`, isTrue: true }
        ],
        essayPrompt: `Một ô tô đi trên đoạn đường đầu dài $${s1}\\text{ km}$ với tốc độ $${v1}\\text{ km/h}$, sau đó đi tiếp đoạn đường thứ hai dài $${s2}\\text{ km}$ với tốc độ $${v2}\\text{ km/h}$.\na) Tính thời gian đi mỗi đoạn đường.\nb) Tính tốc độ trung bình của ô tô trên cả quãng đường.`,
        essayRubric: [
          { step: `Tính đúng thời gian $t_1 = ${t1}\\text{ h}$ và $t_2 = ${t2}\\text{ h}$`, points: 1.0 },
          { step: `Viết đúng công thức $v_{tb} = \\frac{s_1+s_2}{t_1+t_2}$ và tính ra $${fmtVi(vtb, 1)}\\text{ km/h}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const Vcm3 = pick([200, 300, 400, 500, 600]);
      const Vm3 = Vcm3 * 1e-6;
      const dNuoc = 10000;
      const Fa = dNuoc * Vm3;
      const mKg = pick([0.4, 0.8, 1.2, 1.5]);
      const P = mKg * 10;
      const chim = P > Fa;
      return makeNumericProblem({
        topicId: 'cap2-co',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `Nhúng chìm hoàn toàn một vật bằng kim loại có thể tích $${Vcm3}\\text{ cm}^3$ và khối lượng $${mKg}\\text{ kg}$ vào trong nước (biết trọng lượng riêng của nước là $d = 10000\\text{ N/m}^3$, lấy $g = 10\\text{ m/s}^2$). Lực đẩy Archimedes tác dụng lên vật có độ lớn là:`,
        answer: Fa,
        unit: 'N',
        decimals: 1,
        distractors: [Fa * 10, Fa * 0.1, P],
        solution: `Đổi $V = ${Vcm3}\\text{ cm}^3 = ${Vcm3}\\times 10^{-6}\\text{ m}^3$.\nLực đẩy Archimedes: $F_A = d \\cdot V = 10000 \\cdot ${Vcm3}\\times 10^{-6} = ${fmtVi(Fa, 1)}\\text{ N}$.\nTrọng lượng vật $P = 10m = ${fmtVi(P, 1)}\\text{ N}$ nên vật sẽ ${chim ? 'chìm xuống đáy' : 'nổi lên mặt thoáng'}.`,
        tfStatements: [
          { label: 'a', text: `Thể tích của vật theo đơn vị chuẩn là $${Vcm3}\\times 10^{-6}\\text{ m}^3$.`, isTrue: true },
          { label: 'b', text: `Lực đẩy Archimedes tác dụng lên vật khi nhúng chìm hoàn toàn là $${fmtVi(Fa, 1)}\\text{ N}$.`, isTrue: true },
          { label: 'c', text: `Lực đẩy Archimedes có phương nằm ngang, chiều từ trái sang phải.`, isTrue: false },
          { label: 'd', text: `Nếu thả tự do vật trong nước, vật sẽ ${chim ? 'nổi lên mặt thoáng' : 'chìm xuống đáy'}.`, isTrue: false }
        ],
        essayPrompt: `Một vật đặc có thể tích $${Vcm3}\\text{ cm}^3$ và khối lượng $${mKg}\\text{ kg}$ được nhúng chìm hoàn toàn trong nước có trọng lượng riêng $d = 10000\\text{ N/m}^3$.\na) Tính lực đẩy Archimedes tác dụng lên vật.\nb) Vật chìm hay nổi khi buông tay? Vì sao?`,
        essayRubric: [
          { step: `Đổi đúng thể tích $V = ${Vm3}\\text{ m}^3$ và tính $F_A = d\\cdot V = ${fmtVi(Fa, 1)}\\text{ N}$`, points: 1.0 },
          { step: `Tính $P = 10m = ${fmtVi(P, 1)}\\text{ N}$, so sánh $P$ với $F_A$ và kết luận vật ${chim ? 'chìm' : 'nổi'}`, points: 1.0 }
        ]
      });
    }
  ],

  'cap2-nhiet': [
    (fmtReq) => {
      const mNuoc = pick([1.5, 2, 2.5, 3]);
      const t1 = pick([20, 25, 30]);
      const t2 = 100;
      const c = 4200;
      const QkJ = (mNuoc * c * (t2 - t1)) / 1000;
      const eff = pick([75, 80, 85]);
      const Qtp = QkJ / (eff / 100);
      return makeNumericProblem({
        topicId: 'cap2-nhiet',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `Đun sôi $${mNuoc}\\text{ kg}$ nước (nhiệt dung riêng $c = 4200\\text{ J/(kg}\\cdot\\text{K)}$) từ nhiệt độ ban đầu $${t1}^\\circ\\text{C}$ lên $100^\\circ\\text{C}$. Nhiệt lượng có ích cần cung cấp cho nước là:`,
        answer: QkJ,
        unit: 'kJ',
        decimals: 0,
        distractors: [QkJ * 10, QkJ / 2, (mNuoc * c * t2) / 1000],
        solution: `Độ tăng nhiệt độ: $\\Delta t = 100 - ${t1} = ${t2 - t1}^\\circ\\text{C}$.\nNhiệt lượng có ích: $Q_i = m c \\Delta t = ${mNuoc} \\cdot 4200 \\cdot ${t2 - t1} = ${fmt(QkJ * 1000, 0)}\\text{ J} = ${fmtVi(QkJ, 0)}\\text{ kJ}$.\nNếu hiệu suất bếp là $${eff}\\%$ thì nhiệt lượng toàn phần là $${fmtVi(Qtp, 1)}\\text{ kJ}$.`,
        tfStatements: [
          { label: 'a', text: `Độ biến thiên nhiệt độ của nước là $${t2 - t1}^\\circ\\text{C}$ (tương ứng $${t2 - t1}\\text{ K}$).`, isTrue: true },
          { label: 'b', text: `Nhiệt lượng tối thiểu nước thu vào để sôi là $${fmtVi(QkJ, 0)}\\text{ kJ}$.`, isTrue: true },
          { label: 'c', text: `Nếu dùng bếp có hiệu suất $${eff}\\%$, nhiệt lượng toàn phần bếp tỏa ra nhỏ hơn $${fmtVi(QkJ, 0)}\\text{ kJ}$.`, isTrue: false },
          { label: 'd', text: `Với hiệu suất $${eff}\\%$, nhiệt lượng toàn phần cần thiết là $${fmtVi(Qtp, 1)}\\text{ kJ}$.`, isTrue: true }
        ],
        essayPrompt: `Người ta dùng bếp có hiệu suất $${eff}\\%$ để đun sôi $${mNuoc}\\text{ kg}$ nước từ $${t1}^\\circ\\text{C}$ lên $100^\\circ\\text{C}$, biết $c = 4200\\text{ J/(kg}\\cdot\\text{K)}$.\na) Tính nhiệt lượng có ích để đun sôi nước.\nb) Tính nhiệt lượng toàn phần bếp đã cung cấp.`,
        essayRubric: [
          { step: `Tính đúng $Q_i = m c \\Delta t = ${fmtVi(QkJ, 0)}\\text{ kJ}$`, points: 1.0 },
          { step: `Áp dụng $H = Q_i/Q_{tp}$ suy ra $Q_{tp} = ${fmtVi(Qtp, 1)}\\text{ kJ}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const m1 = pick([0.4, 0.5, 0.8]);
      const c1 = 380;
      const t1 = pick([100, 120, 150]);
      const m2 = pick([1, 1.5, 2]);
      const c2 = 4200;
      const t2 = pick([20, 25]);
      const tcb = (m1 * c1 * t1 + m2 * c2 * t2) / (m1 * c1 + m2 * c2);
      return makeNumericProblem({
        topicId: 'cap2-nhiet',
        difficulty: 'hard',
        preferredFormat: fmtReq,
        prompt: `Thả một miếng đồng khối lượng $${m1}\\text{ kg}$ ($c_1 = 380\\text{ J/(kg}\\cdot\\text{K)}$) ở nhiệt độ $${t1}^\\circ\\text{C}$ vào $${m2}\\text{ kg}$ nước ($c_2 = 4200\\text{ J/(kg}\\cdot\\text{K)}$) ở nhiệt độ $${t2}^\\circ\\text{C}$. Bỏ qua hao phí ra môi trường. Nhiệt độ khi có cân bằng nhiệt xấp xỉ là:`,
        answer: tcb,
        unit: '°C',
        decimals: 1,
        distractors: [(t1 + t2) / 2, tcb + 5.5, t2 + 0.5],
        solution: `Phương trình cân bằng nhiệt: $Q_{\\text{tỏa}} = Q_{\\text{thu}}$\n$m_1 c_1 (t_1 - t) = m_2 c_2 (t - t_2)$\n$\\Rightarrow t = \\frac{m_1 c_1 t_1 + m_2 c_2 t_2}{m_1 c_1 + m_2 c_2} \\approx ${fmtVi(tcb, 1)}\\,^\\circ\\text{C}$.`,
        tfStatements: [
          { label: 'a', text: `Miếng đồng đóng vai trò là vật tỏa nhiệt, nước là vật thu nhiệt.`, isTrue: true },
          { label: 'b', text: `Khi cân bằng, nhiệt độ cuối của hệ lớn hơn $${t1}^\\circ\\text{C}$.`, isTrue: false },
          { label: 'c', text: `Nhiệt độ cân bằng nhiệt của hệ xấp xỉ $${fmtVi(tcb, 1)}\\,^\\circ\\text{C}$.`, isTrue: true },
          { label: 'd', text: `Nhiệt lượng miếng đồng tỏa ra đúng bằng nhiệt lượng nước thu vào.`, isTrue: true }
        ],
        essayPrompt: `Thả miếng đồng khối lượng $${m1}\\text{ kg}$ ở $${t1}^\\circ\\text{C}$ vào $${m2}\\text{ kg}$ nước ở $${t2}^\\circ\\text{C}$ ($c_{\\text{đồng}} = 380$, $c_{\\text{nước}} = 4200\\text{ J/(kg}\\cdot\\text{K)}$).\na) Viết phương trình cân bằng nhiệt.\nb) Tìm nhiệt độ cân bằng của hệ.`,
        essayRubric: [
          { step: `Lập đúng $Q_{\\text{tỏa}} = m_1 c_1(t_1 - t)$ và $Q_{\\text{thu}} = m_2 c_2(t - t_2)$`, points: 1.0 },
          { step: `Giải đúng nghiệm $t \\approx ${fmtVi(tcb, 1)}\\,^\\circ\\text{C}$`, points: 1.0 }
        ]
      });
    }
  ],

  'cap2-dien': [
    (fmtReq) => {
      const r1 = pick([4, 6, 8, 10]);
      const r2 = pick([6, 12, 15, 20]);
      const u = pick([12, 24, 36]);
      const rtd = r1 + r2;
      const I = u / rtd;
      const rss = (r1 * r2) / (r1 + r2);
      const P = u * I;
      return makeNumericProblem({
        topicId: 'cap2-dien',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `Cho hai điện trở $R_1 = ${r1}\\,\\Omega$ và $R_2 = ${r2}\\,\\Omega$ mắc nối tiếp vào hiệu điện thế không đổi $U = ${u}\\text{ V}$. Cường độ dòng điện chạy qua mạch chính là:`,
        answer: I,
        unit: 'A',
        decimals: 2,
        distractors: [u / rss, u / r1, u / r2],
        solution: `Điện trở tương đương đoạn mạch nối tiếp: $R_{td} = R_1 + R_2 = ${r1} + ${r2} = ${rtd}\\,\\Omega$.\nCường độ dòng điện: $I = \\frac{U}{R_{td}} = \\frac{${u}}{${rtd}} = ${fmtVi(I)}\\text{ A}$.\nCông suất tiêu thụ cả mạch: $P = U \\cdot I = ${fmtVi(P)}\\text{ W}$.`,
        tfStatements: [
          { label: 'a', text: `Điện trở tương đương của đoạn mạch nối tiếp bằng $${rtd}\\,\\Omega$.`, isTrue: true },
          { label: 'b', text: `Cường độ dòng điện qua $R_1$ và $R_2$ là như nhau và bằng $${fmtVi(I)}\\text{ A}$.`, isTrue: true },
          { label: 'c', text: `Nếu mắc hai điện trở này song song vào cùng $U$, điện trở tương đương tăng lên thành $${fmtVi(rtd * 2)}\\,\\Omega$.`, isTrue: false },
          { label: 'd', text: `Công suất tiêu thụ của đoạn mạch nối tiếp là $${fmtVi(P)}\\text{ W}$.`, isTrue: true }
        ],
        essayPrompt: `Hai điện trở $R_1 = ${r1}\\,\\Omega$ và $R_2 = ${r2}\\,\\Omega$ mắc nối tiếp vào hiệu điện thế $U = ${u}\\text{ V}$.\na) Tính điện trở tương đương và cường độ dòng điện trong mạch.\nb) Tính nhiệt lượng tỏa ra trên toàn mạch trong thời gian $t = 5\\text{ phút}$.`,
        essayRubric: [
          { step: `Tính $R_{td} = ${rtd}\\,\\Omega$ và $I = ${fmtVi(I)}\\text{ A}$`, points: 1.0 },
          { step: `Đổi $t = 300\\text{ s}$, tính $Q = U I t = ${fmt(P * 300, 0)}\\text{ J}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const r1 = pick([6, 10, 12]);
      const r2 = pick([12, 15, 30]);
      const u = pick([12, 24, 30]);
      const rtd = (r1 * r2) / (r1 + r2);
      const I = u / rtd;
      return makeNumericProblem({
        topicId: 'cap2-dien',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `Mắc song song hai điện trở $R_1 = ${r1}\\,\\Omega$ và $R_2 = ${r2}\\,\\Omega$ vào nguồn điện có hiệu điện thế $U = ${u}\\text{ V}$. Cường độ dòng điện ở mạch chính bằng:`,
        answer: I,
        unit: 'A',
        decimals: 1,
        distractors: [u / (r1 + r2), u / r1, u / r2],
        solution: `Điện trở tương đương mạch song song: $R_{td} = \\frac{R_1 R_2}{R_1 + R_2} = \\frac{${r1}\\cdot ${r2}}{${r1}+${r2}} = ${fmtVi(rtd)}\\,\\Omega$.\nCường độ dòng điện mạch chính: $I = \\frac{U}{R_{td}} = ${fmtVi(I, 1)}\\text{ A}$.`,
        tfStatements: [
          { label: 'a', text: `Hiệu điện thế hai đầu mỗi điện trở đều bằng $${u}\\text{ V}$.`, isTrue: true },
          { label: 'b', text: `Điện trở tương đương của mạch song song là $${fmtVi(rtd)}\\,\\Omega$.`, isTrue: true },
          { label: 'c', text: `Cường độ dòng điện qua điện trở $R_1$ nhỏ hơn qua điện trở $R_2$.`, isTrue: r1 > r2 },
          { label: 'd', text: `Cường độ dòng điện mạch chính là $${fmtVi(I, 1)}\\text{ A}$.`, isTrue: true }
        ],
        essayPrompt: `Hai điện trở $R_1 = ${r1}\\,\\Omega$ và $R_2 = ${r2}\\,\\Omega$ mắc song song vào hiệu điện thế $U = ${u}\\text{ V}$.\na) Tính điện trở tương đương.\nb) Tính cường độ dòng điện qua mỗi nhánh và qua mạch chính.`,
        essayRubric: [
          { step: `Tính $R_{td} = ${fmtVi(rtd)}\\,\\Omega$`, points: 0.75 },
          { step: `Tính $I_1 = ${fmtVi(u / r1)}\\text{ A}$, $I_2 = ${fmtVi(u / r2)}\\text{ A}$ và $I = ${fmtVi(I, 1)}\\text{ A}$`, points: 1.25 }
        ]
      });
    }
  ],

  'cap2-quang': [
    (fmtReq) => {
      const f = pick([10, 12, 15, 20]);
      const d = pick([f * 2, f * 3, f * 1.5]);
      const dp = (d * f) / (d - f);
      const k = Math.abs(dp / d);
      return makeNumericProblem({
        topicId: 'cap2-quang',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `Đặt một vật sáng nhỏ vuông góc với trục chính của một thấu kính hội tụ có tiêu cự $f = ${f}\\text{ cm}$, cách thấu kính một khoảng $d = ${d}\\text{ cm}$. Khoảng cách từ ảnh tới thấu kính là:`,
        answer: dp,
        unit: 'cm',
        decimals: 1,
        distractors: [(d * f) / (d + f), d - f, d + f],
        solution: `Vì $d = ${d}\\text{ cm} > f = ${f}\\text{ cm}$ nên thấu kính cho ảnh thật, ngược chiều.\nÁp dụng công thức thấu kính: $\\frac{1}{f} = \\frac{1}{d} + \\frac{1}{d'} \\Rightarrow d' = \\frac{df}{d-f} = \\frac{${d}\\cdot ${f}}{${d}-${f}} = ${fmtVi(dp, 1)}\\text{ cm}$.`,
        tfStatements: [
          { label: 'a', text: `Vì vật đặt ngoài khoảng tiêu cự ($d > f$) nên ảnh thu được là ảnh thật, ngược chiều với vật.`, isTrue: true },
          { label: 'b', text: `Khoảng cách từ ảnh đến thấu kính là $d' = ${fmtVi(dp, 1)}\\text{ cm}$.`, isTrue: true },
          { label: 'c', text: `Độ phóng đại chiều cao của ảnh so với vật là $k = ${fmtVi(k)}$.`, isTrue: true },
          { label: 'd', text: `Nếu dịch vật vào trong khoảng tiêu cự ($d < f$), ta vẫn thu được ảnh thật trên màn.`, isTrue: false }
        ],
        essayPrompt: `Vật sáng $AB$ cao $2\\text{ cm}$ đặt vuông góc với trục chính của thấu kính hội tụ tiêu cự $f = ${f}\\text{ cm}$, cách thấu kính $d = ${d}\\text{ cm}$.\na) Nêu đặc điểm của ảnh và dựng ảnh theo đúng tỉ lệ.\nb) Tính khoảng cách từ ảnh đến thấu kính và chiều cao của ảnh.`,
        essayRubric: [
          { step: `Nêu đúng tính chất ảnh thật, ngược chiều và vẽ đúng đường truyền 2 tia đặc biệt`, points: 1.0 },
          { step: `Tính đúng $d' = ${fmtVi(dp, 1)}\\text{ cm}$ và $h' = 2 \\cdot \\frac{d'}{d} = ${fmtVi(2 * k)}\\text{ cm}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const t = pick([1.2, 1.6, 2.0, 2.4, 3.0]);
      const v = 1500;
      const depth = (v * t) / 2;
      return makeNumericProblem({
        topicId: 'cap2-quang',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `Một tàu khảo sát phát ra sóng siêu âm thẳng đứng xuống đáy biển, sau thời gian $t = ${t}\\text{ s}$ thì thu được âm phản xạ trở lại. Biết tốc độ truyền âm trong nước biển là $v = 1500\\text{ m/s}$. Độ sâu đáy biển tại vị trí đó là:`,
        answer: depth,
        unit: 'm',
        decimals: 0,
        distractors: [v * t, depth / 2, v / t],
        solution: `Quãng đường siêu âm đi cả đi và về là $2h = v \\cdot t$.\nSuy ra độ sâu đáy biển: $h = \\frac{v \\cdot t}{2} = \\frac{1500 \\cdot ${t}}{2} = ${fmt(depth, 0)}\\text{ m}$.`,
        tfStatements: [
          { label: 'a', text: `Siêu âm là sóng âm có tần số lớn hơn $20000\\text{ Hz}$.`, isTrue: true },
          { label: 'b', text: `Tổng quãng đường sóng siêu âm đi từ tàu xuống đáy biển rồi quay lại là $${fmt(v * t, 0)}\\text{ m}$.`, isTrue: true },
          { label: 'c', text: `Độ sâu đáy biển tại vị trí đo là $${fmt(v * t, 0)}\\text{ m}$.`, isTrue: false },
          { label: 'd', text: `Độ sâu đáy biển tại vị trí đo là $${fmt(depth, 0)}\\text{ m}$.`, isTrue: true }
        ],
        essayPrompt: `Tàu đo sâu phát siêu âm xuống đáy biển và nhận âm phản xạ sau $${t}\\text{ s}$. Tốc độ truyền âm trong nước biển là $1500\\text{ m/s}$. Tính độ sâu đáy biển và giải thích vì sao phải chia $2$.`,
        essayRubric: [
          { step: `Giải thích sóng đi quãng đường gấp đôi độ sâu ($2h = vt$)`, points: 0.75 },
          { step: `Tính đúng $h = ${fmt(depth, 0)}\\text{ m}$`, points: 1.25 }
        ]
      });
    }
  ],

  'cap2-chuyen10': [
    (fmtReq) => {
      const r0 = pick([2, 3, 4, 5, 6]);
      const u = pick([12, 18, 24]);
      const rxOpt = r0;
      const pMax = (u * u) / (4 * r0);
      return makeNumericProblem({
        topicId: 'cap2-chuyen10',
        difficulty: 'hard',
        preferredFormat: fmtReq,
        prompt: `[Ôn Chuyên Lý vào 10] Cho mạch điện gồm điện trở $R_0 = ${r0}\\,\\Omega$ mắc nối tiếp với biến trở $R_x$ vào nguồn có hiệu điện thế không đổi $U = ${u}\\text{ V}$. Điều chỉnh $R_x$ để công suất tiêu thụ trên biến trở $R_x$ đạt giá trị cực đại. Giá trị cực đại đó bằng:`,
        answer: pMax,
        unit: 'W',
        decimals: 1,
        distractors: [(u * u) / r0, (u * u) / (2 * r0), (u * u) / (8 * r0)],
        solution: `Công suất trên $R_x$: $P_x = I^2 R_x = \\frac{U^2 R_x}{(R_0 + R_x)^2} = \\frac{U^2}{\\left(\\sqrt{R_x} + \\frac{R_0}{\\sqrt{R_x}}\\right)^2}$.\nTheo BĐT Cauchy, mẫu nhỏ nhất khi $R_x = R_0 = ${r0}\\,\\Omega$.\nKhi đó $P_{x,\\max} = \\frac{U^2}{4 R_0} = \\frac{${u}^2}{4\\cdot ${r0}} = ${fmtVi(pMax, 1)}\\text{ W}$.`,
        tfStatements: [
          { label: 'a', text: `Khi $R_x$ tăng, cường độ dòng điện trong mạch giảm.`, isTrue: true },
          { label: 'b', text: `Công suất trên $R_x$ đạt cực đại khi $R_x = R_0 = ${r0}\\,\\Omega$.`, isTrue: true },
          { label: 'c', text: `Giá trị công suất cực đại trên $R_x$ là $${fmtVi((u * u) / (2 * r0), 1)}\\text{ W}$.`, isTrue: false },
          { label: 'd', text: `Khi $P_x$ cực đại thì hiệu suất của đoạn mạch (tỉ số $P_x / P_{\\text{mạch}}$) bằng $50\\%$.`, isTrue: true }
        ],
        essayPrompt: `Cho đoạn mạch gồm $R_0 = ${r0}\\,\\Omega$ nối tiếp biến trở $R_x$, đặt vào $U = ${u}\\text{ V}$ không đổi.\na) Viết biểu thức công suất $P_x$ trên biến trở theo $R_x$.\nb) Tìm $R_x$ để $P_x$ cực đại và tính $P_{x,\\max}$.`,
        essayRubric: [
          { step: `Lập biểu thức $P_x = \\frac{U^2 R_x}{(R_0 + R_x)^2}$`, points: 1.0 },
          { step: `Áp dụng BĐT Cauchy suy ra $R_x = R_0 = ${rxOpt}\\,\\Omega$`, points: 1.0 },
          { step: `Tính đúng $P_{x,\\max} = ${fmtVi(pMax, 1)}\\text{ W}$`, points: 1.0 }
        ]
      });
    }
  ],

  // ---------------- CẤP 3 (GDPT 2018) ----------------
  'cap3-donghoc': [
    (fmtReq) => {
      const h = pick([45, 80, 125, 180]);
      const g = 10;
      const t = Math.sqrt((2 * h) / g);
      const v = g * t;
      const sLast = h - 0.5 * g * (t - 1) ** 2;
      return makeNumericProblem({
        topicId: 'cap3-donghoc',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `Thả rơi tự do một vật từ độ cao $h = ${h}\\text{ m}$ so với mặt đất tại nơi có $g = 10\\text{ m/s}^2$. Quãng đường vật rơi được trong giây cuối cùng trước khi chạm đất là:`,
        answer: sLast,
        unit: 'm',
        decimals: 0,
        distractors: [h / t, v, sLast - 10],
        solution: `Thời gian rơi: $t = \\sqrt{\\frac{2h}{g}} = \\sqrt{\\frac{2\\cdot ${h}}{10}} = ${fmt(t, 0)}\\text{ s}$.\nQuãng đường rơi trong $(t-1) = ${fmt(t - 1, 0)}\\text{ s}$ đầu: $h_1 = \\frac{1}{2}g(t-1)^2 = ${fmt(0.5 * g * (t - 1) ** 2, 0)}\\text{ m}$.\nQuãng đường rơi trong giây cuối: $\\Delta s = h - h_1 = ${fmt(sLast, 0)}\\text{ m}$.`,
        tfStatements: [
          { label: 'a', text: `Thời gian từ lúc thả đến khi chạm đất là $t = ${fmt(t, 0)}\\text{ s}$.`, isTrue: true },
          { label: 'b', text: `Vận tốc của vật ngay trước khi chạm đất là $${fmt(v, 0)}\\text{ m/s}$.`, isTrue: true },
          { label: 'c', text: `Quãng đường vật rơi trong giây đầu tiên là $10\\text{ m}$.`, isTrue: false },
          { label: 'd', text: `Quãng đường vật rơi trong giây cuối cùng là $${fmt(sLast, 0)}\\text{ m}$.`, isTrue: true }
        ],
        essayPrompt: `Một vật rơi tự do từ độ cao $h = ${h}\\text{ m}$, lấy $g = 10\\text{ m/s}^2$.\na) Tính thời gian rơi và vận tốc ngay trước khi chạm đất.\nb) Tính quãng đường vật rơi trong giây cuối cùng.`,
        essayRubric: [
          { step: `Tính đúng $t = ${fmt(t, 0)}\\text{ s}$ và $v = ${fmt(v, 0)}\\text{ m/s}$`, points: 1.0 },
          { step: `Tính đúng quãng đường giây cuối $\\Delta s = ${fmt(sLast, 0)}\\text{ m}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const m = pick([2, 4, 5]);
      const F = pick([20, 30, 40]);
      const mu = pick([0.1, 0.2, 0.25]);
      const g = 10;
      const fms = mu * m * g;
      const a = (F - fms) / m;
      const s2s = 0.5 * a * 4;
      return makeNumericProblem({
        topicId: 'cap3-donghoc',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `Tác dụng lực kéo nằm ngang $F = ${F}\\text{ N}$ lên vật khối lượng $m = ${m}\\text{ kg}$ đang nằm yên trên sàn ngang có hệ số ma sát trượt $\\mu = ${mu}$ (lấy $g = 10\\text{ m/s}^2$). Gia tốc của vật thu được là:`,
        answer: a,
        unit: 'm/s²',
        decimals: 1,
        distractors: [F / m, (F + fms) / m, a * 2],
        solution: `Lực ma sát trượt: $F_{ms} = \\mu m g = ${mu} \\cdot ${m} \\cdot 10 = ${fmtVi(fms, 1)}\\text{ N}$.\nTheo định luật II Newton: $a = \\frac{F - F_{ms}}{m} = \\frac{${F} - ${fmtVi(fms, 1)}}{${m}} = ${fmtVi(a, 1)}\\text{ m/s}^2$.`,
        tfStatements: [
          { label: 'a', text: `Áp lực của vật lên sàn ngang bằng trọng lượng $P = ${m * g}\\text{ N}$.`, isTrue: true },
          { label: 'b', text: `Độ lớn lực ma sát trượt là $${fmtVi(fms, 1)}\\text{ N}$.`, isTrue: true },
          { label: 'c', text: `Gia tốc chuyển động của vật là $${fmtVi(F / m, 1)}\\text{ m/s}^2$.`, isTrue: false },
          { label: 'd', text: `Sau $2\\text{ s}$ kể từ lúc bắt đầu chuyển động, vật đi được $${fmtVi(s2s, 1)}\\text{ m}$.`, isTrue: true }
        ],
        essayPrompt: `Vật $m = ${m}\\text{ kg}$ nằm yên trên sàn ngang ($\\mu = ${mu}$, $g = 10\\text{ m/s}^2$) chịu lực kéo ngang $F = ${F}\\text{ N}$.\na) Tính lực ma sát trượt và gia tốc của vật.\nb) Tính quãng đường và vận tốc vật đạt được sau $t = 2\\text{ s}$.`,
        essayRubric: [
          { step: `Tính $F_{ms} = ${fmtVi(fms, 1)}\\text{ N}$ và áp dụng $F - F_{ms} = ma \\Rightarrow a = ${fmtVi(a, 1)}\\text{ m/s}^2$`, points: 1.0 },
          { step: `Tính $s = \\frac{1}{2}at^2 = ${fmtVi(s2s, 1)}\\text{ m}$ và $v = at = ${fmtVi(a * 2, 1)}\\text{ m/s}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const [m1, v1, m2] = pick([
        [2, 6, 4],
        [3, 10, 2],
        [4, 8, 4],
        [2, 10, 3]
      ]);
      const v = (m1 * v1) / (m1 + m2);
      const W1 = 0.5 * m1 * v1 * v1;
      const W2 = 0.5 * (m1 + m2) * v * v;
      return makeNumericProblem({
        topicId: 'cap3-donghoc',
        difficulty: 'hard',
        preferredFormat: fmtReq,
        prompt: `Một xe lăn khối lượng $m_1 = ${m1}\\text{ kg}$ chuyển động trên mặt phẳng ngang không ma sát với tốc độ $v_1 = ${v1}\\text{ m/s}$ đến va chạm mềm và dính chặt vào xe lăn thứ hai khối lượng $m_2 = ${m2}\\text{ kg}$ đang đứng yên. Tốc độ của hai xe ngay sau va chạm là:`,
        answer: v,
        unit: 'm/s',
        decimals: 1,
        distractors: [v1, (m1 * v1) / m2, v1 / 2],
        solution: `Áp dụng định luật bảo toàn động lượng theo phương ngang:\n$m_1 v_1 = (m_1 + m_2) v \\Rightarrow v = \\frac{${m1} \\cdot ${v1}}{${m1} + ${m2}} = ${fmtVi(v, 1)}\\text{ m/s}$.`,
        tfStatements: [
          { label: 'a', text: `Động lượng của hệ hai xe theo phương ngang được bảo toàn trong quá trình va chạm.`, isTrue: true },
          { label: 'b', text: `Tốc độ của hai xe ngay sau va chạm là $${fmtVi(v, 1)}\\text{ m/s}$.`, isTrue: true },
          { label: 'c', text: `Động năng toàn phần của hệ sau va chạm bằng động năng ban đầu ($${fmtVi(W1, 1)}\\text{ J}$).`, isTrue: false },
          { label: 'd', text: `Phần cơ năng chuyển hóa thành nhiệt và biến dạng trong va chạm là $${fmtVi(W1 - W2, 1)}\\text{ J}$.`, isTrue: true }
        ],
        essayPrompt: `Xe $m_1 = ${m1}\\text{ kg}$ chuyển động ngang với tốc độ $${v1}\\text{ m/s}$ đến va chạm mềm vào xe $m_2 = ${m2}\\text{ kg}$ đang đứng yên.\na) Tính tốc độ của hai xe sau va chạm.\nb) Tính phần động năng bị tiêu hao trong va chạm.`,
        essayRubric: [
          { step: `Áp dụng bảo toàn động lượng tính đúng $v = ${fmtVi(v, 1)}\\text{ m/s}$`, points: 1.0 },
          { step: `Tính $\\Delta W_d = W_1 - W_2 = ${fmtVi(W1 - W2, 1)}\\text{ J}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const m = pick([1, 2, 4]);
      const h = pick([5, 20, 45]);
      const g = 10;
      const v = Math.sqrt(2 * g * h);
      const W = m * g * h;
      return makeNumericProblem({
        topicId: 'cap3-donghoc',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `Từ độ cao $h = ${h}\\text{ m}$ so với mặt đất, một vật khối lượng $m = ${m}\\text{ kg}$ trượt không vận tốc đầu xuống một máng cong nhẵn (bỏ qua ma sát, lấy $g = 10\\text{ m/s}^2$). Tốc độ của vật khi tới chân máng là:`,
        answer: v,
        unit: 'm/s',
        decimals: 1,
        distractors: [g * h, Math.sqrt(g * h), 2 * v],
        solution: `Do bỏ qua ma sát nên cơ năng được bảo toàn: $m g h = \\frac{1}{2} m v^2 \\Rightarrow v = \\sqrt{2gh} = \\sqrt{2\\cdot 10\\cdot ${h}} = ${fmtVi(v, 1)}\\text{ m/s}$.`,
        tfStatements: [
          { label: 'a', text: `Cơ năng ban đầu của vật chọn mốc tại mặt đất là $W = ${W}\\text{ J}$.`, isTrue: true },
          { label: 'b', text: `Tốc độ vật ở chân máng không phụ thuộc vào khối lượng $m$ của vật.`, isTrue: true },
          { label: 'c', text: `Tốc độ vật đạt được tại chân máng là $${fmtVi(v, 1)}\\text{ m/s}$.`, isTrue: true },
          { label: 'd', text: `Nếu máng có ma sát, tốc độ ở chân máng sẽ lớn hơn $${fmtVi(v, 1)}\\text{ m/s}$.`, isTrue: false }
        ],
        essayPrompt: `Vật $m = ${m}\\text{ kg}$ trượt không vận tốc đầu từ đỉnh máng nhẵn cao $h = ${h}\\text{ m}$, $g = 10\\text{ m/s}^2$. Tính cơ năng và tốc độ vật tại chân máng.`,
        essayRubric: [
          { step: `Tính cơ năng $W = mgh = ${W}\\text{ J}$`, points: 1.0 },
          { step: `Áp dụng bảo toàn cơ năng tìm $v = \\sqrt{2gh} = ${fmtVi(v, 1)}\\text{ m/s}$`, points: 1.0 }
        ]
      });
    }
  ],

  'cap3-daodong': [
    (fmtReq) => {
      const [m, k] = pick([
        [0.1, 40],
        [0.1, 90],
        [0.2, 80],
        [0.25, 100],
        [0.5, 50]
      ]);
      const A_cm = pick([4, 5, 6, 8, 10]);
      const A_m = A_cm / 100;
      const omega = Math.sqrt(k / m);
      const vmax = omega * A_cm;
      const W_mJ = 0.5 * k * A_m * A_m * 1000;
      return makeNumericProblem({
        topicId: 'cap3-daodong',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một con lắc lò xo gồm vật nặng khối lượng $m = ${m}\\text{ kg}$ và lò xo có độ cứng $k = ${k}\\text{ N/m}$ dao động điều hòa với biên độ $A = ${A_cm}\\text{ cm}$. Cơ năng dao động điều hòa của con lắc là:`,
        answer: W_mJ,
        unit: 'mJ',
        decimals: 1,
        distractors: [W_mJ * 2, 0.5 * k * A_cm * A_cm, W_mJ / 2],
        solution: `Tần số góc: $\\omega = \\sqrt{\\frac{k}{m}} = \\sqrt{\\frac{${k}}{${m}}} = ${fmtVi(omega, 1)}\\text{ rad/s}$.\nĐổi $A = ${A_m}\\text{ m}$.\nCơ năng dao động: $W = \\frac{1}{2}k A^2 = 0,5 \\cdot ${k} \\cdot (${A_m})^2 = ${fmtVi(W_mJ / 1000, 4)}\\text{ J} = ${fmtVi(W_mJ, 1)}\\text{ mJ}$.`,
        tfStatements: [
          { label: 'a', text: `Tần số góc dao động của con lắc là $\\omega = ${fmtVi(omega, 1)}\\text{ rad/s}$.`, isTrue: true },
          { label: 'b', text: `Tốc độ cực đại của vật khi qua vị trí cân bằng là $v_{\\max} = ${fmtVi(vmax, 1)}\\text{ cm/s}$.`, isTrue: true },
          { label: 'c', text: `Khi tăng biên độ dao động lên gấp đôi thì cơ năng con lắc tăng gấp đôi.`, isTrue: false },
          { label: 'd', text: `Cơ năng dao động của con lắc là $${fmtVi(W_mJ, 1)}\\text{ mJ}$.`, isTrue: true }
        ],
        essayPrompt: `Con lắc lò xo ngang gồm $m = ${m}\\text{ kg}, k = ${k}\\text{ N/m}$ dao động điều hòa với biên độ $A = ${A_cm}\\text{ cm}$.\na) Tính tần số góc $\\omega$ và tốc độ cực đại $v_{\\max}$.\nb) Tính cơ năng dao động và động năng tại li độ $x = ${A_cm / 2}\\text{ cm}$.`,
        essayRubric: [
          { step: `Tính đúng $\\omega = ${fmtVi(omega, 1)}\\text{ rad/s}$ và $v_{\\max} = ${fmtVi(vmax, 1)}\\text{ cm/s}$`, points: 1.0 },
          { step: `Tính đúng $W = ${fmtVi(W_mJ, 1)}\\text{ mJ}$ và $W_d = \\frac{3}{4}W = ${fmtVi(0.75 * W_mJ, 2)}\\text{ mJ}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const A = pick([4, 6, 8, 10]);
      const wPi = pick([2, 4, 5, 10]); // omega = wPi * pi
      const T = 2 / wPi;
      const f = wPi / 2;
      const vmax = A * wPi * Math.PI;
      return makeNumericProblem({
        topicId: 'cap3-daodong',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một vật nhỏ dao động điều hòa dọc theo trục $Ox$ có phương trình $x = ${A}\\cos\\left(${wPi}\\pi t - \\frac{\\pi}{3}\\right)\\text{ (cm)}$ ($t$ tính bằng giây). Tần số dao động của vật là:`,
        answer: f,
        unit: 'Hz',
        decimals: 1,
        distractors: [wPi, T, wPi * 2],
        solution: `Từ phương trình ta có $\\omega = ${wPi}\\pi\\text{ rad/s}$, biên độ $A = ${A}\\text{ cm}$.\nTần số dao động: $f = \\frac{\\omega}{2\\pi} = \\frac{${wPi}\\pi}{2\\pi} = ${fmtVi(f, 1)}\\text{ Hz}$, chu kì $T = \\frac{1}{f} = ${fmtVi(T, 2)}\\text{ s}$.`,
        tfStatements: [
          { label: 'a', text: `Biên độ dao động của vật là $A = ${A}\\text{ cm}$.`, isTrue: true },
          { label: 'b', text: `Pha ban đầu của dao động là $\\varphi = +\\frac{\\pi}{3}\\text{ rad}$.`, isTrue: false },
          { label: 'c', text: `Tần số dao động của vật bằng $${fmtVi(f, 1)}\\text{ Hz}$.`, isTrue: true },
          { label: 'd', text: `Chu kì dao động là $T = ${fmtVi(T, 2)}\\text{ s}$ và $v_{\\max} \\approx ${fmtVi(vmax, 1)}\\text{ cm/s}$.`, isTrue: true }
        ],
        essayPrompt: `Vật dao động điều hòa với phương trình $x = ${A}\\cos(${wPi}\\pi t - \\pi/3)\\text{ cm}$. Xác định biên độ, tần số, chu kì và vị trí vật lúc $t = 0$.`,
        essayRubric: [
          { step: `Xác định $A = ${A}\\text{ cm}$, $\\omega = ${wPi}\\pi\\text{ rad/s}$, $f = ${fmtVi(f, 1)}\\text{ Hz}$`, points: 1.0 },
          { step: `Tại $t=0$: $x_0 = ${A}\\cos(-\\pi/3) = ${A / 2}\\text{ cm}$ và $v_0 > 0$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Công thức độc lập thời gian: ghép đúng bộ ba Pitago (3,4,5) và (6,8,10)
      const omega = pick([10, 20]);
      const [x, vRatio, A] = pick([
        [3, 4, 5],
        [6, 8, 10]
      ]);
      const v = omega * vRatio;
      return makeNumericProblem({
        topicId: 'cap3-daodong',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một chất điểm dao động điều hòa với tần số góc $\\omega = ${omega}\\text{ rad/s}$. Khi chất điểm qua vị trí có li độ $x = ${x}\\text{ cm}$ thì tốc độ của nó là $v = ${v}\\text{ cm/s}$. Biên độ dao động của chất điểm là:`,
        answer: A,
        unit: 'cm',
        decimals: 0,
        distractors: [x + v / omega, A * 2, Math.abs(v / omega - x)],
        solution: `Áp dụng công thức độc lập thời gian: $A = \\sqrt{x^2 + \\left(\\frac{v}{\\omega}\\right)^2} = \\sqrt{${x}^2 + \\left(\\frac{${v}}{${omega}}\\right)^2} = ${fmt(A, 0)}\\text{ cm}$.`,
        tfStatements: [
          { label: 'a', text: `Đại lượng $\\frac{v}{\\omega}$ có độ lớn tại thời điểm đang xét là $${v / omega}\\text{ cm}$.`, isTrue: true },
          { label: 'b', text: `Biên độ dao động của chất điểm là $A = ${fmt(A, 0)}\\text{ cm}$.`, isTrue: true },
          { label: 'c', text: `Gia tốc của chất điểm tại li độ $x = ${x}\\text{ cm}$ có độ lớn là $${omega * omega * x}\\text{ cm/s}^2$.`, isTrue: true },
          { label: 'd', text: `Khi vật qua vị trí biên, vận tốc đạt giá trị cực đại $v_{\\max} = \\omega A$.`, isTrue: true }
        ],
        essayPrompt: `Chất điểm dao động điều hòa với $\\omega = ${omega}\\text{ rad/s}$. Tại li độ $x = ${x}\\text{ cm}$ có $v = ${v}\\text{ cm/s}$. Tính biên độ $A$ và gia tốc cực đại $a_{\\max}$.`,
        essayRubric: [
          { step: `Áp dụng $A^2 = x^2 + v^2/\\omega^2$ tính đúng $A = ${fmt(A, 0)}\\text{ cm}$`, points: 1.0 },
          { step: `Tính $a_{\\max} = \\omega^2 A = ${omega * omega * A}\\text{ cm/s}^2$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Con lac don & cong huong
      const l = pick([0.25, 0.64, 1.0, 1.44, 1.96]);
      const g = 10; // pi^2 ~ 10
      const T = 2 * Math.sqrt(l); // since pi^2 = g = 10 -> T = 2*pi*sqrt(l/g) = 2*sqrt(l)
      const f = 1 / T;
      return makeNumericProblem({
        topicId: 'cap3-daodong',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một con lắc đơn có chiều dài $l = ${fmtVi(l, 2)}\\text{ m}$ dao động điều hòa tại nơi có $g = 10\\text{ m/s}^2$ (lấy $\\pi^2 = 10$). Để xảy ra hiện tượng cộng hưởng cơ, ngoại lực cưỡng bức tác dụng lên con lắc phải có chu kì là:`,
        answer: T,
        unit: 's',
        decimals: 1,
        distractors: [T / 2, T * 2, l],
        solution: `Chu kì dao động riêng của con lắc đơn: $T_0 = 2\\pi\\sqrt{\\frac{l}{g}} = 2\\pi\\sqrt{\\frac{${fmtVi(l, 2)}}{\\pi^2}} = 2\\sqrt{${fmtVi(l, 2)}} = ${fmtVi(T, 1)}\\text{ s}$.\nHiện tượng cộng hưởng xảy ra khi chu kì ngoại lực bằng chu kì riêng $T = T_0 = ${fmtVi(T, 1)}\\text{ s}$.`,
        tfStatements: [
          { label: 'a', text: `Chu kì dao động riêng của con lắc đơn là $T_0 = ${fmtVi(T, 1)}\\text{ s}$.`, isTrue: true },
          { label: 'b', text: `Tần số dao động riêng của con lắc tỉ lệ thuận với chiều dài $l$.`, isTrue: false },
          { label: 'c', text: `Khi tần số ngoại lực bằng $${fmtVi(f, 2)}\\text{ Hz}$ thì biên độ dao động cưỡng bức đạt cực đại.`, isTrue: true },
          { label: 'd', text: `Chu kì dao động điều hòa của con lắc đơn không phụ thuộc vào khối lượng vật nặng.`, isTrue: true }
        ],
        essayPrompt: `Con lắc đơn dài $l = ${fmtVi(l, 2)}\\text{ m}$ tại nơi có $g = \\pi^2 = 10\\text{ m/s}^2$. Tính chu kì, tần số riêng và nêu điều kiện để xảy ra cộng hưởng cơ.`,
        essayRubric: [
          { step: `Tính $T_0 = 2\\pi\\sqrt{l/g} = ${fmtVi(T, 1)}\\text{ s}$ và $f_0 = ${fmtVi(f, 2)}\\text{ Hz}$`, points: 1.0 },
          { step: `Nêu đúng điều kiện cộng hưởng $f_{\\text{ngoại}} = f_0$`, points: 1.0 }
        ]
      });
    }
  ],

  'cap3-song': [
    (fmtReq) => {
      const lam_um = pick([0.5, 0.6, 0.64, 0.72]);
      const a_mm = pick([1, 1.2, 2]);
      const D_m = pick([1.5, 2, 2.5]);
      const i_mm = (lam_um * D_m) / a_mm;
      const x_s3 = 3 * i_mm;
      return makeNumericProblem({
        topicId: 'cap3-song',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Trong thí nghiệm Y-âng về giao thoa ánh sáng, khoảng cách giữa hai khe là $a = ${a_mm}\\text{ mm}$, khoảng cách từ mặt phẳng chứa hai khe tới màn là $D = ${D_m}\\text{ m}$. Chiếu ánh sáng đơn sắc bước sóng $\\lambda = ${lam_um}\\,\\mu\\text{m}$. Khoảng vân giao thoa trên màn là:`,
        answer: i_mm,
        unit: 'mm',
        decimals: 2,
        distractors: [(lam_um * a_mm) / D_m, i_mm * 2, i_mm / 2],
        solution: `Khoảng vân giao thoa: $i = \\frac{\\lambda D}{a} = \\frac{${lam_um}\\cdot ${D_m}}{${a_mm}} = ${fmtVi(i_mm)}\\text{ mm}$.\nVị trí vân sáng bậc 3: $x_{s3} = 3i = ${fmtVi(x_s3)}\\text{ mm}$.`,
        tfStatements: [
          { label: 'a', text: `Khoảng vân trên màn quan sát là $i = ${fmtVi(i_mm)}\\text{ mm}$.`, isTrue: true },
          { label: 'b', text: `Khoảng cách từ vân sáng trung tâm đến vân sáng bậc 3 là $${fmtVi(x_s3)}\\text{ mm}$.`, isTrue: true },
          { label: 'c', text: `Tại vị trí cách vân trung tâm $x = ${fmtVi(1.5 * i_mm)}\\text{ mm}$ là một vân sáng bậc 2.`, isTrue: false },
          { label: 'd', text: `Nếu tăng khoảng cách $D$ từ hai khe đến màn thì khoảng vân $i$ tăng tỉ lệ thuận.`, isTrue: true }
        ],
        essayPrompt: `Thí nghiệm Y-âng có $a = ${a_mm}\\text{ mm}$, $D = ${D_m}\\text{ m}$, $\\lambda = ${lam_um}\\,\\mu\\text{m}$.\na) Tính khoảng vân $i$ và vị trí vân tối thứ 2.\nb) Tính số vân sáng quan sát được trên vùng giao thoa có bề rộng $L = ${fmtVi(10 * i_mm, 1)}\\text{ mm}$ đối xứng qua vân trung tâm.`,
        essayRubric: [
          { step: `Tính đúng $i = ${fmtVi(i_mm)}\\text{ mm}$ và $x_{t2} = 1,5i = ${fmtVi(1.5 * i_mm)}\\text{ mm}$`, points: 1.0 },
          { step: `Tính đúng $N_s = 2\\lfloor \\frac{L}{2i} \\rfloor + 1 = 11$ vân sáng`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const f = pick([20, 25, 40, 50]);
      const v_cms = pick([80, 100, 120, 200]);
      const lam_cm = v_cms / f;
      const nCrests = pick([5, 6, 7]);
      const dist = (nCrests - 1) * lam_cm;
      return makeNumericProblem({
        topicId: 'cap3-song',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một nguồn sóng cơ dao động với tần số $f = ${f}\\text{ Hz}$ tạo ra sóng lan truyền trên mặt nước với tốc độ $v = ${v_cms}\\text{ cm/s}$. Khoảng cách giữa ${nCrests} ngọn sóng liên tiếp trên cùng một phương truyền sóng là:`,
        tfPrompt: `[Vật lí 11] Một nguồn sóng cơ dao động với tần số $f = ${f}\\text{ Hz}$ tạo ra sóng lan truyền trên mặt nước với tốc độ $v = ${v_cms}\\text{ cm/s}$. Xét các nhận định sau về sóng và khoảng cách giữa ${nCrests} ngọn sóng liên tiếp:`,
        answer: dist,
        unit: 'cm',
        decimals: 1,
        distractors: [nCrests * lam_cm, lam_cm, dist / 2],
        solution: `Bước sóng: $\\lambda = \\frac{v}{f} = \\frac{${v_cms}}{${f}} = ${fmtVi(lam_cm, 1)}\\text{ cm}$.\nKhoảng cách giữa ${nCrests} ngọn sóng liên tiếp gồm ${nCrests - 1} bước sóng: $d = (${nCrests}-1)\\lambda = ${fmtVi(dist, 1)}\\text{ cm}$.`,
        tfStatements: [
          { label: 'a', text: `Bước sóng của sóng truyền trên mặt nước là $\\lambda = ${fmtVi(lam_cm, 1)}\\text{ cm}$.`, isTrue: true },
          { label: 'b', text: `Khoảng cách giữa ${nCrests} ngọn sóng liên tiếp bằng $${nCrests}\\lambda$.`, isTrue: false },
          { label: 'c', text: `Khoảng cách giữa ${nCrests} ngọn sóng liên tiếp bằng $${fmtVi(dist, 1)}\\text{ cm}$.`, isTrue: true },
          { label: 'd', text: `Khi sóng truyền từ nước ra không khí, tần số sóng không thay đổi.`, isTrue: true }
        ],
        essayPrompt: `Nguồn sóng tần số $f = ${f}\\text{ Hz}$ truyền với tốc độ $v = ${v_cms}\\text{ cm/s}$. Tính bước sóng và khoảng cách giữa ${nCrests} ngọn sóng liên tiếp.`,
        essayRubric: [
          { step: `Tính đúng $\\lambda = v/f = ${fmtVi(lam_cm, 1)}\\text{ cm}$`, points: 1.0 },
          { step: `Tính đúng $d = ${nCrests - 1}\\lambda = ${fmtVi(dist, 1)}\\text{ cm}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const k = pick([3, 4, 5, 6]);
      const lam_cm = pick([20, 30, 40]);
      const L_cm = (k * lam_cm) / 2;
      return makeNumericProblem({
        topicId: 'cap3-song',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Thực hiện sóng dừng trên một sợi dây đàn hồi dài $L = ${L_cm}\\text{ cm}$ có hai đầu cố định. Biết bước sóng truyền trên dây là $\\lambda = ${lam_cm}\\text{ cm}$. Số bụng sóng quan sát được trên dây là:`,
        answer: k,
        unit: 'bụng',
        decimals: 0,
        distractors: [k + 1, k * 2, k - 1],
        solution: `Điều kiện sóng dừng hai đầu cố định: $L = k\\frac{\\lambda}{2} \\Rightarrow k = \\frac{2L}{\\lambda} = \\frac{2\\cdot ${L_cm}}{${lam_cm}} = ${k}$.\nSố bụng sóng bằng $k = ${k}$, số nút sóng bằng $k + 1 = ${k + 1}$.`,
        tfStatements: [
          { label: 'a', text: `Số bó sóng (bụng sóng) hình thành trên dây là $${k}$.`, isTrue: true },
          { label: 'b', text: `Tổng số nút sóng trên dây (kể cả hai đầu cố định) là $${k + 1}$.`, isTrue: true },
          { label: 'c', text: `Khoảng cách giữa hai nút sóng liên tiếp là $\\lambda = ${lam_cm}\\text{ cm}$.`, isTrue: false },
          { label: 'd', text: `Hai điểm nằm trên hai bó sóng liền kề luôn dao động ngược pha nhau.`, isTrue: true }
        ],
        essayPrompt: `Sợi dây dài $L = ${L_cm}\\text{ cm}$ hai đầu cố định có sóng dừng với bước sóng $\\lambda = ${lam_cm}\\text{ cm}$. Xác định số bụng và số nút sóng trên dây.`,
        essayRubric: [
          { step: `Áp dụng $L = k\\lambda/2$ tìm $k = ${k}$ bụng sóng`, points: 1.0 },
          { step: `Suy ra số nút sóng $k + 1 = ${k + 1}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Thang sóng điện từ
      const f_MHz = pick([100, 150, 200, 300]);
      const c = 3e8;
      const lam = c / (f_MHz * 1e6);
      return makeNumericProblem({
        topicId: 'cap3-song',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một đài phát thanh FM phát sóng điện từ có tần số $f = ${f_MHz}\\text{ MHz}$ trong chân không ($c = 3\\times 10^8\\text{ m/s}$). Bước sóng của sóng điện từ này là:`,
        answer: lam,
        unit: 'm',
        decimals: 1,
        distractors: [lam * 10, lam / 2, f_MHz / 3],
        solution: `Bước sóng: $\\lambda = \\frac{c}{f} = \\frac{3\\times 10^8}{${f_MHz}\\times 10^6} = ${fmtVi(lam, 1)}\\text{ m}$.`,
        tfStatements: [
          { label: 'a', text: `Sóng điện từ là sóng ngang, trong đó $\\vec{E}$ và $\\vec{B}$ luôn vuông góc với nhau và vuông góc phương truyền.`, isTrue: true },
          { label: 'b', text: `Bước sóng của sóng FM này trong chân không là $${fmtVi(lam, 1)}\\text{ m}$.`, isTrue: true },
          { label: 'c', text: `Sóng điện từ không truyền được trong môi trường chân không.`, isTrue: false },
          { label: 'd', text: `Trong chân không, tia X có bước sóng nhỏ hơn ánh sáng nhìn thấy và sóng vô tuyến.`, isTrue: true }
        ],
        essayPrompt: `Đài phát sóng điện từ tần số $f = ${f_MHz}\\text{ MHz}$. Tính bước sóng trong chân không và so sánh bước sóng này với tia tử ngoại.`,
        essayRubric: [
          { step: `Tính đúng $\\lambda = c/f = ${fmtVi(lam, 1)}\\text{ m}$`, points: 1.0 },
          { step: `Kết luận bước sóng vô tuyến lớn hơn nhiều so với tia tử ngoại`, points: 1.0 }
        ]
      });
    }
  ],

  'cap3-dientu11': [
    (fmtReq) => {
      const E = pick([6, 9, 12, 15]);
      const r = pick([1, 2]);
      const R = pick([2, 3, 4, 5, 8]);
      const I = E / (R + r);
      const UN = I * R;
      const H = (R / (R + r)) * 100;
      return makeNumericProblem({
        topicId: 'cap3-dientu11',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Mắc điện trở $R = ${R}\\,\\Omega$ vào nguồn điện có suất điện động $\\mathcal{E} = ${E}\\text{ V}$ và điện trở trong $r = ${r}\\,\\Omega$ tạo thành mạch kín. Hiệu điện thế giữa hai cực của nguồn điện là:`,
        answer: UN,
        unit: 'V',
        decimals: 1,
        distractors: [E, I, I * r],
        solution: `Định luật Ôm cho toàn mạch: $I = \\frac{\\mathcal{E}}{R+r} = \\frac{${E}}{${R}+${r}} = ${fmtVi(I)}\\text{ A}$.\nHiệu điện thế mạch ngoài: $U = I\\cdot R = \\mathcal{E} - I\\cdot r = ${fmtVi(UN, 1)}\\text{ V}$.\nHiệu suất nguồn: $H = \\frac{R}{R+r} = ${fmtVi(H, 1)}\\%$.`,
        tfStatements: [
          { label: 'a', text: `Cường độ dòng điện trong mạch kín là $I = ${fmtVi(I)}\\text{ A}$.`, isTrue: true },
          { label: 'b', text: `Hiệu điện thế hai cực của nguồn điện đúng bằng suất điện động $${E}\\text{ V}$.`, isTrue: false },
          { label: 'c', text: `Hiệu điện thế mạch ngoài có giá trị $U = ${fmtVi(UN, 1)}\\text{ V}$.`, isTrue: true },
          { label: 'd', text: `Hiệu suất của nguồn điện trong trường hợp này là $${fmtVi(H, 1)}\\%$.`, isTrue: true }
        ],
        essayPrompt: `Cho nguồn điện có $\\mathcal{E} = ${E}\\text{ V}, r = ${r}\\,\\Omega$ mắc với mạch ngoài là điện trở $R = ${R}\\,\\Omega$.\na) Tính cường độ dòng điện và hiệu điện thế hai cực nguồn.\nb) Tính công suất mạch ngoài và hiệu suất của nguồn điện.`,
        essayRubric: [
          { step: `Tính $I = ${fmtVi(I)}\\text{ A}$ và $U = ${fmtVi(UN, 1)}\\text{ V}$`, points: 1.0 },
          { step: `Tính $P = I^2 R = ${fmtVi(I * I * R)}\\text{ W}$ và $H = ${fmtVi(H, 1)}\\%$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      const C = pick([10, 20, 40]);
      const U = pick([100, 200, 300]);
      const W_mJ = 0.5 * (C * 1e-6) * U * U * 1000;
      const Q_mC = C * 1e-6 * U * 1000;
      return makeNumericProblem({
        topicId: 'cap3-dientu11',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một tụ điện có điện dung $C = ${C}\\,\\mu\\text{F}$ được tích điện ở hiệu điện thế $U = ${U}\\text{ V}$. Năng lượng điện trường tích trữ trong tụ điện là:`,
        answer: W_mJ,
        unit: 'mJ',
        decimals: 0,
        distractors: [W_mJ * 2, Q_mC, W_mJ * 10],
        solution: `Năng lượng tụ điện: $W = \\frac{1}{2} C U^2 = 0,5 \\cdot (${C}\\times 10^{-6}) \\cdot ${U}^2 = ${fmtVi(W_mJ / 1000, 4)}\\text{ J} = ${fmt(W_mJ, 0)}\\text{ mJ}$.\nĐiện tích trên tụ: $Q = C U = ${fmt(Q_mC, 1)}\\text{ mC}$.`,
        tfStatements: [
          { label: 'a', text: `Điện tích tích được trên bản tụ dương là $Q = ${fmtVi(Q_mC, 1)}\\text{ mC}$.`, isTrue: true },
          { label: 'b', text: `Năng lượng điện trường trong tụ là $${fmt(W_mJ, 0)}\\text{ mJ}$.`, isTrue: true },
          { label: 'c', text: `Nếu tăng hiệu điện thế đặt vào tụ lên gấp đôi thì năng lượng tụ chỉ tăng gấp đôi.`, isTrue: false },
          { label: 'd', text: `Điện dung của tụ điện không phụ thuộc vào hiệu điện thế đặt vào hai bản tụ (khi chưa đánh thủng).`, isTrue: true }
        ],
        essayPrompt: `Tụ điện có điện dung $C = ${C}\\,\\mu\\text{F}$ được nạp ở hiệu điện thế $U = ${U}\\text{ V}$. Tính điện tích $Q$ và năng lượng $W$ tích trữ trong tụ. Nếu ngắt tụ khỏi nguồn rồi tăng gấp đôi khoảng cách 2 bản thì $C$ và $W$ thay đổi thế nào?`,
        essayRubric: [
          { step: `Tính đúng $Q = ${fmtVi(Q_mC, 1)}\\text{ mC}$ và $W = ${fmt(W_mJ, 0)}\\text{ mJ}$`, points: 1.0 },
          { step: `Giải thích khi ngắt nguồn $Q$ không đổi, $d$ tăng 2 lần nên $C$ giảm 2 lần $\\Rightarrow W = Q^2/(2C)$ tăng 2 lần`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Định luật Coulomb & Điện trường
      const q1 = pick([2, 4, 8]); // microC
      const q2 = pick([4, 6, 9]); // microC
      const r_cm = pick([10, 20, 30]);
      const r_m = r_cm / 100;
      const F = (9e9 * (q1 * 1e-6) * (q2 * 1e-6)) / (r_m * r_m);
      return makeNumericProblem({
        topicId: 'cap3-dientu11',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Hai điện tích điểm $q_1 = ${q1}\\,\\mu\\text{C}$ và $q_2 = ${q2}\\,\\mu\\text{C}$ đặt cách nhau $r = ${r_cm}\\text{ cm}$ trong chân không ($k = 9\\times 10^9\\text{ N}\\cdot\\text{m}^2/\\text{C}^2$). Độ lớn lực tương tác tĩnh điện giữa hai điện tích là:`,
        answer: F,
        unit: 'N',
        decimals: 1,
        distractors: [F * 10, F / 10, F * 2],
        solution: `Áp dụng định luật Coulomb: $F = k\\frac{|q_1 q_2|}{r^2} = 9\\times 10^9 \\cdot \\frac{${q1}\\times 10^{-6}\\cdot ${q2}\\times 10^{-6}}{(${r_m})^2} = ${fmtVi(F, 1)}\\text{ N}$.`,
        tfStatements: [
          { label: 'a', text: `Vì hai điện tích cùng dấu nên lực tương tác giữa chúng là lực đẩy.`, isTrue: true },
          { label: 'b', text: `Độ lớn lực tương tác giữa hai điện tích trong chân không là $${fmtVi(F, 1)}\\text{ N}$.`, isTrue: true },
          { label: 'c', text: `Nếu đặt hệ hai điện tích trên vào nước có $\\varepsilon = 81$ thì lực tương tác tăng lên 81 lần.`, isTrue: false },
          { label: 'd', text: `Nếu khoảng cách $r$ giảm đi một nửa thì lực tĩnh điện tăng lên 4 lần.`, isTrue: true }
        ],
        essayPrompt: `Hai điện tích $q_1 = ${q1}\\,\\mu\\text{C}$, $q_2 = ${q2}\\,\\mu\\text{C}$ đặt cách nhau $${r_cm}\\text{ cm}$ trong chân không. Tính lực tương tác giữa chúng và lực này thay đổi thế nào nếu nhúng vào điện môi $\\varepsilon = 2$.`,
        essayRubric: [
          { step: `Tính $F = ${fmtVi(F, 1)}\\text{ N}$`, points: 1.0 },
          { step: `Trong điện môi $\\varepsilon = 2$, lực giảm 2 lần còn $${fmtVi(F / 2, 2)}\\text{ N}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Công lực điện trong điện trường đều
      const E = pick([2000, 4000, 5000]); // V/m
      const d_cm = pick([5, 10, 20]);
      const U = E * (d_cm / 100);
      const q_uC = pick([2, 4, 5]);
      const A_mJ = q_uC * 1e-6 * U * 1000;
      return makeNumericProblem({
        topicId: 'cap3-dientu11',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 11] Một điện tích điểm $q = ${q_uC}\\,\\mu\\text{C}$ dịch chuyển dọc theo chiều một đường sức trong điện trường đều có cường độ $E = ${E}\\text{ V/m}$ đi được quãng đường $d = ${d_cm}\\text{ cm}$. Công của lực điện thực hiện được bằng:`,
        answer: A_mJ,
        unit: 'mJ',
        decimals: 1,
        distractors: [A_mJ * 10, U, A_mJ / 2],
        solution: `Hiệu điện thế giữa hai điểm: $U = E \\cdot d = ${E} \\cdot ${d_cm / 100} = ${U}\\text{ V}$.\nCông của lực điện: $A = q E d = q U = ${q_uC}\\times 10^{-6} \\cdot ${U} = ${fmtVi(A_mJ, 1)}\\text{ mJ}$.`,
        tfStatements: [
          { label: 'a', text: `Hiệu điện thế giữa điểm đầu và điểm cuối quãng đường dịch chuyển là $U = ${U}\\text{ V}$.`, isTrue: true },
          { label: 'b', text: `Công của lực điện thực hiện lên điện tích $q$ là $${fmtVi(A_mJ, 1)}\\text{ mJ}$.`, isTrue: true },
          { label: 'c', text: `Công của lực điện phụ thuộc vào hình dạng đường đi giữa hai điểm đó.`, isTrue: false },
          { label: 'd', text: `Nếu điện tích dịch chuyển vuông góc với đường sức điện thì công của lực điện bằng $0$.`, isTrue: true }
        ],
        essayPrompt: `Điện tích $q = ${q_uC}\\,\\mu\\text{C}$ đi dọc đường sức một đoạn $d = ${d_cm}\\text{ cm}$ trong điện trường đều $E = ${E}\\text{ V/m}$. Tính hiệu điện thế $U$ và công của lực điện.`,
        essayRubric: [
          { step: `Tính $U = Ed = ${U}\\text{ V}$`, points: 1.0 },
          { step: `Tính $A = qU = ${fmtVi(A_mJ, 1)}\\text{ mJ}$`, points: 1.0 }
        ]
      });
    }
  ],

  // LỚP 12 CHƯƠNG 1: VẬT LÍ NHIỆT (GDPT 2018)
  'cap3-nhiet12': [
    (fmtReq) => {
      // Quy ước dấu Nguyên lý I NĐLH (cho phép cả Q < 0, ΔU âm cho Trả lời ngắn số âm!)
      const Q = pick([150, 200, 300]);
      const Acong = pick([60, 80, 100]);
      const dU = Q - Acong;
      return makeNumericProblem({
        topicId: 'cap3-nhiet12',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Nhiệt] Người ta truyền cho khối khí trong xilanh nhiệt lượng $Q = ${Q}\\text{ J}$. Khối khí nở ra và thực hiện một công có độ lớn $${Acong}\\text{ J}$ đẩy pít-tông lên. Độ biến thiên nội năng $\\Delta U$ của khối khí là:`,
        answer: dU,
        unit: 'J',
        decimals: 0,
        distractors: [Q + Acong, Acong - Q, Q],
        solution: `Theo quy ước dấu Định luật I Nhiệt động lực học ($\\Delta U = A + Q$):\nKhí nhận nhiệt $\\Rightarrow Q = +${Q}\\text{ J}$.\nKhí thực hiện công $\\Rightarrow A = -${Acong}\\text{ J}$.\nSuy ra $\\Delta U = Q + A = ${Q} - ${Acong} = ${dU}\\text{ J}$ (nội năng tăng).`,
        tfStatements: [
          { label: 'a', text: `Khối khí nhận nhiệt lượng nên theo quy ước $Q = +${Q}\\text{ J}$.`, isTrue: true },
          { label: 'b', text: `Khối khí thực hiện công nên trong công thức $\\Delta U = A + Q$ ta lấy $A = +${Acong}\\text{ J}$.`, isTrue: false },
          { label: 'c', text: `Độ biến thiên nội năng của khí là $\\Delta U = ${dU}\\text{ J}$.`, isTrue: true },
          { label: 'd', text: `Nội năng của khối khí tăng thêm sau quá trình này.`, isTrue: true }
        ],
        essayPrompt: `Truyền nhiệt lượng $${Q}\\text{ J}$ cho khí trong xilanh, khí nở ra thực hiện công $${Acong}\\text{ J}$ đẩy pít-tông.\na) Phát biểu quy ước dấu trong định luật I Nhiệt động lực học.\nb) Tính độ biến thiên nội năng của khối khí.`,
        essayRubric: [
          { step: `Xác định đúng dấu $Q = +${Q}\\text{ J}$ và $A = -${Acong}\\text{ J}$`, points: 1.0 },
          { step: `Tính đúng $\\Delta U = ${dU}\\text{ J}$ và kết luận nội năng tăng`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Nén khí + tỏa nhiệt -> ΔU có thể âm (rất hay gặp ở Phần III số âm)
      const Anhan = pick([80, 120, 150]); // nhận công -> A = +Anhan
      const Qtoa = pick([200, 260, 320]); // truyền nhiệt ra ngoài -> Q = -Qtoa
      const dU = Anhan - Qtoa; // negative! e.g. -120, -140, -170
      return makeNumericProblem({
        topicId: 'cap3-nhiet12',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Nhiệt] Thực hiện công $${Anhan}\\text{ J}$ để nén một khối khí trong xilanh, đồng thời khối khí truyền ra môi trường xung quanh một nhiệt lượng $${Qtoa}\\text{ J}$. Độ biến thiên nội năng $\\Delta U$ của khối khí là:`,
        answer: dU,
        unit: 'J',
        decimals: 0,
        distractors: [-dU, Anhan + Qtoa, -(Anhan + Qtoa)],
        solution: `Khối khí nhận công $\\Rightarrow A = +${Anhan}\\text{ J}$.\nKhối khí truyền (tỏa) nhiệt ra ngoài $\\Rightarrow Q = -${Qtoa}\\text{ J}$.\nTheo định luật I NĐLH: $\\Delta U = A + Q = ${Anhan} - ${Qtoa} = ${dU}\\text{ J}$ (nội năng giảm $${Math.abs(dU)}\\text{ J}$).`,
        tfStatements: [
          { label: 'a', text: `Khối khí bị nén (nhận công) nên $A = +${Anhan}\\text{ J}$.`, isTrue: true },
          { label: 'b', text: `Khối khí tỏa nhiệt ra môi trường nên $Q = -${Qtoa}\\text{ J}$.`, isTrue: true },
          { label: 'c', text: `Nội năng của khối khí tăng thêm $${Math.abs(dU)}\\text{ J}$.`, isTrue: false },
          { label: 'd', text: `Độ biến thiên nội năng của khối khí là $\\Delta U = ${dU}\\text{ J}$.`, isTrue: true }
        ],
        essayPrompt: `Thực hiện công $${Anhan}\\text{ J}$ để nén khí, đồng thời khí tỏa nhiệt $${Qtoa}\\text{ J}$ ra môi trường. Tính $\\Delta U$ và cho biết nội năng tăng hay giảm.`,
        essayRubric: [
          { step: `Xác định dấu $A = +${Anhan}\\text{ J}$, $Q = -${Qtoa}\\text{ J}$`, points: 1.0 },
          { step: `Tính $\\Delta U = ${dU}\\text{ J}$ và kết luận nội năng giảm`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Thang nhiệt độ Celsius - Kelvin
      const t1 = pick([17, 27, 37]);
      const T1 = t1 + 273;
      const T2 = pick([350, 380, 420]);
      const dt = T2 - T1;
      return makeNumericProblem({
        topicId: 'cap3-nhiet12',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Nhiệt] Một lượng chất lỏng ban đầu có nhiệt độ $t_1 = ${t1}^\\circ\\text{C}$. Sau khi đun nóng, nhiệt độ tuyệt đối của chất lỏng đo được là $T_2 = ${T2}\\text{ K}$. Độ tăng nhiệt độ của chất lỏng theo thang Celsius bằng:`,
        answer: dt,
        unit: '°C',
        decimals: 0,
        distractors: [T2 - t1, dt + 273, T2 - 273],
        solution: `Nhiệt độ ban đầu theo thang Kelvin: $T_1 = t_1 + 273 = ${t1} + 273 = ${T1}\\text{ K}$.\nNhiệt độ sau theo thang Celsius: $t_2 = ${T2} - 273 = ${T2 - 273}^\\circ\\text{C}$.\nĐộ biến thiên nhiệt độ ở hai thang là như nhau: $\\Delta t = \\Delta T = ${T2} - ${T1} = ${dt}^\\circ\\text{C}$.`,
        tfStatements: [
          { label: 'a', text: `Nhiệt độ ban đầu theo thang Kelvin là $T_1 = ${T1}\\text{ K}$.`, isTrue: true },
          { label: 'b', text: `Nhiệt độ lúc sau theo thang Celsius là $t_2 = ${T2 - 273}^\\circ\\text{C}$.`, isTrue: true },
          { label: 'c', text: `Độ tăng nhiệt độ theo thang Kelvin lớn gấp $273$ lần theo thang Celsius.`, isTrue: false },
          { label: 'd', text: `Độ tăng nhiệt độ của chất lỏng là $${dt}^\\circ\\text{C}$ (hay $${dt}\\text{ K}$).`, isTrue: true }
        ],
        essayPrompt: `Chất lỏng có nhiệt độ ban đầu $${t1}^\\circ\\text{C}$ được đun đến $T_2 = ${T2}\\text{ K}$. Tính $T_1$, $t_2$ và độ tăng nhiệt độ theo cả hai thang đo.`,
        essayRubric: [
          { step: `Quy đổi $T_1 = ${T1}\\text{ K}$ và $t_2 = ${T2 - 273}^\\circ\\text{C}$`, points: 1.0 },
          { step: `Kết luận $\\Delta t = \\Delta T = ${dt}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Nhiệt dung riêng & ấm điện thực tế
      const m = pick([1.5, 2, 2.5]);
      const c = 4200;
      const t1 = 20;
      const t2 = 100;
      const P = 2100;
      const H = 80;
      const timeSec = (m * c * (t2 - t1)) / ((H / 100) * P); // 300, 400, 500 s
      const QkJ = (m * c * (t2 - t1)) / 1000;
      return makeNumericProblem({
        topicId: 'cap3-nhiet12',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Nhiệt] Dùng một ấm điện có công suất $P = ${P}\\text{ W}$ và hiệu suất $H = ${H}\\%$ để đun sôi $m = ${fmtVi(m, 1)}\\text{ kg}$ nước từ $20^\\circ\\text{C}$ lên $100^\\circ\\text{C}$ (biết nhiệt dung riêng của nước $c = 4200\\text{ J/(kg}\\cdot\\text{K)}$). Thời gian đun sôi lượng nước này là:`,
        answer: timeSec,
        unit: 's',
        decimals: 0,
        distractors: [timeSec * 0.8, timeSec / 0.8, timeSec * 1.25],
        solution: `Nhiệt lượng có ích nước thu vào: $Q_i = m c \\Delta t = ${fmtVi(m, 1)} \\cdot 4200 \\cdot (100 - 20) = ${fmt(QkJ * 1000, 0)}\\text{ J} = ${fmt(QkJ, 0)}\\text{ kJ}$.\nCông suất có ích: $P_i = H\\cdot P = 0,8 \\cdot ${P} = 1680\\text{ W}$.\nThời gian đun: $t = \\frac{Q_i}{P_i} = ${timeSec}\\text{ s}$.`,
        tfStatements: [
          { label: 'a', text: `Nhiệt lượng có ích để đun sôi lượng nước là $${fmt(QkJ, 0)}\\text{ kJ}$.`, isTrue: true },
          { label: 'b', text: `Nhiệt lượng toàn phần ấm điện đã tiêu thụ nhỏ hơn $${fmt(QkJ, 0)}\\text{ kJ}$.`, isTrue: false },
          { label: 'c', text: `Thời gian cần thiết để đun sôi nước là $${timeSec}\\text{ s}$.`, isTrue: true },
          { label: 'd', text: `Trong quá trình nước đang sôi ở $100^\\circ\\text{C}$, nhiệt độ nước không tăng dù vẫn nhận nhiệt.`, isTrue: true }
        ],
        essayPrompt: `Ấm điện công suất $${P}\\text{ W}$, hiệu suất $${H}\\%$ đun $${fmtVi(m, 1)}\\text{ kg}$ nước từ $20^\\circ\\text{C}$ đến $100^\\circ\\text{C}$ ($c = 4200\\text{ J/(kg}\\cdot\\text{K)}$). Tính nhiệt lượng có ích và thời gian đun.`,
        essayRubric: [
          { step: `Tính $Q_i = ${fmt(QkJ, 0)}\\text{ kJ}$`, points: 1.0 },
          { step: `Tính đúng thời gian $t = Q_i/(H\\cdot P) = ${timeSec}\\text{ s}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Nhiệt hóa hơi riêng L
      const m_kg = pick([0.1, 0.2, 0.25, 0.5]);
      const L = 2.26e6; // J/kg
      const QkJ = (m_kg * L) / 1000; // 226, 452, 565, 1130
      return makeNumericProblem({
        topicId: 'cap3-nhiet12',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Nhiệt] Biết nhiệt hóa hơi riêng của nước ở $100^\\circ\\text{C}$ là $L = 2{,}26\\times 10^6\\text{ J/kg}$. Nhiệt lượng cần cung cấp để làm hóa hơi hoàn toàn $m = ${fmtVi(m_kg, 2)}\\text{ kg}$ nước đang ở nhiệt độ sôi $100^\\circ\\text{C}$ bằng:`,
        tfPrompt: `[Vật lí 12 · Nhiệt] Thực hiện thí nghiệm đun hóa hơi hoàn toàn $m = ${fmtVi(m_kg, 2)}\\text{ kg}$ nước đang ở nhiệt độ sôi $100^\\circ\\text{C}$ (áp suất chuẩn), biết nhiệt hóa hơi riêng của nước là $L = 2{,}26\\times 10^6\\text{ J/kg}$. Xác định tính đúng/sai của các nhận định sau:`,
        answer: QkJ,
        unit: 'kJ',
        decimals: 0,
        distractors: [QkJ / 2, QkJ * 2, m_kg * 334],
        solution: `Nhiệt lượng làm hóa hơi hoàn toàn lượng nước ở $100^\\circ\\text{C}$:\n$Q = L \\cdot m = 2{,}26\\times 10^6 \\cdot ${fmtVi(m_kg, 2)} = ${fmt(QkJ * 1000, 0)}\\text{ J} = ${fmt(QkJ, 0)}\\text{ kJ}$.`,
        tfStatements: [
          { label: 'a', text: `Nhiệt hóa hơi riêng của nước có đơn vị SI là $\\text{J/kg}$.`, isTrue: true },
          { label: 'b', text: `Nhiệt lượng cần thiết để hóa hơi hoàn toàn lượng nước trên là $${fmt(QkJ, 0)}\\text{ kJ}$.`, isTrue: true },
          { label: 'c', text: `Trong suốt quá trình hóa hơi ở áp suất chuẩn, nhiệt độ của nước tăng dần lên trên $100^\\circ\\text{C}$.`, isTrue: false },
          { label: 'd', text: `Nước bay hơi có thể xảy ra ở mọi nhiệt độ, còn sự sôi chỉ xảy ra ở nhiệt độ sôi ứng với áp suất xác định.`, isTrue: true }
        ],
        essayPrompt: `Tính nhiệt lượng cần để hóa hơi hoàn toàn $${fmtVi(m_kg, 2)}\\text{ kg}$ nước từ nhiệt độ ban đầu $20^\\circ\\text{C}$ ($c = 4200\\text{ J/(kg}\\cdot\\text{K)}$, $L = 2{,}26\\times 10^6\\text{ J/kg}$).`,
        essayRubric: [
          { step: `Tính $Q_1 = mc(100-20) = ${fmt(m_kg * 336, 1)}\\text{ kJ}$`, points: 1.0 },
          { step: `Tính $Q_2 = Lm = ${fmt(QkJ, 0)}\\text{ kJ}$ và tổng $Q = Q_1 + Q_2$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Cân bằng nhiệt có chuyển thể (tan nước đá 0°C vào nước nóng) - kinh điển Bộ GD&ĐT
      const m1 = 0.2; // kg đá 0°C
      const lam = 334000; // J/kg
      const m2 = pick([1, 1.5, 2]);
      const t2 = pick([40, 50, 60]);
      const c = 4200;
      const tcb = (m2 * c * t2 - m1 * lam) / ((m1 + m2) * c);
      return makeNumericProblem({
        topicId: 'cap3-nhiet12',
        difficulty: 'hard',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Nhiệt] Thả một viên nước đá khối lượng $m_1 = 0{,}2\\text{ kg}$ ở $0^\\circ\\text{C}$ vào một bình cách nhiệt chứa $m_2 = ${fmtVi(m2, 1)}\\text{ kg}$ nước ở $t_2 = ${t2}^\\circ\\text{C}$. Cho nhiệt nóng chảy riêng của nước đá $\\lambda = 3{,}34\\times 10^5\\text{ J/kg}$ và nhiệt dung riêng của nước $c = 4200\\text{ J/(kg}\\cdot\\text{K)}$. Nhiệt độ của nước khi có cân bằng nhiệt là:`,
        answer: tcb,
        unit: '°C',
        decimals: 1,
        distractors: [(m2 * t2) / (m1 + m2), tcb + 6.5, t2 / 2],
        solution: `Nhiệt lượng để làm tan hoàn toàn $0{,}2\\text{ kg}$ đá ở $0^\\circ\\text{C}$: $Q_{\\text{nc}} = m_1\\lambda = 66,8\\text{ kJ}$.\nNhiệt lượng tối đa nước nóng tỏa ra khi hạ về $0^\\circ\\text{C}$: $Q_{\\max} = m_2 c t_2 = ${fmt(m2 * 4.2 * t2, 1)}\\text{ kJ} > 66,8\\text{ kJ}$, nên đá tan hết.\nPhương trình cân bằng nhiệt: $m_1\\lambda + m_1 c t = m_2 c(t_2 - t) \\Rightarrow t \\approx ${fmtVi(tcb, 1)}\\,^\\circ\\text{C}$.`,
        tfStatements: [
          { label: 'a', text: `Nhiệt lượng tối thiểu cần thiết để làm tan chảy hoàn toàn cục nước đá ở $0^\\circ\\text{C}$ là $66,8\\text{ kJ}$.`, isTrue: true },
          { label: 'b', text: `Khi đạt cân bằng nhiệt, cục nước đá chưa tan hết và nhiệt độ bình bằng $0^\\circ\\text{C}$.`, isTrue: false },
          { label: 'c', text: `Nhiệt độ cân bằng nhiệt của hệ xấp xỉ $${fmtVi(tcb, 1)}\\,^\\circ\\text{C}$.`, isTrue: true },
          { label: 'd', text: `Tổng khối lượng nước lỏng trong bình khi cân bằng là $${fmtVi(m1 + m2, 1)}\\text{ kg}$.`, isTrue: true }
        ],
        essayPrompt: `Thả $m_1 = 0{,}2\\text{ kg}$ nước đá ở $0^\\circ\\text{C}$ vào $m_2 = ${fmtVi(m2, 1)}\\text{ kg}$ nước ở $${t2}^\\circ\\text{C}$ ($\\lambda = 3{,}34\\times 10^5\\text{ J/kg}, c = 4200\\text{ J/(kg}\\cdot\\text{K)}$). Chứng minh đá tan hết và tìm nhiệt độ cân bằng.`,
        essayRubric: [
          { step: `So sánh $Q_{\\text{nc}} = 66,8\\text{ kJ} < Q_{\\max}$ để kết luận đá tan hết`, points: 1.0 },
          { step: `Giải phương trình cân bằng nhiệt thu được $t \\approx ${fmtVi(tcb, 1)}\\,^\\circ\\text{C}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => makeConceptualProblem({
      topicId: 'cap3-nhiet12',
      difficulty: 'easy',
      preferredFormat: fmtReq,
      mcqPrompt: `[Vật lí 12 · Nhiệt] Theo mô hình động học phân tử về cấu tạo chất, điều nào sau đây đúng khi nói về chất khí, chất lỏng và chất rắn?`,
      correctChoice: `Các phân tử chất rắn dao động quanh vị trí cân bằng cố định, lực tương tác phân tử rất mạnh.`,
      wrongChoices: [
        `Các phân tử chất khí luôn đứng yên và sắp xếp có trật tự thành mạng tinh thể.`,
        `Các phân tử chất lỏng không có lực tương tác lẫn nhau và chuyển động tự do về mọi phía.`,
        `Khi nhiệt độ tăng, tốc độ chuyển động nhiệt trung bình của các phân tử giảm đi.`
      ],
      shortPrompt: `[Vật lí 12 · Nhiệt] Ở áp suất khí quyển tiêu chuẩn ($1\\text{ atm}$), nhiệt độ điểm sôi của nước tinh khiết trên thang đo nhiệt độ tuyệt đối Kelvin bằng bao nhiêu $\\text{K}$?`,
      shortAnswer: 373,
      shortUnit: 'K',
      tfPrompt: `[Vật lí 12 · Nhiệt] Dựa trên mô hình động học phân tử về cấu tạo chất và các thang đo nhiệt độ, hãy xác định tính đúng/sai của các nhận định sau:`,
      tfStatements: [
        { label: 'a', text: `Lực tương tác giữa các phân tử ở thể rắn mạnh hơn ở thể lỏng và thể khí.`, isTrue: true },
        { label: 'b', text: `Trong quá trình nóng chảy của chất rắn kết tinh, nhiệt độ của chất tăng liên tục.`, isTrue: false },
        { label: 'c', text: `Nhiệt độ $0^\\circ\\text{C}$ tương ứng với $273\\text{ K}$ trên thang Kelvin (làm tròn nguyên).`, isTrue: true },
        { label: 'd', text: `Nội năng của một vật phụ thuộc vào nhiệt độ và thể tích của vật.`, isTrue: true }
      ],
      essayPrompt: `So sánh cấu trúc phân tử, khoảng cách và chuyển động nhiệt của chất rắn, chất lỏng, chất khí theo mô hình động học phân tử.`,
      essayRubric: [
        { step: `Nêu đúng đặc điểm khoảng cách và lực liên kết tăng dần từ khí -> lỏng -> rắn`, points: 1.0 },
        { step: `Nêu đúng dạng chuyển động của phân tử ở từng thể`, points: 1.0 }
      ],
      solution: `Trong chất rắn kết tinh, các phân tử ở gần nhau, lực tương tác rất mạnh nên chỉ dao động quanh vị trí cân bằng xác định. Điểm sôi chuẩn của nước là $100^\\circ\\text{C} = 373\\text{ K}$.`
    })
  ],

  // LỚP 12 CHƯƠNG 2: KHÍ LÍ TƯỞNG (GDPT 2018)
  'cap3-khi12': [
    (fmtReq) => {
      // Phương trình trạng thái khí lí tưởng
      const p1 = pick([1, 2, 3]);
      const V1 = pick([4, 6, 8]);
      const t1 = 27;
      const T1 = 300;
      const t2 = pick([127, 327]);
      const T2 = t2 + 273;
      const V2 = pick([2, 3, 4]);
      const p2 = (p1 * V1 * T2) / (V2 * T1);
      return makeNumericProblem({
        topicId: 'cap3-khi12',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Khí lí tưởng] Một lượng khí lí tưởng xác định ở trạng thái ban đầu có áp suất $p_1 = ${p1}\\text{ atm}$, thể tích $V_1 = ${V1}\\text{ lít}$ và nhiệt độ $t_1 = ${t1}^\\circ\\text{C}$. Khi nén khí xuống thể tích $V_2 = ${V2}\\text{ lít}$ và tăng nhiệt độ lên $t_2 = ${t2}^\\circ\\text{C}$ thì áp suất khí lúc sau là:`,
        tfPrompt: `[Vật lí 12 · Khí lí tưởng] Một lượng khí lí tưởng xác định ban đầu có $p_1 = ${p1}\\text{ atm}$, $V_1 = ${V1}\\text{ lít}$ ở $t_1 = ${t1}^\\circ\\text{C}$, được biến đổi sang trạng thái có $V_2 = ${V2}\\text{ lít}$ và $t_2 = ${t2}^\\circ\\text{C}$. Xác định tính đúng/sai của các nhận định sau:`,
        answer: p2,
        unit: 'atm',
        decimals: 1,
        distractors: [(p1 * V1 * t2) / (V2 * t1), (p1 * V2 * T2) / (V1 * T1), p1 * (V1 / V2)],
        solution: `Đổi sang nhiệt độ tuyệt đối (Kelvin): $T_1 = ${t1} + 273 = ${T1}\\text{ K}$; $T_2 = ${t2} + 273 = ${T2}\\text{ K}$.\nÁp dụng phương trình trạng thái khí lí tưởng: $\\frac{p_1 V_1}{T_1} = \\frac{p_2 V_2}{T_2}$\n$\\Rightarrow p_2 = \\frac{${p1}\\cdot ${V1}\\cdot ${T2}}{${V2}\\cdot ${T1}} = ${fmtVi(p2, 1)}\\text{ atm}$.`,
        tfStatements: [
          { label: 'a', text: `Nhiệt độ tuyệt đối ban đầu của khối khí là $T_1 = ${T1}\\text{ K}$.`, isTrue: true },
          { label: 'b', text: `Trong phương trình trạng thái $\\frac{pV}{T} = \\text{hằng số}$, $T$ có thể thay trực tiếp bằng nhiệt độ $^\\circ\\text{C}$.`, isTrue: false },
          { label: 'c', text: `Áp suất khí ở trạng thái sau là $p_2 = ${fmtVi(p2, 1)}\\text{ atm}$.`, isTrue: true },
          { label: 'd', text: `Động năng tịnh tiến trung bình của phân tử khí ở trạng thái sau lớn hơn trạng thái đầu.`, isTrue: true }
        ],
        essayPrompt: `Một lượng khí lí tưởng có trạng thái đầu ($p_1 = ${p1}\\text{ atm}, V_1 = ${V1}\\text{ lít}, t_1 = ${t1}^\\circ\\text{C}$) biến đổi sang trạng thái sau có $V_2 = ${V2}\\text{ lít}, t_2 = ${t2}^\\circ\\text{C}$. Tính áp suất $p_2$ và nêu sự thay đổi mật độ phân tử khí.`,
        essayRubric: [
          { step: `Quy đổi $T_1 = ${T1}\\text{ K}$, $T_2 = ${T2}\\text{ K}$`, points: 0.5 },
          { step: `Áp dụng đúng phương trình trạng thái tính $p_2 = ${fmtVi(p2, 1)}\\text{ atm}$`, points: 1.0 },
          { step: `Kết luận mật độ phân tử $n = N/V$ tăng khi thể tích giảm`, points: 0.5 }
        ]
      });
    },
    (fmtReq) => {
      // Định luật Boyle: Bọt khí nổi từ đáy hồ
      const h = pick([10, 20, 30]); // m -> p1 = 2, 3, 4 atm
      const V1 = pick([2, 3, 4]); // cm3
      const ratio = 1 + h / 10;
      const V2 = V1 * ratio;
      return makeNumericProblem({
        topicId: 'cap3-khi12',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Khí lí tưởng] Một bọt khí có thể tích $V_1 = ${V1}\\text{ cm}^3$ được tạo ra từ đáy một hồ nước sâu $h = ${h}\\text{ m}$ nổi lên mặt thoáng. Coi nhiệt độ nước không đổi theo độ sâu, áp suất khí quyển $p_0 = 10^5\\text{ Pa}$, khối lượng riêng nước $\\rho = 1000\\text{ kg/m}^3$, $g = 10\\text{ m/s}^2$. Thể tích bọt khí khi tới sát mặt nước là:`,
        answer: V2,
        unit: 'cm³',
        decimals: 0,
        distractors: [V1 / ratio, V1 + h / 10, V2 * 2],
        solution: `Áp suất ở đáy hồ: $p_1 = p_0 + \\rho g h = 10^5 + 1000\\cdot 10\\cdot ${h} = ${ratio}\\times 10^5\\text{ Pa}$.\nVì nhiệt độ không đổi (đẳng nhiệt), theo định luật Boyle: $p_1 V_1 = p_0 V_2 \\Rightarrow V_2 = ${ratio} \\cdot ${V1} = ${V2}\\text{ cm}^3$.`,
        tfStatements: [
          { label: 'a', text: `Áp suất bên trong bọt khí khi ở đáy hồ gấp $${ratio}$ lần áp suất khí quyển.`, isTrue: true },
          { label: 'b', text: `Quá trình bọt khí nổi lên chậm coi gần đúng là quá trình đẳng nhiệt (tuân theo định luật Boyle).`, isTrue: true },
          { label: 'c', text: `Khi nổi lên mặt thoáng, thể tích bọt khí giảm đi còn $${fmtVi(V1 / ratio, 2)}\\text{ cm}^3$.`, isTrue: false },
          { label: 'd', text: `Thể tích bọt khí ngay sát mặt thoáng là $${V2}\\text{ cm}^3$.`, isTrue: true }
        ],
        essayPrompt: `Một bọt khí thể tích $${V1}\\text{ cm}^3$ nổi từ đáy hồ sâu $h = ${h}\\text{ m}$ lên mặt thoáng ở nhiệt độ không đổi ($p_0 = 10^5\\text{ Pa}$, $\\rho = 1000\\text{ kg/m}^3$, $g = 10\\text{ m/s}^2$). Tính áp suất ở đáy hồ và thể tích bọt khí khi tới mặt thoáng.`,
        essayRubric: [
          { step: `Tính $p_1 = p_0 + \\rho gh = ${ratio}\\times 10^5\\text{ Pa}$`, points: 1.0 },
          { step: `Áp dụng định luật Boyle tính $V_2 = ${V2}\\text{ cm}^3$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Định luật Charles (đẳng áp)
      const V1 = pick([3, 6, 9]); // lít
      const t1 = 27; // 300K
      const T1 = 300;
      const T2 = pick([400, 500, 600]);
      const t2 = T2 - 273;
      const V2 = (V1 * T2) / T1;
      return makeNumericProblem({
        topicId: 'cap3-khi12',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Khí lí tưởng] Một khối khí lí tưởng đựng trong xi-lanh có pít-tông chuyển động tự do (áp suất không đổi), ở nhiệt độ $t_1 = ${t1}^\\circ\\text{C}$ khí chiếm thể tích $V_1 = ${V1}\\text{ lít}$. Đun nóng đẳng áp khối khí lên đến nhiệt độ $t_2 = ${t2}^\\circ\\text{C}$ thì thể tích của khối khí bằng:`,
        tfPrompt: `[Vật lí 12 · Khí lí tưởng] Một khối khí lí tưởng đựng trong xi-lanh có pít-tông chuyển động tự do (áp suất không đổi), ở $t_1 = ${t1}^\\circ\\text{C}$ có thể tích $V_1 = ${V1}\\text{ lít}$, được đun nóng đẳng áp tới $t_2 = ${t2}^\\circ\\text{C}$. Xác định tính đúng/sai của các nhận định sau:`,
        answer: V2,
        unit: 'lít',
        decimals: 0,
        distractors: [(V1 * t2) / t1, (V1 * T1) / T2, V1 + (t2 - t1) / 10],
        solution: `Đổi $T_1 = ${T1}\\text{ K}$, $T_2 = ${T2}\\text{ K}$.\nTheo định luật Charles (đẳng áp): $\\frac{V_1}{T_1} = \\frac{V_2}{T_2} \\Rightarrow V_2 = ${V1} \\cdot \\frac{${T2}}{${T1}} = ${V2}\\text{ lít}$.`,
        tfStatements: [
          { label: 'a', text: `Quá trình biến đổi trên tuân theo định luật Charles: thể tích tỉ lệ thuận với nhiệt độ tuyệt đối.`, isTrue: true },
          { label: 'b', text: `Đường biểu diễn quá trình đẳng áp trong hệ tọa độ $(V, T)$ là đường thẳng có đường kéo dài đi qua gốc tọa độ.`, isTrue: true },
          { label: 'c', text: `Thể tích khối khí ở nhiệt độ $${t2}^\\circ\\text{C}$ là $${V2}\\text{ lít}$.`, isTrue: true },
          { label: 'd', text: `Trong quá trình dãn nở đẳng áp này, khối khí không thực hiện công cơ học.`, isTrue: false }
        ],
        essayPrompt: `Khối khí lí tưởng thể tích $V_1 = ${V1}\\text{ lít}$ ở $27^\\circ\\text{C}$ được nung nóng đẳng áp tới $${t2}^\\circ\\text{C}$ ở áp suất $p = 10^5\\text{ Pa}$. Tính $V_2$ và công do khối khí thực hiện.`,
        essayRubric: [
          { step: `Áp dụng định luật Charles tính $V_2 = ${V2}\\text{ lít}$`, points: 1.0 },
          { step: `Tính công $A' = p(V_2 - V_1) = ${(V2 - V1) * 100}\\text{ J}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Quá trình đẳng tích (lốp xe / bình kín)
      const p1 = pick([2.4, 2.5, 3.0]); // bar
      const t1 = 27; // 300K
      const T1 = 300;
      const T2 = pick([330, 360]); // 57°C or 87°C
      const t2 = T2 - 273;
      const p2 = (p1 * T2) / T1;
      return makeNumericProblem({
        topicId: 'cap3-khi12',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Khí lí tưởng] Trước khi khởi hành, áp suất không khí trong lốp xe ô tô đo được là $p_1 = ${fmtVi(p1, 1)}\\text{ bar}$ ở nhiệt độ $t_1 = ${t1}^\\circ\\text{C}$. Sau khi chạy đường dài, nhiệt độ không khí trong lốp tăng lên $t_2 = ${t2}^\\circ\\text{C}$. Coi thể tích bên trong lốp không đổi, áp suất khí trong lốp lúc này là:`,
        answer: p2,
        unit: 'bar',
        decimals: 2,
        distractors: [(p1 * t2) / t1, (p1 * T1) / T2, p1 + 0.5],
        solution: `Quá trình đẳng tích: $\\frac{p_1}{T_1} = \\frac{p_2}{T_2}$ với $T_1 = 300\\text{ K}, T_2 = ${T2}\\text{ K}$.\nSuy ra $p_2 = ${fmtVi(p1, 1)} \\cdot \\frac{${T2}}{300} = ${fmtVi(p2, 2)}\\text{ bar}$.`,
        tfStatements: [
          { label: 'a', text: `Áp suất khí trong lốp tăng tỉ lệ thuận với nhiệt độ tuyệt đối $T$.`, isTrue: true },
          { label: 'b', text: `Áp suất khí trong lốp sau khi chạy đường dài là $${fmtVi(p2, 2)}\\text{ bar}$.`, isTrue: true },
          { label: 'c', text: `Khi nhiệt độ tăng, tốc độ chuyển động nhiệt trung bình của các phân tử khí giảm xuống.`, isTrue: false },
          { label: 'd', text: `Mật độ phân tử khí $n = N/V$ bên trong lốp xe không thay đổi.`, isTrue: true }
        ],
        essayPrompt: `Lốp xe bơm căng ở $27^\\circ\\text{C}$ tới áp suất $${fmtVi(p1, 1)}\\text{ bar}$. Khi chạy nhiệt độ tăng lên $${t2}^\\circ\\text{C}$ (thể tích không đổi). Tính áp suất mới và giải thích nguyên nhân tăng áp suất theo thuyết động học phân tử.`,
        essayRubric: [
          { step: `Tính đúng $p_2 = ${fmtVi(p2, 2)}\\text{ bar}$`, points: 1.0 },
          { step: `Giải thích $T$ tăng $\\Rightarrow$ tốc độ trung bình tăng $\\Rightarrow$ va chạm vào thành lốp mạnh và nhiều hơn`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Phương trình Clapeyron pV = nRT
      const k = pick([1, 2, 3]);
      const V_L = roundTo(k * 8.31, 2); // 8.31, 16.62, 24.93 lít -> V = k * 8.31e-3 m3
      const n = pick([1, 2, 4]);
      const t = 27;
      const T = 300;
      const p_kPa = (300 * n) / k; // exact!
      return makeNumericProblem({
        topicId: 'cap3-khi12',
        difficulty: 'hard',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Khí lí tưởng] Một bình kín có dung tích $V = ${fmtVi(V_L, 2)}\\text{ lít}$ chứa $n = ${n}\\text{ mol}$ khí lí tưởng ở nhiệt độ $t = ${t}^\\circ\\text{C}$. Lấy hằng số khí $R = 8{,}31\\text{ J/(mol}\\cdot\\text{K)}$. Áp suất của khối khí trong bình theo đơn vị $\\text{kPa}$ bằng:`,
        answer: p_kPa,
        unit: 'kPa',
        decimals: 0,
        distractors: [p_kPa * 10, p_kPa / 10, 100 * n],
        solution: `Đổi $V = ${fmtVi(V_L, 2)}\\times 10^{-3}\\text{ m}^3$, $T = ${t} + 273 = 300\\text{ K}$.\nTừ phương trình Clapeyron $pV = nRT \\Rightarrow p = \\frac{${n} \\cdot 8{,}31 \\cdot 300}{${fmtVi(V_L, 2)}\\times 10^{-3}} = ${p_kPa * 1000}\\text{ Pa} = ${p_kPa}\\text{ kPa}$.`,
        tfStatements: [
          { label: 'a', text: `Thể tích của bình quy đổi ra đơn vị chuẩn là $${fmtVi(V_L, 2)}\\times 10^{-3}\\text{ m}^3$.`, isTrue: true },
          { label: 'b', text: `Áp suất khí trong bình bằng $${p_kPa}\\text{ kPa}$.`, isTrue: true },
          { label: 'c', text: `Nếu xả bớt một nửa lượng khí và giữ nguyên nhiệt độ thì áp suất trong bình tăng gấp đôi.`, isTrue: false },
          { label: 'd', text: `Số phân tử khí chứa trong bình bằng $${n} N_A$ với $N_A = 6{,}02\\times 10^{23}\\text{ mol}^{-1}$.`, isTrue: true }
        ],
        essayPrompt: `Bình dung tích $${fmtVi(V_L, 2)}\\text{ lít}$ chứa $${n}\\text{ mol}$ khí ở $27^\\circ\\text{C}$, $R = 8{,}31\\text{ J/(mol}\\cdot\\text{K)}$. Tính áp suất khí (kPa) và động năng tịnh tiến trung bình của mỗi phân tử khí.`,
        essayRubric: [
          { step: `Áp dụng $pV = nRT$ tính đúng $p = ${p_kPa}\\text{ kPa}$`, points: 1.0 },
          { step: `Tính $\\overline{E_d} = \\frac{3}{2}kT = 6{,}21\\times 10^{-21}\\text{ J}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Động năng tịnh tiến trung bình & căn quân phương (Mô hình động học phân tử)
      const T = pick([300, 400, 500]);
      const k = 1.38; // x 10^-23 J/K
      const E_e21 = (1.5 * k * T) / 100; // in units of 10^-21 J: 6.21, 8.28, 10.35 -> 6,21 / 8,28 / 10,4
      return makeNumericProblem({
        topicId: 'cap3-khi12',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Khí lí tưởng] Biết hằng số Boltzmann là $k = 1{,}38\\times 10^{-23}\\text{ J/K}$. Động năng tịnh tiến trung bình của phân tử khí lí tưởng ở nhiệt độ $T = ${T}\\text{ K}$ tính theo đơn vị $10^{-21}\\text{ J}$ là:`,
        tfPrompt: `[Vật lí 12 · Khí lí tưởng] Xét một khối khí lí tưởng ở nhiệt độ tuyệt đối $T = ${T}\\text{ K}$, biết hằng số Boltzmann $k = 1{,}38\\times 10^{-23}\\text{ J/K}$. Xét tính đúng/sai của các nhận định sau:`,
        answer: E_e21,
        unit: '×10⁻²¹ J',
        decimals: 2,
        distractors: [E_e21 * (2 / 3), E_e21 * 2, E_e21 / 2],
        solution: `Động năng tịnh tiến trung bình của phân tử khí lí tưởng chỉ phụ thuộc nhiệt độ tuyệt đối:\n$\\overline{E_d} = \\frac{3}{2} k T = 1{,}5 \\cdot 1{,}38\\times 10^{-23} \\cdot ${T} = ${fmtVi(E_e21, 2)}\\times 10^{-21}\\text{ J}$.`,
        tfStatements: [
          { label: 'a', text: `Động năng tịnh tiến trung bình của phân tử khí lí tưởng tỉ lệ thuận với nhiệt độ tuyệt đối $T$.`, isTrue: true },
          { label: 'b', text: `Ở cùng một nhiệt độ, các phân tử khí nhẹ hơn (như $\\text{H}_2$) có động năng tịnh tiến trung bình lớn hơn phân tử khí nặng (như $\\text{O}_2$).`, isTrue: false },
          { label: 'c', text: `Giá trị động năng tịnh tiến trung bình của phân tử khí ở $${T}\\text{ K}$ là $${fmtVi(E_e21, 2)}\\times 10^{-21}\\text{ J}$.`, isTrue: true },
          { label: 'd', text: `Áp suất chất khí tác dụng lên thành bình tỉ lệ thuận với mật độ phân tử và động năng tịnh tiến trung bình ($p = \\frac{2}{3}\\mu \\overline{E_d}$).`, isTrue: true }
        ],
        essayPrompt: `Tính động năng tịnh tiến trung bình của phân tử khí $\\text{O}_2$ ở $T = ${T}\\text{ K}$ ($k = 1{,}38\\times 10^{-23}\\text{ J/K}$) và giải thích vì sao ở cùng nhiệt độ thì động năng tịnh tiến trung bình của mọi khí lí tưởng đều bằng nhau.`,
        essayRubric: [
          { step: `Tính đúng $\\overline{E_d} = \\frac{3}{2}kT = ${fmtVi(E_e21, 2)}\\times 10^{-21}\\text{ J}$`, points: 1.0 },
          { step: `Chỉ rõ $\\overline{E_d}$ chỉ phụ thuộc vào $T$, không phụ thuộc khối lượng hay bản chất khí`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => makeConceptualProblem({
      topicId: 'cap3-khi12',
      difficulty: 'easy',
      preferredFormat: fmtReq,
      mcqPrompt: `[Vật lí 12 · Khí lí tưởng] Trong mô hình khí lí tưởng, áp suất chất khí tác dụng lên thành bình được giải thích chủ yếu là do:`,
      correctChoice: `Các phân tử khí chuyển động hỗn loạn không ngừng và va chạm đàn hồi vào thành bình.`,
      wrongChoices: [
        `Lực hút tĩnh điện giữa các phân tử khí và thành bình.`,
        `Trọng lực của Trái Đất nén các phân tử khí xuống thành bình.`,
        `Sự tăng kích thước của bản thân mỗi phân tử khí khi nhiệt độ tăng.`
      ],
      shortPrompt: `[Vật lí 12 · Khí lí tưởng] Theo phương trình Clapeyron $pV = nRT$, $1\\text{ mol}$ khí lí tưởng ở điều kiện tiêu chuẩn cũ ($p = 1\\text{ atm} \\approx 101,3\\text{ kPa}$, $t = 0^\\circ\\text{C}$) chiếm thể tích xấp xỉ bao nhiêu lít?`,
      shortAnswer: 22.4,
      shortUnit: 'lít',
      shortDecimals: 1,
      tfPrompt: `[Vật lí 12 · Khí lí tưởng] Xét các giả thuyết của mô hình động học phân tử chất khí lí tưởng và các định luật chất khí. Hãy xác định tính đúng/sai của các nhận định sau:`,
      tfStatements: [
        { label: 'a', text: `Trong mô hình khí lí tưởng, thể tích riêng của bản thân các phân tử khí được coi là không đáng kể so với thể tích bình chứa.`, isTrue: true },
        { label: 'b', text: `Các phân tử khí lí tưởng chỉ tương tác với nhau và với thành bình khi va chạm.`, isTrue: true },
        { label: 'c', text: `Ở nhiệt độ không đổi, nếu nén khí xuống một nửa thể tích ban đầu thì áp suất khí giảm đi một nửa.`, isTrue: false },
        { label: 'd', text: `Độ không tuyệt đối $0\\text{ K}$ tương ứng với $-273^\\circ\\text{C}$ (làm tròn nguyên).`, isTrue: true }
      ],
      essayPrompt: `Nêu các giả thuyết cơ bản của mô hình động học phân tử chất khí lí tưởng và giải thích nguyên nhân gây ra áp suất chất khí lên thành bình.`,
      essayRubric: [
        { step: `Nêu kích thước phân tử rất nhỏ và bỏ qua tương tác trừ lúc va chạm đàn hồi`, points: 1.0 },
        { step: `Giải thích áp suất là xung lực trung bình trên một đơn vị diện tích do va chạm phân tử`, points: 1.0 }
      ],
      solution: `Áp suất khí lí tưởng sinh ra do vô số va chạm của các phân tử chuyển động hỗn loạn lên thành bình ($p = \\frac{1}{3}\\mu m \\overline{v^2}$). $1\\text{ mol}$ khí ở $0^\\circ\\text{C}, 1\\text{ atm}$ có thể tích $22{,}4\\text{ lít}$.`
    })
  ],

  // LỚP 12 CHƯƠNG 3: TỪ TRƯỜNG, CẢM ỨNG ĐIỆN TỪ & ĐIỆN XOAY CHIỀU (GDPT 2018)
  'cap3-dienxc': [
    (fmtReq) => {
      // Lực từ F = B I l sin(alpha)
      const B = pick([0.2, 0.4, 0.5]);
      const I = pick([4, 5, 10]);
      const l = pick([0.2, 0.4, 0.5]);
      const angle = pick([30, 90]);
      const sinA = angle === 30 ? 0.5 : 1;
      const F = B * I * l * sinA;
      return makeNumericProblem({
        topicId: 'cap3-dienxc',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Từ trường] Một đoạn dây dẫn thẳng dài $l = ${fmtVi(l, 1)}\\text{ m}$ mang dòng điện cường độ $I = ${I}\\text{ A}$ đặt trong từ trường đều có cảm ứng từ $B = ${fmtVi(B, 1)}\\text{ T}$, hợp với vectơ cảm ứng từ một góc $\\alpha = ${angle}^\\circ$. Độ lớn lực từ tác dụng lên đoạn dây dẫn là:`,
        answer: F,
        unit: 'N',
        decimals: 2,
        distractors: [B * I * l * (angle === 30 ? 1 : 0.5), F * 10, F / 2],
        solution: `Độ lớn lực từ tác dụng lên đoạn dây mang dòng điện:\n$F = B I l \\sin\\alpha = ${fmtVi(B, 1)} \\cdot ${I} \\cdot ${fmtVi(l, 1)} \\cdot \\sin(${angle}^\\circ) = ${fmtVi(F, 2)}\\text{ N}$.`,
        tfStatements: [
          { label: 'a', text: `Lực từ có phương vuông góc với mặt phẳng chứa đoạn dây dẫn và vectơ cảm ứng từ $\\vec{B}$.`, isTrue: true },
          { label: 'b', text: `Chiều của lực từ được xác định bằng quy tắc bàn tay trái.`, isTrue: true },
          { label: 'c', text: `Độ lớn lực từ tác dụng lên đoạn dây trong trường hợp này là $${fmtVi(F, 2)}\\text{ N}$.`, isTrue: true },
          { label: 'd', text: `Nếu đặt đoạn dây song song với các đường sức từ ($\\alpha = 0^\\circ$) thì lực từ đạt giá trị cực đại.`, isTrue: false }
        ],
        essayPrompt: `Đoạn dây thẳng dài $l = ${fmtVi(l, 1)}\\text{ m}$ có dòng $I = ${I}\\text{ A}$ đặt hợp với cảm ứng từ $B = ${fmtVi(B, 1)}\\text{ T}$ góc $${angle}^\\circ$.\na) Nêu phương, chiều (theo quy tắc bàn tay trái) và tính độ lớn lực từ.\nb) Khi nào lực từ bằng $0$ hoặc đạt cực đại?`,
        essayRubric: [
          { step: `Tính đúng $F = BIl\\sin\\alpha = ${fmtVi(F, 2)}\\text{ N}$`, points: 1.0 },
          { step: `Phát biểu đúng quy tắc bàn tay trái và điều kiện $\\alpha = 0^\\circ$ ($F=0$), $\\alpha = 90^\\circ$ ($F_{\\max}$)`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Từ thông & Suất điện động cảm ứng Faraday
      const N = pick([100, 200]);
      const S_cm2 = pick([20, 40, 50]);
      const S_m2 = S_cm2 * 1e-4;
      const B1 = pick([0.4, 0.5, 0.8]);
      const dt = pick([0.02, 0.04, 0.05]);
      const phi0_mWb = N * B1 * S_m2 * 1000;
      const ec = (N * B1 * S_m2) / dt;
      return makeNumericProblem({
        topicId: 'cap3-dienxc',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Cảm ứng điện từ] Một khung dây phẳng gồm $N = ${N}$ vòng, diện tích mỗi vòng là $S = ${S_cm2}\\text{ cm}^2$, đặt trong từ trường đều sao cho mặt phẳng khung vuông góc với vectơ cảm ứng từ. Cho cảm ứng từ giảm đều từ $B = ${fmtVi(B1, 1)}\\text{ T}$ về $0$ trong khoảng thời gian $\\Delta t = ${fmtVi(dt, 2)}\\text{ s}$. Độ lớn suất điện động cảm ứng xuất hiện trong khung là:`,
        answer: ec,
        unit: 'V',
        decimals: 1,
        distractors: [ec / N, ec * 2, ec / 2],
        solution: `Từ thông ban đầu qua khung: $\\Phi_1 = N B S \\cos 0^\\circ = ${N} \\cdot ${fmtVi(B1, 1)} \\cdot (${S_cm2}\\times 10^{-4}) = ${fmtVi(phi0_mWb, 1)}\\text{ mWb}$.\nĐộ lớn suất điện động cảm ứng theo định luật Faraday: $|e_c| = \\left|\\frac{\\Delta\\Phi}{\\Delta t}\\right| = \\frac{${fmtVi(phi0_mWb / 1000, 3)}}{${fmtVi(dt, 2)}} = ${fmtVi(ec, 1)}\\text{ V}$.`,
        tfStatements: [
          { label: 'a', text: `Góc hợp bởi vectơ pháp tuyến của khung dây và vectơ cảm ứng từ $\\vec{B}$ là $\\alpha = 0^\\circ$.`, isTrue: true },
          { label: 'b', text: `Từ thông ban đầu qua $N$ vòng dây của khung là $\\Phi_1 = ${fmtVi(phi0_mWb, 1)}\\text{ mWb}$.`, isTrue: true },
          { label: 'c', text: `Khi từ thông đang giảm, dòng điện cảm ứng sinh ra từ trường cùng chiều với từ trường ban đầu (theo định luật Lenz).`, isTrue: true },
          { label: 'd', text: `Độ lớn suất điện động cảm ứng trong khung bằng $${fmtVi(ec / N, 2)}\\text{ V}$.`, isTrue: false }
        ],
        essayPrompt: `Khung dây $N = ${N}$ vòng, $S = ${S_cm2}\\text{ cm}^2$ đặt vuông góc $\\vec{B}$. Cho $B$ giảm đều từ $${fmtVi(B1, 1)}\\text{ T}$ về $0$ trong $\\Delta t = ${fmtVi(dt, 2)}\\text{ s}$. Tính độ lớn suất điện động cảm ứng và xác định chiều từ trường cảm ứng theo định luật Lenz.`,
        essayRubric: [
          { step: `Tính đúng $\\Phi_1 = ${fmtVi(phi0_mWb, 1)}\\text{ mWb}$ và $|e_c| = ${fmtVi(ec, 1)}\\text{ V}$`, points: 1.25 },
          { step: `Áp dụng định luật Lenz: vì $\\Phi$ giảm nên $\\vec{B}_c$ cùng chiều $\\vec{B}$`, points: 0.75 }
        ]
      });
    },
    (fmtReq) => {
      // Thanh dẫn chuyển động cắt đường sức từ e = B l v
      const B = pick([0.2, 0.4, 0.5]);
      const l = pick([0.4, 0.5, 0.8]);
      const v = pick([5, 10, 15]);
      const ec = B * l * v;
      const R = 2;
      const I = ec / R;
      return makeNumericProblem({
        topicId: 'cap3-dienxc',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Cảm ứng điện từ] Một thanh kim loại thẳng dài $l = ${fmtVi(l, 1)}\\text{ m}$ chuyển động thẳng đều với tốc độ $v = ${v}\\text{ m/s}$ theo phương vuông góc với thanh và vuông góc với các đường sức của một từ trường đều có cảm ứng từ $B = ${fmtVi(B, 1)}\\text{ T}$. Suất điện động cảm ứng xuất hiện ở hai đầu thanh là:`,
        answer: ec,
        unit: 'V',
        decimals: 1,
        distractors: [ec * 2, ec / 2, B * v],
        solution: `Khi thanh dẫn chuyển động vuông góc với thanh và $\\vec{B}$, suất điện động cảm ứng là:\n$|e_c| = B l v = ${fmtVi(B, 1)} \\cdot ${fmtVi(l, 1)} \\cdot ${v} = ${fmtVi(ec, 1)}\\text{ V}$.`,
        tfStatements: [
          { label: 'a', text: `Suất điện động cảm ứng giữa hai đầu thanh là $${fmtVi(ec, 1)}\\text{ V}$.`, isTrue: true },
          { label: 'b', text: `Nếu nối hai đầu thanh với điện trở $R = ${R}\\,\\Omega$ thành mạch kín, cường độ dòng điện là $I = ${fmtVi(I, 2)}\\text{ A}$.`, isTrue: true },
          { label: 'c', text: `Lực từ tác dụng lên thanh khi mạch kín có tác dụng đẩy thanh chuyển động nhanh thêm.`, isTrue: false },
          { label: 'd', text: `Nếu tăng tốc độ chuyển động $v$ lên gấp đôi thì suất điện động cảm ứng tăng gấp đôi.`, isTrue: true }
        ],
        essayPrompt: `Thanh kim loại dài $l = ${fmtVi(l, 1)}\\text{ m}$ trượt với tốc độ $v = ${v}\\text{ m/s}$ vuông góc với đường sức từ $B = ${fmtVi(B, 1)}\\text{ T}$ trên hai thanh ray nối điện trở $R = ${R}\\,\\Omega$. Tính $e_c$, $I$ và lực kéo tối thiểu giữ thanh chuyển động đều.`,
        essayRubric: [
          { step: `Tính $e_c = Blv = ${fmtVi(ec, 1)}\\text{ V}$ và $I = e_c/R = ${fmtVi(I, 2)}\\text{ A}$`, points: 1.0 },
          { step: `Tính lực từ cản $F_{\\text{kéo}} = F_{\\text{từ}} = BIl = ${fmtVi(B * I * l, 2)}\\text{ N}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Đại cương dòng điện xoay chiều (chuẩn GDPT 2018)
      const I_eff = pick([2, 3, 4]);
      const R = pick([20, 30, 50]);
      const P = I_eff * I_eff * R;
      const f = 50;
      return makeNumericProblem({
        topicId: 'cap3-dienxc',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Điện xoay chiều] Cho dòng điện xoay chiều có biểu thức $i = ${I_eff}\\sqrt{2}\\cos(100\\pi t)\\text{ (A)}$ chạy qua một điện trở thuần $R = ${R}\\,\\Omega$. Công suất tỏa nhiệt trên điện trở bằng:`,
        answer: P,
        unit: 'W',
        decimals: 0,
        distractors: [2 * P, I_eff * R, P / 2],
        solution: `Cường độ dòng điện cực đại $I_0 = ${I_eff}\\sqrt{2}\\text{ A} \\Rightarrow$ cường độ hiệu dụng $I = \\frac{I_0}{\\sqrt{2}} = ${I_eff}\\text{ A}$.\nCông suất tỏa nhiệt trên điện trở: $P = I^2 R = ${I_eff}^2 \\cdot ${R} = ${P}\\text{ W}$.`,
        tfStatements: [
          { label: 'a', text: `Tần số của dòng điện xoay chiều là $f = ${f}\\text{ Hz}$.`, isTrue: true },
          { label: 'b', text: `Cường độ dòng điện hiệu dụng là $I = ${I_eff}\\text{ A}$.`, isTrue: true },
          { label: 'c', text: `Trong mỗi giây, dòng điện đổi chiều $50$ lần.`, isTrue: false },
          { label: 'd', text: `Công suất tỏa nhiệt trên điện trở $R$ là $P = ${P}\\text{ W}$.`, isTrue: true }
        ],
        essayPrompt: `Dòng điện $i = ${I_eff}\\sqrt{2}\\cos(100\\pi t)\\text{ (A)}$ qua điện trở $R = ${R}\\,\\Omega$. Tìm chu kì, cường độ hiệu dụng và nhiệt lượng tỏa ra trên điện trở trong $1\\text{ phút}$.`,
        essayRubric: [
          { step: `Tìm $T = 0,02\\text{ s}$ và $I = ${I_eff}\\text{ A}$`, points: 1.0 },
          { step: `Tính $P = ${P}\\text{ W}$ và $Q = Pt = ${P * 60}\\text{ J}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Máy phát điện xoay chiều & tần số f = np/60
      const p = pick([2, 4, 5]); // số cặp cực
      const n = 3000 / p; // vòng/phút -> f = 50 Hz!
      const E0_sqrt = pick([110, 220]);
      const U_eff = E0_sqrt;
      return makeNumericProblem({
        topicId: 'cap3-dienxc',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Điện xoay chiều] Một máy phát điện xoay chiều một pha có rôto gồm $p = ${p}$ cặp cực từ (gồm ${p} cực Bắc và ${p} cực Nam xen kẽ). Để máy phát ra dòng điện xoay chiều có tần số tiêu chuẩn $f = 50\\text{ Hz}$, rôto phải quay đều với tốc độ bằng:`,
        tfPrompt: `[Vật lí 12 · Điện xoay chiều] Một máy phát điện xoay chiều một pha có rôto gồm $p = ${p}$ cặp cực từ phát ra dòng điện xoay chiều tần số chuẩn $f = 50\\text{ Hz}$. Xác định tính đúng/sai của các nhận định sau:`,
        answer: n,
        unit: 'vòng/phút',
        decimals: 0,
        distractors: [n / 60, n * 2, 50 * p],
        solution: `Tần số dòng điện do máy phát tạo ra: $f = \\frac{n\\cdot p}{60}$ (với $n$ tính theo vòng/phút).\nSuy ra $n = \\frac{60 f}{p} = \\frac{60 \\cdot 50}{${p}} = ${n}\\text{ vòng/phút}$.`,
        tfStatements: [
          { label: 'a', text: `Tốc độ quay của rôto cần thiết là $${n}\\text{ vòng/phút}$ (tương ứng $${fmtVi(n / 60, 1)}\\text{ vòng/s}$).`, isTrue: true },
          { label: 'b', text: `Máy phát điện xoay chiều hoạt động dựa trên hiện tượng cảm ứng điện từ.`, isTrue: true },
          { label: 'c', text: `Nếu suất điện động hiệu dụng là $${U_eff}\\text{ V}$ thì giá trị cực đại là $E_0 = ${U_eff}\\sqrt{2}\\text{ V}$.`, isTrue: true },
          { label: 'd', text: `Nếu tăng số cặp cực lên gấp đôi và giữ nguyên tốc độ quay thì tần số dòng điện giảm đi một nửa.`, isTrue: false }
        ],
        essayPrompt: `Máy phát điện xoay chiều 1 pha có $p = ${p}$ cặp cực phát ra tần số $50\\text{ Hz}$, suất điện động hiệu dụng $E = ${U_eff}\\text{ V}$. Tính tốc độ quay rôto (vòng/phút) và suất điện động cực đại $E_0$.`,
        essayRubric: [
          { step: `Áp dụng $f = np/60$ tìm đúng $n = ${n}\\text{ vòng/phút}$`, points: 1.0 },
          { step: `Tính $E_0 = E\\sqrt{2} = ${U_eff}\\sqrt{2}\\text{ V}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Máy biến áp lí tưởng & truyền tải điện năng
      const N1 = 1000;
      const N2 = pick([100, 200, 250, 500]);
      const U1 = 220;
      const U2 = (U1 * N2) / N1; // 22, 44, 55, 110 V
      return makeNumericProblem({
        topicId: 'cap3-dienxc',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Điện xoay chiều] Một máy biến áp lí tưởng có cuộn sơ cấp gồm $N_1 = ${N1}$ vòng dây và cuộn thứ cấp gồm $N_2 = ${N2}$ vòng dây. Đặt vào hai đầu cuộn sơ cấp điện áp xoay chiều có giá trị hiệu dụng $U_1 = ${U1}\\text{ V}$. Khi cuộn thứ cấp để hở, điện áp hiệu dụng ở hai đầu cuộn thứ cấp là:`,
        answer: U2,
        unit: 'V',
        decimals: 0,
        distractors: [(U1 * N1) / N2, U1, U2 / 2],
        solution: `Đối với máy biến áp lí tưởng: $\\frac{U_1}{U_2} = \\frac{N_1}{N_2} \\Rightarrow U_2 = U_1 \\cdot \\frac{N_2}{N_1} = ${U1} \\cdot \\frac{${N2}}{${N1}} = ${U2}\\text{ V}$.`,
        tfStatements: [
          { label: 'a', text: `Máy biến áp này là máy hạ áp vì $N_2 < N_1$.`, isTrue: true },
          { label: 'b', text: `Điện áp hiệu dụng hai đầu cuộn thứ cấp là $U_2 = ${U2}\\text{ V}$.`, isTrue: true },
          { label: 'c', text: `Máy biến áp làm thay đổi cả điện áp hiệu dụng lẫn tần số của dòng điện xoay chiều.`, isTrue: false },
          { label: 'd', text: `Máy biến áp vẫn hoạt động bình thường nếu mắc cuộn sơ cấp vào nguồn điện một chiều không đổi $220\\text{ V}$.`, isTrue: false }
        ],
        essayPrompt: `Máy biến áp lí tưởng có $N_1 = ${N1}$ vòng, $N_2 = ${N2}$ vòng, đặt vào $U_1 = ${U1}\\text{ V}$. Tính $U_2$ và giải thích tại sao máy biến áp không dùng được cho dòng điện không đổi.`,
        essayRubric: [
          { step: `Tính đúng $U_2 = ${U2}\\text{ V}$`, points: 1.0 },
          { step: `Giải thích dòng không đổi tạo từ thông không đổi $\\Delta\\Phi = 0 \\Rightarrow e_c = 0$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => makeConceptualProblem({
      topicId: 'cap3-dienxc',
      difficulty: 'easy',
      preferredFormat: fmtReq,
      mcqPrompt: `[Vật lí 12 · Từ trường] Trong hệ đơn vị quốc tế (SI), đơn vị đo độ lớn cảm ứng từ $B$ là:`,
      correctChoice: `Tesla (T).`,
      wrongChoices: [`Weber (Wb).`, `Henry (H).`, `Volt (V).`],
      shortPrompt: `[Vật lí 12 · Điện xoay chiều] Mạng điện xoay chiều dân dụng tại Việt Nam có điện áp hiệu dụng $220\\text{ V}$ và tần số chuẩn là bao nhiêu $\\text{Hz}$?`,
      shortAnswer: 50,
      shortUnit: 'Hz',
      tfPrompt: `[Vật lí 12 · Từ trường] Xét các khái niệm cơ bản về từ trường, từ thông và hiện tượng cảm ứng điện từ trong chương trình Vật lí 12. Hãy xác định tính đúng/sai của các phát biểu sau:`,
      tfStatements: [
        { label: 'a', text: `Đơn vị của từ thông $\\Phi$ trong hệ SI là Weber ($\\text{Wb}$), còn đơn vị cảm ứng từ $B$ là Tesla ($\\text{T}$).`, isTrue: true },
        { label: 'b', text: `Đường sức từ là những đường cong kín hoặc đi ra từ cực Bắc, đi vào cực Nam của nam châm.`, isTrue: true },
        { label: 'c', text: `Dòng điện cảm ứng xuất hiện trong mạch kín bất kì khi từ thông qua mạch đứng yên không đổi.`, isTrue: false },
        { label: 'd', text: `Động cơ điện hoạt động dựa trên tác dụng của lực từ lên khung dây mang dòng điện đặt trong từ trường.`, isTrue: true }
      ],
      essayPrompt: `Phân biệt khái niệm cảm ứng từ $B$ và từ thông $\\Phi$ (công thức, đơn vị SI) và nêu điều kiện xuất hiện dòng điện cảm ứng trong mạch kín.`,
      essayRubric: [
        { step: `Nêu đúng đơn vị $B$ là Tesla (T), $\\Phi = NBS\\cos\\alpha$ đơn vị Weber (Wb)`, points: 1.0 },
        { step: `Nêu điều kiện từ thông qua mạch kín biến thiên theo thời gian`, points: 1.0 }
      ],
      solution: `Cảm ứng từ $B$ có đơn vị Tesla ($\\text{T}$), từ thông có đơn vị Weber ($\\text{Wb}$). Mạng điện dân dụng Việt Nam có tần số $50\\text{ Hz}$.`
    })
  ],

  // LỚP 12 CHƯƠNG 4: VẬT LÍ HẠT NHÂN (GDPT 2018)
  'cap3-hatnhan': [
    (fmtReq) => {
      // Định luật phóng xạ
      const T = pick([8, 12, 16, 20]);
      const k = pick([2, 3, 4]);
      const t = k * T;
      const m0 = pick([40, 80, 120, 160]);
      const mRemain = m0 / 2 ** k;
      const mDecay = m0 - mRemain;
      return makeNumericProblem({
        topicId: 'cap3-hatnhan',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Hạt nhân] Một mẫu chất phóng xạ có chu kì bán rã $T = ${T}\\text{ ngày}$, khối lượng ban đầu $m_0 = ${m0}\\text{ g}$. Sau thời gian $t = ${t}\\text{ ngày}$, khối lượng chất phóng xạ còn lại chưa bị phân rã là:`,
        tfPrompt: `[Vật lí 12 · Hạt nhân] Theo dõi sự phân rã của một mẫu chất phóng xạ có chu kì bán rã $T = ${T}\\text{ ngày}$ và khối lượng ban đầu $m_0 = ${m0}\\text{ g}$ trong thời gian $t = ${t}\\text{ ngày}$. Xác định tính đúng/sai của các nhận định sau:`,
        answer: mRemain,
        unit: 'g',
        decimals: 1,
        distractors: [mDecay, m0 / k, m0 / (2 * k)],
        solution: `Số chu kì bán rã đã trôi qua: $n = \\frac{t}{T} = \\frac{${t}}{${T}} = ${k}$.\nKhối lượng chất phóng xạ còn lại: $m = m_0 \\cdot 2^{-t/T} = ${m0} \\cdot 2^{-${k}} = ${fmtVi(mRemain, 1)}\\text{ g}$.\nKhối lượng đã bị phân rã là $\\Delta m = m_0 - m = ${fmtVi(mDecay, 1)}\\text{ g}$.`,
        tfStatements: [
          { label: 'a', text: `Khoảng thời gian $t = ${t}\\text{ ngày}$ tương ứng với đúng $${k}$ chu kì bán rã.`, isTrue: true },
          { label: 'b', text: `Khối lượng chất phóng xạ còn lại sau $${t}\\text{ ngày}$ là $${fmtVi(mRemain, 1)}\\text{ g}$.`, isTrue: true },
          { label: 'c', text: `Hằng số phóng xạ của chất này là $\\lambda = \\frac{\\ln 2}{T}$.`, isTrue: true },
          { label: 'd', text: `Nếu tăng nhiệt độ của mẫu lên cao hơn, chu kì bán rã $T$ sẽ giảm đi rõ rệt.`, isTrue: false }
        ],
        essayPrompt: `Mẫu chất phóng xạ ban đầu có khối lượng $m_0 = ${m0}\\text{ g}$, chu kì bán rã $T = ${T}\\text{ ngày}$.\na) Tính khối lượng còn lại và khối lượng bị phân rã sau $t = ${t}\\text{ ngày}$.\nb) Tính tỉ số giữa số hạt nhân đã phân rã và số hạt nhân còn lại tại thời điểm đó.`,
        essayRubric: [
          { step: `Tính đúng $m = ${fmtVi(mRemain, 1)}\\text{ g}$ và $\\Delta m = ${fmtVi(mDecay, 1)}\\text{ g}$`, points: 1.0 },
          { step: `Tính đúng tỉ số $\\frac{\\Delta N}{N} = 2^{t/T} - 1 = ${2 ** k - 1}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Cấu trúc hạt nhân & Bán kính hạt nhân R = R0 * A^(1/3)
      const cases = [
        { sym: '\\text{Be}', A: 8, Z: 4, root: 2 },
        { sym: '\\text{Al}', A: 27, Z: 13, root: 3 },
        { sym: '\\text{Cu}', A: 64, Z: 29, root: 4 },
        { sym: '\\text{Te}', A: 125, Z: 52, root: 5 }
      ];
      const item = pick(cases);
      const R_fm = 1.2 * item.root; // 2.4, 3.6, 4.8, 6.0 fm
      const N_neutrons = item.A - item.Z;
      return makeNumericProblem({
        topicId: 'cap3-hatnhan',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Hạt nhân] Hạt nhân $^{${item.A}}_{${item.Z}}${item.sym}$ có bán kính gần đúng được tính theo công thức $R = R_0 A^{1/3}$ với $R_0 = 1{,}2\\text{ fm}$. Bán kính của hạt nhân này bằng:`,
        answer: R_fm,
        unit: 'fm',
        decimals: 1,
        distractors: [1.2 * item.Z, R_fm * 2, 1.2 * item.A],
        solution: `Số khối $A = ${item.A} \\Rightarrow A^{1/3} = ${item.root}$.\nBán kính hạt nhân: $R = 1{,}2 \\cdot ${item.root} = ${fmtVi(R_fm, 1)}\\text{ fm}$.\nSố neutron trong hạt nhân: $N = A - Z = ${item.A} - ${item.Z} = ${N_neutrons}$.`,
        tfStatements: [
          { label: 'a', text: `Hạt nhân $^{${item.A}}_{${item.Z}}${item.sym}$ chứa đúng $${item.Z}$ proton.`, isTrue: true },
          { label: 'b', text: `Số neutron có trong hạt nhân là $N = ${N_neutrons}$.`, isTrue: true },
          { label: 'c', text: `Bán kính của hạt nhân là $R = ${fmtVi(R_fm, 1)}\\text{ fm}$.`, isTrue: true },
          { label: 'd', text: `Mật độ khối lượng của vật chất hạt nhân tăng rất nhanh khi số khối $A$ tăng.`, isTrue: false }
        ],
        essayPrompt: `Cho hạt nhân $^{${item.A}}_{${item.Z}}${item.sym}$ với $R_0 = 1{,}2\\text{ fm}$. Tìm số proton, số neutron, số nucleon và tính bán kính hạt nhân.`,
        essayRubric: [
          { step: `Xác định $Z = ${item.Z}$ proton, $N = ${N_neutrons}$ neutron, $A = ${item.A}$ nucleon`, points: 1.0 },
          { step: `Tính đúng $R = 1{,}2\\cdot ${item.A}^{1/3} = ${fmtVi(R_fm, 1)}\\text{ fm}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Độ hụt khối & Năng lượng liên kết / Năng lượng liên kết riêng
      const nuclides = [
        { sym: '^{4}_{2}\\text{He}', A: 4, Z: 2, m: 4.0015 },
        { sym: '^{12}_{6}\\text{C}', A: 12, Z: 6, m: 12.0 },
        { sym: '^{16}_{8}\\text{O}', A: 16, Z: 8, m: 15.9905 }
      ];
      const nuc = pick(nuclides);
      const mp = 1.0073;
      const mn = 1.0087;
      const dm = roundTo(nuc.Z * mp + (nuc.A - nuc.Z) * mn - nuc.m, 4);
      const Elk = dm * 931.5; // 28.41, 89.42, 128.08 MeV
      const ElkR = Elk / nuc.A;
      return makeNumericProblem({
        topicId: 'cap3-hatnhan',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Hạt nhân] Cho khối lượng của proton là $m_p = 1{,}0073\\text{ u}$, neutron là $m_n = 1{,}0087\\text{ u}$, hạt nhân $${nuc.sym}$ có khối lượng $m = ${fmtVi(nuc.m, 4)}\\text{ u}$. Lấy $1\\text{ u}c^2 = 931{,}5\\text{ MeV}$. Năng lượng liên kết riêng của hạt nhân này xấp xỉ là:`,
        answer: ElkR,
        unit: 'MeV/nucleon',
        decimals: 1,
        distractors: [Elk, ElkR * 2, dm * 931.5 / nuc.Z],
        solution: `Độ hụt khối: $\\Delta m = ${nuc.Z} m_p + ${nuc.A - nuc.Z} m_n - m = ${fmtVi(dm, 4)}\\text{ u}$.\nNăng lượng liên kết: $E_{lk} = \\Delta m \\cdot 931{,}5 \\approx ${fmtVi(Elk, 1)}\\text{ MeV}$.\nNăng lượng liên kết riêng: $\\varepsilon = \\frac{E_{lk}}{A} = \\frac{${fmtVi(Elk, 1)}}{${nuc.A}} \\approx ${fmtVi(ElkR, 1)}\\text{ MeV/nucleon}$.`,
        tfStatements: [
          { label: 'a', text: `Độ hụt khối của hạt nhân $${nuc.sym}$ là $\\Delta m = ${fmtVi(dm, 4)}\\text{ u}$.`, isTrue: true },
          { label: 'b', text: `Năng lượng liên kết của hạt nhân là $E_{lk} \\approx ${fmtVi(Elk, 1)}\\text{ MeV}$.`, isTrue: true },
          { label: 'c', text: `Hạt nhân có năng lượng liên kết càng lớn thì luôn bền vững hơn mọi hạt nhân khác.`, isTrue: false },
          { label: 'd', text: `Năng lượng liên kết riêng của hạt nhân này xấp xỉ $${fmtVi(ElkR, 1)}\\text{ MeV/nucleon}$.`, isTrue: true }
        ],
        essayPrompt: `Tính độ hụt khối, năng lượng liên kết và năng lượng liên kết riêng của hạt nhân $${nuc.sym}$ ($m = ${fmtVi(nuc.m, 4)}\\text{ u}$, $m_p = 1{,}0073\\text{ u}$, $m_n = 1{,}0087\\text{ u}$, $1\\text{ u}c^2 = 931{,}5\\text{ MeV}$).`,
        essayRubric: [
          { step: `Tính đúng $\\Delta m = ${fmtVi(dm, 4)}\\text{ u}$ và $E_{lk} \\approx ${fmtVi(Elk, 1)}\\text{ MeV}$`, points: 1.0 },
          { step: `Tính đúng $\\varepsilon = E_{lk}/A \\approx ${fmtVi(ElkR, 1)}\\text{ MeV/nucleon}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Năng lượng phản ứng hạt nhân (tỏa / thu)
      const reactions = [
        {
          eq: '^{2}_{1}\\text{H} + ^{3}_{1}\\text{H} \\to ^{4}_{2}\\text{He} + ^{1}_{0}\\text{n}',
          desc: 'tổng hợp hạt nhân (nhiệt hạch) D-T',
          mBefore: 2.0136 + 3.0155,
          mAfter: 4.0015 + 1.0087,
          detail: '$m_D = 2{,}0136\\text{ u}$, $m_T = 3{,}0155\\text{ u}$, $m_{\\text{He}} = 4{,}0015\\text{ u}$, $m_n = 1{,}0087\\text{ u}$'
        },
        {
          eq: '^{210}_{84}\\text{Po} \\to ^{4}_{2}\\text{He} + ^{206}_{82}\\text{Pb}',
          desc: 'phóng xạ $\\alpha$ của Polonium',
          mBefore: 209.9828,
          mAfter: 4.0015 + 205.9744,
          detail: '$m_{\\text{Po}} = 209{,}9828\\text{ u}$, $m_{\\text{He}} = 4{,}0015\\text{ u}$, $m_{\\text{Pb}} = 205{,}9744\\text{ u}$'
        }
      ];
      const rx = pick(reactions);
      const dm = roundTo(rx.mBefore - rx.mAfter, 4);
      const dE = dm * 931.5; // 17.6 MeV or 6.43 MeV
      return makeNumericProblem({
        topicId: 'cap3-hatnhan',
        difficulty: 'hard',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Hạt nhân] Xét phản ứng ${rx.desc}: $${rx.eq}$. Biết ${rx.detail} và $1\\text{ u}c^2 = 931{,}5\\text{ MeV}$. Năng lượng tỏa ra của một phản ứng này xấp xỉ bằng:`,
        answer: dE,
        unit: 'MeV',
        decimals: 1,
        distractors: [dE * 2, dE / 2, dm * 100],
        solution: `Độ chênh lệch khối lượng trước và sau phản ứng:\n$\\Delta m = \\sum m_{\\text{trước}} - \\sum m_{\\text{sau}} = ${fmtVi(rx.mBefore, 4)} - ${fmtVi(rx.mAfter, 4)} = ${fmtVi(dm, 4)}\\text{ u} > 0$.\nPhản ứng tỏa năng lượng: $\\Delta E = \\Delta m \\cdot 931{,}5 \\approx ${fmtVi(dE, 1)}\\text{ MeV}$.`,
        tfStatements: [
          { label: 'a', text: `Tổng khối lượng các hạt trước phản ứng lớn hơn tổng khối lượng các hạt sau phản ứng.`, isTrue: true },
          { label: 'b', text: `Đây là phản ứng hạt nhân tỏa năng lượng.`, isTrue: true },
          { label: 'c', text: `Năng lượng tỏa ra của mỗi phản ứng xấp xỉ $${fmtVi(dE, 1)}\\text{ MeV}$.`, isTrue: true },
          { label: 'd', text: `Trong phản ứng hạt nhân, tổng khối lượng nghỉ của các hạt luôn được bảo toàn.`, isTrue: false }
        ],
        essayPrompt: `Xét phản ứng: $${rx.eq}$ với ${rx.detail}, $1\\text{ u}c^2 = 931{,}5\\text{ MeV}$. Phản ứng này tỏa hay thu bao nhiêu năng lượng?`,
        essayRubric: [
          { step: `Tính $\\Delta m = \\sum m_{\\text{trước}} - \\sum m_{\\text{sau}} = ${fmtVi(dm, 4)}\\text{ u} > 0$ nên tỏa năng lượng`, points: 1.0 },
          { step: `Tính $\\Delta E = ${fmtVi(dE, 1)}\\text{ MeV}$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Bảo toàn A, Z & Bản chất tia phóng xạ
      const cases = [
        {
          eq: '^{226}_{88}\\text{Ra} \\to ^{4}_{2}\\text{He} + ^{A}_{Z}\\text{Rn}',
          A: 222,
          Z: 86,
          N: 136,
          ray: 'tia $\\alpha$ (hạt nhân $^{4}_{2}\\text{He}$)'
        },
        {
          eq: '^{238}_{92}\\text{U} \\to ^{4}_{2}\\text{He} + ^{A}_{Z}\\text{Th}',
          A: 234,
          Z: 90,
          N: 144,
          ray: 'tia $\\alpha$ (hạt nhân $^{4}_{2}\\text{He}$)'
        },
        {
          eq: '^{232}_{90}\\text{Th} \\to ^{4}_{2}\\text{He} + ^{A}_{Z}\\text{Ra}',
          A: 228,
          Z: 88,
          N: 140,
          ray: 'tia $\\alpha$ (hạt nhân $^{4}_{2}\\text{He}$)'
        }
      ];
      const item = pick(cases);
      return makeNumericProblem({
        topicId: 'cap3-hatnhan',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Hạt nhân] Cho phương trình phân rã phóng xạ: $${item.eq}$. Số khối $A$ của hạt nhân con tạo thành bằng:`,
        answer: item.A,
        unit: '',
        decimals: 0,
        distractors: [item.Z, item.N, item.A + 4],
        solution: `Áp dụng định luật bảo toàn số khối $A$ và điện tích $Z$:\n$A = ${item.A + 4} - 4 = ${item.A}$; $Z = ${item.Z + 2} - 2 = ${item.Z}$.\nSố neutron của hạt nhân con: $N = A - Z = ${item.N}$.`,
        tfStatements: [
          { label: 'a', text: `Phóng xạ này phát ra ${item.ray}.`, isTrue: true },
          { label: 'b', text: `Số khối của hạt nhân con là $A = ${item.A}$.`, isTrue: true },
          { label: 'c', text: `Điện tích của hạt nhân con là $Z = ${item.Z}$ (chứa $${item.N}$ neutron).`, isTrue: true },
          { label: 'd', text: `Tia $\\alpha$ có khả năng đâm xuyên mạnh nhất và không bị lệch trong điện trường.`, isTrue: false }
        ],
        essayPrompt: `Hoàn chỉnh phương trình phóng xạ $${item.eq}$, xác định số khối $A$, số proton $Z$, số neutron của hạt nhân con và nêu tính chất của tia phóng xạ phát ra.`,
        essayRubric: [
          { step: `Bảo toàn A, Z tìm đúng $A = ${item.A}, Z = ${item.Z}, N = ${item.N}$`, points: 1.0 },
          { step: `Nêu đúng bản chất tia $\\alpha$ mang điện $+2e$, lệch trong điện từ trường, đâm xuyên kém`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Độ phóng xạ & Định tuổi Carbon-14 (theo đơn vị nghìn năm -> ≤ 4 ký tự!)
      const k = pick([1, 2, 3]);
      const ratioStr = k === 1 ? '1/2' : k === 2 ? '1/4' : '1/8';
      const T_kyr = 5.73; // nghìn năm
      const age_kyr = k * T_kyr; // 5.73, 11.46 -> 11.5, 17.19 -> 17.2 nghìn năm
      return makeNumericProblem({
        topicId: 'cap3-hatnhan',
        difficulty: 'hard',
        preferredFormat: fmtReq,
        prompt: `[Vật lí 12 · Hạt nhân] Trong khảo cổ học, người ta đo độ phóng xạ của đồng vị $^{14}_{6}\\text{C}$ trong một mẫu gỗ cổ đại thấy chỉ bằng $\\frac{1}{${2 ** k}}$ độ phóng xạ của mẫu gỗ tươi cùng loại và cùng khối lượng. Biết chu kì bán rã của $^{14}_{6}\\text{C}$ là $T = 5730\\text{ năm}$. Tuổi của mẫu gỗ cổ đại này tính theo đơn vị nghìn năm là:`,
        answer: age_kyr,
        unit: 'nghìn năm',
        decimals: 1,
        distractors: [T_kyr * (2 ** k), age_kyr / 2, T_kyr / k],
        solution: `Độ phóng xạ $H = H_0 \\cdot 2^{-t/T} = \\frac{H_0}{${2 ** k}} = H_0 \\cdot 2^{-${k}} \\Rightarrow \\frac{t}{T} = ${k}$.\nTuổi mẫu gỗ: $t = ${k} \\cdot 5730 = ${k * 5730}\\text{ năm} = ${fmtVi(age_kyr, 2)}\\text{ nghìn năm}$ (làm tròn phần mười: $${fmtVi(age_kyr, 1)}\\text{ nghìn năm}$).`,
        tfStatements: [
          { label: 'a', text: `Tỉ lệ độ phóng xạ $H/H_0 = ${ratioStr}$ cho thấy mẫu đã trải qua $${k}$ chu kì bán rã.`, isTrue: true },
          { label: 'b', text: `Độ phóng xạ của một mẫu chất tỉ lệ thuận với số hạt nhân phóng xạ hiện có ($H = \\lambda N$).`, isTrue: true },
          { label: 'c', text: `Tuổi của mẫu gỗ cổ đại xấp xỉ $${fmtVi(age_kyr, 1)}\\text{ nghìn năm}$.`, isTrue: true },
          { label: 'd', text: `Đơn vị của độ phóng xạ trong hệ SI là $\\text{MeV}$.`, isTrue: false }
        ],
        essayPrompt: `Mẫu gỗ cổ có độ phóng xạ $^{14}\\text{C}$ bằng $${ratioStr}$ mẫu tươi cùng khối lượng ($T = 5730\\text{ năm}$). Tính tuổi mẫu gỗ và viết công thức liên hệ giữa độ phóng xạ $H$ và số hạt nhân $N$.`,
        essayRubric: [
          { step: `Thiết lập $H = H_0 2^{-t/T}$ suy ra $t = ${k}T = ${k * 5730}\\text{ năm}$`, points: 1.25 },
          { step: `Nêu đúng $H = \\lambda N$ với đơn vị Bq (Becquerel)`, points: 0.75 }
        ]
      });
    },
    (fmtReq) => makeConceptualProblem({
      topicId: 'cap3-hatnhan',
      difficulty: 'easy',
      preferredFormat: fmtReq,
      mcqPrompt: `[Vật lí 12 · Hạt nhân] Trong các tia phóng xạ tự nhiên $\\alpha, \\beta^-, \\beta^+, \\gamma$, tia nào có bản chất là sóng điện từ năng lượng cao và không bị lệch trong điện trường, từ trường?`,
      correctChoice: `Tia gamma ($\\gamma$).`,
      wrongChoices: [`Tia alpha ($\\alpha$).`, `Tia beta trừ ($\\beta^-$).`, `Tia beta cộng ($\\beta^+$).`],
      shortPrompt: `[Vật lí 12 · Hạt nhân] Hạt nhân đồng vị dùng trong nhà máy điện hạt nhân $^{235}_{92}\\text{U}$ có số proton bằng bao nhiêu?`,
      shortAnswer: 92,
      shortUnit: '',
      tfPrompt: `[Vật lí 12 · Hạt nhân] Trong nghiên cứu vật lí hạt nhân và phóng xạ tự nhiên ($\\alpha, \\beta^-, \\beta^+, \\gamma$), hãy xác định tính đúng/sai của các nhận định sau:`,
      tfStatements: [
        { label: 'a', text: `Lực hạt nhân là lực tương tác mạnh giữa các nucleon, chỉ tác dụng ở phạm vi kích thước hạt nhân ($\\sim 10^{-15}\\text{ m}$).`, isTrue: true },
        { label: 'b', text: `Tia $\\gamma$ không mang điện nên không bị lệch hướng khi đi qua điện trường hay từ trường.`, isTrue: true },
        { label: 'c', text: `Quá trình phóng xạ có thể tăng tốc hoặc làm chậm lại bằng cách đun nóng hoặc tăng áp suất mẫu chất.`, isTrue: false },
        { label: 'd', text: `Phản ứng nhiệt hạch là sự kết hợp các hạt nhân nhẹ thành hạt nhân nặng hơn và tỏa năng lượng lớn.`, isTrue: true }
      ],
      essayPrompt: `So sánh bản chất, điện tích, khả năng ion hóa và khả năng đâm xuyên của ba loại tia phóng xạ $\\alpha, \\beta, \\gamma$ và nêu một biện pháp an toàn bức xạ.`,
      essayRubric: [
        { step: `So sánh đúng bản chất và điện tích của $\\alpha (+2e)$, $\\beta (\\pm e)$, $\\gamma (0)$`, points: 1.0 },
        { step: `Nêu khả năng đâm xuyên tăng dần $\\alpha < \\beta < \\gamma$ và quy tắc che chắn / khoảng cách / thời gian`, points: 1.0 }
      ],
      solution: `Tia $\\gamma$ là bức xạ điện từ bước sóng rất ngắn (năng lượng cao), không mang điện nên không lệch trong điện từ trường và có khả năng đâm xuyên mạnh nhất. Hạt nhân $^{235}_{92}\\text{U}$ có $Z = 92$ proton.`
    })
  ],

  // CHUYÊN ĐỀ TỰ CHỌN / ÔN HSG (Lớp 12 GDPT 2018)
  'cap3-chuyende': [
    (fmtReq) => {
      const [R, ZL, ZC] = pick([
        [30, 80, 40],
        [60, 100, 20],
        [40, 90, 60]
      ]);
      const Z = Math.sqrt(R * R + (ZL - ZC) ** 2);
      const U = pick([100, 120, 200]);
      const I = U / Z;
      const cosPhi = R / Z;
      const P = U * I * cosPhi;
      return makeNumericProblem({
        topicId: 'cap3-chuyende',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Chuyên đề 12 · Điện XC] Đặt điện áp xoay chiều có giá trị hiệu dụng $U = ${U}\\text{ V}$ vào hai đầu đoạn mạch $RLC$ nối tiếp gồm $R = ${R}\\,\\Omega$, cảm kháng $Z_L = ${ZL}\\,\\Omega$ và dung kháng $Z_C = ${ZC}\\,\\Omega$. Tổng trở của đoạn mạch là:`,
        answer: Z,
        unit: 'Ω',
        decimals: 1,
        distractors: [R + ZL + ZC, R + Math.abs(ZL - ZC), Math.sqrt(R * R + (ZL + ZC) ** 2)],
        solution: `Tổng trở đoạn mạch $RLC$ nối tiếp: $Z = \\sqrt{R^2 + (Z_L - Z_C)^2} = \\sqrt{${R}^2 + (${ZL}-${ZC})^2} = ${fmtVi(Z, 1)}\\,\\Omega$.\nCường độ hiệu dụng: $I = U/Z = ${fmtVi(I)}\\text{ A}$, hệ số công suất $\\cos\\varphi = R/Z = ${fmtVi(cosPhi)}$.`,
        tfStatements: [
          { label: 'a', text: `Tổng trở của đoạn mạch nối tiếp là $Z = ${fmtVi(Z, 1)}\\,\\Omega$.`, isTrue: true },
          { label: 'b', text: `Cường độ dòng điện hiệu dụng trong mạch là $I = ${fmtVi(I)}\\text{ A}$.`, isTrue: true },
          { label: 'c', text: `Mạch đang xảy ra cộng hưởng điện vì $Z_L \\neq Z_C$.`, isTrue: false },
          { label: 'd', text: `Công suất tiêu thụ của đoạn mạch là $P = ${fmtVi(P, 1)}\\text{ W}$.`, isTrue: true }
        ],
        essayPrompt: `Đoạn mạch $RLC$ nối tiếp có $R = ${R}\\,\\Omega$, $Z_L = ${ZL}\\,\\Omega$, $Z_C = ${ZC}\\,\\Omega$ mắc vào điện áp hiệu dụng $U = ${U}\\text{ V}$.\na) Tính tổng trở $Z$, cường độ hiệu dụng $I$ và độ lệch pha $\\varphi$ giữa $u$ và $i$.\nb) Tính công suất tiêu thụ $P$ của mạch và tìm $Z_C'$ để mạch có cộng hưởng.`,
        essayRubric: [
          { step: `Tính đúng $Z = ${fmtVi(Z, 1)}\\,\\Omega$ và $I = ${fmtVi(I)}\\text{ A}$`, points: 1.0 },
          { step: `Tính $P = I^2 R = ${fmtVi(P, 1)}\\text{ W}$ và điều kiện cộng hưởng $Z_C' = Z_L = ${ZL}\\,\\Omega$`, points: 1.0 }
        ]
      });
    },
    (fmtReq) => {
      // Lượng tử ánh sáng: Năng lượng photon & hiệu ứng quang điện
      const lam_um = pick([0.3, 0.4, 0.5]); // um
      const h = 6.625e-34;
      const c = 3e8;
      const eV = 1.6e-19;
      const eps_eV = (h * c) / (lam_um * 1e-6 * eV); // 4.14, 3.11, 2.48 eV
      const A_eV = 2.0;
      const Wdmax = eps_eV - A_eV;
      return makeNumericProblem({
        topicId: 'cap3-chuyende',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Chuyên đề 12 · Lượng tử] Chiếu bức xạ đơn sắc có bước sóng $\\lambda = ${fmtVi(lam_um, 1)}\\,\\mu\\text{m}$ vào catôt của tế bào quang điện có công thoát $A = 2{,}0\\text{ eV}$. Lấy $h = 6{,}625\\times 10^{-34}\\text{ J}\\cdot\\text{s}$, $c = 3\\times 10^8\\text{ m/s}$, $1\\text{ eV} = 1{,}6\\times 10^{-19}\\text{ J}$. Động năng ban đầu cực đại của quang electron bằng:`,
        answer: Wdmax,
        unit: 'eV',
        decimals: 2,
        distractors: [eps_eV, eps_eV + A_eV, Wdmax / 2],
        solution: `Năng lượng mỗi photon: $\\varepsilon = \\frac{hc}{\\lambda} = ${fmtVi(eps_eV, 2)}\\text{ eV}$.\nTheo công thức Einstein: $W_{\\text{đmax}} = \\varepsilon - A = ${fmtVi(eps_eV, 2)} - 2{,}0 = ${fmtVi(Wdmax, 2)}\\text{ eV}$.`,
        tfStatements: [
          { label: 'a', text: `Năng lượng mỗi photon chiếu tới xấp xỉ $\\varepsilon = ${fmtVi(eps_eV, 2)}\\text{ eV}$.`, isTrue: true },
          { label: 'b', text: `Vì $\\varepsilon > A$ nên hiện tượng quang điện ngoài có xảy ra.`, isTrue: true },
          { label: 'c', text: `Động năng ban đầu cực đại của electron quang điện là $${fmtVi(Wdmax, 2)}\\text{ eV}$.`, isTrue: true },
          { label: 'd', text: `Nếu giữ nguyên bước sóng và tăng cường độ chùm sáng thì động năng ban đầu cực đại tăng theo.`, isTrue: false }
        ],
        essayPrompt: `Chiếu bức xạ $\\lambda = ${fmtVi(lam_um, 1)}\\,\\mu\\text{m}$ vào kim loại có công thoát $A = 2{,}0\\text{ eV}$. Tính năng lượng photon, giới hạn quang điện $\\lambda_0$ và động năng cực đại của quang electron.`,
        essayRubric: [
          { step: `Tính $\\varepsilon = ${fmtVi(eps_eV, 2)}\\text{ eV}$ và $\\lambda_0 = hc/A \\approx 0{,}62\\,\\mu\\text{m}$`, points: 1.0 },
          { step: `Tính $W_{\\text{đmax}} = \\varepsilon - A = ${fmtVi(Wdmax, 2)}\\text{ eV}$`, points: 1.0 }
        ]
      });
    }
  ],

  // ---------------- ĐẠI HỌC ----------------
  'dh-co': [
    (fmtReq) => {
      const m = pick([2, 4, 6]);
      const R = pick([0.2, 0.3, 0.5]);
      const I = 0.5 * m * R * R;
      const g = 10;
      const a = (g * 0.5) / 1.5;
      const omega = pick([10, 20]);
      const Krot = 0.5 * I * omega * omega;
      return makeNumericProblem({
        topicId: 'dh-co',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Cơ học Đại cương] Một trụ đặc đồng chất khối lượng $m = ${m}\\text{ kg}$, bán kính $R = ${R}\\text{ m}$ ($I = \\frac{1}{2}mR^2$) lăn không trượt từ trạng thái nghỉ xuống mặt phẳng nghiêng góc $\\alpha = 30^\\circ$ so với phương ngang (lấy $g = 10\\text{ m/s}^2$). Gia tốc khối tâm của trụ bằng:`,
        answer: a,
        unit: 'm/s²',
        decimals: 2,
        distractors: [g * 0.5, (g * 0.5) / 2, g / 1.4],
        solution: `Mô-men quán tính trụ đặc: $I = \\frac{1}{2}mR^2 = ${fmtVi(I, 3)}\\text{ kg}\\cdot\\text{m}^2$.\nVới chuyển động lăn không trượt xuống mặt phẳng nghiêng góc $\\alpha$: $a = \\frac{g\\sin\\alpha}{1 + \\frac{I}{mR^2}} = \\frac{10\\cdot 0,5}{1 + 0,5} = \\frac{10}{3} \\approx ${fmtVi(a)}\\text{ m/s}^2$.`,
        tfStatements: [
          { label: 'a', text: `Mô-men quán tính của trụ đặc đối với trục đối xứng của nó là $I = ${fmtVi(I, 3)}\\text{ kg}\\cdot\\text{m}^2$.`, isTrue: true },
          { label: 'b', text: `Điều kiện lăn không trượt liên hệ vận tốc khối tâm $v$ và tốc độ góc $\\omega$ là $v = \\omega R$.`, isTrue: true },
          { label: 'c', text: `Gia tốc của trụ lăn không trượt bằng gia tốc vật trượt không ma sát $g\\sin\\alpha = 5\\text{ m/s}^2$.`, isTrue: false },
          { label: 'd', text: `Khi trụ quay quanh trục cố định với $\\omega = ${omega}\\text{ rad/s}$, động năng quay là $${fmtVi(Krot)}\\text{ J}$.`, isTrue: true }
        ],
        essayPrompt: `Một trụ đặc đồng chất khối lượng $m = ${m}\\text{ kg}$, bán kính $R = ${R}\\text{ m}$ lăn không trượt từ đỉnh dốc nghiêng góc $\\alpha = 30^\\circ$, chiều dài dốc $L = 6\\text{ m}$, $g = 10\\text{ m/s}^2$.\na) Thiết lập biểu thức gia tốc khối tâm $a$ từ phương trình động lực học vật rắn.\nb) Tính vận tốc khối tâm ở chân dốc và kiểm chứng lại bằng định luật bảo toàn cơ năng.`,
        essayRubric: [
          { step: `Viết hệ $mg\\sin\\alpha - F_{msn} = ma$ và $F_{msn} R = I\\gamma$ với $a = \\gamma R$`, points: 1.0 },
          { step: `Giải đúng $a = \\frac{g\\sin\\alpha}{1,5} \\approx ${fmtVi(a)}\\text{ m/s}^2$`, points: 1.0 },
          { step: `Tính $v = \\sqrt{2aL} = ${fmtVi(Math.sqrt(2 * a * 6))}\\text{ m/s}$ và đối chiếu bảo toàn cơ năng`, points: 1.0 }
        ]
      });
    }
  ],

  'dh-nhiet': [
    (fmtReq) => {
      const T1 = pick([500, 600, 800]);
      const T2 = pick([250, 300, 400]);
      const eta = (1 - T2 / T1) * 100;
      const Q1 = pick([1000, 2000, 4000]);
      const A = Q1 * (1 - T2 / T1);
      return makeNumericProblem({
        topicId: 'dh-nhiet',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Nhiệt động lực học] Một động cơ nhiệt lý tưởng hoạt động theo chu trình Carnot thuận nghịch giữa nguồn nóng ở nhiệt độ $T_1 = ${T1}\\text{ K}$ và nguồn lạnh ở nhiệt độ $T_2 = ${T2}\\text{ K}$. Trong mỗi chu trình, động cơ nhận nhiệt lượng $Q_1 = ${Q1}\\text{ J}$ từ nguồn nóng. Công cơ học có ích sinh ra trong mỗi chu trình là:`,
        answer: A,
        unit: 'J',
        decimals: 0,
        distractors: [Q1 * (T2 / T1), Q1, Q1 * 0.5 + 123],
        solution: `Hiệu suất chu trình Carnot: $\\eta = 1 - \\frac{T_2}{T_1} = 1 - \\frac{${T2}}{${T1}} = ${fmtVi(eta, 1)}\\%$.\nCông sinh ra trong mỗi chu trình: $A = \\eta \\cdot Q_1 = ${fmt(A, 0)}\\text{ J}$.`,
        tfStatements: [
          { label: 'a', text: `Hiệu suất cực đại của động cơ Carnot này là $${fmtVi(eta, 1)}\\%$.`, isTrue: true },
          { label: 'b', text: `Biến thiên Entropy toàn phần của hệ cô lập sau một chu trình Carnot thuận nghịch bằng $0$.`, isTrue: true },
          { label: 'c', text: `Theo định lý Carnot, có thể chế tạo động cơ thực tế làm việc giữa hai nguồn này có hiệu suất lớn hơn $${fmtVi(eta, 1)}\\%$.`, isTrue: false },
          { label: 'd', text: `Nhiệt lượng nhả cho nguồn lạnh mỗi chu trình là $Q_2 = ${fmt(Q1 - A, 0)}\\text{ J}$.`, isTrue: true }
        ],
        essayPrompt: `Một máy nhiệt Carnot nhận $Q_1 = ${Q1}\\text{ J}$ từ nguồn nóng $T_1 = ${T1}\\text{ K}$ và nhả $Q_2$ cho nguồn lạnh $T_2 = ${T2}\\text{ K}$.\na) Tính hiệu suất, công $A$ và nhiệt lượng $Q_2$ nhả cho nguồn lạnh.\nb) Tính độ biến thiên Entropy $\\Delta S_1$ của nguồn nóng, $\\Delta S_2$ của nguồn lạnh và tổng $\\Delta S$ sau mỗi chu trình.`,
        essayRubric: [
          { step: `Tính $\\eta = ${fmtVi(eta, 1)}\\%$, $A = ${fmt(A, 0)}\\text{ J}$, $Q_2 = ${fmt(Q1 - A, 0)}\\text{ J}$`, points: 1.5 },
          { step: `Tính $\\Delta S_1 = -Q_1/T_1$, $\\Delta S_2 = +Q_2/T_2$ và chứng minh $\\Delta S_{\\text{tổng}} = 0$`, points: 1.5 }
        ]
      });
    }
  ],

  'dh-dientu': [
    (fmtReq) => {
      const L_mH = pick([20, 40, 50, 100]);
      const I = pick([2, 3, 4, 5]);
      const W_mJ = 0.5 * (L_mH * 1e-3) * I * I * 1000;
      return makeNumericProblem({
        topicId: 'dh-dientu',
        difficulty: 'easy',
        preferredFormat: fmtReq,
        prompt: `[Điện từ học] Một cuộn cảm có độ tự cảm $L = ${L_mH}\\text{ mH}$ có dòng điện cường độ $I = ${I}\\text{ A}$ chạy qua. Năng lượng từ trường tích lũy trong cuộn cảm là:`,
        answer: W_mJ,
        unit: 'mJ',
        decimals: 0,
        distractors: [W_mJ * 2, L_mH * I, W_mJ / 2],
        solution: `Năng lượng từ trường trong cuộn cảm: $W_L = \\frac{1}{2} L I^2 = 0,5 \\cdot (${L_mH}\\times 10^{-3}) \\cdot ${I}^2 = ${fmtVi(W_mJ / 1000, 4)}\\text{ J} = ${fmt(W_mJ, 0)}\\text{ mJ}$.`,
        tfStatements: [
          { label: 'a', text: `Năng lượng từ trường tích lũy trong cuộn cảm là $${fmt(W_mJ, 0)}\\text{ mJ}$.`, isTrue: true },
          { label: 'b', text: `Mật độ năng lượng từ trường trong chân không tỷ lệ với bình phương cảm ứng từ $w_B = \\frac{B^2}{2\\mu_0}$.`, isTrue: true },
          { label: 'c', text: `Theo phương trình Maxwell-Faraday, từ trường không đổi theo thời gian luôn sinh ra điện trường xoáy.`, isTrue: false },
          { label: 'd', text: `Vectơ Poynting $\\vec{S} = \\frac{1}{\\mu_0} [\\vec{E} \\times \\vec{B}]$ đặc trưng cho mật độ thông lượng năng lượng điện từ.`, isTrue: true }
        ],
        essayPrompt: `Một ống dây dài $l = 0{,}5\\text{ m}$, tiết diện $S = 10\\text{ cm}^2$, gồm $N = 1000$ vòng dây đặt trong không khí ($\\mu_0 = 4\\pi\\times 10^{-7}\\text{ H/m}$), có dòng $I = ${I}\\text{ A}$.\na) Tính độ tự cảm $L$ và cảm ứng từ $B$ trong lòng ống dây.\nb) Tính năng lượng từ trường $W_L$ và mật độ năng lượng từ trường $w_B$.`,
        essayRubric: [
          { step: `Tính $L = \\mu_0 \\frac{N^2 S}{l}$ và $B = \\mu_0 \\frac{N}{l} I$`, points: 1.5 },
          { step: `Tính $W_L = \\frac{1}{2}LI^2$ và đối chiếu $W_L = w_B \\cdot S \\cdot l$`, points: 1.5 }
        ]
      });
    }
  ],

  'dh-quang': [
    (fmtReq) => {
      const I0 = pick([40, 80, 100]);
      const angleDeg = pick([30, 45, 60]);
      const cosVal = Math.cos((angleDeg * Math.PI) / 180);
      const I = I0 * cosVal * cosVal;
      return makeNumericProblem({
        topicId: 'dh-quang',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Quang học Sóng] Chiếu chùm sáng phân cực thẳng có cường độ $I_0 = ${I0}\\text{ W/m}^2$ qua một kính phân cực (kính phân tích) có quang trục hợp với phương phân cực của ánh sáng tới một góc $\\alpha = ${angleDeg}^\\circ$. Theo định luật Malus, cường độ sáng sau kính phân tích là:`,
        answer: I,
        unit: 'W/m²',
        decimals: 1,
        distractors: [I0 * cosVal, I0 * (1 - cosVal * cosVal), I0 / 2],
        solution: `Theo định luật Malus: $I = I_0 \\cos^2\\alpha = ${I0} \\cdot \\cos^2(${angleDeg}^\\circ) = ${fmtVi(I, 1)}\\text{ W/m}^2$.`,
        tfStatements: [
          { label: 'a', text: `Theo định luật Malus, cường độ sáng ló ra khỏi kính phân tích là $I = ${fmtVi(I, 1)}\\text{ W/m}^2$.`, isTrue: true },
          { label: 'b', text: `Nếu góc $\\alpha = 90^\\circ$, ánh sáng bị chắn hoàn toàn ($I = 0$).`, isTrue: true },
          { label: 'c', text: `Nếu ánh sáng tới là ánh sáng tự nhiên cường độ $I_0$, đi qua kính phân cực lý tưởng đầu tiên sẽ còn $I_0/2$.`, isTrue: true },
          { label: 'd', text: `Định luật Malus chứng tỏ ánh sáng là sóng dọc.`, isTrue: false }
        ],
        essayPrompt: `Ánh sáng tự nhiên có cường độ $I_{tn} = ${I0 * 2}\\text{ W/m}^2$ truyền lần lượt qua hai kính phân cực có quang trục hợp với nhau góc $\\alpha = ${angleDeg}^\\circ$. Tính cường độ sáng sau mỗi kính theo định luật Malus.`,
        essayRubric: [
          { step: `Sau kính thứ nhất (ánh sáng tự nhiên thành phân cực thẳng): $I_1 = I_{tn}/2 = ${I0}\\text{ W/m}^2$`, points: 1.0 },
          { step: `Sau kính thứ hai (định luật Malus): $I_2 = I_1 \\cos^2\\alpha = ${fmtVi(I, 1)}\\text{ W/m}^2$`, points: 1.0 }
        ]
      });
    }
  ],

  'dh-luongtu': [
    (fmtReq) => {
      const E1 = pick([2, 3, 4, 5]);
      const n = pick([2, 3, 4]);
      const En = n * n * E1;
      const dE = En - E1;
      return makeNumericProblem({
        topicId: 'dh-luongtu',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Cơ học Lượng tử] Một hạt chuyển động trong giếng thế năng sâu vô hạn một chiều có mức năng lượng cơ bản ($n = 1$) là $E_1 = ${E1}\\text{ eV}$. Khi hạt chuyển từ trạng thái kích thích $n = ${n}$ về trạng thái cơ bản $n = 1$, năng lượng photon phát ra là:`,
        tfPrompt: `[Cơ học Lượng tử] Xét một hạt chuyển động trong giếng thế năng sâu vô hạn một chiều $[0, L]$ có năng lượng cơ bản ($n = 1$) là $E_1 = ${E1}\\text{ eV}$, đang xét trạng thái kích thích bậc $n = ${n}$. Hãy xác định tính đúng/sai của các nhận định sau:`,
        answer: dE,
        unit: 'eV',
        decimals: 0,
        distractors: [n * E1 - E1, En, E1 / (n * n)],
        solution: `Năng lượng các mức dừng trong giếng thế sâu vô hạn 1D: $E_n = n^2 E_1 = ${n}^2 \\cdot ${E1} = ${En}\\text{ eV}$.\nNăng lượng photon phát ra khi chuyển từ $n = ${n}$ về $n = 1$:\n$\\varepsilon = E_${n} - E_1 = ${En} - ${E1} = ${dE}\\text{ eV}$.`,
        tfStatements: [
          { label: 'a', text: `Năng lượng của hạt ở mức $n = ${n}$ là $E_${n} = ${En}\\text{ eV}$.`, isTrue: true },
          { label: 'b', text: `Năng lượng của hạt trong giếng thế vô hạn bị lượng tử hóa gián đoạn.`, isTrue: true },
          { label: 'c', text: `Năng lượng cơ bản $E_1$ của hạt trong giếng thế vô hạn có thể bằng $0$ theo hệ thức bất định Heisenberg.`, isTrue: false },
          { label: 'd', text: `Hàm sóng riêng chuẩn hóa trong giếng $[0, L]$ có dạng $\\psi_n(x) = \\sqrt{\\frac{2}{L}}\\sin\\left(\\frac{n\\pi x}{L}\\right)$.`, isTrue: true }
        ],
        essayPrompt: `Xét electron trong giếng thế sâu vô hạn 1 chiều $[0, L]$ với năng lượng cơ bản $E_1 = ${E1}\\text{ eV}$.\na) Viết phương trình Schrödinger dừng bên trong giếng và nghiệm hàm sóng chuẩn hóa $\\psi_n(x)$.\nb) Tính năng lượng mức $E_${n}$ và năng lượng photon phát ra khi chuyển về trạng thái cơ bản.`,
        essayRubric: [
          { step: `Viết đúng phương trình $-\\frac{\\hbar^2}{2m}\\psi''(x) = E\\psi(x)$ với điều kiện biên $\\psi(0)=\\psi(L)=0$`, points: 1.0 },
          { step: `Suy ra $\\psi_n(x) = \\sqrt{2/L}\\sin(n\\pi x/L)$ và $E_n = n^2 E_1$`, points: 1.0 },
          { step: `Tính đúng $E_${n} = ${En}\\text{ eV}$ và $\\Delta E = ${dE}\\text{ eV}$`, points: 1.0 }
        ]
      });
    }
  ],

  'dh-tuongdoi': [
    (fmtReq) => {
      const beta = pick([0.6, 0.8]);
      const gamma = 1 / Math.sqrt(1 - beta * beta);
      const t0 = pick([4, 6, 10, 12]);
      const dt = gamma * t0;
      const L0 = pick([30, 60, 100]);
      const L = L0 / gamma;
      return makeNumericProblem({
        topicId: 'dh-tuongdoi',
        difficulty: 'medium',
        preferredFormat: fmtReq,
        prompt: `[Thuyết Tương đối Hẹp] Một hạt cơ bản có thời gian sống riêng (khi đứng yên) là $\\tau_0 = ${t0}\\,\\mu\\text{s}$ chuyển động trong phòng thí nghiệm với tốc độ $v = ${beta}c$. Thời gian sống của hạt đo được trong hệ quy chiếu phòng thí nghiệm là:`,
        answer: dt,
        unit: 'μs',
        decimals: 1,
        distractors: [t0 / gamma, t0 * beta, t0],
        solution: `Hệ số Lorentz: $\\gamma = \\frac{1}{\\sqrt{1 - (v/c)^2}} = \\frac{1}{\\sqrt{1 - ${beta}^2}} = ${fmtVi(gamma, 3)}$.\nTheo hiệu ứng giãn thời gian: $\\Delta t = \\gamma \\tau_0 = ${fmtVi(gamma, 3)} \\cdot ${t0} = ${fmtVi(dt, 1)}\\,\\mu\\text{s}$.`,
        tfStatements: [
          { label: 'a', text: `Hệ số Lorentz ứng với $v = ${beta}c$ là $\\gamma = ${fmtVi(gamma, 3)}$.`, isTrue: true },
          { label: 'b', text: `Thời gian sống đo được ở phòng thí nghiệm dài hơn thời gian sống riêng và bằng $${fmtVi(dt, 1)}\\,\\mu\\text{s}$.`, isTrue: true },
          { label: 'c', text: `Một thanh chiều dài riêng $L_0 = ${L0}\\text{ m}$ chuyển động dọc theo trục của nó với tốc độ $${beta}c$ sẽ đo được chiều dài $L = ${fmtVi(L, 1)}\\text{ m}$.`, isTrue: true },
          { label: 'd', text: `Động năng tương đối tính của hạt khối lượng nghỉ $m_0$ luôn tính bằng $\\frac{1}{2}m_0 v^2$ ở mọi tốc độ gần $c$.`, isTrue: false }
        ],
        essayPrompt: `Một tàu vũ trụ có chiều dài riêng $L_0 = ${L0}\\text{ m}$ bay qua Trái Đất với vận tốc $v = ${beta}c$. Một đồng hồ trên tàu tích tắc với chu kỳ riêng $\\tau_0 = ${t0}\\text{ s}$.\na) Tính hệ số Lorentz $\\gamma$.\nb) Người quan sát trên Trái Đất đo được chiều dài tàu và chu kỳ đồng hồ là bao nhiêu?`,
        essayRubric: [
          { step: `Tính đúng $\\gamma = \\frac{1}{\\sqrt{1-${beta}^2}} = ${fmtVi(gamma, 3)}$`, points: 1.0 },
          { step: `Tính đúng co độ dài $L = L_0/\\gamma = ${fmtVi(L, 1)}\\text{ m}$ và giãn thời gian $\\Delta t = \\gamma \\tau_0 = ${fmtVi(dt, 1)}\\text{ s}$`, points: 1.0 }
        ]
      });
    }
  ]
};

// =====================================================================
// PUBLIC GENERATION API
// =====================================================================

export function getTopicsByLevel(levelId) {
  if (!levelId || levelId === 'all') return TOPICS;
  return TOPICS.filter((t) => t.level === levelId);
}

/**
 * Generates a single question for a specific topic, format, and optional generator template index.
 */
export function generateQuestion({ topicId, format = 'mcq', level = 'cap3', templateIndex = null }) {
  let targetTopicId = topicId;
  if (!targetTopicId || targetTopicId === 'all') {
    const candidates = getTopicsByLevel(level);
    targetTopicId = pick(candidates).id;
  }
  const pool = GENERATORS[targetTopicId];
  if (!pool || pool.length === 0) {
    throw new Error(`Không tìm thấy bộ sinh cho chuyên đề: ${targetTopicId}`);
  }
  const fn =
    Number.isInteger(templateIndex) && templateIndex >= 0
      ? pool[templateIndex % pool.length]
      : pick(pool);
  return fn(format);
}

/**
 * Builds the official MOET THPT 2025-2026 topic & section blueprint:
 *  - Phần I: 18 MCQ (0.25đ each = 4.5đ)
 *  - Phần II: 4 TF2025 (1.0đ each = 4.0đ)
 *  - Phần III: 6 Short (0.25đ each = 1.5đ)
 *  - When level === 'cap3' & topicId === 'all': ~85% Grade 12 (4 core chapters) + ~15% Grade 10-11
 */
function buildThptBlueprint(safeCount, level, topicId) {
  let nMcq = 18;
  let nTf = 4;
  let nShort = 6;

  if (safeCount !== 28) {
    nMcq = Math.max(1, Math.round(safeCount * (18 / 28)));
    nTf = safeCount >= 5 ? Math.max(1, Math.round(safeCount * (4 / 28))) : 0;
    nShort = Math.max(0, safeCount - nMcq - nTf);
    while (nMcq + nTf + nShort > safeCount && nMcq > 1) nMcq--;
    while (nMcq + nTf + nShort < safeCount) nMcq++;
  }

  // Topic pools
  let candidateIds;
  if (topicId && topicId !== 'all' && TOPIC_MAP[topicId]) {
    candidateIds = [topicId];
  } else if (level === 'cap3') {
    const g12Core = ['cap3-nhiet12', 'cap3-khi12', 'cap3-dienxc', 'cap3-hatnhan'];
    const g1011 = ['cap3-donghoc', 'cap3-daodong', 'cap3-song', 'cap3-dientu11'];
    // ~85% Grade 12 core + ~15% Grade 10-11 (24 Grade 12 + 4 Grade 10-11 in a 28-question exam)
    const total = nMcq + nTf + nShort;
    const g11Count = Math.max(total >= 14 ? 2 : 0, Math.round(total * 0.14));
    const g12Count = total - g11Count;

    const picked12 = [];
    const shuffled12 = shuffle(g12Core);
    for (let i = 0; i < g12Count; i++) picked12.push(shuffled12[i % shuffled12.length]);

    const picked1011 = [];
    const shuffled1011 = shuffle(g1011);
    for (let i = 0; i < g11Count; i++) picked1011.push(shuffled1011[i % shuffled1011.length]);

    candidateIds = [...picked12, ...picked1011];
  } else {
    const list = getTopicsByLevel(level).map((t) => t.id);
    candidateIds = Array.from({ length: nMcq + nTf + nShort }, (_, i) => list[i % list.length]);
  }

  // Partition candidate topic IDs across Phần I, Phần II, Phần III evenly
  const slots = [];
  const pushSlots = (count, fmtName, section, maxPts) => {
    for (let i = 0; i < count; i++) {
      slots.push({ format: fmtName, section, sectionIndex: i + 1, maxPoints: maxPts });
    }
  };
  pushSlots(nMcq, 'mcq', 1, 0.25);
  pushSlots(nTf, 'tf2025', 2, 1.0);
  pushSlots(nShort, 'short', 3, 0.25);

  if (candidateIds.length === slots.length) {
    // Interleave Grade 12 topics evenly across Phần I, Phần II (one per Grade 12 chapter!), Phần III
    const g12 = candidateIds.filter((id) => id.endsWith('12') || id === 'cap3-dienxc' || id === 'cap3-hatnhan');
    const g1011 = candidateIds.filter((id) => !g12.includes(id));

    if (g12.length >= 4 && nTf === 4 && level === 'cap3' && topicId === 'all') {
      const core4 = shuffle(['cap3-nhiet12', 'cap3-khi12', 'cap3-dienxc', 'cap3-hatnhan']);
      // Phần II: 1 question from each of the 4 Grade 12 core chapters!
      for (let i = 0; i < 4; i++) {
        slots[nMcq + i].topicId = core4[i];
      }
      // Phần III: 4 Grade 12 + 2 Grade 10-11 (or 5 + 1)
      const p3Pool = [...shuffle(core4), ...shuffle(g1011).slice(0, Math.max(0, nShort - 4))];
      for (let i = 0; i < nShort; i++) {
        slots[nMcq + nTf + i].topicId = p3Pool[i % p3Pool.length];
      }
      // Phần I: balanced mix of Grade 12 and remaining Grade 10-11
      const p1Pool = [];
      const rem1011 = shuffle(g1011).slice(0, Math.max(1, nMcq >= 14 ? 2 : 0));
      for (let i = 0; i < nMcq - rem1011.length; i++) p1Pool.push(core4[i % core4.length]);
      p1Pool.push(...rem1011);
      const shuffledP1 = shuffle(p1Pool);
      for (let i = 0; i < nMcq; i++) {
        slots[i].topicId = shuffledP1[i];
      }
      return slots;
    }
  }

  for (let i = 0; i < slots.length; i++) {
    slots[i].topicId = candidateIds[i % candidateIds.length];
  }
  return slots;
}

/**
 * Generates a full Physics Exam with configurable level, topic, count, and format distribution.
 */
export function generateExam({
  title,
  level = 'cap3',
  topicId = 'all',
  format = 'mixed',
  count,
  durationMinutes,
  scoringMode,
  source = 'Tự sinh định kỳ',
  scheduleTag = null
} = {}) {
  const isMoet = format === 'thpt2025';
  const defaultCount = isMoet ? 28 : 10;
  const safeCount = Math.max(1, Math.min(40, Number(count) || defaultCount));
  const candidateTopics =
    topicId && topicId !== 'all' ? [TOPIC_MAP[topicId]].filter(Boolean) : getTopicsByLevel(level);

  const levelMeta = LEVELS.find((l) => l.id === level);
  const questions = [];
  const usedTemplatesByTopic = new Map();

  const pickUnusedTemplateIndex = (tid) => {
    const pool = GENERATORS[tid] || [];
    if (!pool.length) return 0;
    let order = usedTemplatesByTopic.get(tid);
    if (!order || order.length === 0) {
      order = shuffle(pool.map((_, idx) => idx));
    }
    const chosenIdx = order.pop();
    usedTemplatesByTopic.set(tid, order);
    return chosenIdx;
  };

  if (isMoet) {
    const blueprint = buildThptBlueprint(safeCount, level, topicId);
    for (const slot of blueprint) {
      const tmplIdx = pickUnusedTemplateIndex(slot.topicId);
      const q = generateQuestion({
        topicId: slot.topicId,
        format: slot.format,
        level: TOPIC_MAP[slot.topicId]?.level || level,
        templateIndex: tmplIdx
      });
      q.section = slot.section;
      q.sectionIndex = slot.sectionIndex;
      q.maxPoints = slot.maxPoints;
      questions.push(q);
    }
  } else {
    for (let i = 0; i < safeCount; i++) {
      const chosenTopic = candidateTopics[i % candidateTopics.length];
      let qFormat = format;
      if (format === 'mixed') {
        const ratio = i / safeCount;
        if (ratio < 0.5) qFormat = 'mcq';
        else if (ratio < 0.75) qFormat = 'tf2025';
        else if (ratio < 0.9) qFormat = 'short';
        else qFormat = 'essay';
      }
      const tmplIdx = pickUnusedTemplateIndex(chosenTopic.id);
      const q = generateQuestion({
        topicId: chosenTopic.id,
        format: qFormat,
        level: chosenTopic.level,
        templateIndex: tmplIdx
      });
      questions.push(q);
    }
  }

  const defaultDur = durationMinutes || (isMoet && safeCount === 28 ? 50 : Math.max(10, Math.round(safeCount * (isMoet ? 1.8 : 2.5))));
  const topicLabel =
    topicId && topicId !== 'all' && TOPIC_MAP[topicId]
      ? TOPIC_MAP[topicId].name
      : isMoet
        ? 'Chuẩn Bộ GD&ĐT (GDPT 2018)'
        : 'Tổng hợp các chuyên đề';
  const defaultTitle =
    title ||
    (isMoet
      ? `Đề thi thử Chuẩn THPT Quốc gia · ${topicLabel}`
      : `Đề ${level === 'all' ? 'Tổng hợp Cấp 2 → ĐH' : levelMeta?.shortName || level} · ${topicLabel}`);

  return {
    id: uid('exam'),
    title: defaultTitle,
    level,
    topicId,
    format,
    scoringMode: scoringMode || (isMoet ? 'moet2025' : 'standard'),
    durationMinutes: defaultDur,
    createdAt: new Date().toISOString(),
    source,
    scheduleTag,
    questions
  };
}

export const CURATED_WEB_EXAM_SPECS = [
  // 3 Open Teacher Tests
  {
    scheduleTag: 'web-test-ly11-hk1',
    title: 'Kiểm tra định kỳ Vật lí 11 · Dao động, Sóng & Điện trường (GDPT 2018)',
    level: 'cap3',
    topicId: 'cap3-daodong',
    format: 'mixed',
    count: 12,
    durationMinutes: 25,
    source: 'Đề kiểm tra Giáo viên Vux',
    kind: 'test',
    status: 'open',
    createdByRole: 'teacher',
    testConfig: { maxAttempts: 3, allowedClasses: [], accessCode: '', showSolutionsAfterSubmit: true }
  },
  {
    scheduleTag: 'web-test-ly12-nhiet-khi',
    title: 'Kiểm tra giữa kỳ Vật lí 12 · Vật lí Nhiệt & Khí lí tưởng (GDPT 2018)',
    level: 'cap3',
    topicId: 'cap3-nhiet12',
    format: 'mixed',
    count: 12,
    durationMinutes: 25,
    source: 'Đề kiểm tra Giáo viên Vux',
    kind: 'test',
    status: 'open',
    createdByRole: 'teacher',
    testConfig: { maxAttempts: 3, allowedClasses: [], accessCode: '', showSolutionsAfterSubmit: true }
  },
  {
    scheduleTag: 'web-test-thpt2025-01',
    title: 'Thi thử Tốt nghiệp THPT Quốc gia · Đề chính thức số 01 (28 câu · 50 phút)',
    level: 'cap3',
    topicId: 'all',
    format: 'thpt2025',
    count: 28,
    durationMinutes: 50,
    source: 'Đề kiểm tra Chuẩn Bộ GD&ĐT',
    kind: 'test',
    status: 'open',
    createdByRole: 'teacher',
    testConfig: { maxAttempts: 3, allowedClasses: [], accessCode: '', showSolutionsAfterSubmit: true }
  },
  // 9 Curated Practice Exams
  {
    scheduleTag: 'web-prac-thpt2025-02',
    title: 'Đề ôn luyện Tốt nghiệp THPT Quốc gia · Đề số 02 (28 câu · 3 Phần Bộ GD&ĐT)',
    level: 'cap3',
    topicId: 'all',
    format: 'thpt2025',
    count: 28,
    durationMinutes: 50,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-ly12-tutruong',
    title: 'Chuyên đề Vật lí 12 · Từ trường, Cảm ứng điện từ & Điện xoay chiều',
    level: 'cap3',
    topicId: 'cap3-dienxc',
    format: 'mixed',
    count: 12,
    durationMinutes: 30,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-ly12-hatnhan',
    title: 'Chuyên đề Vật lí 12 · Vật lí Hạt nhân & Phóng xạ',
    level: 'cap3',
    topicId: 'cap3-hatnhan',
    format: 'mixed',
    count: 12,
    durationMinutes: 30,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-ly12-khi',
    title: 'Chuyên đề Vật lí 12 · Khí lí tưởng & Phương trình Clapeyron',
    level: 'cap3',
    topicId: 'cap3-khi12',
    format: 'mixed',
    count: 12,
    durationMinutes: 30,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-ly11-dientruong',
    title: 'Chuyên đề Vật lí 11 · Điện trường, Tụ điện & Dòng điện không đổi',
    level: 'cap3',
    topicId: 'cap3-dientu11',
    format: 'mixed',
    count: 12,
    durationMinutes: 30,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-ly11-song',
    title: 'Chuyên đề Vật lí 11 · Sóng cơ, Sóng dừng & Giao thoa ánh sáng',
    level: 'cap3',
    topicId: 'cap3-song',
    format: 'mixed',
    count: 12,
    durationMinutes: 30,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-ly10-donghoc',
    title: 'Chuyên đề Vật lí 10 · Động học, Động lực học & Định luật Bảo toàn',
    level: 'cap3',
    topicId: 'cap3-donghoc',
    format: 'mixed',
    count: 12,
    durationMinutes: 30,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-thcs-chuyen10',
    title: 'Ôn thi vào 10 Chuyên Lý (THCS) · Cơ – Nhiệt – Điện – Quang nâng cao',
    level: 'cap2',
    topicId: 'cap2-chuyen10',
    format: 'mixed',
    count: 12,
    durationMinutes: 30,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  },
  {
    scheduleTag: 'web-prac-daihoc',
    title: 'Vật lý Đại cương & Lượng tử (Đại học) · Maxwell, Lượng tử & Tương đối hẹp',
    level: 'daihoc',
    topicId: 'all',
    format: 'mixed',
    count: 10,
    durationMinutes: 25,
    source: 'Kho đề chuẩn Vux',
    kind: 'practice',
    status: 'published',
    createdByRole: 'system'
  }
];

/**
 * Inserts missing curated exams (preserving existing scheduleTags and ordering).
 */
export function upsertCuratedWebExams(existingExams = [], normalizeExamFn = (e) => e) {
  const existingTags = new Set((existingExams || []).map((e) => e?.scheduleTag).filter(Boolean));
  const added = [];
  for (const spec of CURATED_WEB_EXAM_SPECS) {
    if (existingTags.has(spec.scheduleTag)) continue;
    const raw = generateExam({
      title: spec.title,
      level: spec.level,
      topicId: spec.topicId,
      format: spec.format,
      count: spec.count,
      durationMinutes: spec.durationMinutes,
      source: spec.source,
      scheduleTag: spec.scheduleTag
    });
    const normalized = normalizeExamFn(
      {
        ...raw,
        kind: spec.kind,
        status: spec.status,
        createdByRole: spec.createdByRole,
        testConfig: spec.testConfig
      },
      {
        kind: spec.kind,
        status: spec.status,
        createdBy: null,
        createdByRole: spec.createdByRole,
        testConfig: spec.testConfig
      }
    );
    added.push(normalized);
  }
  return { exams: [...added, ...(existingExams || [])], addedCount: added.length };
}

export const MIN_DAILY_EXAMS = 5;

const VIETNAM_OFFSET_MS = 7 * 3600_000;
const DAILY_CAP3_GRADE12_TOPICS = ['cap3-nhiet12', 'cap3-khi12', 'cap3-dienxc', 'cap3-hatnhan', 'cap3-chuyende'];
const DAILY_CAP3_GRADE10_11_TOPICS = ['cap3-donghoc', 'cap3-daodong', 'cap3-song', 'cap3-dientu11'];
const DAILY_CAP2_TOPICS = ['cap2-co', 'cap2-nhiet', 'cap2-dien', 'cap2-quang', 'cap2-chuyen10'];
const DAILY_DAIHOC_TOPICS = ['dh-co', 'dh-nhiet', 'dh-dientu', 'dh-quang', 'dh-luongtu', 'dh-tuongdoi'];

/**
 * Converts a Date/ISO/timestamp into Vietnam calendar date key YYYY-MM-DD (UTC+7).
 */
export function getVietnamDateKey(input = new Date()) {
  let ms;
  if (input instanceof Date) {
    ms = input.getTime();
  } else if (typeof input === 'number') {
    ms = input;
  } else if (typeof input === 'string' && input.trim()) {
    ms = Date.parse(input);
  } else {
    ms = Date.now();
  }
  if (!Number.isFinite(ms)) ms = Date.now();
  return new Date(ms + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Checks whether an exam counts toward the daily auto-generated quota for a given Vietnam date key.
 */
export function isDailyGeneratedExamForDate(exam, dateKey = getVietnamDateKey()) {
  if (!exam || typeof exam !== 'object') return false;
  const tag = typeof exam.scheduleTag === 'string' ? exam.scheduleTag : '';
  if (/^(seed-|web-)/.test(tag)) return false;
  if (exam.dailyDateKey === dateKey) return true;
  if (tag && (tag.startsWith(`daily_${dateKey}_`) || tag.startsWith(`periodic_${dateKey}`))) {
    return true;
  }
  if (
    exam.createdByRole === 'system' &&
    typeof exam.source === 'string' &&
    /^Tự sinh định kỳ/i.test(exam.source) &&
    exam.createdAt &&
    getVietnamDateKey(exam.createdAt) === dateKey
  ) {
    return true;
  }
  return false;
}

/**
 * Counts how many daily auto-generated exams exist for the given Vietnam date key.
 */
export function countDailyGeneratedExams(exams = [], dateKey = getVietnamDateKey()) {
  if (!Array.isArray(exams)) return 0;
  let total = 0;
  for (const exam of exams) {
    if (isDailyGeneratedExamForDate(exam, dateKey)) total += 1;
  }
  return total;
}

/**
 * Normalizes daily schedule settings while enforcing at least MIN_DAILY_EXAMS (5) per day.
 */
export function clampDailyScheduleConfig(raw = {}) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const minDailyExams = Math.max(
    MIN_DAILY_EXAMS,
    Math.min(20, Math.floor(Number(cfg.minDailyExams) || MIN_DAILY_EXAMS))
  );
  const intervalMinutes = Math.max(1, Math.min(43200, Math.floor(Number(cfg.intervalMinutes) || 1440)));
  const rawPerRun = Math.max(1, Math.min(20, Math.floor(Number(cfg.examsPerRun) || minDailyExams)));
  const preset = cfg.preset || 'daily';
  const examsPerRun = preset === 'daily' || intervalMinutes >= 1440 ? Math.max(minDailyExams, rawPerRun) : rawPerRun;
  return { minDailyExams, examsPerRun, intervalMinutes };
}

/**
 * Generates a diverse batch of physics exams for daily auto-generation.
 */
export function generateDailyExamBatch({
  count = MIN_DAILY_EXAMS,
  schedule = {},
  now = new Date(),
  source = 'Tự sinh định kỳ (Hàng ngày)',
  existingDailyCount = 0
} = {}) {
  const rawDate = now instanceof Date ? now : new Date(now);
  const dNow = Number.isFinite(rawDate.getTime()) ? rawDate : new Date();
  const dateKey = getVietnamDateKey(dNow);
  const batchSize = Math.max(1, Math.min(20, Math.floor(Number(count) || MIN_DAILY_EXAMS)));
  const baseRotate = Math.max(0, Math.floor(Number(schedule?.rotateIndex) || 0));
  const daySeed = Math.max(0, Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000));
  const slotFormat = schedule?.format || 'mixed';
  const slotCount =
    slotFormat === 'thpt2025' ? Number(schedule?.questionCount) || 28 : Number(schedule?.questionCount) || 10;
  const levelMode = schedule?.levelMode || 'rotate';
  const existingBase = Math.max(0, Math.floor(Number(existingDailyCount) || 0));

  const exams = [];
  for (let i = 0; i < batchSize; i++) {
    const seq = existingBase + i + 1;
    let slotLevel = 'cap3';
    let slotTopicId = 'all';

    if (levelMode === 'cap2' || levelMode === 'cap3' || levelMode === 'daihoc') {
      slotLevel = levelMode;
      const pool = ['all', ...getTopicsByLevel(slotLevel).map((t) => t.id)];
      slotTopicId = pool[(daySeed + baseRotate + i) % pool.length];
    } else {
      const slotMod = (existingBase + i) % 5;
      if (slotMod === 0) {
        slotLevel = 'cap3';
        slotTopicId = 'all';
      } else if (slotMod === 1) {
        slotLevel = 'cap3';
        slotTopicId = DAILY_CAP3_GRADE12_TOPICS[(daySeed + baseRotate + i) % DAILY_CAP3_GRADE12_TOPICS.length];
      } else if (slotMod === 2) {
        slotLevel = 'cap3';
        slotTopicId = DAILY_CAP3_GRADE10_11_TOPICS[(daySeed + baseRotate + i) % DAILY_CAP3_GRADE10_11_TOPICS.length];
      } else if (slotMod === 3) {
        slotLevel = 'cap2';
        slotTopicId = DAILY_CAP2_TOPICS[(daySeed + baseRotate + i) % DAILY_CAP2_TOPICS.length];
      } else {
        slotLevel = 'daihoc';
        slotTopicId = DAILY_DAIHOC_TOPICS[(daySeed + baseRotate + i) % DAILY_DAIHOC_TOPICS.length];
      }
    }

    const levelLabel = LEVELS.find((l) => l.id === slotLevel)?.shortName || slotLevel;
    const topicLabel = slotTopicId === 'all' ? 'Tổng hợp chuyên đề' : TOPIC_MAP[slotTopicId]?.name || slotTopicId;
    const title = `Đề ngày ${dateKey} #${seq} · ${levelLabel} — ${topicLabel}`;

    const exam = generateExam({
      title,
      level: slotLevel,
      topicId: slotTopicId,
      format: slotFormat,
      count: slotCount,
      durationMinutes: slotFormat === 'thpt2025' && slotCount === 28 ? 50 : undefined,
      source,
      scheduleTag: `daily_${dateKey}_${seq}_${uid('d')}`
    });
    exam.dailyDateKey = dateKey;
    exam.createdAt = new Date(dNow.getTime() + i).toISOString();
    exams.push(exam);
  }

  return { exams, dateKey, nextRotateIndex: baseRotate + batchSize };
}
