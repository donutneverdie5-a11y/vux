/**
 * Pure Exam Session Logic Module (no DOM dependencies).
 * Runs identically in browser ES modules and Node.js unit tests.
 *
 * Covers:
 *  1) LocalStorage draft autosave payload construction & validation
 *  2) Exam timer / stopwatch state transitions & clock formatting
 *  3) GDPT 2018 MOET 3-part section navigation & post-submit question filtering
 *  4) Pre-submit audit & retry-wrong subset exam generation
 *  5) Library pagination
 */

const SECTION_LABELS = {
  1: 'Phần I',
  2: 'Phần II',
  3: 'Phần III'
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function clampNonNegativeInt(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.floor(num));
}

function normalizeIdList(input) {
  if (!input) return [];
  const list = [];
  const seen = new Set();

  if (typeof input[Symbol.iterator] === 'function' && typeof input !== 'string') {
    for (const item of input) {
      if (item === null || item === undefined) continue;
      const key = String(item).trim();
      if (key && !seen.has(key)) {
        seen.add(key);
        list.push(key);
      }
    }
    return list;
  }

  if (typeof input === 'object') {
    for (const [k, v] of Object.entries(input)) {
      if (v && !FORBIDDEN_KEYS.has(k) && !seen.has(k)) {
        seen.add(k);
        list.push(k);
      }
    }
  }
  return list;
}

function clonePlainValue(val) {
  if (val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.map(clonePlainValue);
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (FORBIDDEN_KEYS.has(k) || v === undefined) continue;
      out[k] = clonePlainValue(v);
    }
    return out;
  }
  return val;
}

function cloneResponses(responses) {
  if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
    return {};
  }
  return clonePlainValue(responses);
}

function isResponseValueAnswered(val) {
  if (val === null || val === undefined) return false;
  if (typeof val === 'number') return Number.isFinite(val) && val >= 0;
  if (typeof val === 'string') return val.trim().length > 0;
  if (typeof val === 'boolean') return true;
  if (typeof val === 'object' && !Array.isArray(val)) {
    if ('selected' in val) {
      return Number.isInteger(val.selected) && val.selected >= 0;
    }
    if ('text' in val || 'selfPoints' in val) {
      const hasText = String(val.text ?? '').trim().length > 0;
      const hasPoints =
        val.selfPoints !== null &&
        val.selfPoints !== undefined &&
        val.selfPoints !== '' &&
        Number.isFinite(Number(val.selfPoints));
      return hasText || hasPoints;
    }
    return Object.values(val).some((v) => typeof v === 'boolean');
  }
  return false;
}

function normalizeTimestamp(updatedAt, fallback = null) {
  if (updatedAt instanceof Date) {
    return Number.isNaN(updatedAt.getTime()) ? fallback : updatedAt.toISOString();
  }
  if (typeof updatedAt === 'number' && Number.isFinite(updatedAt)) {
    const d = new Date(updatedAt);
    return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
  }
  if (typeof updatedAt === 'string' && updatedAt.trim()) {
    return updatedAt.trim();
  }
  return fallback;
}

// =====================================================================
// 1) DRAFT AUTOSAVE
// =====================================================================

/**
 * Returns the localStorage key for an exam's autosaved draft.
 */
export function getDraftStorageKey(examId) {
  const id = examId === null || examId === undefined ? '' : String(examId).trim();
  return `vatly_draft_${id}`;
}

/**
 * Builds a JSON-serializable draft payload from live exam session state.
 */
export function buildDraftPayload({
  examId,
  mode = 'practice',
  responses = {},
  flagged = [],
  revealedSolutions = [],
  activePart = 'all',
  practiceIndex = 0,
  remainingSeconds = 0,
  elapsedSeconds = 0,
  updatedAt
} = {}) {
  const normalizedExamId =
    examId === null || examId === undefined ? '' : String(examId).trim();
  const normalizedMode =
    typeof mode === 'string' && mode.trim() ? mode.trim() : 'practice';
  const normalizedPart =
    activePart === null || activePart === undefined || String(activePart).trim() === ''
      ? 'all'
      : String(activePart).trim();

  return {
    examId: normalizedExamId,
    mode: normalizedMode,
    responses: cloneResponses(responses),
    flagged: normalizeIdList(flagged),
    revealedSolutions: normalizeIdList(revealedSolutions),
    activePart: normalizedPart,
    practiceIndex: clampNonNegativeInt(practiceIndex, 0),
    remainingSeconds: clampNonNegativeInt(remainingSeconds, 0),
    elapsedSeconds: clampNonNegativeInt(elapsedSeconds, 0),
    updatedAt: normalizeTimestamp(updatedAt, new Date().toISOString())
  };
}

/**
 * Parses and validates a stored draft payload (JSON string or object).
 * Returns null when corrupt, missing valid draft data, or mismatched examId.
 */
export function parseDraftPayload(raw, expectedExamId) {
  if (raw === null || raw === undefined) return null;

  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const examId =
    parsed.examId === null || parsed.examId === undefined
      ? ''
      : String(parsed.examId).trim();
  if (!examId) return null;

  if (expectedExamId !== undefined && expectedExamId !== null) {
    if (String(expectedExamId).trim() !== examId) return null;
  }

  if (
    parsed.responses !== undefined &&
    (!parsed.responses || typeof parsed.responses !== 'object' || Array.isArray(parsed.responses))
  ) {
    return null;
  }

  const hasKnownDraftData =
    parsed.responses !== undefined ||
    (typeof parsed.mode === 'string' && parsed.mode.trim().length > 0) ||
    Array.isArray(parsed.flagged) ||
    Array.isArray(parsed.revealedSolutions) ||
    (parsed.remainingSeconds !== undefined &&
      parsed.remainingSeconds !== null &&
      parsed.remainingSeconds !== '' &&
      Number.isFinite(Number(parsed.remainingSeconds))) ||
    (parsed.elapsedSeconds !== undefined &&
      parsed.elapsedSeconds !== null &&
      parsed.elapsedSeconds !== '' &&
      Number.isFinite(Number(parsed.elapsedSeconds)));

  if (!hasKnownDraftData) return null;

  const mode =
    typeof parsed.mode === 'string' && parsed.mode.trim()
      ? parsed.mode.trim()
      : 'practice';
  const responses = cloneResponses(parsed.responses);
  const flagged = normalizeIdList(parsed.flagged);
  const revealedSolutions = normalizeIdList(parsed.revealedSolutions);
  const activePart =
    parsed.activePart === null ||
    parsed.activePart === undefined ||
    String(parsed.activePart).trim() === ''
      ? 'all'
      : String(parsed.activePart).trim();
  const practiceIndex = clampNonNegativeInt(parsed.practiceIndex, 0);
  const remainingSeconds = clampNonNegativeInt(parsed.remainingSeconds, 0);
  const elapsedSeconds = clampNonNegativeInt(parsed.elapsedSeconds, 0);
  const updatedAt = normalizeTimestamp(parsed.updatedAt, null);

  let answeredCount = 0;
  for (const val of Object.values(responses)) {
    if (isResponseValueAnswered(val)) answeredCount++;
  }

  return {
    examId,
    mode,
    responses,
    flagged,
    revealedSolutions,
    activePart,
    practiceIndex,
    remainingSeconds,
    elapsedSeconds,
    updatedAt,
    answeredCount,
    isExpired: mode === 'timed' && remainingSeconds <= 0
  };
}

// =====================================================================
// 2) TIMER & CLOCK
// =====================================================================

/**
 * Computes initial timer/stopwatch state for an exam in 'timed' or 'practice' mode.
 */
export function getInitialExamTiming(exam, mode = 'practice') {
  if (mode !== 'timed') {
    return {
      mode: 'practice',
      totalSeconds: 0,
      remainingSeconds: 0,
      elapsedSeconds: 0
    };
  }

  const safeExam = exam && typeof exam === 'object' ? exam : {};
  const explicitMinutes = Number(safeExam.durationMinutes);
  const qCount = Array.isArray(safeExam.questions) && safeExam.questions.length > 0
    ? safeExam.questions.length
    : 10;
  const durationMinutes =
    Number.isFinite(explicitMinutes) && explicitMinutes > 0
      ? explicitMinutes
      : safeExam.format === 'thpt2025'
        ? 50
        : Math.max(10, qCount * 2);

  const totalSeconds = Math.max(0, Math.round(durationMinutes * 60));
  return {
    mode: 'timed',
    totalSeconds,
    remainingSeconds: totalSeconds,
    elapsedSeconds: 0
  };
}

/**
 * Advances exam timing by 1 second without mutating the input object.
 */
export function tickExamTiming(timing) {
  const safe = timing && typeof timing === 'object' ? timing : {};
  const mode = safe.mode === 'timed' ? 'timed' : 'practice';
  const totalSeconds = clampNonNegativeInt(safe.totalSeconds, 0);
  const elapsedSeconds = clampNonNegativeInt(safe.elapsedSeconds, 0) + 1;

  const remainingSeconds =
    mode === 'timed'
      ? Math.max(0, clampNonNegativeInt(safe.remainingSeconds, 0) - 1)
      : 0;

  return {
    mode,
    totalSeconds,
    remainingSeconds,
    elapsedSeconds,
    isWarning: mode === 'timed' && remainingSeconds > 0 && remainingSeconds <= 300,
    isExpired: mode === 'timed' && remainingSeconds === 0
  };
}

/**
 * Formats seconds as 'MM:SS' or 'H:MM:SS' (when >= 3600s), clamped to >= 0.
 */
export function formatClock(seconds) {
  const total = clampNonNegativeInt(seconds, 0);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

// =====================================================================
// 3) SECTION NAVIGATION & QUESTION FILTERING
// =====================================================================

/**
 * Resolves the MOET section number (1, 2, 3, ...) of a question.
 */
export function getQuestionSection(q) {
  if (!q || typeof q !== 'object') return 1;
  const explicit = Number(q.section);
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  if (q.format === 'tf2025') return 2;
  if (q.format === 'short') return 3;
  return 1;
}

/**
 * Builds section navigation tabs with answered progress, or [] for single-part exams.
 */
export function getExamPartTabs(exam, isAnsweredFn) {
  const questions = Array.isArray(exam?.questions) ? exam.questions : [];
  if (questions.length === 0) return [];

  const checkAnswered = typeof isAnsweredFn === 'function' ? isAnsweredFn : () => false;
  const statsBySection = new Map();
  let totalDone = 0;
  let hasExplicitSection = false;

  questions.forEach((q, idx) => {
    if (q && Number.isInteger(Number(q.section)) && Number(q.section) > 0) {
      hasExplicitSection = true;
    }
    const sec = getQuestionSection(q);
    const done = Boolean(checkAnswered(q, idx));
    if (done) totalDone++;

    let entry = statsBySection.get(sec);
    if (!entry) {
      entry = { total: 0, done: 0 };
      statsBySection.set(sec, entry);
    }
    entry.total++;
    if (done) entry.done++;
  });

  const isMultiPart =
    statsBySection.size >= 2 ||
    exam?.format === 'thpt2025' ||
    hasExplicitSection;

  if (!isMultiPart) return [];

  const tabs = [
    {
      key: 'all',
      label: 'Tất cả',
      total: questions.length,
      done: totalDone
    }
  ];

  const sortedSections = [...statsBySection.keys()].sort((a, b) => a - b);
  for (const sec of sortedSections) {
    const stat = statsBySection.get(sec);
    tabs.push({
      key: String(sec),
      label: SECTION_LABELS[sec] || `Phần ${sec}`,
      total: stat.total,
      done: stat.done
    });
  }

  return tabs;
}

/**
 * Filters questions by active MOET part tab and post-submission result status.
 */
export function filterQuestionsForView(
  questions,
  { partTab = 'all', resultFilter = 'all', resultMap = {}, hasMoetSections = false } = {}
) {
  if (!Array.isArray(questions) || questions.length === 0) return [];

  const normalizedPart =
    partTab === null || partTab === undefined || String(partTab).trim() === ''
      ? 'all'
      : String(partTab).trim();
  const normalizedResult =
    resultFilter === null || resultFilter === undefined || String(resultFilter).trim() === ''
      ? 'all'
      : String(resultFilter).trim();

  // Keep parameter explicitly acknowledged while always honoring an explicit partTab filter.
  void hasMoetSections;

  const getDetail = (qId) => {
    if (!resultMap) return undefined;
    return resultMap instanceof Map ? resultMap.get(qId) : resultMap[qId];
  };

  return questions.filter((q) => {
    if (!q || typeof q !== 'object') return false;

    if (normalizedPart !== 'all') {
      if (String(getQuestionSection(q)) !== normalizedPart) {
        return false;
      }
    }

    if (normalizedResult === 'wrong') {
      const status = getDetail(q.id)?.status;
      return status === 'wrong' || status === 'partial';
    }

    if (normalizedResult === 'unanswered') {
      const status = getDetail(q.id)?.status;
      return status === 'unanswered';
    }

    return true;
  });
}

// =====================================================================
// 4) PRE-SUBMIT AUDIT & RETRY WRONG SUBSET
// =====================================================================

function toFlaggedSet(flaggedSet) {
  if (!flaggedSet) return new Set();
  if (flaggedSet instanceof Set) return flaggedSet;
  return new Set(normalizeIdList(flaggedSet));
}

/**
 * Audits unanswered and flagged questions before final submission.
 */
export function auditBeforeSubmit(exam, isAnsweredFn, flaggedSet) {
  const questions = Array.isArray(exam?.questions) ? exam.questions : [];
  if (questions.length === 0) {
    return { total: 0, answeredCount: 0, unanswered: [], flagged: [] };
  }

  const checkAnswered = typeof isAnsweredFn === 'function' ? isAnsweredFn : () => false;
  const flaggedLookup = toFlaggedSet(flaggedSet);

  const sectionsPresent = new Set(questions.map((q) => getQuestionSection(q)));
  const hasExplicitSections =
    exam?.format === 'thpt2025' || questions.some((q) => Boolean(q?.section));
  const hasPerSectionIndex = questions.some(
    (q) => Number.isInteger(Number(q?.sectionIndex)) && Number(q.sectionIndex) > 0
  );
  const useSectionPrefix =
    sectionsPresent.size >= 2 && (hasExplicitSections || hasPerSectionIndex);

  const unanswered = [];
  const flagged = [];
  let answeredCount = 0;

  questions.forEach((q, idx) => {
    if (!q || typeof q !== 'object') return;
    const sec = getQuestionSection(q);
    const num = Number.isInteger(Number(q.sectionIndex)) && Number(q.sectionIndex) > 0
      ? Number(q.sectionIndex)
      : idx + 1;
    const label = useSectionPrefix ? `P${sec} · Câu ${num}` : `Câu ${num}`;
    const item = { id: q.id, label, index: idx };

    if (checkAnswered(q, idx)) {
      answeredCount++;
    } else {
      unanswered.push(item);
    }

    if (flaggedLookup.has(q.id)) {
      flagged.push({ ...item });
    }
  });

  return {
    total: questions.length,
    answeredCount,
    unanswered,
    flagged
  };
}

/**
 * Builds a subset exam containing only non-correct (wrong, partial, unanswered) questions.
 * Returns null if all questions were answered correctly or inputs are invalid.
 */
export function buildRetryWrongExam(exam, attemptDetails) {
  const questions = Array.isArray(exam?.questions) ? exam.questions : [];
  const details = Array.isArray(attemptDetails)
    ? attemptDetails
    : Array.isArray(attemptDetails?.details)
      ? attemptDetails.details
      : [];

  if (questions.length === 0 || details.length === 0) return null;

  const detailById = new Map();
  for (const d of details) {
    if (!d || typeof d !== 'object') continue;
    const qId = d.questionId ?? d.id;
    if (qId !== undefined && qId !== null) {
      detailById.set(qId, d);
    }
  }

  const wrongQuestions = [];
  for (const q of questions) {
    if (!q || typeof q !== 'object') continue;
    const detail = detailById.get(q.id);
    if (detail && detail.status !== 'correct') {
      wrongQuestions.push(clonePlainValue(q));
    }
  }

  if (wrongQuestions.length === 0) return null;

  const scoringMode =
    exam.scoringMode || (exam.format === 'thpt2025' ? 'moet2025' : 'standard');
  const examTitle = exam.title || 'Đề Vật lý';

  return {
    id: `retry_${exam.id || 'exam'}_${Date.now().toString(36)}`,
    title: `Làm lại câu chưa đúng · ${examTitle}`,
    level: exam.level,
    topicId: exam.topicId,
    format: exam.format,
    scoringMode,
    durationMinutes: Math.max(5, Math.round(wrongQuestions.length * 2)),
    createdAt: new Date().toISOString(),
    source: 'Ôn lại câu sai',
    isRetrySubset: true,
    questions: wrongQuestions
  };
}

// =====================================================================
// 5) LIBRARY PAGINATION
// =====================================================================

/**
 * Paginates an array safely, clamping page bounds and handling empty arrays.
 */
export function paginateItems(items, page = 1, pageSize = 10) {
  const safeList = Array.isArray(items) ? items : [];
  const totalItems = safeList.length;

  const rawSize = Number(pageSize);
  const safePageSize =
    pageSize === undefined || pageSize === null
      ? 10
      : Number.isFinite(rawSize)
        ? Math.max(1, Math.floor(rawSize))
        : 10;

  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const rawPage = Number(page);
  const safePage = Number.isFinite(rawPage)
    ? Math.min(totalPages, Math.max(1, Math.floor(rawPage)))
    : 1;

  if (totalItems === 0) {
    return {
      items: [],
      page: 1,
      totalPages: 1,
      totalItems: 0,
      startIndex: 0,
      endIndex: 0
    };
  }

  const startIndex = (safePage - 1) * safePageSize;
  const endIndex = Math.min(totalItems, startIndex + safePageSize);

  return {
    items: safeList.slice(startIndex, endIndex),
    page: safePage,
    totalPages,
    totalItems,
    startIndex,
    endIndex
  };
}
