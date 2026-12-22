/**
 * Physics Exam Grader & Analytics Engine.
 * Supports MCQ, True/False 2025 (4 statements partial credit), Short numeric answers, and Essay self-rubric.
 * Supports official MOET 2025-2026 THPT weights (Phần I: 0.25đ, Phần II: 1.0đ, Phần III: 0.25đ).
 */

function roundTo(num, decimals = 2) {
  const f = 10 ** decimals;
  return Math.round((num + Number.EPSILON) * f) / f;
}

export function parseNumericInput(raw) {
  if (raw === null || raw === undefined) return NaN;
  const normalized = String(raw)
    .trim()
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/^-\s+/, '-')
    .replace(/,/g, '.');
  const m = normalized.match(/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
  if (!m) {
    const fallback = normalized.match(/[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
    if (!fallback || /^[A-Za-zÀ-ỹ]/.test(normalized)) return NaN;
    const val = Number(fallback[0]);
    return Number.isFinite(val) ? val : NaN;
  }
  const val = Number(m[0]);
  return Number.isFinite(val) ? val : NaN;
}

export function getQuestionMaxPoints(question, context = {}) {
  if (question.format === 'essay') return Number(question.maxPoints) || 2;
  if (Number.isFinite(question.maxPoints) && question.maxPoints > 0) {
    return question.maxPoints;
  }
  if (context.scoringMode === 'moet2025') {
    if (question.format === 'mcq') return 0.25;
    if (question.format === 'tf2025') return 1.0;
    if (question.format === 'short') return 0.25;
  }
  return 1;
}

export function gradeQuestion(question, userResponse, context = {}) {
  const fmt = question.format;
  const maxPoints = getQuestionMaxPoints(question, context);

  if (fmt === 'mcq') {
    const picked = typeof userResponse === 'number' ? userResponse : Number(userResponse?.selected);
    const hasAnswer = Number.isInteger(picked) && picked >= 0;
    const isCorrect = hasAnswer && picked === question.answerIndex;
    return {
      questionId: question.id,
      format: fmt,
      earned: isCorrect ? maxPoints : 0,
      max: maxPoints,
      isCorrect,
      status: !hasAnswer ? 'unanswered' : isCorrect ? 'correct' : 'wrong'
    };
  }

  if (fmt === 'tf2025') {
    const statements = question.statements || [];
    const ansObj = userResponse && typeof userResponse === 'object' ? userResponse : {};
    let correctSubCount = 0;
    let answeredSubCount = 0;

    for (const st of statements) {
      const val = ansObj[st.label];
      if (typeof val === 'boolean') {
        answeredSubCount++;
        if (val === st.isTrue) correctSubCount++;
      }
    }

    // Official 2025-2026 MOET Vietnamese Exam partial credit table (per 1.0pt TF question)
    const table = { 0: 0, 1: 0.1, 2: 0.25, 3: 0.5, 4: 1.0 };
    const ratio = answeredSubCount === 0 ? 0 : (table[correctSubCount] ?? roundTo(correctSubCount / Math.max(statements.length, 1), 2));
    const earned = roundTo(ratio * maxPoints, 3);
    return {
      questionId: question.id,
      format: fmt,
      earned,
      max: maxPoints,
      correctSubCount,
      totalSubs: statements.length,
      isCorrect: correctSubCount === statements.length && statements.length > 0,
      status:
        answeredSubCount === 0
          ? 'unanswered'
          : correctSubCount === statements.length
            ? 'correct'
            : correctSubCount > 0
              ? 'partial'
              : 'wrong'
    };
  }

  if (fmt === 'short') {
    const raw = typeof userResponse === 'object' ? userResponse?.text : userResponse;
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return { questionId: question.id, format: fmt, earned: 0, max: maxPoints, isCorrect: false, status: 'unanswered' };
    }
    const num = parseNumericInput(raw);
    if (!Number.isFinite(num)) {
      return { questionId: question.id, format: fmt, earned: 0, max: maxPoints, isCorrect: false, status: 'wrong' };
    }
    const tol = question.tolerance ?? Math.max(Math.abs(question.answerValue) * 0.025, 0.05);
    const isCorrect = Math.abs(num - question.answerValue) <= tol;
    return {
      questionId: question.id,
      format: fmt,
      earned: isCorrect ? maxPoints : 0,
      max: maxPoints,
      parsedValue: num,
      isCorrect,
      status: isCorrect ? 'correct' : 'wrong'
    };
  }

  if (fmt === 'essay') {
    const selfPoints = Number(userResponse?.selfPoints);
    const text = String(userResponse?.text || '').trim();
    const earned = Number.isFinite(selfPoints) ? Math.max(0, Math.min(maxPoints, selfPoints)) : 0;
    return {
      questionId: question.id,
      format: fmt,
      earned: roundTo(earned, 2),
      max: maxPoints,
      isCorrect: earned >= maxPoints * 0.8,
      status: !text && !Number.isFinite(selfPoints) ? 'unanswered' : earned >= maxPoints * 0.8 ? 'correct' : earned > 0 ? 'partial' : 'wrong'
    };
  }

  return { questionId: question.id, format: fmt, earned: 0, max: maxPoints, isCorrect: false, status: 'unanswered' };
}

export function gradeExam(exam, responses = {}) {
  const scoringMode = exam.scoringMode || (exam.format === 'thpt2025' ? 'moet2025' : 'standard');
  const details = [];
  let earnedTotal = 0;
  let maxTotal = 0;
  const byTopic = {};
  const byLevel = {};
  const bySection = {};
  const byDifficulty = {};

  const sectionLabels = {
    mcq: 'Phần I · Nhiều lựa chọn',
    tf2025: 'Phần II · Đúng / Sai',
    short: 'Phần III · Trả lời ngắn',
    essay: 'Tự luận'
  };
  const diffLabels = {
    easy: 'Nhận biết',
    medium: 'Thông hiểu',
    hard: 'Vận dụng'
  };

  for (const q of exam.questions || []) {
    const res = gradeQuestion(q, responses[q.id], { scoringMode });
    details.push(res);
    earnedTotal += res.earned;
    maxTotal += res.max;

    if (!byTopic[q.topicId]) {
      byTopic[q.topicId] = { topicId: q.topicId, topicName: q.topicName, level: q.level, earned: 0, max: 0, count: 0 };
    }
    byTopic[q.topicId].earned += res.earned;
    byTopic[q.topicId].max += res.max;
    byTopic[q.topicId].count += 1;

    if (!byLevel[q.level]) {
      byLevel[q.level] = { level: q.level, earned: 0, max: 0, count: 0 };
    }
    byLevel[q.level].earned += res.earned;
    byLevel[q.level].max += res.max;
    byLevel[q.level].count += 1;

    const secKey = q.format || 'mcq';
    if (!bySection[secKey]) {
      bySection[secKey] = { format: secKey, label: sectionLabels[secKey] || secKey, earned: 0, max: 0, count: 0, correctCount: 0 };
    }
    bySection[secKey].earned += res.earned;
    bySection[secKey].max += res.max;
    bySection[secKey].count += 1;
    if (res.isCorrect) bySection[secKey].correctCount += 1;

    const diffKey = q.difficulty || 'medium';
    if (!byDifficulty[diffKey]) {
      byDifficulty[diffKey] = { difficulty: diffKey, label: diffLabels[diffKey] || diffKey, earned: 0, max: 0, count: 0 };
    }
    byDifficulty[diffKey].earned += res.earned;
    byDifficulty[diffKey].max += res.max;
    byDifficulty[diffKey].count += 1;
  }

  const score10 = maxTotal > 0 ? roundTo((earnedTotal / maxTotal) * 10, 2) : 0;
  const accuracy = maxTotal > 0 ? roundTo((earnedTotal / maxTotal) * 100, 1) : 0;

  for (const grp of [byTopic, byLevel, bySection, byDifficulty]) {
    for (const item of Object.values(grp)) {
      item.earned = roundTo(item.earned, 2);
      item.max = roundTo(item.max, 2);
      item.percent = item.max > 0 ? roundTo((item.earned / item.max) * 100, 1) : 0;
    }
  }

  return {
    examId: exam.id,
    examTitle: exam.title,
    level: exam.level,
    scoringMode,
    earnedTotal: roundTo(earnedTotal, 2),
    maxTotal: roundTo(maxTotal, 2),
    score10,
    accuracy,
    details,
    byTopic,
    byLevel,
    bySection,
    byDifficulty
  };
}

/**
 * Aggregates cognitive-level stats across all saved attempts.
 */
export function computeDifficultyStats(attempts = []) {
  const agg = {};
  for (const att of attempts) {
    for (const [k, item] of Object.entries(att.byDifficulty || {})) {
      if (!agg[k]) {
        agg[k] = { difficulty: k, label: item.label || k, earned: 0, max: 0, count: 0 };
      }
      agg[k].earned += Number(item.earned) || 0;
      agg[k].max += Number(item.max) || 0;
      agg[k].count += Number(item.count) || 0;
    }
  }
  const order = { easy: 0, medium: 1, hard: 2 };
  return Object.values(agg)
    .map((d) => ({
      ...d,
      earned: roundTo(d.earned, 2),
      max: roundTo(d.max, 2),
      percent: d.max > 0 ? roundTo((d.earned / d.max) * 100, 1) : 0
    }))
    .sort((a, b) => (order[a.difficulty] ?? 9) - (order[b.difficulty] ?? 9));
}

/**
 * Aggregates weakness analytics across all saved attempts.
 */
export function computeTopicStats(attempts = []) {
  const agg = {};
  for (const att of attempts) {
    const map = att.byTopic || {};
    for (const [topicId, item] of Object.entries(map)) {
      if (!agg[topicId]) {
        agg[topicId] = {
          topicId,
          topicName: item.topicName || topicId,
          level: item.level || 'cap3',
          earned: 0,
          max: 0,
          attempts: 0
        };
      }
      agg[topicId].earned += Number(item.earned) || 0;
      agg[topicId].max += Number(item.max) || 0;
      agg[topicId].attempts += Number(item.count) || 1;
    }
  }
  return Object.values(agg)
    .map((t) => ({
      ...t,
      earned: roundTo(t.earned, 2),
      max: roundTo(t.max, 2),
      percent: t.max > 0 ? roundTo((t.earned / t.max) * 100, 1) : 0
    }))
    .sort((a, b) => a.percent - b.percent);
}
