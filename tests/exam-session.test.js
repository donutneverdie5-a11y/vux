import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDraftStorageKey,
  buildDraftPayload,
  parseDraftPayload,
  getInitialExamTiming,
  tickExamTiming,
  formatClock,
  getQuestionSection,
  getExamPartTabs,
  filterQuestionsForView,
  auditBeforeSubmit,
  buildRetryWrongExam,
  paginateItems
} from '../public/exam-session.js';
import { generateExam } from '../public/physics-engine.js';
import { gradeExam } from '../public/exam-grader.js';

// =====================================================================
// 1) DRAFT AUTOSAVE
// =====================================================================

test('Draft autosave: getDraftStorageKey, buildDraftPayload & round-trip parseDraftPayload', () => {
  assert.equal(getDraftStorageKey('exam_123'), 'vatly_draft_exam_123');
  assert.equal(getDraftStorageKey(''), 'vatly_draft_');

  const sourceResponses = {
    q_mcq: 0, // option A (index 0 must count as answered!)
    q_tf: { a: true, b: false },
    q_short: '12,5',
    q_short_zero: '0',
    q_essay: { text: 'Áp dụng định luật bảo toàn cơ năng', selfPoints: 1.5 },
    q_cleared_short: '   ',
    q_empty_tf: {},
    q_empty_essay: { text: '', selfPoints: undefined }
  };
  const flaggedSet = new Set(['q_tf', 'q_short']);
  const revealedSet = new Set(['q_mcq']);

  const payload = buildDraftPayload({
    examId: 'exam_123',
    mode: 'timed',
    responses: sourceResponses,
    flagged: flaggedSet,
    revealedSolutions: revealedSet,
    activePart: '2',
    practiceIndex: 4,
    remainingSeconds: 1850,
    elapsedSeconds: 1150,
    updatedAt: '2026-12-15T01:00:00.000Z'
  });

  // Mutating original inputs must not mutate built payload
  sourceResponses.q_tf.c = true;
  flaggedSet.add('q_mcq');

  assert.deepEqual(payload.flagged, ['q_tf', 'q_short']);
  assert.deepEqual(payload.revealedSolutions, ['q_mcq']);
  assert.equal(payload.responses.q_tf.c, undefined);
  assert.equal(payload.activePart, '2');
  assert.equal(payload.practiceIndex, 4);

  const parsed = parseDraftPayload(JSON.stringify(payload), 'exam_123');
  assert.ok(parsed);
  assert.equal(parsed.examId, 'exam_123');
  assert.equal(parsed.mode, 'timed');
  assert.equal(parsed.answeredCount, 5); // q_mcq, q_tf, q_short, q_short_zero, q_essay
  assert.equal(parsed.isExpired, false);
  assert.equal(parsed.remainingSeconds, 1850);
  assert.equal(parsed.elapsedSeconds, 1150);
  assert.deepEqual(parsed.flagged, ['q_tf', 'q_short']);
  assert.deepEqual(parsed.revealedSolutions, ['q_mcq']);
  assert.equal(parsed.updatedAt, '2026-12-15T01:00:00.000Z');
});

test('parseDraftPayload rejects corrupt JSON, empty payloads, mismatched examId, and detects expired timed drafts', () => {
  // Corrupt / empty / non-object
  assert.equal(parseDraftPayload(null, 'ex1'), null);
  assert.equal(parseDraftPayload(undefined, 'ex1'), null);
  assert.equal(parseDraftPayload('', 'ex1'), null);
  assert.equal(parseDraftPayload('   ', 'ex1'), null);
  assert.equal(parseDraftPayload('{bad json', 'ex1'), null);
  assert.equal(parseDraftPayload('null', 'ex1'), null);
  assert.equal(parseDraftPayload('[]', 'ex1'), null);
  assert.equal(parseDraftPayload('"string"', 'ex1'), null);
  assert.equal(parseDraftPayload('{}', 'ex1'), null);
  assert.equal(parseDraftPayload(JSON.stringify({ examId: 'ex1' }), 'ex1'), null);
  assert.equal(parseDraftPayload(JSON.stringify({ examId: 'ex1', responses: 'bad' }), 'ex1'), null);
  assert.equal(parseDraftPayload(JSON.stringify({ examId: 'ex1', responses: [] }), 'ex1'), null);

  // Wrong exam ID
  const validForEx1 = JSON.stringify(
    buildDraftPayload({ examId: 'ex1', mode: 'practice', responses: { q1: 2 } })
  );
  assert.equal(parseDraftPayload(validForEx1, 'ex2'), null);
  assert.equal(parseDraftPayload(validForEx1, ''), null);

  // Expired timed draft (0 seconds left, even with 0 answered)
  const expiredTimed = JSON.stringify(
    buildDraftPayload({
      examId: 'ex1',
      mode: 'timed',
      responses: {},
      remainingSeconds: 0,
      elapsedSeconds: 3000
    })
  );
  const parsedExpired = parseDraftPayload(expiredTimed, 'ex1');
  assert.ok(parsedExpired);
  assert.equal(parsedExpired.answeredCount, 0);
  assert.equal(parsedExpired.isExpired, true);

  // Negative remainingSeconds in raw payload clamps to 0 and marks expired in timed mode
  const negativeTimed = JSON.stringify({
    examId: 'ex1',
    mode: 'timed',
    responses: { q1: 1 },
    remainingSeconds: -25,
    elapsedSeconds: 3025
  });
  const parsedNegative = parseDraftPayload(negativeTimed, 'ex1');
  assert.equal(parsedNegative.remainingSeconds, 0);
  assert.equal(parsedNegative.isExpired, true);
  assert.equal(parsedNegative.answeredCount, 1);

  // Practice mode with remainingSeconds === 0 is NOT expired
  const practiceZero = JSON.stringify(
    buildDraftPayload({
      examId: 'ex1',
      mode: 'practice',
      responses: { q1: 1 },
      remainingSeconds: 0,
      elapsedSeconds: 420
    })
  );
  const parsedPractice = parseDraftPayload(practiceZero, 'ex1');
  assert.equal(parsedPractice.isExpired, false);
});

// =====================================================================
// 2) TIMER & CLOCK
// =====================================================================

test('getInitialExamTiming computes practice and timed durations accurately', () => {
  const thptExam = generateExam({ level: 'cap3', format: 'thpt2025' });

  assert.deepEqual(getInitialExamTiming(thptExam, 'practice'), {
    mode: 'practice',
    totalSeconds: 0,
    remainingSeconds: 0,
    elapsedSeconds: 0
  });

  assert.deepEqual(getInitialExamTiming(thptExam, 'timed'), {
    mode: 'timed',
    totalSeconds: 3000,
    remainingSeconds: 3000,
    elapsedSeconds: 0
  });

  // Fallback when durationMinutes is absent
  assert.deepEqual(getInitialExamTiming({ format: 'thpt2025', questions: [] }, 'timed'), {
    mode: 'timed',
    totalSeconds: 50 * 60,
    remainingSeconds: 50 * 60,
    elapsedSeconds: 0
  });

  assert.deepEqual(
    getInitialExamTiming({ format: 'mixed', questions: new Array(12).fill({}) }, 'timed'),
    {
      mode: 'timed',
      totalSeconds: 24 * 60,
      remainingSeconds: 24 * 60,
      elapsedSeconds: 0
    }
  );

  // Minimum 10 minutes fallback for small non-thpt exams
  assert.deepEqual(
    getInitialExamTiming({ format: 'mcq', questions: [{}, {}, {}] }, 'timed'),
    {
      mode: 'timed',
      totalSeconds: 10 * 60,
      remainingSeconds: 10 * 60,
      elapsedSeconds: 0
    }
  );
});

test('tickExamTiming handles immutability, 5-minute warning, 0-second expiry, and practice stopwatch', () => {
  // Timed: crossing 300s (5-minute warning boundary)
  const beforeWarn = { mode: 'timed', totalSeconds: 3000, remainingSeconds: 302, elapsedSeconds: 2698 };
  const t301 = tickExamTiming(beforeWarn);
  assert.equal(beforeWarn.remainingSeconds, 302); // immutable input
  assert.equal(beforeWarn.elapsedSeconds, 2698);
  assert.deepEqual(t301, {
    mode: 'timed',
    totalSeconds: 3000,
    remainingSeconds: 301,
    elapsedSeconds: 2699,
    isWarning: false,
    isExpired: false
  });

  const t300 = tickExamTiming(t301);
  assert.deepEqual(t300, {
    mode: 'timed',
    totalSeconds: 3000,
    remainingSeconds: 300,
    elapsedSeconds: 2700,
    isWarning: true,
    isExpired: false
  });

  // Timed: crossing 1s -> 0s (expiry boundary)
  const t1 = { mode: 'timed', totalSeconds: 3000, remainingSeconds: 1, elapsedSeconds: 2999 };
  const t0 = tickExamTiming(t1);
  assert.deepEqual(t0, {
    mode: 'timed',
    totalSeconds: 3000,
    remainingSeconds: 0,
    elapsedSeconds: 3000,
    isWarning: false,
    isExpired: true
  });

  // Does not drop below 0 on extra ticks
  const tAfterZero = tickExamTiming(t0);
  assert.equal(tAfterZero.remainingSeconds, 0);
  assert.equal(tAfterZero.elapsedSeconds, 3001);
  assert.equal(tAfterZero.isWarning, false);
  assert.equal(tAfterZero.isExpired, true);

  // Practice mode: elapsed increments, remaining stays 0, never warns or expires
  const p0 = getInitialExamTiming({}, 'practice');
  const p1 = tickExamTiming(p0);
  assert.deepEqual(p1, {
    mode: 'practice',
    totalSeconds: 0,
    remainingSeconds: 0,
    elapsedSeconds: 1,
    isWarning: false,
    isExpired: false
  });
});

test('formatClock formats MM:SS, H:MM:SS (>=3600), and clamps negative/invalid values', () => {
  assert.equal(formatClock(-15), '00:00');
  assert.equal(formatClock(NaN), '00:00');
  assert.equal(formatClock(undefined), '00:00');
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(7), '00:07');
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(300), '05:00');
  assert.equal(formatClock(3000), '50:00');
  assert.equal(formatClock(3599), '59:59');
  assert.equal(formatClock(3600), '1:00:00');
  assert.equal(formatClock(3665), '1:01:05');
  assert.equal(formatClock(36000), '10:00:00');
});

// =====================================================================
// 3) SECTION NAVIGATION & QUESTION FILTERING
// =====================================================================

test('getQuestionSection and getExamPartTabs handle 3-part MOET, partial multi-part, mixed, and single-part exams', () => {
  assert.equal(getQuestionSection({ format: 'mcq' }), 1);
  assert.equal(getQuestionSection({ format: 'tf2025' }), 2);
  assert.equal(getQuestionSection({ format: 'short' }), 3);
  assert.equal(getQuestionSection({ format: 'essay' }), 1);
  assert.equal(getQuestionSection({ format: 'mcq', section: 3 }), 3);

  // Single-format exam without q.section -> []
  const singleMcq = generateExam({ level: 'cap3', format: 'mcq', count: 5 });
  assert.deepEqual(getExamPartTabs(singleMcq, () => false), []);

  const singleTf = generateExam({ level: 'cap3', format: 'tf2025', count: 3 });
  assert.deepEqual(getExamPartTabs(singleTf, () => false), []);

  // Full 28-question MOET thpt2025 exam -> 4 tabs with exact totals & done counts
  const thptExam = generateExam({ level: 'cap3', format: 'thpt2025' });
  const answeredIds = new Set([
    thptExam.questions[0].id,
    thptExam.questions[1].id,
    thptExam.questions[18].id, // Phần II #1
    thptExam.questions[22].id, // Phần III #1
    thptExam.questions[23].id  // Phần III #2
  ]);
  const tabs = getExamPartTabs(thptExam, (q) => answeredIds.has(q.id));
  assert.deepEqual(tabs, [
    { key: 'all', label: 'Tất cả', total: 28, done: 5 },
    { key: '1', label: 'Phần I', total: 18, done: 2 },
    { key: '2', label: 'Phần II', total: 4, done: 1 },
    { key: '3', label: 'Phần III', total: 6, done: 2 }
  ]);

  // 2-part exam (only Phần I & Phần III) omits empty Phần II
  const twoPartExam = {
    id: 'ex_2part',
    format: 'mixed',
    questions: [
      { id: 'q1', format: 'mcq', section: 1 },
      { id: 'q2', format: 'short', section: 3 },
      { id: 'q3', format: 'short', section: 3 }
    ]
  };
  assert.deepEqual(getExamPartTabs(twoPartExam, (q) => q.id === 'q2'), [
    { key: 'all', label: 'Tất cả', total: 3, done: 1 },
    { key: '1', label: 'Phần I', total: 1, done: 0 },
    { key: '3', label: 'Phần III', total: 2, done: 1 }
  ]);
});

test('filterQuestionsForView filters by 3 parts and post-submit statuses (including partial TF2025 in wrong)', () => {
  const thptExam = generateExam({ level: 'cap3', format: 'thpt2025' });
  const qP1Correct = thptExam.questions[0];
  const qP1Wrong = thptExam.questions[1];
  const qP1Unanswered = thptExam.questions[2];
  const qP2Partial = thptExam.questions[18]; // TF2025
  const qP2Wrong = thptExam.questions[19];   // TF2025
  const qP3Correct = thptExam.questions[22];
  const qP3Unanswered = thptExam.questions[23];

  // Build responses for grading: answer remaining P1/P2/P3 correctly, except targeted wrong/partial/unanswered
  const responses = {};
  for (const q of thptExam.questions) {
    if (q.format === 'mcq') responses[q.id] = q.answerIndex;
    else if (q.format === 'tf2025') {
      responses[q.id] = Object.fromEntries(q.statements.map((s) => [s.label, s.isTrue]));
    } else if (q.format === 'short') {
      responses[q.id] = q.answerDisplay;
    }
  }

  responses[qP1Wrong.id] = (qP1Wrong.answerIndex + 1) % 4;
  delete responses[qP1Unanswered.id];
  // Partial TF2025: 2 right, 2 wrong -> status === 'partial'
  responses[qP2Partial.id] = {
    a: qP2Partial.statements[0].isTrue,
    b: qP2Partial.statements[1].isTrue,
    c: !qP2Partial.statements[2].isTrue,
    d: !qP2Partial.statements[3].isTrue
  };
  // Wrong TF2025: 0/4 right -> status === 'wrong'
  responses[qP2Wrong.id] = Object.fromEntries(qP2Wrong.statements.map((s) => [s.label, !s.isTrue]));
  delete responses[qP3Unanswered.id];

  const attempt = gradeExam(thptExam, responses);
  const resultMap = Object.fromEntries(attempt.details.map((d) => [d.questionId, d]));

  assert.equal(resultMap[qP1Correct.id].status, 'correct');
  assert.equal(resultMap[qP1Wrong.id].status, 'wrong');
  assert.equal(resultMap[qP1Unanswered.id].status, 'unanswered');
  assert.equal(resultMap[qP2Partial.id].status, 'partial');
  assert.equal(resultMap[qP2Wrong.id].status, 'wrong');
  assert.equal(resultMap[qP3Correct.id].status, 'correct');
  assert.equal(resultMap[qP3Unanswered.id].status, 'unanswered');

  // Part filtering (works with default hasMoetSections = false too)
  assert.equal(filterQuestionsForView(thptExam.questions, { partTab: '1' }).length, 18);
  assert.equal(filterQuestionsForView(thptExam.questions, { partTab: '2' }).length, 4);
  assert.equal(filterQuestionsForView(thptExam.questions, { partTab: '3' }).length, 6);

  // Result filter: 'wrong' includes both 'wrong' and 'partial' (NOT 'unanswered' or 'correct')
  const wrongView = filterQuestionsForView(thptExam.questions, {
    partTab: 'all',
    resultFilter: 'wrong',
    resultMap,
    hasMoetSections: true
  });
  assert.deepEqual(
    wrongView.map((q) => q.id),
    [qP1Wrong.id, qP2Partial.id, qP2Wrong.id]
  );

  // Result filter: 'unanswered'
  const unansweredView = filterQuestionsForView(thptExam.questions, {
    partTab: 'all',
    resultFilter: 'unanswered',
    resultMap,
    hasMoetSections: true
  });
  assert.deepEqual(
    unansweredView.map((q) => q.id),
    [qP1Unanswered.id, qP3Unanswered.id]
  );

  // Combined partTab + resultFilter
  const p2Wrong = filterQuestionsForView(thptExam.questions, {
    partTab: '2',
    resultFilter: 'wrong',
    resultMap,
    hasMoetSections: true
  });
  assert.deepEqual(
    p2Wrong.map((q) => q.id),
    [qP2Partial.id, qP2Wrong.id]
  );
});

// =====================================================================
// 4) PRE-SUBMIT AUDIT & RETRY WRONG EXAM
// =====================================================================

test('auditBeforeSubmit produces clear section labels for multi-part exams and simple labels for flat exams', () => {
  const thptExam = generateExam({ level: 'cap3', format: 'thpt2025' });
  // Leave index 2 (P1 Câu 3), index 18 (P2 Câu 1), index 23 (P3 Câu 2) unanswered
  const unansweredIds = new Set([
    thptExam.questions[2].id,
    thptExam.questions[18].id,
    thptExam.questions[23].id
  ]);
  // Flag index 2 (also unanswered) and index 27 (P3 Câu 6)
  const flaggedSet = new Set([thptExam.questions[2].id, thptExam.questions[27].id]);

  const audit = auditBeforeSubmit(thptExam, (q) => !unansweredIds.has(q.id), flaggedSet);
  assert.equal(audit.total, 28);
  assert.equal(audit.answeredCount, 25);
  assert.deepEqual(audit.unanswered, [
    { id: thptExam.questions[2].id, label: 'P1 · Câu 3', index: 2 },
    { id: thptExam.questions[18].id, label: 'P2 · Câu 1', index: 18 },
    { id: thptExam.questions[23].id, label: 'P3 · Câu 2', index: 23 }
  ]);
  assert.deepEqual(audit.flagged, [
    { id: thptExam.questions[2].id, label: 'P1 · Câu 3', index: 2 },
    { id: thptExam.questions[27].id, label: 'P3 · Câu 6', index: 27 }
  ]);

  // Flat single-part exam -> 'Câu N'
  const flatExam = generateExam({ level: 'cap2', format: 'mcq', count: 4 });
  const flatAudit = auditBeforeSubmit(flatExam, (q) => q.id === flatExam.questions[0].id, [flatExam.questions[2].id]);
  assert.equal(flatAudit.total, 4);
  assert.equal(flatAudit.answeredCount, 1);
  assert.deepEqual(flatAudit.unanswered, [
    { id: flatExam.questions[1].id, label: 'Câu 2', index: 1 },
    { id: flatExam.questions[2].id, label: 'Câu 3', index: 2 },
    { id: flatExam.questions[3].id, label: 'Câu 4', index: 3 }
  ]);
  assert.deepEqual(flatAudit.flagged, [
    { id: flatExam.questions[2].id, label: 'Câu 3', index: 2 }
  ]);
});

test('buildRetryWrongExam extracts wrong, partial TF2025, and unanswered questions while preserving MOET metadata', () => {
  const thptExam = generateExam({ level: 'cap3', format: 'thpt2025' });
  const responses = {};
  for (const q of thptExam.questions) {
    if (q.format === 'mcq') responses[q.id] = q.answerIndex;
    else if (q.format === 'tf2025') {
      responses[q.id] = Object.fromEntries(q.statements.map((s) => [s.label, s.isTrue]));
    } else if (q.format === 'short') {
      responses[q.id] = q.answerDisplay;
    }
  }

  // Perfect attempt -> returns null
  const perfectAttempt = gradeExam(thptExam, responses);
  assert.equal(buildRetryWrongExam(thptExam, perfectAttempt.details), null);

  // Inject 1 wrong MCQ (index 4), 1 partial TF2025 (index 19), 1 unanswered Short (index 25)
  const qWrong = thptExam.questions[4];
  const qPartial = thptExam.questions[19];
  const qUnans = thptExam.questions[25];

  responses[qWrong.id] = (qWrong.answerIndex + 1) % 4;
  responses[qPartial.id] = {
    a: qPartial.statements[0].isTrue,
    b: !qPartial.statements[1].isTrue,
    c: !qPartial.statements[2].isTrue,
    d: !qPartial.statements[3].isTrue
  }; // 1/4 correct -> 0.1đ -> status: 'partial'
  delete responses[qUnans.id];

  const attempt = gradeExam(thptExam, responses);
  const retry = buildRetryWrongExam(thptExam, attempt.details);

  assert.ok(retry);
  assert.equal(retry.title, `Làm lại câu chưa đúng · ${thptExam.title}`);
  assert.equal(retry.source, 'Ôn lại câu sai');
  assert.equal(retry.isRetrySubset, true);
  assert.equal(retry.scoringMode, 'moet2025');
  assert.equal(retry.questions.length, 3);
  assert.deepEqual(
    retry.questions.map((q) => q.id),
    [qWrong.id, qPartial.id, qUnans.id]
  );

  // Preserves section, sectionIndex, maxPoints
  assert.equal(retry.questions[0].section, 1);
  assert.equal(retry.questions[0].sectionIndex, 5);
  assert.equal(retry.questions[0].maxPoints, 0.25);
  assert.equal(retry.questions[1].section, 2);
  assert.equal(retry.questions[1].sectionIndex, 2);
  assert.equal(retry.questions[1].maxPoints, 1.0);
  assert.equal(retry.questions[2].section, 3);
  assert.equal(retry.questions[2].sectionIndex, 4);
  assert.equal(retry.questions[2].maxPoints, 0.25);

  // Re-grading the retry subset works seamlessly with exam-grader
  const retryResponses = {
    [qWrong.id]: qWrong.answerIndex,
    [qPartial.id]: Object.fromEntries(qPartial.statements.map((s) => [s.label, s.isTrue])),
    [qUnans.id]: qUnans.answerDisplay
  };
  const retryGrade = gradeExam(retry, retryResponses);
  assert.equal(retryGrade.scoringMode, 'moet2025');
  assert.equal(retryGrade.maxTotal, 1.5);
  assert.equal(retryGrade.earnedTotal, 1.5);
  assert.equal(retryGrade.score10, 10);

  // Invalid / empty inputs
  assert.equal(buildRetryWrongExam(null, attempt.details), null);
  assert.equal(buildRetryWrongExam(thptExam, []), null);
});

// =====================================================================
// 5) LIBRARY PAGINATION
// =====================================================================

test('paginateItems handles empty lists, exact pages, partial last page, and out-of-bounds clamping', () => {
  assert.deepEqual(paginateItems([], 1, 10), {
    items: [],
    page: 1,
    totalPages: 1,
    totalItems: 0,
    startIndex: 0,
    endIndex: 0
  });
  assert.deepEqual(paginateItems(null, 5, 10), {
    items: [],
    page: 1,
    totalPages: 1,
    totalItems: 0,
    startIndex: 0,
    endIndex: 0
  });

  const list = Array.from({ length: 25 }, (_, i) => `item_${i + 1}`);

  assert.deepEqual(paginateItems(list, 1, 10), {
    items: list.slice(0, 10),
    page: 1,
    totalPages: 3,
    totalItems: 25,
    startIndex: 0,
    endIndex: 10
  });

  assert.deepEqual(paginateItems(list, 3, 10), {
    items: list.slice(20, 25),
    page: 3,
    totalPages: 3,
    totalItems: 25,
    startIndex: 20,
    endIndex: 25
  });

  // Out-of-bounds page clamping (too low / too high / NaN / fractional)
  assert.equal(paginateItems(list, 0, 10).page, 1);
  assert.equal(paginateItems(list, -4, 10).page, 1);
  assert.equal(paginateItems(list, 99, 10).page, 3);
  assert.equal(paginateItems(list, 99, 10).items.length, 5);
  assert.equal(paginateItems(list, 2.9, 10).page, 2);
  assert.equal(paginateItems(list, NaN, 10).page, 1);

  // Safe pageSize fallback when invalid / <= 0
  const clampedSize = paginateItems(list, 1, 0);
  assert.equal(clampedSize.items.length, 1);
  assert.equal(clampedSize.totalPages, 25);

  const defaultSize = paginateItems(list);
  assert.equal(defaultSize.items.length, 10);
  assert.equal(defaultSize.totalPages, 3);
});
