import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeQuestion, gradeExam, computeTopicStats, computeDifficultyStats, parseNumericInput } from '../public/exam-grader.js';
import { generateExam } from '../public/physics-engine.js';

test('parseNumericInput supports Vietnamese comma decimals, Unicode minus, trailing period and units', () => {
  assert.equal(parseNumericInput('12,5'), 12.5);
  assert.equal(parseNumericInput('12.5.'), 12.5);
  assert.equal(parseNumericInput('−1,5'), -1.5);
  assert.equal(parseNumericInput('- 2,5'), -2.5);
  assert.equal(parseNumericInput('40.2 m/s'), 40.2);
  assert.ok(Number.isNaN(parseNumericInput('abc')));
});

test('TF 2025 partial credit follows official 0 / 0.1 / 0.25 / 0.5 / 1.0 scale', () => {
  const q = {
    id: 'q_tf',
    format: 'tf2025',
    topicId: 'cap3-daodong',
    topicName: 'Dao động',
    level: 'cap3',
    statements: [
      { label: 'a', text: 'A', isTrue: true },
      { label: 'b', text: 'B', isTrue: true },
      { label: 'c', text: 'C', isTrue: false },
      { label: 'd', text: 'D', isTrue: false }
    ]
  };

  assert.equal(gradeQuestion(q, { a: false, b: false, c: true, d: true }).earned, 0);
  assert.equal(gradeQuestion(q, { a: true, b: false, c: true, d: true }).earned, 0.1);
  assert.equal(gradeQuestion(q, { a: true, b: true, c: true, d: true }).earned, 0.25);
  assert.equal(gradeQuestion(q, { a: true, b: true, c: false, d: true }).earned, 0.5);
  assert.equal(gradeQuestion(q, { a: true, b: true, c: false, d: false }).earned, 1.0);
});

test('gradeExam calculates score10 and computeTopicStats ranks weakest topics first', () => {
  const exam = {
    id: 'ex1',
    title: 'Test Exam',
    level: 'cap3',
    questions: [
      { id: 'q1', format: 'mcq', topicId: 'cap3-daodong', topicName: 'Dao động', level: 'cap3', answerIndex: 1 },
      { id: 'q2', format: 'short', topicId: 'cap3-dienxc', topicName: 'Xoay chiều', level: 'cap3', answerValue: 50, tolerance: 1 },
      { id: 'q3', format: 'essay', topicId: 'cap3-dienxc', topicName: 'Xoay chiều', level: 'cap3', maxPoints: 2 }
    ]
  };

  const result = gradeExam(exam, {
    q1: 1, // 1/1
    q2: '99', // 0/1
    q3: { text: 'Bài làm', selfPoints: 0.5 } // 0.5/2
  });

  // Total: 1.5 / 4 = 3.75 / 10
  assert.equal(result.earnedTotal, 1.5);
  assert.equal(result.maxTotal, 4);
  assert.equal(result.score10, 3.75);

  const stats = computeTopicStats([result]);
  assert.equal(stats[0].topicId, 'cap3-dienxc'); // weaker topic first (0.5/3 = 16.7%)
  assert.equal(stats[1].topicId, 'cap3-daodong'); // stronger topic second (100%)
});

test('MOET 2025-2026 official 28-question grading sums to 10.0 points (4.5 + 4.0 + 1.5)', () => {
  const exam = generateExam({ level: 'cap3', format: 'thpt2025' });
  const responses = {};
  for (const q of exam.questions) {
    if (q.format === 'mcq') responses[q.id] = q.answerIndex;
    else if (q.format === 'tf2025') {
      responses[q.id] = Object.fromEntries(q.statements.map((s) => [s.label, s.isTrue]));
    } else if (q.format === 'short') {
      responses[q.id] = q.answerDisplay;
    }
  }
  const perfect = gradeExam(exam, responses);
  assert.equal(perfect.scoringMode, 'moet2025');
  assert.equal(perfect.maxTotal, 10);
  assert.equal(perfect.earnedTotal, 10);
  assert.equal(perfect.score10, 10);
  assert.equal(perfect.bySection.mcq.max, 4.5);
  assert.equal(perfect.bySection.tf2025.max, 4.0);
  assert.equal(perfect.bySection.short.max, 1.5);

  const diffStats = computeDifficultyStats([perfect]);
  assert.ok(diffStats.length >= 2);
  assert.ok(diffStats.every((d) => d.percent === 100));
});
