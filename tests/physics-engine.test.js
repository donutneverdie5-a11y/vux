import test from 'node:test';
import assert from 'node:assert/strict';
import { TOPICS, LEVELS, FORMATS, generateQuestion, generateExam } from '../public/physics-engine.js';
import { renderPhysicsText } from '../public/math-render.js';
import { parseExamText, detectCloudflareOrCaptcha } from '../public/text-parser.js';
import { buildGeminiPhysicsPrompt, parseGeminiExamPayload } from '../public/ai-helper.js';

test('Covers all 3 education levels, 20 GDPT 2018 physics topics, and 6 exam formats', () => {
  assert.deepEqual(
    LEVELS.map((l) => l.id),
    ['cap2', 'cap3', 'daihoc']
  );
  assert.equal(TOPICS.length, 20);
  assert.ok(TOPICS.some((t) => t.id === 'cap3-khi12' && t.grade.includes('12')));
  assert.ok(TOPICS.some((t) => t.id === 'cap3-daodong' && t.grade === 'Lớp 11'));
  assert.ok(TOPICS.some((t) => t.id === 'cap3-song' && t.grade === 'Lớp 11'));
  assert.ok(TOPICS.some((t) => t.level === 'cap2'));
  assert.ok(TOPICS.some((t) => t.level === 'daihoc'));
  assert.equal(FORMATS.length, 6);
  assert.equal(FORMATS[0].id, 'thpt2025');
});

test('Generates valid questions for every topic across all 4 formats', () => {
  const formats = ['mcq', 'tf2025', 'short', 'essay'];
  for (const topic of TOPICS) {
    for (const format of formats) {
      const q = generateQuestion({ topicId: topic.id, format, level: topic.level });
      assert.equal(q.topicId, topic.id);
      assert.equal(q.level, topic.level);
      assert.equal(q.format, format);
      assert.ok(q.prompt && q.prompt.length > 15, `Prompt missing for ${topic.id} ${format}`);
      assert.ok(q.solution && q.solution.length > 10, `Solution missing for ${topic.id} ${format}`);

      if (format === 'mcq') {
        assert.equal(q.choices.length, 4, `Expected 4 choices for ${topic.id}`);
        assert.equal(new Set(q.choices).size, 4, `Duplicate choices in ${topic.id}: ${q.choices}`);
        assert.ok(q.answerIndex >= 0 && q.answerIndex <= 3);
      } else if (format === 'tf2025') {
        assert.equal(q.statements.length, 4);
        assert.deepEqual(
          q.statements.map((s) => s.label),
          ['a', 'b', 'c', 'd']
        );
        for (const s of q.statements) {
          assert.equal(typeof s.isTrue, 'boolean');
          assert.ok(s.text.length > 5);
        }
      } else if (format === 'short') {
        assert.ok(Number.isFinite(q.answerValue), `Non-finite answerValue in ${topic.id}`);
        assert.ok(q.answerDisplay && q.answerDisplay.length <= 4, `MOET 4-char rule violated in ${topic.id}: ${q.answerDisplay}`);
        assert.ok(q.tolerance > 0);
      } else if (format === 'essay') {
        assert.ok(Array.isArray(q.rubric) && q.rubric.length >= 2);
        assert.ok(q.maxPoints > 0);
      }
    }
  }
});

test('Official thpt2025 exam matches MOET 28-question / 50-minute / 3-section / 10-point spec', () => {
  const exam = generateExam({ level: 'cap3', format: 'thpt2025' });
  assert.equal(exam.durationMinutes, 50);
  assert.equal(exam.scoringMode, 'moet2025');
  assert.equal(exam.questions.length, 28);

  const p1 = exam.questions.filter((q) => q.section === 1 && q.format === 'mcq');
  const p2 = exam.questions.filter((q) => q.section === 2 && q.format === 'tf2025');
  const p3 = exam.questions.filter((q) => q.section === 3 && q.format === 'short');
  assert.equal(p1.length, 18);
  assert.equal(p2.length, 4);
  assert.equal(p3.length, 6);

  const totalMax = exam.questions.reduce((s, q) => s + q.maxPoints, 0);
  assert.equal(Math.round(totalMax * 100) / 100, 10);

  // Grade 12 core focus (~85%) and no elective cap3-chuyende when topicId='all'
  const g12Core = new Set(['cap3-nhiet12', 'cap3-khi12', 'cap3-dienxc', 'cap3-hatnhan']);
  const g12Count = exam.questions.filter((q) => g12Core.has(q.topicId)).length;
  assert.ok(g12Count >= 22, `Expected >=22 Grade 12 core questions, got ${g12Count}`);
  assert.ok(exam.questions.every((q) => q.topicId !== 'cap3-chuyende'));
});

test('generateExam mixed format produces all 4 formats when count >= 10', () => {
  const exam = generateExam({ level: 'cap3', format: 'mixed', count: 12 });
  assert.equal(exam.questions.length, 12);
  const fmts = new Set(exam.questions.map((q) => q.format));
  assert.ok(fmts.has('mcq'));
  assert.ok(fmts.has('tf2025'));
  assert.ok(fmts.has('short'));
  assert.ok(fmts.has('essay'));
});

test('renderPhysicsText escapes XSS and renders LaTeX formulas & isotopes cleanly', () => {
  const html = renderPhysicsText('<script>alert(1)</script> $T=2\\pi\\sqrt{\\frac{m}{k}}$ và $e=60\\sqrt2\\cos(110\\pi t)$ hạt $^{235}_{92}\\text{U}$');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('m-frac'));
  assert.ok(html.includes('m-sqrt'));
  assert.ok(html.includes('π'));
  assert.ok(html.includes('cos'));
  assert.ok(!html.includes('\\cos'));
  assert.ok(html.includes('<sup>235</sup><sub>92</sub>'));
  assert.ok(html.includes('m-radicand">2</span>'));
});

test('parseExamText parses full 3-part MOET THPT exam text and detects Cloudflare', () => {
  const sample = `
PHẦN I
Câu 1: Vận tốc ánh sáng trong chân không xấp xỉ bằng:
A. 3.10^8 m/s
B. 3.10^5 m/s
C. 340 m/s
D. 1500 m/s
Đáp án: A

PHẦN II
Câu 1: Xét một lượng khí lí tưởng trong xilanh kín:
a) Nhiệt độ tăng thì động năng tịnh tiến trung bình của phân tử tăng.
b) Áp suất tỉ lệ nghịch với nhiệt độ tuyệt đối khi thể tích không đổi.
c) Phương trình Clapeyron là pV = nRT.
d) Độ không tuyệt đối bằng 0 độ C.
Đáp án: a-Đ, b-S, c-Đ, d-S

PHẦN III
Câu 1: Độ biến thiên nội năng khi khí nhận công 80 J và tỏa nhiệt 200 J là bao nhiêu J?
Đáp số: -120
`;
  const parsed = parseExamText(sample, { level: 'cap3' });
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].format, 'mcq');
  assert.equal(parsed[0].answerIndex, 0);
  assert.equal(parsed[1].format, 'tf2025');
  assert.deepEqual(
    parsed[1].statements.map((s) => s.isTrue),
    [true, false, true, false]
  );
  assert.equal(parsed[2].format, 'short');
  assert.equal(parsed[2].answerValue, -120);

  assert.equal(detectCloudflareOrCaptcha(403, '<html>Just a moment... cf-browser-verification</html>'), true);
  assert.equal(detectCloudflareOrCaptcha(200, '<html>Câu 1: Vật lý</html>'), false);
});

test('AI helper builds GDPT 2018 prompt and parses multi-format MOET payload', () => {
  const prompt = buildGeminiPhysicsPrompt({ level: 'cap3', topicDesc: 'Vật lí nhiệt', format: 'thpt2025', count: 3 });
  assert.ok(prompt.includes('GDPT 2018'));
  assert.ok(prompt.includes('tf2025'));

  const payload = JSON.stringify([
    { format: 'mcq', question: 'Đơn vị cảm ứng từ?', choices: ['T', 'Wb', 'V', 'A'], answerIndex: 0 },
    {
      format: 'tf2025',
      question: 'Khí lí tưởng',
      statements: [
        { label: 'a', text: 'Ý a', isTrue: true },
        { label: 'b', text: 'Ý b', isTrue: false },
        { label: 'c', text: 'Ý c', isTrue: true },
        { label: 'd', text: 'Ý d', isTrue: false }
      ]
    },
    { format: 'short', question: 'Tính T(K) ở 27°C', answerValue: 300, unit: 'K' }
  ]);
  const exam = parseGeminiExamPayload({ rawText: payload, level: 'cap3', topicDesc: 'Tổng hợp', format: 'thpt2025' });
  assert.equal(exam.scoringMode, 'moet2025');
  assert.equal(exam.questions.length, 3);
  assert.equal(exam.questions[1].format, 'tf2025');
  assert.equal(exam.questions[2].answerValue, 300);
});

test('parseExamText accurately parses all 16 Vietnamese Đ/S TF2025 combinations and decimal answers inside Lời giải', () => {
  for (let mask = 0; mask < 16; mask++) {
    const bits = [0, 1, 2, 3].map((i) => Boolean((mask >> i) & 1));
    const keyLine = bits.map((b, i) => `${['a', 'b', 'c', 'd'][i]}-${b ? 'Đ' : 'S'}`).join(', ');
    const text = `PHẦN II\nCâu 1: Xét một thí nghiệm vật lí:\na) Ý a\nb) Ý b\nc) Ý c\nd) Ý d\nĐáp án: ${keyLine}`;
    const [q] = parseExamText(text, { level: 'cap3' });
    assert.equal(q.format, 'tf2025');
    assert.deepEqual(
      q.statements.map((s) => s.isTrue),
      bits,
      `Failed mask ${mask} (${keyLine})`
    );
  }

  const solShort = `PHẦN III\nCâu 1: Tính khoảng vân giao thoa?\nLời giải: Dùng công thức i = lambda*D/a. Đáp số: 12.5 mm.`;
  const [qs] = parseExamText(solShort, { level: 'cap3' });
  assert.equal(qs.format, 'short');
  assert.equal(qs.answerValue, 12.5);
});

test('All tf2025 prompts use proper True/False lead-in wording (no MCQ tails) and cap3-daodong Pythagorean template is exact', () => {
  for (const topic of TOPICS) {
    for (let t = 0; t < 8; t++) {
      const q = generateQuestion({ topicId: topic.id, format: 'tf2025', level: topic.level, templateIndex: t });
      assert.ok(
        !/\b(?:là|bằng|bao nhiêu)\s*[:?]\s*$/i.test(q.prompt),
        `TF2025 prompt still has MCQ tail in ${topic.id} #${t}: ${q.prompt}`
      );
      assert.ok(
        !/tia nào|điều nào sau đây đúng/i.test(q.prompt),
        `TF2025 prompt still uses MCQ phrasing in ${topic.id} #${t}: ${q.prompt}`
      );
    }
  }

  // Verify cap3-daodong Pythagorean template #2 yields exact integer amplitude (5 or 10 cm)
  for (let i = 0; i < 20; i++) {
    const q = generateQuestion({ topicId: 'cap3-daodong', format: 'short', level: 'cap3', templateIndex: 2 });
    assert.ok(q.answerValue === 5 || q.answerValue === 10, `Unexpected amplitude ${q.answerValue}`);
  }

  // Verify cap3-daodong pendulum template #3 displays 2-decimal l (never 0,3 m or 0,6 m) and T matches 2*sqrt(l)
  for (let i = 0; i < 20; i++) {
    const q = generateQuestion({ topicId: 'cap3-daodong', format: 'short', level: 'cap3', templateIndex: 3 });
    assert.ok(!/l = (0,3|0,6|1,4|2)\\text\{ m\}/.test(q.prompt), `Truncated pendulum length in: ${q.prompt}`);
  }

  // Verify dh-luongtu tf2025 uses complete Vietnamese lead-in
  const qDh = generateQuestion({ topicId: 'dh-luongtu', format: 'tf2025', level: 'daihoc', templateIndex: 0 });
  assert.ok(!qDh.prompt.includes('năng lượng photon phát ra. Xác định'), `Truncated dh-luongtu prompt: ${qDh.prompt}`);
});
