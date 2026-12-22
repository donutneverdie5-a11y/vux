/**
 * Vux — Teacher Modules:
 *  1) Manual Exam Builder (all 4 formats: mcq, tf2025, short, essay + edit + LaTeX preview)
 *  2) Reusable Test Configuration Fields & Modal
 *  3) Teacher Tests Management, Student Results Table + Attempt Details + CSV Export, and Student Accounts CRUD
 */

import { TOPICS, getTopicsByLevel } from './physics-engine.js';
import { parseNumericInput } from './exam-grader.js';
import { renderPhysicsText, escapeHtml, formatViNumber } from './math-render.js';
import { formatClock } from './exam-session.js';
import {
  buildCredentialsCsv,
  buildSampleStudentsCsv,
  extractStudentRecordsFromRows,
  parseStudentSpreadsheet,
  prepareBulkStudents
} from './student-excel.js';

const TOPIC_BY_ID = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

const QUICK_LATEX_SNIPPETS = [
  { label: 'a/b', title: 'Phân số', code: '$\\frac{a}{b}$' },
  { label: '√x', title: 'Căn bậc hai', code: '$\\sqrt{x}$' },
  { label: 'F⃗', title: 'Vector', code: '$\\vec{F}$' },
  { label: 'Δ', title: 'Delta', code: '$\\Delta$' },
  { label: 'ω', title: 'Omega nhỏ', code: '$\\omega$' },
  { label: 'λ', title: 'Bước sóng', code: '$\\lambda$' },
  { label: '°C', title: 'Độ C', code: '$^\\circ\\text{C}$' },
  { label: 'Ω', title: 'Ohm', code: '$\\Omega$' },
  { label: 'μ', title: 'Micro', code: '$\\mu$' },
  { label: 'π', title: 'Pi', code: '$\\pi$' }
];

// ---------------------------------------------------------------------------
// Date/Time & Reusable Test Config Helpers
// ---------------------------------------------------------------------------
export function toLocalDateTimeInput(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalDateTimeInput(localStr) {
  const trimmed = String(localStr || '').trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function renderTestConfigFieldsHtml(prefix, config = {}, statusValue = 'open') {
  const cfg = config || {};
  const maxAttempts = cfg.maxAttempts !== undefined && cfg.maxAttempts !== null ? cfg.maxAttempts : 1;
  const allowedClasses = Array.isArray(cfg.allowedClasses) ? cfg.allowedClasses.join(', ') : String(cfg.allowedClasses || '');
  const accessCode = String(cfg.accessCode || '');
  const showSol = cfg.showSolutionsAfterSubmit !== false;

  return `
    <div class="test-config-box">
      <div class="test-config-title">⚙️ Cấu hình Bài kiểm tra</div>
      <div class="field-row">
        <label class="field">
          <span>Trạng thái</span>
          <select id="${prefix}Status" class="input-select">
            <option value="open" ${statusValue === 'open' ? 'selected' : ''}>Đang mở (Học sinh thấy &amp; làm được)</option>
            <option value="closed" ${statusValue === 'closed' ? 'selected' : ''}>Đã đóng (Học sinh thấy nhưng không làm được)</option>
            <option value="draft" ${statusValue === 'draft' ? 'selected' : ''}>Nháp (Ẩn khỏi học sinh)</option>
          </select>
        </label>
        <label class="field">
          <span>Số lượt tối đa (0 = không giới hạn)</span>
          <input id="${prefix}MaxAttempts" type="number" min="0" max="99" class="input-text" value="${escapeHtml(maxAttempts)}" />
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>Thời gian mở (tuỳ chọn)</span>
          <input id="${prefix}OpensAt" type="datetime-local" class="input-text" value="${escapeHtml(toLocalDateTimeInput(cfg.opensAt))}" />
        </label>
        <label class="field">
          <span>Hạn đóng bài (tuỳ chọn)</span>
          <input id="${prefix}ClosesAt" type="datetime-local" class="input-text" value="${escapeHtml(toLocalDateTimeInput(cfg.closesAt))}" />
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>Lớp được phép (cách nhau dấu phẩy)</span>
          <input id="${prefix}AllowedClasses" type="text" class="input-text" value="${escapeHtml(allowedClasses)}" placeholder="VD: 12A1, 12A2 (để trống = mọi lớp)" />
        </label>
        <label class="field">
          <span>Mã bài kiểm tra (tuỳ chọn)</span>
          <input id="${prefix}AccessCode" type="text" class="input-text" value="${escapeHtml(accessCode)}" placeholder="VD: VUX12A1 (để trống = không cần mã)" />
        </label>
      </div>
      <label class="switch-row">
        <span>Cho phép học sinh xem đáp án &amp; lời giải sau khi nộp bài</span>
        <input id="${prefix}ShowSolutions" type="checkbox" ${showSol ? 'checked' : ''} />
      </label>
    </div>
  `;
}

export function readTestConfigFields(prefix) {
  const statusEl = document.querySelector(`#${prefix}Status`);
  const maxEl = document.querySelector(`#${prefix}MaxAttempts`);
  const opensEl = document.querySelector(`#${prefix}OpensAt`);
  const closesEl = document.querySelector(`#${prefix}ClosesAt`);
  const classesEl = document.querySelector(`#${prefix}AllowedClasses`);
  const codeEl = document.querySelector(`#${prefix}AccessCode`);
  const showSolEl = document.querySelector(`#${prefix}ShowSolutions`);

  const opensAt = fromLocalDateTimeInput(opensEl?.value || '');
  const closesAt = fromLocalDateTimeInput(closesEl?.value || '');
  if (opensAt && closesAt && Date.parse(opensAt) >= Date.parse(closesAt)) {
    throw new Error('Thời gian đóng bài kiểm tra phải sau thời gian mở.');
  }

  const maxRaw = maxEl?.value === '' ? 1 : Number(maxEl?.value);
  const maxAttempts = Number.isFinite(maxRaw) && maxRaw >= 0 ? Math.floor(maxRaw) : 1;
  const allowedClasses = String(classesEl?.value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    status: statusEl?.value || 'open',
    testConfig: {
      maxAttempts,
      opensAt,
      closesAt,
      allowedClasses,
      accessCode: String(codeEl?.value || '').trim(),
      showSolutionsAfterSubmit: showSolEl ? Boolean(showSolEl.checked) : true
    }
  };
}

// ---------------------------------------------------------------------------
// Manual Exam Builder State & Controller
// ---------------------------------------------------------------------------
let manualUidSeq = 1;
function createBlankQuestion(format = 'mcq', level = 'cap3', topicId = 'all') {
  const uid = `mq_${Date.now().toString(36)}_${manualUidSeq++}`;
  const defaultTopic =
    topicId && topicId !== 'all'
      ? TOPIC_BY_ID[topicId]
      : getTopicsByLevel(level)[0] || TOPICS[0];

  const base = {
    uid,
    id: uid,
    format,
    level,
    topicId: defaultTopic?.id || 'cap3-nhiet12',
    topicName: defaultTopic?.name || 'Giáo viên biên soạn',
    difficulty: 'medium',
    prompt: '',
    solution: ''
  };

  if (format === 'mcq') {
    return { ...base, choices: ['', '', '', ''], answerIndex: 0 };
  }
  if (format === 'tf2025') {
    return {
      ...base,
      maxPoints: 1,
      statements: [
        { label: 'a', text: '', isTrue: true },
        { label: 'b', text: '', isTrue: false },
        { label: 'c', text: '', isTrue: true },
        { label: 'd', text: '', isTrue: false }
      ]
    };
  }
  if (format === 'short') {
    return { ...base, answerValue: '', unit: '', tolerance: '' };
  }
  return {
    ...base,
    maxPoints: 2,
    rubric: [{ step: 'Trình bày phương pháp & đáp án chính xác', points: 2 }]
  };
}

function cloneQuestionForBuilder(q, fallbackLevel = 'cap3') {
  const uid = `mq_${Date.now().toString(36)}_${manualUidSeq++}`;
  const fmt = ['mcq', 'tf2025', 'short', 'essay'].includes(q.format) ? q.format : 'mcq';
  const base = {
    uid,
    id: q.id || uid,
    format: fmt,
    level: q.level || fallbackLevel,
    topicId: q.topicId || 'all',
    topicName: q.topicName || 'Giáo viên biên soạn',
    difficulty: ['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium',
    prompt: String(q.prompt || ''),
    solution: String(q.solution || '')
  };

  if (fmt === 'mcq') {
    const choices = Array.isArray(q.choices) && q.choices.length >= 2 ? [...q.choices] : ['', '', '', ''];
    return { ...base, choices, answerIndex: Number.isInteger(q.answerIndex) ? q.answerIndex : 0 };
  }
  if (fmt === 'tf2025') {
    const labels = ['a', 'b', 'c', 'd'];
    const statements = labels.map((lbl, idx) => {
      const src = q.statements?.[idx];
      return {
        label: src?.label || lbl,
        text: String(src?.text || ''),
        isTrue: typeof src?.isTrue === 'boolean' ? src.isTrue : idx % 2 === 0
      };
    });
    return { ...base, maxPoints: Number(q.maxPoints) || 1, statements };
  }
  if (fmt === 'short') {
    return {
      ...base,
      answerValue: q.answerDisplay ?? (q.answerValue !== undefined ? String(q.answerValue).replace('.', ',') : ''),
      unit: String(q.unit || ''),
      tolerance: q.tolerance !== undefined && q.tolerance !== null ? String(q.tolerance) : ''
    };
  }
  return {
    ...base,
    maxPoints: Number(q.maxPoints) || 2,
    rubric:
      Array.isArray(q.rubric) && q.rubric.length > 0
        ? q.rubric.map((r) => ({ step: String(r.step || ''), points: Number(r.points) || 0 }))
        : [{ step: 'Trình bày phương pháp & đáp án chính xác', points: Number(q.maxPoints) || 2 }]
  };
}

export function createTeacherController(ctx) {
  const { state, apiRequest, showToast, haptic, switchTab, refreshState, renderExamList, confirmAction, formatDateTime, openShareExamModal } = ctx;

  const teacherState = {
    genSubTab: 'manual', // 'manual' | 'auto'
    editingExamId: null,
    manualQuestions: [createBlankQuestion('mcq', 'cap3', 'cap3-nhiet12')],
    activeSubTab: 'tests', // 'tests' | 'results' | 'students'
    selectedResultsExamId: '',
    resultsPayload: null,
    resultsSearch: '',
    students: [],
    studentsSearch: '',
    studentsClassFilter: '',
    excelFileName: '',
    excelRawRows: [],
    excelPreview: null,
    lastBulkCreated: [],
    editingTestConfigExamId: null,
    editingStudentId: null,
    resetPwdStudentId: null
  };

  function formatLabel(fmt) {
    return fmt === 'mcq'
      ? 'Trắc nghiệm 4 lựa chọn'
      : fmt === 'tf2025'
        ? 'Đúng / Sai 4 ý'
        : fmt === 'short'
          ? 'Trả lời ngắn'
          : 'Tự luận';
  }

  function switchGenSubTab(subTab) {
    teacherState.genSubTab = subTab === 'auto' ? 'auto' : 'manual';
    document.querySelectorAll('[data-gen-subtab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.genSubtab === teacherState.genSubTab);
    });
    document.querySelector('#genSubManual')?.classList.toggle('is-hidden', teacherState.genSubTab !== 'manual');
    document.querySelector('#genSubAuto')?.classList.toggle('is-hidden', teacherState.genSubTab !== 'auto');
  }

  function renderManualTestConfigVisibility() {
    const kind = document.querySelector('#manKind')?.value || 'practice';
    document.querySelector('#manPracticeStatusWrap')?.classList.toggle('is-hidden', kind !== 'practice');
    document.querySelector('#manTestConfigWrap')?.classList.toggle('is-hidden', kind !== 'test');
  }

  function renderManualEditBanner() {
    const banner = document.querySelector('#manEditBanner');
    const saveBtn = document.querySelector('#btnManualSaveExam');
    if (!banner || !saveBtn) return;
    if (teacherState.editingExamId) {
      const ex = state.exams.find((e) => e.id === teacherState.editingExamId);
      banner.classList.remove('is-hidden');
      const label = document.querySelector('#manEditTitle');
      if (label) label.textContent = ex?.title || teacherState.editingExamId;
      saveBtn.textContent = '💾 Cập nhật đề thi';
    } else {
      banner.classList.add('is-hidden');
      saveBtn.textContent = '💾 Lưu đề lên Vux';
    }
  }

  function renderManualQuestions() {
    const listEl = document.querySelector('#manualQuestionsList');
    const countBadge = document.querySelector('#manQuestionCountBadge');
    if (!listEl) return;
    if (countBadge) countBadge.textContent = `${teacherState.manualQuestions.length} câu`;

    const level = document.querySelector('#manLevel')?.value || 'cap3';
    const topics = getTopicsByLevel(level);

    listEl.innerHTML = teacherState.manualQuestions
      .map((q, idx) => {
        const extraTopicOpt =
          q.topicId && q.topicId !== 'all' && !topics.some((t) => t.id === q.topicId)
            ? `<option value="${escapeHtml(q.topicId)}" selected>${escapeHtml(q.topicName || q.topicId)}</option>`
            : '';
        const topicOpts =
          `<option value="all">Tổng hợp / Khác</option>` +
          extraTopicOpt +
          topics
            .map(
              (t) =>
                `<option value="${escapeHtml(t.id)}" ${q.topicId === t.id ? 'selected' : ''}>[${escapeHtml(t.grade)}] ${escapeHtml(t.name)}</option>`
            )
            .join('');

        let specificHtml = '';
        if (q.format === 'mcq') {
          specificHtml = `
            <div class="man-choices-grid">
              ${q.choices
                .map((c, cIdx) => {
                  const letter = String.fromCharCode(65 + cIdx);
                  const isCorrect = q.answerIndex === cIdx;
                  return `
                    <div class="man-choice-row ${isCorrect ? 'is-correct-choice' : ''}">
                      <label class="man-radio-pill" title="Chọn làm đáp án đúng">
                        <input type="radio" name="man_ans_${q.uid}" data-man-mcq-ans="${q.uid}" value="${cIdx}" ${isCorrect ? 'checked' : ''} />
                        <span>${letter}</span>
                      </label>
                      <input type="text" class="input-text" data-man-choice="${q.uid}" data-choice-idx="${cIdx}" value="${escapeHtml(c)}" placeholder="Nội dung phương án ${letter} (hỗ trợ $LaTeX$)..." />
                      ${
                        q.choices.length > 2
                          ? `<button type="button" class="btn btn-text btn-sm" data-man-del-choice="${q.uid}" data-choice-idx="${cIdx}" title="Xoá phương án">✕</button>`
                          : ''
                      }
                    </div>`;
                })
                .join('')}
            </div>
            ${
              q.choices.length < 6
                ? `<button type="button" class="btn btn-text btn-sm mt-sm" data-man-add-choice="${q.uid}">＋ Thêm lựa chọn</button>`
                : ''
            }
          `;
        } else if (q.format === 'tf2025') {
          specificHtml = `
            <div class="man-tf-list">
              ${q.statements
                .map(
                  (st, sIdx) => `
                  <div class="man-tf-row">
                    <strong class="man-tf-lbl">${escapeHtml(st.label)})</strong>
                    <input type="text" class="input-text" data-man-tf-text="${q.uid}" data-tf-idx="${sIdx}" value="${escapeHtml(st.text)}" placeholder="Nội dung ý ${escapeHtml(st.label)}..." />
                    <div class="tf-btns">
                      <button type="button" class="tf-btn ${st.isTrue ? 'is-picked' : ''}" data-man-tf-bool="${q.uid}" data-tf-idx="${sIdx}" data-val="true">Đúng</button>
                      <button type="button" class="tf-btn ${!st.isTrue ? 'is-picked' : ''}" data-man-tf-bool="${q.uid}" data-tf-idx="${sIdx}" data-val="false">Sai</button>
                    </div>
                  </div>`
                )
                .join('')}
            </div>
          `;
        } else if (q.format === 'short') {
          specificHtml = `
            <div class="field-row">
              <label class="field">
                <span>Đáp án số chuẩn (VD: 12,5 hoặc -1,5)</span>
                <input type="text" class="input-text" data-man-field="answerValue" data-uid="${q.uid}" value="${escapeHtml(q.answerValue ?? '')}" placeholder="VD: 300 hoặc 12,5" />
              </label>
              <label class="field">
                <span>Đơn vị (tuỳ chọn)</span>
                <input type="text" class="input-text" data-man-field="unit" data-uid="${q.uid}" value="${escapeHtml(q.unit ?? '')}" placeholder="VD: cm, K, V, A..." />
              </label>
              <label class="field">
                <span>Sai số cho phép (tuỳ chọn)</span>
                <input type="number" step="any" min="0" class="input-text" data-man-field="tolerance" data-uid="${q.uid}" value="${escapeHtml(q.tolerance ?? '')}" placeholder="Tự tính nếu để trống" />
              </label>
            </div>
          `;
        } else {
          specificHtml = `
            <div class="field-row" style="max-width: 240px;">
              <label class="field">
                <span>Điểm tối đa Tự luận</span>
                <input type="number" step="0.25" min="0.25" max="20" class="input-text" data-man-field="maxPoints" data-uid="${q.uid}" value="${escapeHtml(q.maxPoints ?? 2)}" />
              </label>
            </div>
            <div class="man-rubric-box">
              <div class="man-rubric-head">
                <span>Thang điểm / Ý chấm tự luận</span>
                <button type="button" class="btn btn-text btn-sm" data-man-add-rubric="${q.uid}">＋ Thêm ý chấm</button>
              </div>
              ${(q.rubric || [])
                .map(
                  (r, rIdx) => `
                  <div class="man-rubric-row">
                    <input type="text" class="input-text" data-man-rubric-step="${q.uid}" data-r-idx="${rIdx}" value="${escapeHtml(r.step)}" placeholder="Bước giải / Nội dung cần đạt..." />
                    <input type="number" step="0.25" min="0" max="20" class="input-text man-rubric-pts" data-man-rubric-pts="${q.uid}" data-r-idx="${rIdx}" value="${escapeHtml(r.points)}" />
                    ${
                      q.rubric.length > 1
                        ? `<button type="button" class="btn btn-text btn-sm" data-man-del-rubric="${q.uid}" data-r-idx="${rIdx}">✕</button>`
                        : ''
                    }
                  </div>`
                )
                .join('')}
            </div>
          `;
        }

        return `
          <div class="man-q-card" data-man-uid="${q.uid}">
            <div class="man-q-head">
              <div class="man-q-title-wrap">
                <span class="q-num">Câu ${idx + 1}</span>
                <span class="badge badge-primary">${formatLabel(q.format)}</span>
              </div>
              <div class="btn-row">
                <button type="button" class="btn btn-icon btn-sm" data-man-move="${q.uid}" data-dir="-1" title="Chuyển lên" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn btn-icon btn-sm" data-man-move="${q.uid}" data-dir="1" title="Chuyển xuống" ${idx === teacherState.manualQuestions.length - 1 ? 'disabled' : ''}>↓</button>
                <button type="button" class="btn btn-icon btn-sm" data-man-dup="${q.uid}" title="Nhân bản câu này">📋</button>
                <button type="button" class="btn btn-danger btn-sm" data-man-del="${q.uid}" title="Xoá câu này" ${teacherState.manualQuestions.length <= 1 ? 'disabled' : ''}>🗑️</button>
              </div>
            </div>

            <div class="field-row">
              <label class="field">
                <span>Chuyên đề</span>
                <select class="input-select" data-man-field="topicId" data-uid="${q.uid}">${topicOpts}</select>
              </label>
              <label class="field">
                <span>Độ khó</span>
                <select class="input-select" data-man-field="difficulty" data-uid="${q.uid}">
                  <option value="easy" ${q.difficulty === 'easy' ? 'selected' : ''}>Nhận biết</option>
                  <option value="medium" ${q.difficulty === 'medium' ? 'selected' : ''}>Thông hiểu</option>
                  <option value="hard" ${q.difficulty === 'hard' ? 'selected' : ''}>Vận dụng</option>
                </select>
              </label>
            </div>

            <div class="field mt-sm">
              <div class="man-prompt-head">
                <span>Nội dung câu hỏi (hỗ trợ LaTeX trong $...$ hoặc $$...$$)</span>
                <div class="latex-toolbar" role="toolbar" aria-label="Chèn ký hiệu Vật lý nhanh">
                  ${QUICK_LATEX_SNIPPETS.map(
                    (s) =>
                      `<button type="button" class="latex-chip-btn" data-latex-insert="${escapeHtml(q.uid)}" data-latex-code="${escapeHtml(s.code)}" title="${escapeHtml(s.title)}">${escapeHtml(s.label)}</button>`
                  ).join('')}
                </div>
              </div>
              <textarea class="input-textarea man-prompt-area" rows="3" data-man-field="prompt" data-uid="${escapeHtml(q.uid)}" placeholder="Nhập đề bài câu ${idx + 1}...">${escapeHtml(q.prompt)}</textarea>
              <div class="man-live-preview ${q.prompt?.trim() ? '' : 'is-hidden'}" data-man-live-preview="${escapeHtml(q.uid)}">${q.prompt?.trim() ? renderPhysicsText(q.prompt) : ''}</div>
            </div>

            <div class="mt-sm">${specificHtml}</div>

            <label class="field mt-sm">
              <span>Lời giải / Hướng dẫn chi tiết (tuỳ chọn)</span>
              <textarea class="input-textarea man-sol-area" rows="2" data-man-field="solution" data-uid="${q.uid}" placeholder="Nhập lời giải chi tiết...">${escapeHtml(q.solution)}</textarea>
            </label>
          </div>
        `;
      })
      .join('');

    bindManualQuestionCardEvents(listEl);
  }

  function bindManualQuestionCardEvents(listEl) {
    const findQ = (uid) => teacherState.manualQuestions.find((item) => item.uid === uid);

    listEl.querySelectorAll('[data-man-field]').forEach((el) => {
      const eventName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(eventName, () => {
        const q = findQ(el.dataset.uid);
        if (!q) return;
        const field = el.dataset.manField;
        if (field === 'topicId') {
          q.topicId = el.value;
          q.topicName = TOPIC_BY_ID[el.value]?.name || 'Giáo viên biên soạn';
        } else if (field === 'maxPoints') {
          q.maxPoints = Number(el.value) || 2;
        } else {
          q[field] = el.value;
          if (field === 'prompt') {
            const previewEl = listEl.querySelector(`[data-man-live-preview="${CSS.escape(q.uid)}"]`);
            if (previewEl) {
              const trimmed = el.value.trim();
              previewEl.classList.toggle('is-hidden', !trimmed);
              previewEl.innerHTML = trimmed ? renderPhysicsText(trimmed) : '';
            }
          }
        }
      });
    });

    listEl.querySelectorAll('[data-latex-insert]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.latexInsert;
        const code = btn.dataset.latexCode || '';
        const ta = listEl.querySelector(`textarea[data-man-field="prompt"][data-uid="${CSS.escape(uid)}"]`);
        if (!ta || !code) return;
        const start = Number.isInteger(ta.selectionStart) ? ta.selectionStart : ta.value.length;
        const end = Number.isInteger(ta.selectionEnd) ? ta.selectionEnd : start;
        const before = ta.value.slice(0, start);
        const after = ta.value.slice(end);
        ta.value = `${before}${code}${after}`;
        ta.focus();
        const cursor = start + code.length;
        ta.setSelectionRange(cursor, cursor);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });

    listEl.querySelectorAll('[data-man-choice]').forEach((el) => {
      el.addEventListener('input', () => {
        const q = findQ(el.dataset.manChoice);
        const cIdx = Number(el.dataset.choiceIdx);
        if (q && Array.isArray(q.choices)) q.choices[cIdx] = el.value;
      });
    });

    listEl.querySelectorAll('[data-man-mcq-ans]').forEach((el) => {
      el.addEventListener('change', () => {
        const q = findQ(el.dataset.manMcqAns);
        if (!q) return;
        q.answerIndex = Number(el.value);
        const card = el.closest('.man-q-card');
        card?.querySelectorAll('.man-choice-row').forEach((row, idx) => {
          row.classList.toggle('is-correct-choice', idx === q.answerIndex);
        });
      });
    });

    listEl.querySelectorAll('[data-man-add-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = findQ(btn.dataset.manAddChoice);
        if (q && q.choices.length < 6) {
          q.choices.push('');
          renderManualQuestions();
        }
      });
    });

    listEl.querySelectorAll('[data-man-del-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = findQ(btn.dataset.manDelChoice);
        const cIdx = Number(btn.dataset.choiceIdx);
        if (q && q.choices.length > 2) {
          q.choices.splice(cIdx, 1);
          if (q.answerIndex >= q.choices.length) q.answerIndex = q.choices.length - 1;
          renderManualQuestions();
        }
      });
    });

    listEl.querySelectorAll('[data-man-tf-text]').forEach((el) => {
      el.addEventListener('input', () => {
        const q = findQ(el.dataset.manTfText);
        const sIdx = Number(el.dataset.tfIdx);
        if (q?.statements?.[sIdx]) q.statements[sIdx].text = el.value;
      });
    });

    listEl.querySelectorAll('[data-man-tf-bool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = findQ(btn.dataset.manTfBool);
        const sIdx = Number(btn.dataset.tfIdx);
        const val = btn.dataset.val === 'true';
        if (q?.statements?.[sIdx]) {
          q.statements[sIdx].isTrue = val;
          const row = btn.closest('.man-tf-row');
          row?.querySelectorAll('[data-man-tf-bool]').forEach((b) => {
            b.classList.toggle('is-picked', (b.dataset.val === 'true') === val);
          });
        }
      });
    });

    listEl.querySelectorAll('[data-man-add-rubric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = findQ(btn.dataset.manAddRubric);
        if (q) {
          q.rubric = q.rubric || [];
          q.rubric.push({ step: '', points: 0.5 });
          renderManualQuestions();
        }
      });
    });

    listEl.querySelectorAll('[data-man-del-rubric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = findQ(btn.dataset.manDelRubric);
        const rIdx = Number(btn.dataset.rIdx);
        if (q?.rubric && q.rubric.length > 1) {
          q.rubric.splice(rIdx, 1);
          renderManualQuestions();
        }
      });
    });

    listEl.querySelectorAll('[data-man-rubric-step]').forEach((el) => {
      el.addEventListener('input', () => {
        const q = findQ(el.dataset.manRubricStep);
        const rIdx = Number(el.dataset.rIdx);
        if (q?.rubric?.[rIdx]) q.rubric[rIdx].step = el.value;
      });
    });

    listEl.querySelectorAll('[data-man-rubric-pts]').forEach((el) => {
      el.addEventListener('input', () => {
        const q = findQ(el.dataset.manRubricPts);
        const rIdx = Number(el.dataset.rIdx);
        if (q?.rubric?.[rIdx]) q.rubric[rIdx].points = Number(el.value) || 0;
      });
    });

    listEl.querySelectorAll('[data-man-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = teacherState.manualQuestions.findIndex((item) => item.uid === btn.dataset.manMove);
        const dir = Number(btn.dataset.dir);
        const target = idx + dir;
        if (idx < 0 || target < 0 || target >= teacherState.manualQuestions.length) return;
        const arr = teacherState.manualQuestions;
        [arr[idx], arr[target]] = [arr[target], arr[idx]];
        renderManualQuestions();
      });
    });

    listEl.querySelectorAll('[data-man-dup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = teacherState.manualQuestions.findIndex((item) => item.uid === btn.dataset.manDup);
        if (idx < 0) return;
        const cloned = cloneQuestionForBuilder(teacherState.manualQuestions[idx]);
        cloned.id = cloned.uid;
        teacherState.manualQuestions.splice(idx + 1, 0, cloned);
        renderManualQuestions();
      });
    });

    listEl.querySelectorAll('[data-man-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (teacherState.manualQuestions.length <= 1) return;
        teacherState.manualQuestions = teacherState.manualQuestions.filter((item) => item.uid !== btn.dataset.manDel);
        renderManualQuestions();
      });
    });
  }

  function validateAndBuildManualPayload() {
    const title = document.querySelector('#manTitle')?.value.trim() || '';
    const level = document.querySelector('#manLevel')?.value || 'cap3';
    const topicId = document.querySelector('#manTopic')?.value || 'all';
    const kind = document.querySelector('#manKind')?.value || 'practice';
    const durRaw = document.querySelector('#manDuration')?.value.trim() || '';

    const warnings = [];
    const errors = [];

    if (!title) errors.push('Chưa nhập tên đề thi.');
    let durationMinutes;
    if (durRaw !== '') {
      const d = Number(durRaw);
      if (!Number.isFinite(d) || d < 1 || d > 600) {
        errors.push('Thời lượng làm bài phải từ 1 đến 600 phút.');
      } else {
        durationMinutes = Math.round(d);
      }
    }

    let status = 'published';
    let testConfig;
    if (kind === 'test') {
      try {
        const cfgRes = readTestConfigFields('manTest');
        status = cfgRes.status;
        testConfig = cfgRes.testConfig;
      } catch (err) {
        errors.push(err.message);
      }
    } else {
      status = document.querySelector('#manPracticeStatus')?.value || 'published';
    }

    const questions = teacherState.manualQuestions.map((q, idx) => {
      const label = `Câu ${idx + 1}`;
      const prompt = String(q.prompt || '').trim();
      if (!prompt) errors.push(`${label}: thiếu nội dung câu hỏi.`);
      const base = {
        id: q.id || q.uid,
        level,
        topicId: q.topicId || topicId || 'all',
        topicName: TOPIC_BY_ID[q.topicId]?.name || q.topicName || 'Giáo viên biên soạn',
        format: q.format,
        difficulty: q.difficulty || 'medium',
        prompt,
        solution: String(q.solution || '').trim()
      };

      if (q.format === 'mcq') {
        const choices = (q.choices || []).map((c) => String(c || '').trim());
        if (choices.length < 2 || choices.some((c) => !c)) {
          errors.push(`${label} (Trắc nghiệm): còn phương án A/B/C/D bị bỏ trống.`);
        }
        if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex >= choices.length) {
          errors.push(`${label} (Trắc nghiệm): chưa chọn đáp án đúng.`);
        }
        return { ...base, choices, answerIndex: q.answerIndex };
      }

      if (q.format === 'tf2025') {
        const statements = (q.statements || []).map((st, sIdx) => {
          const text = String(st.text || '').trim();
          if (!text) errors.push(`${label} (Đúng/Sai): ý ${st.label || ['a', 'b', 'c', 'd'][sIdx]} bị trống.`);
          return {
            label: st.label || ['a', 'b', 'c', 'd'][sIdx],
            text,
            isTrue: Boolean(st.isTrue)
          };
        });
        return { ...base, maxPoints: 1, statements };
      }

      if (q.format === 'short') {
        const num = parseNumericInput(q.answerValue);
        if (!Number.isFinite(num)) {
          errors.push(`${label} (Trả lời ngắn): đáp án số không hợp lệ.`);
        } else {
          const disp = String(num).replace('.', ',');
          if (disp.length > 4) {
            warnings.push(`${label} (Trả lời ngắn): đáp án "${disp}" dài hơn 4 ký tự theo phiếu tô THPT.`);
          }
        }
        const out = {
          ...base,
          answerValue: Number.isFinite(num) ? num : 0,
          unit: String(q.unit || '').trim()
        };
        if (q.tolerance !== '' && q.tolerance !== undefined && Number.isFinite(Number(q.tolerance))) {
          out.tolerance = Number(q.tolerance);
        }
        return out;
      }

      // Essay
      const maxPoints = Number(q.maxPoints) > 0 ? Number(q.maxPoints) : 2;
      const rubric = (q.rubric || []).map((r, rIdx) => {
        const step = String(r.step || '').trim();
        const points = Number(r.points);
        if (!step) errors.push(`${label} (Tự luận): mục thang điểm ${rIdx + 1} chưa nhập nội dung.`);
        return { step: step || `Ý ${rIdx + 1}`, points: Number.isFinite(points) && points >= 0 ? points : 0 };
      });
      const rubricSum = rubric.reduce((s, r) => s + r.points, 0);
      if (Math.abs(rubricSum - maxPoints) > 0.01) {
        warnings.push(`${label} (Tự luận): tổng điểm rubric (${rubricSum}đ) khác điểm tối đa (${maxPoints}đ).`);
      }
      return { ...base, maxPoints, rubric };
    });

    if (!questions.some((q) => q.solution)) {
      warnings.push('Đề chưa có lời giải chi tiết nào (tuỳ chọn).');
    }

    const payload = {
      title,
      level,
      topicId,
      kind,
      status,
      questions
    };
    if (durationMinutes !== undefined) payload.durationMinutes = durationMinutes;
    if (testConfig) payload.testConfig = testConfig;

    return { payload, errors, warnings };
  }

  function openManualPreviewModal() {
    const { payload, errors, warnings } = validateAndBuildManualPayload();
    const modal = document.querySelector('#manualPreviewModal');
    const summaryEl = document.querySelector('#manualPreviewSummary');
    const alertsEl = document.querySelector('#manualPreviewAlerts');
    const bodyEl = document.querySelector('#manualPreviewBody');
    if (!modal || !summaryEl || !alertsEl || !bodyEl) return;

    const counts = { mcq: 0, tf2025: 0, short: 0, essay: 0 };
    for (const q of payload.questions) counts[q.format] = (counts[q.format] || 0) + 1;

    summaryEl.textContent = `${payload.title || '(Chưa đặt tên đề)'} · ${payload.questions.length} câu (TN: ${counts.mcq}, Đ/S: ${counts.tf2025}, TLN: ${counts.short}, Tự luận: ${counts.essay})`;

    const alertLines = [];
    if (errors.length) {
      alertLines.push(
        `<div class="preview-alert is-error"><strong>⛔ Lỗi cần sửa (${errors.length}):</strong><ul>${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul></div>`
      );
    } else {
      alertLines.push('<div class="preview-alert is-ok"><strong>✅ Cấu trúc câu hỏi &amp; đáp án hợp lệ!</strong></div>');
    }
    if (warnings.length) {
      alertLines.push(
        `<div class="preview-alert is-warn"><strong>⚠️ Lưu ý (${warnings.length}):</strong><ul>${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></div>`
      );
    }
    alertsEl.innerHTML = alertLines.join('');

    bodyEl.innerHTML = payload.questions
      .map((q, idx) => {
        let ansHtml = '';
        if (q.format === 'mcq') {
          ansHtml = q.choices
            .map(
              (c, cIdx) =>
                `<div class="preview-choice ${cIdx === q.answerIndex ? 'is-right' : ''}"><strong>${String.fromCharCode(65 + cIdx)}.</strong> ${renderPhysicsText(c || '(Trống)')}</div>`
            )
            .join('');
        } else if (q.format === 'tf2025') {
          ansHtml = q.statements
            .map(
              (st) =>
                `<div class="preview-choice"><strong>${escapeHtml(st.label)})</strong> ${renderPhysicsText(st.text || '(Trống)')} <span class="badge ${st.isTrue ? 'badge-success' : 'badge-danger'}">${st.isTrue ? 'Đúng' : 'Sai'}</span></div>`
            )
            .join('');
        } else if (q.format === 'short') {
          ansHtml = `<div class="muted">Đáp số chuẩn: <strong>${escapeHtml(String(q.answerValue).replace('.', ','))} ${escapeHtml(q.unit || '')}</strong></div>`;
        } else {
          const essayMaxPts = Number.isFinite(Number(q.maxPoints)) && Number(q.maxPoints) > 0 ? Number(q.maxPoints) : 2;
          ansHtml = `<div class="muted">Tự luận (${escapeHtml(essayMaxPts)}đ): ${(q.rubric || []).map((r) => `${escapeHtml(r.step)} (${escapeHtml(r.points)}đ)`).join(' · ')}</div>`;
        }
        return `
          <div class="preview-q-item">
            <div class="preview-q-head"><strong>Câu ${idx + 1}</strong> · <span class="badge badge-neutral">${formatLabel(q.format)}</span></div>
            <div class="mt-sm">${renderPhysicsText(q.prompt || '(Chưa nhập nội dung)')}</div>
            <div class="mt-sm">${ansHtml}</div>
            ${q.solution ? `<div class="solution-box mt-sm"><strong>Lời giải:</strong> ${renderPhysicsText(q.solution)}</div>` : ''}
          </div>
        `;
      })
      .join('');

    modal.classList.remove('is-hidden');
  }

  function syncTopicSelect({ rerenderQuestions = true } = {}) {
    const manLevel = document.querySelector('#manLevel');
    const manTopic = document.querySelector('#manTopic');
    if (!manTopic || !manLevel) return;
    const list = getTopicsByLevel(manLevel.value);
    manTopic.innerHTML =
      `<option value="all">Tổng hợp tất cả chuyên đề</option>` +
      list.map((t) => `<option value="${escapeHtml(t.id)}">[${escapeHtml(t.grade)}] ${escapeHtml(t.name)}</option>`).join('');
    if (rerenderQuestions) renderManualQuestions();
  }

  function resetManualBuilder() {
    teacherState.editingExamId = null;
    const titleEl = document.querySelector('#manTitle');
    const durEl = document.querySelector('#manDuration');
    const kindEl = document.querySelector('#manKind');
    const levelEl = document.querySelector('#manLevel');
    const pracStatusEl = document.querySelector('#manPracticeStatus');
    if (titleEl) titleEl.value = '';
    if (durEl) durEl.value = '';
    if (kindEl) kindEl.value = 'practice';
    if (levelEl) levelEl.value = 'cap3';
    if (pracStatusEl) pracStatusEl.value = 'published';
    syncTopicSelect({ rerenderQuestions: false });
    const testWrap = document.querySelector('#manTestConfigWrap');
    if (testWrap) testWrap.innerHTML = renderTestConfigFieldsHtml('manTest', {}, 'open');
    teacherState.manualQuestions = [createBlankQuestion('mcq', 'cap3', 'cap3-nhiet12')];
    renderManualTestConfigVisibility();
    renderManualEditBanner();
    renderManualQuestions();
  }

  function openExamInManualEditor(exam) {
    if (!exam) return;
    teacherState.editingExamId = exam.id;
    switchTab('generate');
    switchGenSubTab('manual');

    const level = ['cap2', 'cap3', 'daihoc', 'all'].includes(exam.level) ? exam.level : 'cap3';
    const titleEl = document.querySelector('#manTitle');
    const levelEl = document.querySelector('#manLevel');
    const topicEl = document.querySelector('#manTopic');
    const durEl = document.querySelector('#manDuration');
    const kindEl = document.querySelector('#manKind');
    const pracStatusEl = document.querySelector('#manPracticeStatus');

    if (titleEl) titleEl.value = exam.title || '';
    if (levelEl) levelEl.value = level;
    syncTopicSelect({ rerenderQuestions: false });
    if (topicEl) {
      topicEl.value = exam.topicId || 'all';
    }
    if (durEl) durEl.value = exam.durationMinutes || '';
    if (kindEl) kindEl.value = exam.kind === 'test' ? 'test' : 'practice';
    if (pracStatusEl) pracStatusEl.value = exam.status === 'draft' ? 'draft' : 'published';

    const testWrap = document.querySelector('#manTestConfigWrap');
    if (testWrap) {
      testWrap.innerHTML = renderTestConfigFieldsHtml('manTest', exam.testConfig || {}, exam.kind === 'test' ? exam.status : 'open');
    }

    teacherState.manualQuestions = (exam.questions || []).length
      ? exam.questions.map((q) => cloneQuestionForBuilder(q, level))
      : [createBlankQuestion('mcq', level, exam.topicId || 'all')];

    renderManualTestConfigVisibility();
    renderManualEditBanner();
    renderManualQuestions();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function initManualBuilder() {
    document.querySelectorAll('[data-gen-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('selection');
        switchGenSubTab(btn.dataset.genSubtab);
      });
    });

    const testWrap = document.querySelector('#manTestConfigWrap');
    if (testWrap) testWrap.innerHTML = renderTestConfigFieldsHtml('manTest', {}, 'open');

    const manLevel = document.querySelector('#manLevel');
    manLevel?.addEventListener('change', () => syncTopicSelect());
    syncTopicSelect();

    document.querySelector('#manKind')?.addEventListener('change', renderManualTestConfigVisibility);
    renderManualTestConfigVisibility();

    document.querySelectorAll('[data-man-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('selection');
        const fmt = btn.dataset.manAdd;
        const lv = document.querySelector('#manLevel')?.value || 'cap3';
        const tp = document.querySelector('#manTopic')?.value || 'all';
        teacherState.manualQuestions.push(createBlankQuestion(fmt, lv, tp));
        renderManualQuestions();
      });
    });

    document.querySelector('#btnManCancelEdit')?.addEventListener('click', () => {
      resetManualBuilder();
      showToast('Đã chuyển về tạo đề thủ công mới.', 'info');
    });

    document.querySelector('#btnManualPreview')?.addEventListener('click', openManualPreviewModal);
    document.querySelector('#btnCloseManualPreview')?.addEventListener('click', () => {
      document.querySelector('#manualPreviewModal')?.classList.add('is-hidden');
    });
    document.querySelector('#manualPreviewModal')?.addEventListener('click', (e) => {
      if (e.target === document.querySelector('#manualPreviewModal')) {
        document.querySelector('#manualPreviewModal')?.classList.add('is-hidden');
      }
    });

    document.querySelector('#formManualExam')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { payload, errors } = validateAndBuildManualPayload();
      if (errors.length) {
        showToast(errors[0], 'error');
        openManualPreviewModal();
        return;
      }

      const btn = document.querySelector('#btnManualSaveExam');
      if (btn) btn.disabled = true;
      try {
        if (teacherState.editingExamId) {
          const { exam } = await apiRequest(
            'PATCH',
            `/api/exams/${encodeURIComponent(teacherState.editingExamId)}`,
            payload
          );
          haptic('success');
          showToast(`Đã cập nhật đề "${exam.title}"!`, 'success');
          resetManualBuilder();
          await refreshState();
          switchTab(exam.kind === 'test' ? 'teacher-tests' : 'library');
        } else {
          const { exam } = await apiRequest('POST', '/api/exams/manual', payload);
          haptic('success');
          showToast(`Đã tạo đề thủ công "${exam.title}" (${exam.questions.length} câu)!`, 'success');
          resetManualBuilder();
          await refreshState();
          switchTab(exam.kind === 'test' ? 'teacher-tests' : 'library');
        }
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    renderManualEditBanner();
    renderManualQuestions();
  }

  // ---------------------------------------------------------------------------
  // Teacher Tests, Results & Student Management Dashboard
  // ---------------------------------------------------------------------------
  function testStatusBadge(exam) {
    if (exam.status === 'open') return '<span class="badge badge-success">Đang mở</span>';
    if (exam.status === 'closed') return '<span class="badge badge-danger">Đã đóng</span>';
    return '<span class="badge badge-neutral">Nháp</span>';
  }

  function renderTeacherTestsList() {
    const listEl = document.querySelector('#teacherTestsList');
    const countBadge = document.querySelector('#badgeTeacherTestCount');
    if (!listEl) return;

    const tests = (state.exams || []).filter((e) => e.kind === 'test');
    if (countBadge) countBadge.textContent = String(tests.length);

    if (!tests.length) {
      listEl.innerHTML = `
        <div class="card" style="text-align:center; padding: 28px;">
          <p class="muted">Chưa có bài kiểm tra nào. Hãy bấm <strong>＋ Tạo bài kiểm tra mới</strong> hoặc <strong>Gửi đề lên</strong> với loại Bài kiểm tra.</p>
        </div>`;
      return;
    }

    const attempts = state.attempts || [];
    listEl.innerHTML = tests
      .map((exam) => {
        const cfg = exam.testConfig || {};
        const subCount = attempts.filter((a) => a.examId === exam.id && a.submitterRole !== 'teacher').length;
        const classesLabel = cfg.allowedClasses?.length ? cfg.allowedClasses.join(', ') : 'Mọi lớp';
        const attemptsLabel = cfg.maxAttempts > 0 ? `${cfg.maxAttempts} lượt` : 'Không giới hạn';
        const openLabel = cfg.opensAt ? formatDateTime(cfg.opensAt) : 'Ngay lập tức';
        const closeLabel = cfg.closesAt ? formatDateTime(cfg.closesAt) : 'Không giới hạn';

        return `
          <article class="card teacher-test-card">
            <div class="teacher-test-head">
              <div>
                <div class="exam-card-badges">
                  ${testStatusBadge(exam)}
                  <span class="badge badge-primary">${exam.questions?.length || 0} câu · ${exam.durationMinutes || 15} phút</span>
                  <span class="badge badge-neutral">Đã nộp: ${subCount}</span>
                </div>
                <h3 class="mt-sm" style="margin-bottom:4px;">${escapeHtml(exam.title)}</h3>
                <div class="teacher-test-meta">
                  <span>👥 Lớp: <strong>${escapeHtml(classesLabel)}</strong></span>
                  <span>·</span>
                  <span>🔁 Tối đa: <strong>${attemptsLabel}</strong></span>
                  <span>·</span>
                  <span>🔑 Mã: <strong>${cfg.accessCode ? escapeHtml(cfg.accessCode) : 'Không'}</strong></span>
                  <span>·</span>
                  <span>📖 Đáp án sau nộp: <strong>${cfg.showSolutionsAfterSubmit === false ? 'Ẩn' : 'Hiện'}</strong></span>
                </div>
                <div class="teacher-test-meta mt-sm">
                  <span>🟢 Mở: ${escapeHtml(openLabel)}</span>
                  <span>·</span>
                  <span>🔴 Đóng: ${escapeHtml(closeLabel)}</span>
                </div>
              </div>
              <div class="btn-row">
                <button type="button" class="btn btn-sm ${exam.status === 'open' ? 'btn-gold' : 'btn-green'}" data-tt-toggle="${escapeHtml(exam.id)}">
                  ${exam.status === 'open' ? '🔒 Đóng bài' : '🔓 Mở bài'}
                </button>
                <button type="button" class="btn btn-tonal btn-sm" data-tt-share="${escapeHtml(exam.id)}">🔗 Giao đề</button>
                <button type="button" class="btn btn-tonal btn-sm" data-tt-config="${escapeHtml(exam.id)}">⚙️ Cấu hình</button>
                <button type="button" class="btn btn-primary btn-sm" data-tt-results="${escapeHtml(exam.id)}">📊 Kết quả (${subCount})</button>
                <button type="button" class="btn btn-outline btn-sm" data-tt-edit="${escapeHtml(exam.id)}">✏️ Sửa đề</button>
                <button type="button" class="btn btn-danger btn-sm" data-tt-del="${escapeHtml(exam.id)}" title="Xoá bài kiểm tra">🗑️</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-tt-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const exam = state.exams.find((e) => e.id === btn.dataset.ttToggle);
        if (!exam) return;
        const nextStatus = exam.status === 'open' ? 'closed' : 'open';
        try {
          await apiRequest('PATCH', `/api/exams/${encodeURIComponent(exam.id)}`, { status: nextStatus });
          await refreshState();
          showToast(`Đã ${nextStatus === 'open' ? 'mở' : 'đóng'} bài kiểm tra "${exam.title}".`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    listEl.querySelectorAll('[data-tt-share]').forEach((btn) => {
      btn.addEventListener('click', () => openShareExamModal?.(btn.dataset.ttShare));
    });

    listEl.querySelectorAll('[data-tt-config]').forEach((btn) => {
      btn.addEventListener('click', () => openTestConfigModal(btn.dataset.ttConfig));
    });

    listEl.querySelectorAll('[data-tt-results]').forEach((btn) => {
      btn.addEventListener('click', () => openResultsForExam(btn.dataset.ttResults));
    });

    listEl.querySelectorAll('[data-tt-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exam = state.exams.find((e) => e.id === btn.dataset.ttEdit);
        if (exam) openExamInManualEditor(exam);
      });
    });

    listEl.querySelectorAll('[data-tt-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const exam = state.exams.find((e) => e.id === btn.dataset.ttDel);
        if (!exam) return;
        const ok = await confirmAction('Xoá bài kiểm tra', `Bạn có chắc muốn xoá "${exam.title}"?`);
        if (!ok) return;
        try {
          await apiRequest('DELETE', `/api/exams/${encodeURIComponent(exam.id)}`);
          await refreshState();
          showToast('Đã xoá bài kiểm tra.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function openTestConfigModal(examId) {
    const exam = state.exams.find((e) => e.id === examId);
    if (!exam) return;
    teacherState.editingTestConfigExamId = examId;
    const modal = document.querySelector('#testConfigModal');
    const titleEl = document.querySelector('#testConfigModalTitle');
    const durEl = document.querySelector('#modalTestDuration');
    const wrapEl = document.querySelector('#modalTestConfigFields');
    if (!modal || !wrapEl) return;

    if (titleEl) titleEl.textContent = exam.title;
    if (durEl) durEl.value = exam.durationMinutes || 15;
    wrapEl.innerHTML = renderTestConfigFieldsHtml('modalTestCfg', exam.testConfig || {}, exam.status || 'open');
    modal.classList.remove('is-hidden');
  }

  function populateResultsExamDropdown() {
    const sel = document.querySelector('#teacherResultsExamSelect');
    if (!sel) return;
    const tests = (state.exams || []).filter((e) => e.kind === 'test');
    const practices = (state.exams || []).filter((e) => e.kind !== 'test');
    const current = teacherState.selectedResultsExamId;

    let html = `<option value="">Tất cả bài kiểm tra</option>`;
    if (tests.length) {
      html += `<optgroup label="Bài kiểm tra">${tests
        .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`)
        .join('')}</optgroup>`;
    }
    if (practices.length) {
      html += `<optgroup label="Đề ôn tập">${practices
        .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.title)}</option>`)
        .join('')}</optgroup>`;
    }
    sel.innerHTML = html;
    if (current && [...tests, ...practices].some((e) => e.id === current)) {
      sel.value = current;
    } else {
      sel.value = '';
      teacherState.selectedResultsExamId = '';
    }
  }

  async function loadTeacherResults() {
    const sel = document.querySelector('#teacherResultsExamSelect');
    if (sel) teacherState.selectedResultsExamId = sel.value;
    const qs = teacherState.selectedResultsExamId
      ? `?examId=${encodeURIComponent(teacherState.selectedResultsExamId)}`
      : '';
    try {
      const [data] = await Promise.all([
        apiRequest('GET', `/api/teacher/results${qs}`),
        refreshState()
      ]);
      teacherState.resultsPayload = data;
      renderTeacherResultsTable();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function getFilteredResults() {
    const raw = teacherState.resultsPayload?.results || [];
    const q = teacherState.resultsSearch.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((r) =>
      `${r.studentName} ${r.studentClass} ${r.studentCode} ${r.username} ${r.examTitle}`.toLowerCase().includes(q)
    );
  }

  function renderTeacherResultsTable() {
    const payload = teacherState.resultsPayload;
    const kpiEl = document.querySelector('#teacherResultsKpis');
    const distEl = document.querySelector('#teacherResultsDist');
    const wrapEl = document.querySelector('#teacherResultsTableWrap');
    const missingWrap = document.querySelector('#teacherMissingStudentsWrap');
    if (!wrapEl) return;

    if (!payload) {
      wrapEl.innerHTML = '<p class="muted">Đang tải kết quả...</p>';
      if (kpiEl) kpiEl.innerHTML = '';
      if (distEl) distEl.innerHTML = '';
      if (missingWrap) missingWrap.innerHTML = '';
      return;
    }

    const filtered = getFilteredResults();
    const missing = payload.missingStudents || [];
    const uniqueSubmitters = new Set(filtered.map((r) => r.studentId || r.username)).size;
    const avg10 = filtered.length
      ? formatViNumber(filtered.reduce((s, r) => s + (Number(r.score10) || 0), 0) / filtered.length, 2)
      : '—';
    const max10 = filtered.length
      ? formatViNumber(Math.max(...filtered.map((r) => Number(r.score10) || 0)), 2)
      : '—';

    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="kpi-card"><div class="kpi-value">${filtered.length}</div><div class="kpi-label">Lượt đã nộp</div></div>
        <div class="kpi-card"><div class="kpi-value">${uniqueSubmitters}</div><div class="kpi-label">Học sinh đã nộp</div></div>
        <div class="kpi-card"><div class="kpi-value">${avg10}</div><div class="kpi-label">Điểm trung bình (/10)</div></div>
        <div class="kpi-card"><div class="kpi-value">${max10}</div><div class="kpi-label">Điểm cao nhất</div></div>
        ${payload.examId ? `<div class="kpi-card"><div class="kpi-value">${missing.length}</div><div class="kpi-label">Chưa nộp bài</div></div>` : ''}
      `;
    }

    if (distEl) {
      if (!filtered.length) {
        distEl.innerHTML = '';
      } else {
        const tiers = [
          { key: 'gioi', label: 'Giỏi (≥8,0)', cls: 'is-gioi', count: 0 },
          { key: 'kha', label: 'Khá (6,5–7,9)', cls: 'is-kha', count: 0 },
          { key: 'dat', label: 'Đạt (5,0–6,4)', cls: 'is-dat', count: 0 },
          { key: 'yeu', label: 'Chưa đạt (<5,0)', cls: 'is-yeu', count: 0 }
        ];
        for (const r of filtered) {
          const s = Number(r.score10) || 0;
          if (s >= 8) tiers[0].count++;
          else if (s >= 6.5) tiers[1].count++;
          else if (s >= 5) tiers[2].count++;
          else tiers[3].count++;
        }
        const total = filtered.length;
        distEl.innerHTML = `
          <div class="score-dist-card">
            <div class="score-dist-head">
              <strong>Phổ điểm (${total} bài nộp)</strong>
              <div class="score-dist-legend">
                ${tiers.map((t) => `<span><i class="dist-dot ${t.cls}"></i>${t.label}: <strong>${t.count}</strong></span>`).join('')}
              </div>
            </div>
            <div class="score-dist-bar">
              ${tiers
                .filter((t) => t.count > 0)
                .map((t) => `<div class="score-dist-seg ${t.cls}" style="width:${((t.count / total) * 100).toFixed(1)}%" title="${t.label}: ${t.count}"></div>`)
                .join('')}
            </div>
          </div>`;
      }
    }

    if (!filtered.length) {
      wrapEl.innerHTML = '<p class="muted" style="padding:12px 0;">Chưa có bài nộp nào khớp bộ lọc hiện tại.</p>';
    } else {
      const showExamCol = !payload.examId;
      wrapEl.innerHTML = `
        <div class="table-scroll">
          <table class="vux-table">
            <thead>
              <tr>
                <th>STT</th>
                <th>Họ tên</th>
                <th>Lớp</th>
                <th>Mã HS</th>
                <th>Username</th>
                ${showExamCol ? '<th>Bài kiểm tra</th>' : ''}
                <th>Lượt</th>
                <th>Điểm /10</th>
                <th>Thời gian làm</th>
                <th>Thời điểm nộp</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map(
                  (r, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><strong>${escapeHtml(r.studentName || '—')}</strong></td>
                    <td>${escapeHtml(r.studentClass || '—')}</td>
                    <td>${escapeHtml(r.studentCode || '—')}</td>
                    <td><code>${escapeHtml(r.username || '—')}</code></td>
                    ${showExamCol ? `<td>${escapeHtml(r.examTitle || '—')}</td>` : ''}
                    <td>#${r.attemptNumber || 1}</td>
                    <td><span class="badge ${r.score10 >= 8 ? 'badge-success' : r.score10 >= 5 ? 'badge-warning' : 'badge-danger'}">${formatViNumber(r.score10, 2)}</span></td>
                    <td>${formatClock(r.timeSpentSeconds || 0)}</td>
                    <td>${escapeHtml(formatDateTime(r.submittedAt))}</td>
                    <td><button type="button" class="btn btn-tonal btn-sm" data-view-attempt="${escapeHtml(r.id)}">🔍 Chi tiết</button></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      wrapEl.querySelectorAll('[data-view-attempt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = filtered.find((r) => r.id === btn.dataset.viewAttempt);
          if (item) openAttemptDetailModal(item);
        });
      });
    }

    if (missingWrap) {
      if (!payload.examId) {
        missingWrap.innerHTML = '';
      } else if (!missing.length) {
        missingWrap.innerHTML = `
          <div class="card mt-md">
            <div class="card-head">
              <h4>Học sinh chưa nộp bài</h4>
              <span class="badge badge-success">0 học sinh</span>
            </div>
            <p class="muted">Tất cả học sinh thuộc phạm vi lớp của bài kiểm tra đã nộp bài.</p>
          </div>`;
      } else {
        missingWrap.innerHTML = `
          <div class="card mt-md">
            <div class="card-head">
              <h4>Học sinh chưa nộp bài</h4>
              <span class="badge badge-warning">${missing.length} học sinh</span>
            </div>
            <div class="table-scroll mt-sm">
              <table class="vux-table">
                <thead>
                  <tr>
                    <th>STT</th>
                    <th>Họ tên</th>
                    <th>Lớp</th>
                    <th>Mã HS</th>
                    <th>Username</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  ${missing
                    .map(
                      (s, idx) => `
                      <tr>
                        <td>${idx + 1}</td>
                        <td><strong>${escapeHtml(s.fullName)}</strong></td>
                        <td>${escapeHtml(s.className || '—')}</td>
                        <td>${escapeHtml(s.studentCode || '—')}</td>
                        <td><code>${escapeHtml(s.username)}</code></td>
                        <td>${s.locked ? '<span class="badge badge-danger">Đã khoá</span>' : '<span class="badge badge-neutral">Chưa nộp</span>'}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>`;
      }
    }
  }

  function formatStudentResponseText(q, resp) {
    if (resp === undefined || resp === null || resp === '') return 'Bỏ trống';
    if (q?.format === 'mcq') {
      const idx = typeof resp === 'number' ? resp : Number(resp?.selected);
      return Number.isInteger(idx) && idx >= 0 ? `Chọn ${String.fromCharCode(65 + idx)}` : 'Bỏ trống';
    }
    if (q?.format === 'tf2025') {
      if (typeof resp !== 'object') return 'Bỏ trống';
      const parts = ['a', 'b', 'c', 'd'].map((lbl) =>
        typeof resp[lbl] === 'boolean' ? `${lbl}:${resp[lbl] ? 'Đ' : 'S'}` : `${lbl}:—`
      );
      return parts.join(' · ');
    }
    if (q?.format === 'short') {
      const val = typeof resp === 'object' ? resp.text : resp;
      return String(val ?? '').trim() || 'Bỏ trống';
    }
    if (q?.format === 'essay') {
      const text = String(resp?.text || '').trim();
      const pts = resp?.selfPoints !== undefined && resp?.selfPoints !== null ? ` (${resp.selfPoints}đ)` : '';
      return text ? `${text}${pts}` : `Chưa nhập bài${pts}`;
    }
    return String(resp);
  }

  function formatCorrectAnswerText(q) {
    if (!q) return '';
    if (q.format === 'mcq') return `Đáp án ${String.fromCharCode(65 + (q.answerIndex || 0))}`;
    if (q.format === 'tf2025') return (q.statements || []).map((s) => `${s.label}:${s.isTrue ? 'Đ' : 'S'}`).join(' · ');
    if (q.format === 'short') return `${q.answerDisplay || formatViNumber(q.answerValue, 2)} ${q.unit || ''}`.trim();
    return `Tự luận (${q.maxPoints || 2}đ)`;
  }

  function openAttemptDetailModal(resultItem) {
    const modal = document.querySelector('#attemptDetailModal');
    const titleEl = document.querySelector('#attemptDetailTitle');
    const metaEl = document.querySelector('#attemptDetailMeta');
    const bodyEl = document.querySelector('#attemptDetailBody');
    if (!modal || !bodyEl) return;

    const fullAttempt = (state.attempts || []).find((a) => a.id === resultItem.id);
    const exam = (state.exams || []).find((e) => e.id === resultItem.examId);
    const qMap = new Map((exam?.questions || []).map((q, idx) => [q.id, { q, idx }]));
    const items = resultItem.items || resultItem.details || [];

    if (titleEl) {
      titleEl.textContent = `${resultItem.studentName || resultItem.username} · ${formatViNumber(resultItem.score10, 2)}/10đ`;
    }
    if (metaEl) {
      metaEl.textContent = `Bài: ${resultItem.examTitle} · Lớp: ${resultItem.studentClass || '—'} · Mã HS: ${resultItem.studentCode || '—'} · Lượt #${resultItem.attemptNumber || 1} · Thời gian: ${formatClock(resultItem.timeSpentSeconds || 0)} · Nộp lúc: ${formatDateTime(resultItem.submittedAt)}`;
    }

    bodyEl.innerHTML = items.length
      ? items
          .map((item, idx) => {
            const entry = qMap.get(item.questionId);
            const q = entry?.q;
            const qNum = entry ? entry.idx + 1 : idx + 1;
            const statusBadge =
              item.status === 'correct'
                ? '<span class="badge badge-success">Đúng</span>'
                : item.status === 'partial'
                  ? '<span class="badge badge-warning">Đúng một phần</span>'
                  : item.status === 'unanswered'
                    ? '<span class="badge badge-neutral">Bỏ trống</span>'
                    : '<span class="badge badge-danger">Sai</span>';
            const studentResp = fullAttempt?.responses?.[item.questionId];

            return `
              <div class="preview-q-item">
                <div class="card-head">
                  <div><strong>Câu ${qNum}</strong> ${statusBadge}</div>
                  <span class="badge badge-primary">+${item.earned}/${item.max}đ</span>
                </div>
                ${q ? `<div class="mt-sm">${renderPhysicsText(q.prompt)}</div>` : ''}
                <div class="mt-sm muted">
                  ${fullAttempt?.responses ? `Bài làm HS: <strong>${escapeHtml(formatStudentResponseText(q || item, studentResp))}</strong>` : ''}
                  ${q ? ` · Đáp án chuẩn: <strong>${escapeHtml(formatCorrectAnswerText(q))}</strong>` : ''}
                </div>
              </div>
            `;
          })
          .join('')
      : '<p class="muted">Không có dữ liệu chi tiết từng câu.</p>';

    modal.classList.remove('is-hidden');
  }

  function exportResultsCsv() {
    const filtered = getFilteredResults();
    if (!filtered.length) {
      showToast('Không có dữ liệu kết quả để xuất CSV.', 'error');
      return;
    }
    const headers = [
      'STT',
      'Họ tên',
      'Lớp',
      'Mã HS',
      'Username',
      'Bài kiểm tra',
      'Lượt thứ',
      'Điểm thang 10',
      'Điểm quy đổi',
      'Tối đa',
      'Độ chính xác (%)',
      'Thời gian làm (giây)',
      'Thời điểm nộp'
    ];
    const csvEscape = (val) => {
      const s = String(val ?? '');
      const neutralized = /^[=+\-@\t\r]/.test(s) && !/^-\d+(?:[.,]\d+)?$/.test(s) ? `'${s}` : s;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const rows = filtered.map((r, idx) => [
      idx + 1,
      r.studentName || '',
      r.studentClass || '',
      r.studentCode || '',
      r.username || '',
      r.examTitle || '',
      r.attemptNumber || 1,
      r.score10 ?? 0,
      r.earnedTotal ?? 0,
      r.maxTotal ?? 0,
      r.accuracy ?? 0,
      r.timeSpentSeconds ?? 0,
      formatDateTime(r.submittedAt)
    ]);
    const csvText = '\uFEFF' + [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `vux-ket-qua-${teacherState.selectedResultsExamId || 'tat-ca'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Đã xuất file kết quả CSV.', 'success');
  }

  async function loadTeacherStudents() {
    try {
      const data = await apiRequest('GET', '/api/teacher/students');
      teacherState.students = data.students || [];
      renderTeacherStudents();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderTeacherStudents() {
    const wrapEl = document.querySelector('#teacherStudentsTableWrap');
    const classSel = document.querySelector('#teacherStudentsClassFilter');
    const countBadge = document.querySelector('#badgeTeacherStudentCount');
    if (!wrapEl) return;

    const allStudents = teacherState.students || [];
    if (countBadge) countBadge.textContent = String(allStudents.length);

    if (classSel) {
      const classes = [...new Set(allStudents.map((s) => s.className).filter(Boolean))].sort();
      const prev = teacherState.studentsClassFilter;
      classSel.innerHTML =
        `<option value="">Tất cả các lớp</option>` +
        classes.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      classSel.value = classes.includes(prev) ? prev : '';
      teacherState.studentsClassFilter = classSel.value;
    }

    const q = teacherState.studentsSearch.trim().toLowerCase();
    const cls = teacherState.studentsClassFilter;
    const filtered = allStudents.filter((s) => {
      if (cls && s.className !== cls) return false;
      if (q) {
        const hay = `${s.fullName} ${s.className} ${s.schoolName || ''} ${s.studentCode} ${s.username}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      wrapEl.innerHTML = '<p class="muted" style="padding:12px 0;">Chưa có tài khoản học sinh nào khớp bộ lọc.</p>';
      return;
    }

    wrapEl.innerHTML = `
      <div class="table-scroll">
        <table class="vux-table">
          <thead>
            <tr>
              <th>Họ tên</th>
              <th>Lớp</th>
              <th>Mã HS</th>
              <th>Username</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (s) => `
                <tr>
                  <td><strong>${escapeHtml(s.fullName)}</strong></td>
                  <td>
                    ${escapeHtml(s.className || '—')}
                    ${s.schoolName ? `<div class="muted" style="font-size:0.78rem;">${escapeHtml(s.schoolName)}</div>` : ''}
                  </td>
                  <td>${escapeHtml(s.studentCode || '—')}</td>
                  <td><code>${escapeHtml(s.username)}</code></td>
                  <td>${s.locked ? '<span class="badge badge-danger">Đã khoá</span>' : '<span class="badge badge-success">Hoạt động</span>'}</td>
                  <td>
                    <div class="btn-row">
                      <button type="button" class="btn btn-sm ${s.locked ? 'btn-green' : 'btn-gold'}" data-stu-lock="${escapeHtml(s.id)}">
                        ${s.locked ? '🔓 Mở khoá' : '🔒 Khoá'}
                      </button>
                      <button type="button" class="btn btn-tonal btn-sm" data-stu-pwd="${escapeHtml(s.id)}">🔑 Mật khẩu</button>
                      <button type="button" class="btn btn-outline btn-sm" data-stu-edit="${escapeHtml(s.id)}">✏️ Sửa</button>
                      <button type="button" class="btn btn-danger btn-sm" data-stu-del="${escapeHtml(s.id)}" title="Xoá tài khoản">🗑️</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    wrapEl.querySelectorAll('[data-stu-lock]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const stu = teacherState.students.find((s) => s.id === btn.dataset.stuLock);
        if (!stu) return;
        try {
          await apiRequest('PATCH', `/api/teacher/students/${encodeURIComponent(stu.id)}`, { locked: !stu.locked });
          showToast(`Đã ${stu.locked ? 'mở khoá' : 'khoá'} tài khoản ${stu.fullName}.`, 'success');
          await loadTeacherStudents();
          await refreshState();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    wrapEl.querySelectorAll('[data-stu-pwd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stu = teacherState.students.find((s) => s.id === btn.dataset.stuPwd);
        if (!stu) return;
        teacherState.resetPwdStudentId = stu.id;
        const nameEl = document.querySelector('#studentResetPwdTitle');
        if (nameEl) nameEl.textContent = `Đặt lại mật khẩu cho ${stu.fullName} (${stu.username})`;
        const inputEl = document.querySelector('#studentResetPwdInput');
        if (inputEl) inputEl.value = '';
        document.querySelector('#studentResetPwdModal')?.classList.remove('is-hidden');
        inputEl?.focus();
      });
    });

    wrapEl.querySelectorAll('[data-stu-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stu = teacherState.students.find((s) => s.id === btn.dataset.stuEdit);
        if (!stu) return;
        teacherState.editingStudentId = stu.id;
        document.querySelector('#editStuFullName').value = stu.fullName || '';
        document.querySelector('#editStuClassName').value = stu.className || '';
        document.querySelector('#editStuCode').value = stu.studentCode || '';
        const schoolInput = document.querySelector('#editStuSchoolName');
        if (schoolInput) schoolInput.value = stu.schoolName || '';
        document.querySelector('#studentEditModal')?.classList.remove('is-hidden');
        document.querySelector('#editStuFullName')?.focus();
      });
    });

    wrapEl.querySelectorAll('[data-stu-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const stu = teacherState.students.find((s) => s.id === btn.dataset.stuDel);
        if (!stu) return;
        const ok = await confirmAction('Xoá học sinh', `Xoá tài khoản "${stu.fullName}" (${stu.username})?`);
        if (!ok) return;
        try {
          await apiRequest('DELETE', `/api/teacher/students/${encodeURIComponent(stu.id)}`);
          showToast(`Đã xoá tài khoản ${stu.fullName}.`, 'success');
          await loadTeacherStudents();
          await refreshState();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  function switchTeacherSubTab(subTab, { skipAutoLoad = false } = {}) {
    teacherState.activeSubTab = subTab;
    document.querySelectorAll('[data-teacher-subtab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.teacherSubtab === subTab);
    });
    document.querySelector('#teacherSubTests')?.classList.toggle('is-hidden', subTab !== 'tests');
    document.querySelector('#teacherSubResults')?.classList.toggle('is-hidden', subTab !== 'results');
    document.querySelector('#teacherSubStudents')?.classList.toggle('is-hidden', subTab !== 'students');

    if (subTab === 'results' && !skipAutoLoad) {
      populateResultsExamDropdown();
      loadTeacherResults();
    } else if (subTab === 'students' && !skipAutoLoad) {
      loadTeacherStudents();
    }
  }

  async function openResultsForExam(examId) {
    teacherState.selectedResultsExamId = examId || '';
    switchTeacherSubTab('results', { skipAutoLoad: true });
    populateResultsExamDropdown();
    const sel = document.querySelector('#teacherResultsExamSelect');
    if (sel) sel.value = teacherState.selectedResultsExamId;
    await loadTeacherResults();
  }

  function renderTeacherDashboard() {
    if (state.user?.role !== 'teacher') return;
    if (Array.isArray(state.users)) teacherState.students = state.users;
    renderTeacherTestsList();
    populateResultsExamDropdown();
    renderTeacherStudents();
  }

  function initTeacherDashboard() {
    document.querySelectorAll('[data-teacher-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic('selection');
        switchTeacherSubTab(btn.dataset.teacherSubtab);
      });
    });

    document.querySelector('#btnQuickCreateManualTest')?.addEventListener('click', () => {
      resetManualBuilder();
      switchTab('generate');
      switchGenSubTab('manual');
      const kindEl = document.querySelector('#manKind');
      if (kindEl) {
        kindEl.value = 'test';
        renderManualTestConfigVisibility();
      }
    });

    document.querySelector('#btnQuickImportTest')?.addEventListener('click', () => {
      switchTab('online');
      const kindEl = document.querySelector('#importKind');
      if (kindEl) {
        kindEl.value = 'test';
        kindEl.dispatchEvent(new Event('change'));
      }
    });

    // Test config modal
    document.querySelector('#btnCloseTestConfigModal')?.addEventListener('click', () => {
      document.querySelector('#testConfigModal')?.classList.add('is-hidden');
    });
    document.querySelector('#btnCancelTestConfig')?.addEventListener('click', () => {
      document.querySelector('#testConfigModal')?.classList.add('is-hidden');
    });
    document.querySelector('#testConfigModal')?.addEventListener('click', (e) => {
      if (e.target === document.querySelector('#testConfigModal')) {
        document.querySelector('#testConfigModal')?.classList.add('is-hidden');
      }
    });
    document.querySelector('#formTestConfig')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!teacherState.editingTestConfigExamId) return;
      try {
        const dur = Number(document.querySelector('#modalTestDuration')?.value);
        if (!Number.isFinite(dur) || dur < 1 || dur > 600) {
          throw new Error('Thời lượng làm bài phải nằm trong khoảng 1–600 phút.');
        }
        const { status, testConfig } = readTestConfigFields('modalTestCfg');
        await apiRequest('PATCH', `/api/exams/${encodeURIComponent(teacherState.editingTestConfigExamId)}`, {
          durationMinutes: Math.round(dur),
          status,
          testConfig
        });
        document.querySelector('#testConfigModal')?.classList.add('is-hidden');
        await refreshState();
        showToast('Đã cập nhật cấu hình bài kiểm tra.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Results controls
    document.querySelector('#teacherResultsExamSelect')?.addEventListener('change', loadTeacherResults);
    document.querySelector('#teacherResultsSearch')?.addEventListener('input', (e) => {
      teacherState.resultsSearch = e.target.value;
      renderTeacherResultsTable();
    });
    document.querySelector('#btnReloadResults')?.addEventListener('click', loadTeacherResults);
    document.querySelector('#btnExportResultsCsv')?.addEventListener('click', exportResultsCsv);

    // Import Student Score Receipts Modal
    const closeReceiptsModal = () => document.querySelector('#importReceiptsModal')?.classList.add('is-hidden');
    document.querySelector('#btnOpenImportReceiptsModal')?.addEventListener('click', () => {
      const ta = document.querySelector('#importReceiptsTextarea');
      if (ta) ta.value = '';
      document.querySelector('#importReceiptsModal')?.classList.remove('is-hidden');
      ta?.focus();
    });
    document.querySelector('#btnCloseImportReceiptsModal')?.addEventListener('click', closeReceiptsModal);
    document.querySelector('#btnCancelImportReceipts')?.addEventListener('click', closeReceiptsModal);
    document.querySelector('#importReceiptsModal')?.addEventListener('click', (e) => {
      if (e.target === document.querySelector('#importReceiptsModal')) closeReceiptsModal();
    });
    document.querySelector('#formImportReceipts')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = document.querySelector('#importReceiptsTextarea')?.value.trim() || '';
      if (!text) return;
      const btn = document.querySelector('#btnSubmitImportReceipts');
      if (btn) btn.disabled = true;
      try {
        const res = await apiRequest('POST', '/api/teacher/import-receipts', { text });
        closeReceiptsModal();
        haptic('success');
        showToast(
          `Đã nhập ${res.importedCount} phiếu điểm mới${res.skippedCount ? ` (bỏ qua ${res.skippedCount} trùng)` : ''}${res.invalidCount ? ` · ${res.invalidCount} mã lỗi` : ''}.`,
          'success'
        );
        await loadTeacherResults();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Attempt detail modal
    document.querySelector('#btnCloseAttemptDetail')?.addEventListener('click', () => {
      document.querySelector('#attemptDetailModal')?.classList.add('is-hidden');
    });
    document.querySelector('#attemptDetailModal')?.addEventListener('click', (e) => {
      if (e.target === document.querySelector('#attemptDetailModal')) {
        document.querySelector('#attemptDetailModal')?.classList.add('is-hidden');
      }
    });

    const downloadCsvFile = (csvText, fileName) => {
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(a.href);
    };

    const renderExcelImportPreview = () => {
      const wrap = document.querySelector('#excelImportPreviewWrap');
      if (!wrap) return;
      if (state.user?.role !== 'teacher' || !teacherState.excelRawRows.length) {
        teacherState.excelPreview = null;
        wrap.innerHTML = '';
        wrap.classList.add('is-hidden');
        return;
      }
      const passwordRule = document.querySelector('#excelPasswordRule')?.value || 'stt_class';
      const defaultClassName = document.querySelector('#excelDefaultClass')?.value.trim() || '';
      const defaultSchoolName = document.querySelector('#excelDefaultSchool')?.value.trim() || '';
      const existingUsernames = (teacherState.students || []).map((s) => s.username).filter(Boolean);
      const preview = prepareBulkStudents({
        rows: teacherState.excelRawRows,
        passwordRule,
        defaultClassName,
        defaultSchoolName,
        existingUsernames
      });
      teacherState.excelPreview = preview;

      const badgeFor = (item) => {
        if (item.status === 'ok') {
          return item.reason
            ? `<span class="badge badge-primary" title="${escapeHtml(item.reason)}">Hợp lệ*</span>`
            : '<span class="badge badge-success">Hợp lệ</span>';
        }
        if (item.status === 'duplicate') {
          return `<span class="badge badge-gold" title="${escapeHtml(item.reason)}">Trùng</span>`;
        }
        return `<span class="badge badge-danger" title="${escapeHtml(item.reason)}">Lỗi</span>`;
      };

      wrap.classList.remove('is-hidden');
      wrap.innerHTML = `
        <div class="excel-summary-pills">
          <span class="badge badge-primary">📄 ${escapeHtml(teacherState.excelFileName || 'Danh sách')} (${preview.items.length} dòng)</span>
          <span class="badge badge-success">Hợp lệ: ${preview.validCount}</span>
          ${preview.duplicateCount ? `<span class="badge badge-gold">Trùng username: ${preview.duplicateCount}</span>` : ''}
          ${preview.errorCount ? `<span class="badge badge-danger">Lỗi: ${preview.errorCount}</span>` : ''}
        </div>
        <div class="table-scroll mt-sm">
          <table class="vux-table">
            <thead>
              <tr>
                <th>STT</th>
                <th>Họ tên</th>
                <th>Lớp</th>
                <th>Trường</th>
                <th>Mã HS</th>
                <th>Username</th>
                <th>Mật khẩu dự kiến</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              ${preview.items
                .map(
                  (item) => `
                  <tr>
                    <td>${escapeHtml(item.stt)}</td>
                    <td><strong>${escapeHtml(item.fullName || '—')}</strong></td>
                    <td>${escapeHtml(item.className || '—')}</td>
                    <td>${escapeHtml(item.schoolName || '—')}</td>
                    <td>${escapeHtml(item.studentCode || '—')}</td>
                    <td><code>${escapeHtml(item.username || '—')}</code></td>
                    <td><code>${escapeHtml(item.password || '—')}</code></td>
                    <td>${badgeFor(item)}${item.status !== 'ok' && item.reason ? `<div class="muted" style="font-size:0.75rem;">${escapeHtml(item.reason)}</div>` : ''}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
        <div class="btn-row mt-sm">
          <button type="button" id="btnConfirmExcelImport" class="btn btn-green" ${preview.validCount === 0 ? 'disabled' : ''}>
            ✅ Tạo ${preview.validCount} tài khoản
          </button>
          <button type="button" id="btnClearExcelImport" class="btn btn-outline">Huỷ file</button>
        </div>
      `;

      wrap.querySelector('#btnClearExcelImport')?.addEventListener('click', () => {
        teacherState.excelFileName = '';
        teacherState.excelRawRows = [];
        teacherState.excelPreview = null;
        const fileEl = document.querySelector('#excelStudentFile');
        if (fileEl) fileEl.value = '';
        renderExcelImportPreview();
      });

      wrap.querySelector('#btnConfirmExcelImport')?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        if (state.user?.role !== 'teacher') {
          showToast('Chỉ giáo viên mới có quyền nhập tài khoản từ Excel.', 'error');
          return;
        }
        btn.disabled = true;
        try {
          const res = await apiRequest('POST', '/api/teacher/students/bulk', {
            students: teacherState.excelRawRows,
            passwordRule,
            defaultClassName,
            defaultSchoolName
          });
          teacherState.lastBulkCreated = Array.isArray(res.created) ? res.created : [];
          teacherState.excelFileName = '';
          teacherState.excelRawRows = [];
          teacherState.excelPreview = null;
          const fileEl = document.querySelector('#excelStudentFile');
          if (fileEl) fileEl.value = '';
          renderExcelImportPreview();

          const resWrap = document.querySelector('#excelImportResultWrap');
          if (resWrap) {
            resWrap.classList.remove('is-hidden');
            resWrap.innerHTML = `
              <div class="excel-result-box">
                <div>
                  <strong>Đã tạo ${res.createdCount} tài khoản học sinh</strong>
                  ${res.skippedCount ? ` · Bỏ qua ${res.skippedCount} trùng` : ''}
                  ${res.errorCount ? ` · ${res.errorCount} dòng lỗi` : ''}
                  <div class="muted" style="font-size:0.82rem;">Hãy tải file CSV để lưu lại mật khẩu khởi tạo phát cho học sinh (hệ thống chỉ lưu bản mã hóa).</div>
                </div>
                ${teacherState.lastBulkCreated.length ? '<button type="button" id="btnDownloadCreatedCredentials" class="btn btn-primary btn-sm">⬇️ Tải danh sách tài khoản + MK (.csv)</button>' : ''}
              </div>
            `;
            resWrap.querySelector('#btnDownloadCreatedCredentials')?.addEventListener('click', () => {
              downloadCsvFile(
                buildCredentialsCsv(teacherState.lastBulkCreated),
                `vux-tai-khoan-hoc-sinh-${new Date().toISOString().slice(0, 10)}.csv`
              );
              showToast('Đã tải danh sách tài khoản và mật khẩu khởi tạo.', 'success');
            });
          }

          haptic('success');
          showToast(`Đã tạo nhanh ${res.createdCount} tài khoản học sinh từ Excel.`, 'success');
          await loadTeacherStudents();
          await refreshState();
        } catch (err) {
          btn.disabled = false;
          showToast(err.message, 'error');
        }
      });
    };

    document.querySelector('#btnDownloadStudentTemplate')?.addEventListener('click', () => {
      downloadCsvFile(buildSampleStudentsCsv(), 'vux-mau-danh-sach-hoc-sinh.csv');
      showToast('Đã tải file mẫu. Bạn có thể mở và lưu lại bằng Excel (.xlsx hoặc .csv).', 'success');
    });

    document.querySelector('#excelStudentFile')?.addEventListener('change', async (e) => {
      if (state.user?.role !== 'teacher') {
        showToast('Chỉ giáo viên mới có quyền nhập file Excel.', 'error');
        e.target.value = '';
        return;
      }
      const file = e.target.files?.[0];
      const resWrap = document.querySelector('#excelImportResultWrap');
      if (resWrap) resWrap.classList.add('is-hidden');
      if (!file) {
        teacherState.excelFileName = '';
        teacherState.excelRawRows = [];
        renderExcelImportPreview();
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const rows = await parseStudentSpreadsheet({ fileName: file.name, buffer });
        const records = extractStudentRecordsFromRows(rows);
        teacherState.excelFileName = file.name;
        teacherState.excelRawRows = records;
        renderExcelImportPreview();
        showToast(`Đã đọc ${records.length} học sinh từ "${file.name}". Kiểm tra trước khi tạo.`, 'success');
      } catch (err) {
        teacherState.excelFileName = '';
        teacherState.excelRawRows = [];
        renderExcelImportPreview();
        e.target.value = '';
        showToast(err.message, 'error');
      }
    });

    ['#excelPasswordRule', '#excelDefaultClass', '#excelDefaultSchool'].forEach((sel) => {
      const el = document.querySelector(sel);
      el?.addEventListener(sel === '#excelPasswordRule' ? 'change' : 'input', renderExcelImportPreview);
    });

    // Student management
    document.querySelector('#formTeacherCreateStudent')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = document.querySelector('#newStuUsername')?.value.trim() || '';
      const password = document.querySelector('#newStuPassword')?.value || '';
      const fullName = document.querySelector('#newStuFullName')?.value.trim() || '';
      const className = document.querySelector('#newStuClassName')?.value.trim() || '';
      const schoolName = document.querySelector('#newStuSchoolName')?.value.trim() || '';
      const studentCode = document.querySelector('#newStuCode')?.value.trim() || '';
      try {
        const res = await apiRequest('POST', '/api/teacher/students', {
          username,
          password,
          fullName,
          className,
          schoolName,
          studentCode
        });
        e.target.reset();
        haptic('success');
        showToast(`Đã tạo tài khoản học sinh "${res.student.fullName}".`, 'success');
        await loadTeacherStudents();
        await refreshState();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.querySelector('#teacherStudentsSearch')?.addEventListener('input', (e) => {
      teacherState.studentsSearch = e.target.value;
      renderTeacherStudents();
    });
    document.querySelector('#teacherStudentsClassFilter')?.addEventListener('change', (e) => {
      teacherState.studentsClassFilter = e.target.value;
      renderTeacherStudents();
    });

    // Reset student password modal
    document.querySelector('#btnCloseStuPwdModal')?.addEventListener('click', () => {
      document.querySelector('#studentResetPwdModal')?.classList.add('is-hidden');
    });
    document.querySelector('#btnCancelStuPwd')?.addEventListener('click', () => {
      document.querySelector('#studentResetPwdModal')?.classList.add('is-hidden');
    });
    document.querySelector('#formStudentResetPwd')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!teacherState.resetPwdStudentId) return;
      const password = document.querySelector('#studentResetPwdInput')?.value || '';
      if (password.length < 4) {
        showToast('Mật khẩu mới phải có ít nhất 4 ký tự.', 'error');
        return;
      }
      try {
        await apiRequest('PATCH', `/api/teacher/students/${encodeURIComponent(teacherState.resetPwdStudentId)}`, {
          password
        });
        document.querySelector('#studentResetPwdModal')?.classList.add('is-hidden');
        showToast('Đã đặt lại mật khẩu cho học sinh.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Edit student modal
    document.querySelector('#btnCloseStuEditModal')?.addEventListener('click', () => {
      document.querySelector('#studentEditModal')?.classList.add('is-hidden');
    });
    document.querySelector('#btnCancelStuEdit')?.addEventListener('click', () => {
      document.querySelector('#studentEditModal')?.classList.add('is-hidden');
    });
    document.querySelector('#formStudentEdit')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!teacherState.editingStudentId) return;
      const fullName = document.querySelector('#editStuFullName')?.value.trim() || '';
      const className = document.querySelector('#editStuClassName')?.value.trim() || '';
      const schoolName = document.querySelector('#editStuSchoolName')?.value.trim() || '';
      const studentCode = document.querySelector('#editStuCode')?.value.trim() || '';
      if (!fullName) {
        showToast('Họ và tên không được để trống.', 'error');
        return;
      }
      try {
        await apiRequest('PATCH', `/api/teacher/students/${encodeURIComponent(teacherState.editingStudentId)}`, {
          fullName,
          className,
          schoolName,
          studentCode
        });
        document.querySelector('#studentEditModal')?.classList.add('is-hidden');
        showToast('Đã cập nhật thông tin học sinh.', 'success');
        await loadTeacherStudents();
        await refreshState();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  initManualBuilder();
  initTeacherDashboard();

  return {
    renderTeacherDashboard,
    openExamInManualEditor,
    openTestConfigModal,
    openResultsForExam,
    switchTeacherSubTab,
    switchGenSubTab,
    loadTeacherResults,
    loadTeacherStudents
  };
}
