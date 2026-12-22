/**
 * Vux — Unified Frontend Controller.
 * Adapts seamlessly to:
 *  1) Standalone Node.js Web Server (via /api/* REST endpoints with Bearer Token auth)
 *  2) AntiGem Mini App in Offline (1-device) or Server Vux (multi-device) mode
 */

import {
  LEVELS,
  TOPICS,
  FORMATS,
  MIN_DAILY_EXAMS,
  countDailyGeneratedExams,
  generateExam,
  getTopicsByLevel,
  getVietnamDateKey
} from './physics-engine.js';
import { gradeExam, gradeQuestion, computeTopicStats, computeDifficultyStats } from './exam-grader.js';
import { renderPhysicsText, escapeHtml, formatViNumber } from './math-render.js';
import { fetchOnlineExam } from './online-fetcher.js';
import { parseExamText } from './text-parser.js';
import { buildGeminiPhysicsPrompt, parseGeminiExamPayload } from './ai-helper.js';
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
} from './exam-session.js';
import { handleMiniAppLocalRequest, mergePublicExamsFeed, syncMiniAppBackgroundTask } from './vux-miniapp-local.js';
import {
  encodeShareExamPackage,
  decodeShareExamPackage,
  encodeResultReceipt,
  sha256HexShare
} from './share-codec.js';
import {
  initAuthUI,
  showAuthScreen,
  hideAuthScreen,
  renderAuthTopbar,
  getMiniAppRuntimeMode,
  getMiniAppServerUrl,
  getRuntimeServerUrl,
  setRuntimeMode,
  setRuntimeServerUrl,
  normalizeServerUrl,
  getSavedWebRuntimePreference,
  isStaticWebHost,
  isWebManualOffline,
  setWebManualOffline,
  getAnySavedQuickStudentProfile,
  getSavedQuickStudentCreds,
  saveQuickStudentCreds,
  getStoredAuthToken,
  setStoredAuthToken,
  closeChangePasswordModal
} from './vux-auth.js';
import {
  createTeacherController,
  renderTestConfigFieldsHtml,
  readTestConfigFields
} from './vux-teacher.js';

const IS_ANTIGEM = typeof window !== 'undefined' && Boolean(window.AntiGem);
const EPHEMERAL_TUNNEL_RE = /(\.lhr\.life|\.pinggy\.net|\.pinggy\.link|\.serveousercontent\.com)$/i;
const THEME_STORAGE_KEY = 'vatly_theme';
const FONT_SIZE_STORAGE_KEY = 'vatly_exam_font_size';
const DRAFT_OWNER_PREFIX = 'vux_draft_owner_';
const DEFAULT_EXAM_FONT_SIZE = 16;
const MIN_EXAM_FONT_SIZE = 14;
const MAX_EXAM_FONT_SIZE = 21;
const LIBRARY_PAGE_SIZE = 10;

// ---------------------------------------------------------------------------
// Application State
// ---------------------------------------------------------------------------
const state = {
  user: null,
  needsTeacherSetup: false,
  exams: [],
  attempts: [],
  practiceAttempts: [],
  testAttempts: [],
  users: [],
  schedule: null,
  scheduleLogs: [],
  settings: {
    hasGeminiApiKey: false,
    geminiKeyHint: '',
    aiProvider: 'gemini',
    aiBaseUrl: 'http://localhost:3001/v1',
    aiModel: 'auto',
    hasAiApiKey: false,
    aiKeyHint: '',
    customUrls: []
  },
  activeTab: 'library',
  filterLevel: 'all',
  filterTopic: 'all',
  filterSource: 'all',
  filterQuery: '',
  filterSort: 'newest',
  libraryPage: 1,
  // Active exam session
  activeExam: null,
  activeAccessCode: '',
  examMode: 'practice', // 'timed' | 'practice'
  examFocusMode: false,
  responses: {},
  flagged: new Set(),
  practiceMode: false,
  showHintButton: false,
  revealedSolutions: new Set(),
  checkedResults: {},
  questionSolutions: {},
  activePartTab: 'all',
  practiceIndex: 0,
  resultFilter: 'all',
  currentQuestionId: null,
  timing: null,
  timerIntervalId: null,
  timerWarned: false,
  examFontSize: DEFAULT_EXAM_FONT_SIZE,
  isSubmitting: false,
  submittedAttempt: null,
  pendingModalExam: null,
  pendingModalDraft: null,
  pendingTestExam: null,
  pendingTestDraft: null,
  pendingSharedToken: '',
  pendingSharedExamPreview: null,
  pendingLaunchExamId: '',
  preferredAuthRole: 'student',
  lastSharePackageLink: '',
  lastShareServerLink: '',
  lastServerRev: '',
  lastFeedRev: '',
  pendingLiveSync: false,
  sseConnected: false,
  pendingImportSource: ''
};

let teacherCtrl = null;
let isHandlingSessionExpiry = false;
let liveEventSource = null;
let liveSyncInFlight = false;
let liveSyncQueued = false;
let lastFeedCheckAt = 0;

// ---------------------------------------------------------------------------
// Unified API Transport (Server REST vs AntiGem Offline Local Store)
// ---------------------------------------------------------------------------
async function ensureMiniAppServerPermissions(baseUrl) {
  if (!IS_ANTIGEM || !window.AntiGem?.permissions) return;
  try {
    const netPerm = await window.AntiGem.permissions.request('network');
    if (netPerm === 'denied') {
      throw new Error('Bạn cần cấp quyền Internet (network) cho Mini App để kết nối Server Vux.');
    }
    const u = new URL(baseUrl);
    const host = u.hostname.toLowerCase();
    const isLocalHostOrLan =
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.startsWith('127.') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
    if (isLocalHostOrLan) {
      const localPerm = await window.AntiGem.permissions.request('localhost');
      if (localPerm === 'denied') {
        throw new Error('Bạn cần cấp quyền kết nối localhost / mạng nội bộ để kết nối Server Vux.');
      }
    }
  } catch (err) {
    if (err?.message) throw err;
  }
}

async function apiRequest(method, path, body = null) {
  const mode = getMiniAppRuntimeMode(IS_ANTIGEM);
  if (mode === 'offline') {
    const token = getStoredAuthToken(IS_ANTIGEM);
    return handleMiniAppLocalRequest(method, path, body, token);
  }

  const baseUrl = getRuntimeServerUrl(IS_ANTIGEM);
  if ((IS_ANTIGEM || isStaticWebHost()) && !baseUrl) {
    const err = new Error('Chưa cấu hình URL Server Vux.');
    err.status = 0;
    throw err;
  }
  if (IS_ANTIGEM) {
    await ensureMiniAppServerPermissions(baseUrl);
  }

  const opts = { method, headers: {} };
  const token = getStoredAuthToken(IS_ANTIGEM);
  if (token) {
    opts.headers.Authorization = `Bearer ${token}`;
  }
  if (body !== null) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${path}`, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Lỗi HTTP ${res.status}`);
    err.status = res.status;

    const isAuthMutation =
      path === '/api/auth/login' ||
      path === '/api/auth/register' ||
      path === '/api/auth/setup-teacher' ||
      path === '/api/auth/quick-student' ||
      path === '/api/auth/status';

    if (!isAuthMutation && (res.status === 401 || (res.status === 403 && /bị giáo viên khoá/i.test(err.message)))) {
      handleSessionExpired(err.message);
    }
    throw err;
  }
  return data;
}

function handleSessionExpired(reason) {
  if (isHandlingSessionExpiry) return;
  isHandlingSessionExpiry = true;
  setStoredAuthToken(IS_ANTIGEM, '');
  resetUserSessionState();
  checkAuthAndBoot()
    .finally(() => {
      isHandlingSessionExpiry = false;
      if (reason) showToast(reason, 'error');
    });
}

function resetUserSessionState() {
  stopLiveSync();
  if (state.activeExam) exitExamView(true);
  state.user = null;
  state.exams = [];
  state.attempts = [];
  state.practiceAttempts = [];
  state.testAttempts = [];
  state.users = [];
  state.schedule = null;
  state.scheduleLogs = [];
  state.settings = { hasGeminiApiKey: false, geminiKeyHint: '', customUrls: [] };
  state.activeTab = 'library';
  state.libraryPage = 1;
  state.lastServerRev = '';
  state.lastFeedRev = '';
  state.pendingLiveSync = false;
}

// ---------------------------------------------------------------------------
// UI Helpers
// ---------------------------------------------------------------------------
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function showToast(msg, type = 'info') {
  if (IS_ANTIGEM && window.AntiGem?.ui?.toast) {
    window.AntiGem.ui.toast(msg);
  }
  const container = $('#toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'is-error' : type === 'success' ? 'is-success' : ''}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function haptic(kind = 'selection') {
  if (IS_ANTIGEM && window.AntiGem?.device?.haptic) {
    try {
      window.AntiGem.device.haptic(kind);
    } catch {
      // ignore
    }
  }
}

async function confirmAction(title, message) {
  if (IS_ANTIGEM && window.AntiGem?.ui?.confirm) {
    return window.AntiGem.ui.confirm({ title, message, ok: 'Xác nhận', cancel: 'Hủy', destructive: true });
  }
  return window.confirm(message);
}

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', { hour12: false });
}

function levelBadge(lv) {
  if (lv === 'cap2') return '<span class="badge badge-success">Cấp 2 · THCS</span>';
  if (lv === 'cap3') return '<span class="badge badge-primary">Cấp 3 · THPT</span>';
  if (lv === 'daihoc') return '<span class="badge badge-warning">Đại học</span>';
  return '<span class="badge badge-neutral">Tổng hợp</span>';
}

function formatBadge(fmt) {
  const map = {
    thpt2025: 'Chuẩn THPT QG',
    mcq: 'Trắc nghiệm',
    tf2025: 'Đúng/Sai 2025',
    short: 'Trả lời ngắn',
    essay: 'Tự luận',
    mixed: 'Hỗn hợp 4 dạng'
  };
  const cls = fmt === 'thpt2025' ? 'badge-primary' : 'badge-neutral';
  return `<span class="badge ${cls}">${map[fmt] || fmt}</span>`;
}

function difficultyBadge(diff) {
  if (diff === 'easy') return '<span class="badge badge-success">Nhận biết</span>';
  if (diff === 'hard') return '<span class="badge badge-warning">Vận dụng</span>';
  return '<span class="badge badge-neutral">Thông hiểu</span>';
}

// ---------------------------------------------------------------------------
// Auth & Role Navigation Separation
// ---------------------------------------------------------------------------
function updateRuntimeBadge() {
  const el = $('#runtimeBadge');
  const mode = getMiniAppRuntimeMode(IS_ANTIGEM);
  $('#webSourceServerNotice')?.classList.toggle('is-hidden', mode === 'server');
  if (!el) return;
  if (!IS_ANTIGEM) {
    el.textContent =
      mode === 'offline'
        ? 'Vux Web · Chế độ Độc lập (Lưu cục bộ)'
        : 'Vux Web · Kết nối Server Vux';
  } else {
    el.textContent =
      mode === 'server'
        ? 'Vux Mini App · Chế độ Server (nhiều máy)'
        : 'Vux Mini App · Chế độ Offline (1 máy)';
  }
}

function applyRoleUI() {
  const role = state.user?.role || null;
  const isTeacher = role === 'teacher';

  updateRuntimeBadge();
  renderAuthTopbar(state.user, {
    isAntigem: IS_ANTIGEM,
    miniAppMode: getMiniAppRuntimeMode(IS_ANTIGEM),
    serverUrl: getRuntimeServerUrl(IS_ANTIGEM)
  });

  $$('[data-role="teacher"]').forEach((el) => {
    el.classList.toggle('is-hidden', !isTeacher);
  });

  $('#teacherLibraryCtas')?.classList.toggle('is-hidden', !isTeacher);
  $('#studentLibraryCtas')?.classList.toggle('is-hidden', isTeacher);
  $('#btnGoManageTests')?.classList.toggle('is-hidden', !isTeacher);

  const heroDesc = $('#libraryHeroDesc');
  if (heroDesc) {
    heroDesc.textContent = isTeacher
      ? 'Quản lý kho đề, tự tạo đề 4 dạng, giao bài kiểm tra và theo dõi kết quả học sinh trên Vux.'
      : 'Làm bài kiểm tra do giáo viên giao hoặc ôn tập thoải mái theo cấu trúc 3 Phần chuẩn Bộ GD&ĐT.';
  }

  const testSubDesc = $('#teacherTestsSubDesc');
  if (testSubDesc) {
    testSubDesc.textContent = isTeacher
      ? 'Danh sách các bài kiểm tra đang giao cho học sinh. Quản lý chi tiết & bảng điểm ở tab Kiểm tra.'
      : 'Các bài kiểm tra có tính giờ, giới hạn lượt làm và ghi nhận điểm chính thức về Giáo viên.';
  }

  if (!isTeacher && ['generate', 'online', 'teacher-tests'].includes(state.activeTab)) {
    state.activeTab = 'library';
  }
}

async function copyTextToClipboard(text, successMsg) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    showToast(successMsg, 'success');
  } catch {
    showToast('Không tự sao chép được — hãy bôi đen và sao chép thủ công.', 'error');
  }
}

async function openShareExamModal(examId) {
  const exam = (state.exams || []).find((e) => e.id === examId);
  if (!exam) return showToast('Không tìm thấy đề thi để chia sẻ.', 'error');

  const modal = $('#shareExamModal');
  const metaEl = $('#shareExamMeta');
  const serverSection = $('#shareServerSection');
  const serverInput = $('#shareServerLinkInput');
  const pkgInput = $('#sharePackageLinkInput');
  if (!modal || !pkgInput) return;

  try {
    const shareToken = await encodeShareExamPackage(exam);
    const webBase =
      window.location.origin.includes('localhost') ||
      window.location.origin.includes('127.0.0.1') ||
      window.location.protocol === 'file:'
        ? 'https://donutneverdie5-a11y.github.io/vux/'
        : `${window.location.origin}${window.location.pathname}`;
    const pkgUrl = `${webBase}#share=${shareToken}`;
    state.lastSharePackageLink = pkgUrl;
    pkgInput.value = pkgUrl;

    const activeMode = getMiniAppRuntimeMode(IS_ANTIGEM);
    const configuredSrv = getRuntimeServerUrl(IS_ANTIGEM);
    const sameOriginSrv =
      !IS_ANTIGEM && !isStaticWebHost() && activeMode === 'server' && !configuredSrv
        ? window.location.origin
        : configuredSrv;

    if (activeMode === 'server' && sameOriginSrv) {
      const srvUrl = `${webBase}?server=${encodeURIComponent(sameOriginSrv)}&exam=${encodeURIComponent(exam.id)}`;
      state.lastShareServerLink = srvUrl;
      if (serverInput) serverInput.value = srvUrl;
      serverSection?.classList.remove('is-hidden');
    } else {
      state.lastShareServerLink = '';
      serverSection?.classList.add('is-hidden');
    }

    if (metaEl) {
      metaEl.textContent = `${exam.title} · ${exam.questions?.length || 0} câu · ${exam.kind === 'test' ? 'Bài kiểm tra' : 'Ôn tập'}`;
    }
    modal.classList.remove('is-hidden');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function initDeepLinksAndAutoDiscovery() {
  const params = new URLSearchParams(window.location.search || '');
  const hashRaw = String(window.location.hash || '');

  const srvParam = params.get('server');
  if (srvParam) {
    try {
      const normalized = normalizeServerUrl(srvParam);
      if (normalized) {
        if (!IS_ANTIGEM) setWebManualOffline(false);
        setRuntimeServerUrl(IS_ANTIGEM, normalized);
        setRuntimeMode(IS_ANTIGEM, 'server');
      }
    } catch {
      // ignore invalid server URL param
    }
  }

  const examParam = params.get('exam');
  if (examParam) {
    state.pendingLaunchExamId = examParam.trim();
  }

  const hashMatch = hashRaw.match(/share=(v1\.[A-Za-z0-9_-]+)/);
  const shareParam = hashMatch ? hashMatch[1] : params.get('share');
  if (shareParam) {
    try {
      const { exam } = await decodeShareExamPackage(shareParam);
      state.pendingSharedToken = shareParam;
      state.pendingSharedExamPreview = exam;
      const banner = $('#sharedInviteBanner');
      const titleEl = $('#sharedInviteTitle');
      if (titleEl) titleEl.textContent = `${exam.title} (${exam.questions.length} câu)`;
      banner?.classList.remove('is-hidden');
    } catch (err) {
      showToast(err.message || 'Link chia sẻ đề không hợp lệ.', 'error');
    }
  }

  if (
    !srvParam &&
    !state.pendingSharedToken &&
    !IS_ANTIGEM &&
    isStaticWebHost() &&
    !isWebManualOffline()
  ) {
    let connectedViaDiscovery = false;
    try {
      const discRes = await fetch(`./server-discovery.json?t=${Date.now()}`, {
        signal: AbortSignal.timeout(3500)
      });
      if (discRes.ok) {
        const disc = await discRes.json();
        const candidate = disc?.serverUrl ? normalizeServerUrl(disc.serverUrl) : '';
        if (candidate) {
          const healthRes = await fetch(`${candidate}/api/health`, {
            signal: AbortSignal.timeout(7500)
          });
          const healthData = await healthRes.json().catch(() => null);
          if (healthRes.ok && healthData?.app === 'Vux') {
            setRuntimeServerUrl(false, candidate);
            setRuntimeMode(false, 'server');
            connectedViaDiscovery = true;
          }
        }
      }
    } catch {
      // discovery unreachable, inspect fallback below
    }

    if (!connectedViaDiscovery) {
      const existingSrv = getRuntimeServerUrl(false);
      if (existingSrv && EPHEMERAL_TUNNEL_RE.test(existingSrv)) {
        try {
          const prevRes = await fetch(`${existingSrv}/api/health`, { signal: AbortSignal.timeout(3000) });
          const prevData = await prevRes.json().catch(() => null);
          if (!prevRes.ok || prevData?.app !== 'Vux') {
            setRuntimeServerUrl(false, '');
            setRuntimeMode(false, 'offline');
          }
        } catch {
          setRuntimeServerUrl(false, '');
          setRuntimeMode(false, 'offline');
        }
      }
    }
  }
}

async function processPendingSharedOrTargetExam() {
  if (!state.user) return;
  const mode = getMiniAppRuntimeMode(IS_ANTIGEM);

  if (state.pendingSharedToken && state.pendingSharedExamPreview) {
    const shareToken = state.pendingSharedToken;
    const preview = state.pendingSharedExamPreview;
    state.pendingSharedToken = '';
    state.pendingSharedExamPreview = null;
    $('#sharedInviteBanner')?.classList.add('is-hidden');

    if (window.location.hash.includes('share=')) {
      try {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // ignore
      }
    }

    if (mode === 'offline') {
      try {
        const res = await apiRequest('POST', '/api/exams/import-shared', { shareToken });
        await refreshState();
        const target = state.exams.find((e) => e.id === res.exam.id) || res.exam;
        showToast(`Đã nhận đề "${target.title}".`, 'success');
        if (target.kind === 'test') openTestStartModal(target);
        else openExamModeModal(target);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const existing = state.exams.find((e) => e.id === preview.id);
    if (existing) {
      if (existing.kind === 'test') openTestStartModal(existing);
      else openExamModeModal(existing);
      return;
    }

    if (state.user.role === 'teacher') {
      try {
        const { exam } = await apiRequest('POST', '/api/exams/manual', {
          title: preview.title,
          level: preview.level,
          topicId: preview.topicId,
          kind: preview.kind,
          status: preview.status,
          durationMinutes: preview.durationMinutes,
          testConfig: preview.testConfig,
          questions: preview.questions
        });
        await refreshState();
        showToast(`Đã nhập đề chia sẻ "${exam.title}" lên Server.`, 'success');
        if (exam.kind === 'test') openTestStartModal(exam);
        else openExamModeModal(exam);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    // Student connected to another server opened a serverless #share link -> run directly in standalone mode
    const standaloneExam = { ...preview, isSharedStandalone: true };
    if (standaloneExam.kind === 'test') openTestStartModal(standaloneExam);
    else openExamModeModal(standaloneExam);
    return;
  }

  if (state.pendingLaunchExamId) {
    const targetId = state.pendingLaunchExamId;
    state.pendingLaunchExamId = '';
    const target = state.exams.find((e) => e.id === targetId);
    if (target) {
      if (target.kind === 'test') openTestStartModal(target);
      else openExamModeModal(target);
    } else {
      showToast('Không tìm thấy đề thi theo đường dẫn.', 'info');
    }
  }
}

async function checkAuthAndBoot({
  preferredRole = state.preferredAuthRole || 'student',
  skipAutoQuickResume = false
} = {}) {
  state.preferredAuthRole = preferredRole === 'teacher' ? 'teacher' : 'student';
  const mode = getMiniAppRuntimeMode(IS_ANTIGEM);
  const serverUrl = getRuntimeServerUrl(IS_ANTIGEM);
  updateRuntimeBadge();

  if (mode === 'server' && !serverUrl && (IS_ANTIGEM || isStaticWebHost())) {
    renderAuthTopbar(null, { isAntigem: IS_ANTIGEM, miniAppMode: mode, serverUrl });
    showAuthScreen({
      needsTeacherSetup: false,
      serverError: IS_ANTIGEM
        ? 'Hãy nhập URL Server Vux (VD: http://192.168.1.10:3456) và bấm Kết nối Server, hoặc chọn Chế độ Offline (1 máy).'
        : 'Hãy nhập URL Server Vux để kết nối máy chủ lớp học, hoặc chọn Chế độ Web Độc lập để dùng ngay trên trình duyệt.',
      isAntigem: IS_ANTIGEM,
      miniAppMode: mode,
      serverUrl,
      preferredRole: state.preferredAuthRole
    });
    return;
  }

  try {
    const authStatus = await apiRequest('GET', '/api/auth/status');
    state.needsTeacherSetup = Boolean(authStatus.needsTeacherSetup);

    if (authStatus.user) {
      state.user = authStatus.user;
      hideAuthScreen();
      applyRoleUI();
      switchTab(state.activeTab || 'library');
      await refreshState();
      if (IS_ANTIGEM && mode === 'offline' && state.schedule && state.user.role === 'teacher') {
        await syncMiniAppBackgroundTask(state.schedule);
      }
      startLiveSync();
      await processPendingSharedOrTargetExam();
      return;
    }

    if (getStoredAuthToken(IS_ANTIGEM)) {
      setStoredAuthToken(IS_ANTIGEM, '');
    }

    if (!skipAutoQuickResume && !IS_ANTIGEM && mode === 'server' && state.preferredAuthRole === 'student') {
      const exactCreds = getSavedQuickStudentCreds(false);
      const anyProfile = exactCreds || getAnySavedQuickStudentProfile(false);
      if (anyProfile?.fullName) {
        try {
          const quickPayload = {
            fullName: anyProfile.fullName,
            className: anyProfile.className || '',
            studentCode: anyProfile.studentCode || ''
          };
          if (exactCreds?.username && exactCreds?.quickKey) {
            quickPayload.resumeUsername = exactCreds.username;
            quickPayload.resumeQuickKey = exactCreds.quickKey;
          }
          const quickRes = await apiRequest('POST', '/api/auth/quick-student', quickPayload);
          if (quickRes?.token && quickRes?.user) {
            setStoredAuthToken(false, quickRes.token);
            if (quickRes.quickCredentials?.username && quickRes.quickCredentials?.quickKey) {
              saveQuickStudentCreds(false, {
                username: quickRes.quickCredentials.username,
                quickKey: quickRes.quickCredentials.quickKey,
                fullName: quickRes.user.fullName,
                className: quickRes.user.className || '',
                studentCode: quickRes.user.studentCode || ''
              });
            }
            state.user = quickRes.user;
            hideAuthScreen();
            applyRoleUI();
            switchTab(state.activeTab || 'library');
            await refreshState();
            await processPendingSharedOrTargetExam();
            return;
          }
        } catch {
          // fall through to auth screen
        }
      }
    }

    state.user = null;
    renderAuthTopbar(null, { isAntigem: IS_ANTIGEM, miniAppMode: mode, serverUrl });
    showAuthScreen({
      needsTeacherSetup: Boolean(authStatus.needsTeacherSetup),
      serverError: '',
      isAntigem: IS_ANTIGEM,
      miniAppMode: mode,
      serverUrl,
      preferredRole: state.preferredAuthRole
    });
  } catch (err) {
    if (!IS_ANTIGEM && !getSavedWebRuntimePreference() && !serverUrl) {
      setRuntimeMode(false, 'offline');
      return checkAuthAndBoot({ preferredRole: state.preferredAuthRole, skipAutoQuickResume });
    }
    if (!IS_ANTIGEM && isStaticWebHost() && !isWebManualOffline() && EPHEMERAL_TUNNEL_RE.test(serverUrl || '')) {
      setRuntimeServerUrl(false, '');
      setRuntimeMode(false, 'offline');
      showToast('Máy chủ tạm nghỉ — đang mở kho đề trên Web.', 'info');
      return checkAuthAndBoot({ preferredRole: state.preferredAuthRole, skipAutoQuickResume });
    }
    state.user = null;
    renderAuthTopbar(null, { isAntigem: IS_ANTIGEM, miniAppMode: mode, serverUrl });
    showAuthScreen({
      needsTeacherSetup: false,
      serverError: `Không kết nối được máy chủ Vux (${err.message}).`,
      isAntigem: IS_ANTIGEM,
      miniAppMode: mode,
      serverUrl,
      preferredRole: state.preferredAuthRole
    });
  }
}

function switchTab(tabId) {
  if (!state.user) return;
  if (state.user.role !== 'teacher' && ['generate', 'online', 'teacher-tests'].includes(tabId)) {
    tabId = 'library';
  }
  if (state.activeExam) exitExamView(true);
  state.activeTab = tabId;
  $$('.nav-tab').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.tab === tabId));
  $$('.tab-panel').forEach((sec) => {
    if (sec.id === 'view-exam' || sec.id === 'view-auth') return;
    sec.classList.toggle('is-active', sec.id === `tab-${tabId}`);
  });
  if (tabId === 'stats') renderStatsTab();
  if (tabId === 'teacher-tests' && state.user.role === 'teacher') {
    teacherCtrl?.renderTeacherDashboard();
  }
}

function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  const initialTheme = saved === 'dark' || saved === 'light' ? saved : 'light';
  document.documentElement.dataset.theme = initialTheme;

  $('#btnThemeToggle')?.addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const next = cur === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    localStorage.setItem(THEME_STORAGE_KEY, next);
  });
}

function applyExamFontSize(size, persist = true) {
  const numeric = Number(size);
  const clamped = Number.isFinite(numeric)
    ? Math.min(MAX_EXAM_FONT_SIZE, Math.max(MIN_EXAM_FONT_SIZE, Math.round(numeric)))
    : DEFAULT_EXAM_FONT_SIZE;
  state.examFontSize = clamped;
  document.documentElement.style.setProperty('--exam-font-size', `${clamped}px`);

  const btnDec = $('#btnFontDec');
  const btnInc = $('#btnFontInc');
  if (btnDec) {
    btnDec.disabled = clamped <= MIN_EXAM_FONT_SIZE;
    btnDec.title = `Giảm cỡ chữ (${clamped}px)`;
  }
  if (btnInc) {
    btnInc.disabled = clamped >= MAX_EXAM_FONT_SIZE;
    btnInc.title = `Tăng cỡ chữ (${clamped}px)`;
  }

  if (persist) {
    try {
      localStorage.setItem(FONT_SIZE_STORAGE_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
  }
}

function initExamFontSize() {
  let saved = DEFAULT_EXAM_FONT_SIZE;
  try {
    const raw = localStorage.getItem(FONT_SIZE_STORAGE_KEY);
    if (raw !== null && raw !== '') saved = Number(raw);
  } catch {
    // ignore storage errors
  }
  applyExamFontSize(saved, false);
}

// ---------------------------------------------------------------------------
// Draft Helpers (User-Scoped Owner Check)
// ---------------------------------------------------------------------------
function readExamDraft(examId) {
  if (!examId) return null;
  try {
    const owner = localStorage.getItem(`${DRAFT_OWNER_PREFIX}${examId}`);
    if (owner && state.user?.id && owner !== state.user.id) {
      return null;
    }
    const raw = localStorage.getItem(getDraftStorageKey(examId));
    return parseDraftPayload(raw, examId);
  } catch {
    return null;
  }
}

function clearExamDraft(examId) {
  if (!examId) return;
  try {
    localStorage.removeItem(getDraftStorageKey(examId));
    localStorage.removeItem(`${DRAFT_OWNER_PREFIX}${examId}`);
  } catch {
    // ignore storage errors
  }
}

// ---------------------------------------------------------------------------
// Test Availability & Library Rendering
// ---------------------------------------------------------------------------
function getTestAvailability(exam) {
  const cfg = exam.testConfig || {};
  if (exam.status === 'closed') {
    return { allowed: false, code: 'closed', label: 'Đã đóng', badgeClass: 'badge-danger' };
  }
  if (exam.status === 'draft') {
    return { allowed: false, code: 'draft', label: 'Nháp', badgeClass: 'badge-neutral' };
  }
  if (exam.status !== 'open') {
    return { allowed: false, code: 'unavailable', label: 'Chưa mở', badgeClass: 'badge-neutral' };
  }
  const nowMs = Date.now();
  if (cfg.opensAt) {
    const openMs = Date.parse(cfg.opensAt);
    if (Number.isFinite(openMs) && nowMs < openMs) {
      return { allowed: false, code: 'not_opened', label: 'Chưa đến giờ mở', badgeClass: 'badge-warning' };
    }
  }
  if (cfg.closesAt) {
    const closeMs = Date.parse(cfg.closesAt);
    if (Number.isFinite(closeMs) && nowMs > closeMs) {
      return { allowed: false, code: 'expired', label: 'Quá hạn', badgeClass: 'badge-danger' };
    }
  }
  const maxAttempts = Number(cfg.maxAttempts) || 0;
  const myAttempts = Number(exam.myAttemptCount) || 0;
  if (maxAttempts > 0 && myAttempts >= maxAttempts) {
    return { allowed: false, code: 'exhausted', label: 'Đã hết lượt', badgeClass: 'badge-neutral' };
  }
  return { allowed: true, code: 'open', label: 'Đang mở', badgeClass: 'badge-success' };
}

function populateTopicDropdown(selectEl, level, includeAllText) {
  if (!selectEl) return;
  const list = getTopicsByLevel(level);
  selectEl.innerHTML =
    `<option value="all">${escapeHtml(includeAllText)}</option>` +
    list.map((t) => `<option value="${t.id}">[${t.grade}] ${escapeHtml(t.name)}</option>`).join('');
}

function renderTopicQuickOverview() {
  const grid = $('#topicOverviewGrid');
  if (!grid) return;
  const topics = getTopicsByLevel(state.filterLevel);
  const isTeacher = state.user?.role === 'teacher';
  grid.innerHTML = topics
    .map(
      (t) => `<button type="button" class="topic-pill" data-quick-topic="${t.id}" data-quick-level="${t.level}">
        <span class="badge badge-neutral">${escapeHtml(t.grade)}</span>
        <span>${escapeHtml(t.name)}</span>
      </button>`
    )
    .join('');

  grid.querySelectorAll('.topic-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('selection');
      if (isTeacher) {
        $('#genLevel').value = btn.dataset.quickLevel;
        populateTopicDropdown($('#genTopic'), btn.dataset.quickLevel, 'Tổng hợp tất cả chuyên đề của cấp');
        $('#genTopic').value = btn.dataset.quickTopic;
        switchTab('generate');
        teacherCtrl?.switchGenSubTab('auto');
        showToast(`Đã chọn chuyên đề "${btn.textContent.trim()}" để tạo đề nhanh.`);
      } else {
        state.filterTopic = btn.dataset.quickTopic;
        const sel = $('#filterTopic');
        if (sel) sel.value = btn.dataset.quickTopic;
        state.libraryPage = 1;
        renderExamList();
      }
    });
  });
}

function getLatestAttemptsByExamId() {
  const map = new Map();
  for (const att of state.attempts || []) {
    if (!att?.examId) continue;
    const prev = map.get(att.examId);
    if (!prev) {
      map.set(att.examId, att);
      continue;
    }
    const curTs = Date.parse(att.submittedAt || '');
    const prevTs = Date.parse(prev.submittedAt || '');
    if (Number.isFinite(curTs) && (!Number.isFinite(prevTs) || curTs > prevTs)) {
      map.set(att.examId, att);
    }
  }
  return map;
}

function getPaginationNumbers(currentPage, totalPages) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('...');
    out.push(sorted[i]);
  }
  return out;
}

function renderLibraryPagination(paged) {
  const pagEl = $('#libraryPagination');
  if (!pagEl) return;
  if (!paged || paged.totalItems === 0 || paged.totalPages <= 1) {
    pagEl.innerHTML = '';
    return;
  }

  const pageTokens = getPaginationNumbers(paged.page, paged.totalPages);
  const numBtns = pageTokens
    .map((tok) => {
      if (tok === '...') return '<span class="pagination-info" aria-hidden="true">…</span>';
      const active = tok === paged.page;
      return `<button type="button" class="page-btn ${active ? 'is-active' : ''}" data-page="${tok}" aria-label="Trang ${tok}" ${active ? 'aria-current="page"' : ''}>${tok}</button>`;
    })
    .join('');

  pagEl.innerHTML = `
    <button type="button" class="page-btn" data-page="${paged.page - 1}" ${paged.page <= 1 ? 'disabled' : ''}>‹ Trước</button>
    ${numBtns}
    <button type="button" class="page-btn" data-page="${paged.page + 1}" ${paged.page >= paged.totalPages ? 'disabled' : ''}>Sau ›</button>
    <span class="pagination-info">${paged.startIndex + 1}–${paged.endIndex}/${paged.totalItems} đề</span>
  `;

  pagEl.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.page);
      if (!Number.isFinite(target) || target === state.libraryPage) return;
      state.libraryPage = target;
      renderExamList();
      $('#practiceLibrarySection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function renderTeacherTestCards(testExams, latestAttempts) {
  const grid = $('#teacherTestGrid');
  const countBadge = $('#badgeStudentTestCount');
  if (!grid) return;
  if (countBadge) countBadge.textContent = String(testExams.length);

  if (!testExams.length) {
    grid.innerHTML = `
      <div class="card" style="grid-column: 1 / -1; text-align:center; padding: 24px;">
        <p class="muted">Hiện chưa có bài kiểm tra nào từ Giáo viên.</p>
      </div>`;
    return;
  }

  const isTeacher = state.user?.role === 'teacher';
  grid.innerHTML = testExams
    .map((e) => {
      const cfg = e.testConfig || {};
      const qCount = e.questions?.length || 0;
      const avail = getTestAvailability(e);
      const maxAtt = Number(cfg.maxAttempts) || 0;
      const myAtt = Number(e.myAttemptCount) || 0;
      const attLabel = maxAtt > 0 ? `${myAtt}/${maxAtt}` : `${myAtt}/∞`;
      const hasCode = isTeacher ? Boolean(cfg.accessCode) : Boolean(cfg.hasAccessCode);
      const latest = latestAttempts.get(e.id);
      const latestBadge = latest
        ? `<span class="badge ${latest.score10 >= 8 ? 'badge-success' : latest.score10 >= 5 ? 'badge-warning' : 'badge-danger'}">Điểm: ${formatViNumber(latest.score10, 2)}/10</span>`
        : '';
      const draft = readExamDraft(e.id);
      const draftBadge = draft ? `<span class="badge badge-gold">📌 Dở ${draft.answeredCount}/${qCount}</span>` : '';

      const actionHtml = isTeacher
        ? `
          <div class="exam-card-actions">
            <button type="button" class="btn btn-primary btn-sm" data-open-test="${escapeHtml(e.id)}">👁️ Làm thử</button>
            <button type="button" class="btn btn-tonal btn-sm" data-test-results="${escapeHtml(e.id)}">📊 Điểm</button>
            <button type="button" class="btn btn-outline btn-sm" data-test-config="${escapeHtml(e.id)}">⚙️</button>
          </div>`
        : avail.allowed
          ? `
          <div class="exam-card-actions">
            <button type="button" class="btn btn-primary btn-sm" data-open-test="${escapeHtml(e.id)}">
              ${hasCode ? '🔑 Nhập mã & Làm bài' : '⏱ Làm bài kiểm tra'}
            </button>
          </div>`
          : `
          <div class="exam-card-actions">
            <button type="button" class="btn btn-outline btn-sm" disabled>${escapeHtml(avail.label)}</button>
          </div>`;

      return `
        <article class="exam-card is-test-card">
          <div>
            <div class="exam-card-top">
              <div class="exam-card-badges">
                <span class="badge ${avail.badgeClass}">${escapeHtml(avail.label)}</span>
                ${levelBadge(e.level)}
                ${hasCode ? '<span class="badge badge-warning">🔒 Cần mã bài</span>' : ''}
                ${latestBadge}
                ${draftBadge}
              </div>
              ${
                isTeacher
                  ? `<div class="btn-row">
                      <button type="button" class="btn btn-text btn-sm" data-share-exam="${escapeHtml(e.id)}" title="Giao đề / Sao chép Link">🔗</button>
                      <button type="button" class="btn btn-text btn-sm" data-edit-exam="${escapeHtml(e.id)}" title="Sửa đề">✏️</button>
                      <button type="button" class="btn btn-text btn-sm" data-delete-exam="${escapeHtml(e.id)}" title="Xoá đề">🗑️</button>
                    </div>`
                  : ''
              }
            </div>
            <h3>${escapeHtml(e.title)}</h3>
            <div class="test-card-details">
              <div>📝 ${qCount} câu · ⏱ ${e.durationMinutes || 15} phút · 🔁 Lượt làm: <strong>${attLabel}</strong></div>
              ${cfg.allowedClasses?.length ? `<div>👥 Lớp áp dụng: <strong>${escapeHtml(cfg.allowedClasses.join(', '))}</strong></div>` : ''}
              ${cfg.opensAt ? `<div>🟢 Mở từ: ${escapeHtml(formatDateTime(cfg.opensAt))}</div>` : ''}
              ${cfg.closesAt ? `<div>🔴 Hạn nộp: ${escapeHtml(formatDateTime(cfg.closesAt))}</div>` : ''}
            </div>
          </div>
          ${actionHtml}
        </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-open-test]').forEach((btn) => {
    btn.addEventListener('click', () => openTestStartModalById(btn.dataset.openTest));
  });
  grid.querySelectorAll('[data-test-config]').forEach((btn) => {
    btn.addEventListener('click', () => teacherCtrl?.openTestConfigModal(btn.dataset.testConfig));
  });
  grid.querySelectorAll('[data-test-results]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      switchTab('teacher-tests');
      await teacherCtrl?.openResultsForExam(btn.dataset.testResults);
    });
  });
  grid.querySelectorAll('[data-share-exam]').forEach((btn) => {
    btn.addEventListener('click', () => openShareExamModal(btn.dataset.shareExam));
  });
  grid.querySelectorAll('[data-edit-exam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = state.exams.find((item) => item.id === btn.dataset.editExam);
      if (ex) teacherCtrl?.openExamInManualEditor(ex);
    });
  });
  grid.querySelectorAll('[data-delete-exam]').forEach((btn) => {
    btn.addEventListener('click', () => deleteExamById(btn.dataset.deleteExam));
  });
}

function getExamEstimatedMinutes(exam) {
  if (Number.isFinite(Number(exam?.durationMinutes)) && Number(exam.durationMinutes) > 0) {
    return Math.round(Number(exam.durationMinutes));
  }
  const qCount = exam?.questions?.length || 10;
  return exam?.format === 'thpt2025' ? 50 : Math.max(10, qCount * 2);
}

function renderHeroSummaryAndDraftBanner(testExams, practiceExams) {
  const attempts = state.attempts || [];
  const avgText = attempts.length
    ? `${formatViNumber(attempts.reduce((s, a) => s + (a.score10 || 0), 0) / attempts.length, 2)}/10`
    : '—';

  const heroExams = $('#heroStatExams');
  const heroTests = $('#heroStatTests');
  const heroAvg = $('#heroStatAvg');
  if (heroExams) heroExams.textContent = `📚 ${practiceExams.length} đề ôn tập`;
  if (heroTests) heroTests.textContent = `📝 ${testExams.length} bài kiểm tra`;
  if (heroAvg) heroAvg.textContent = `⭐ TB: ${avgText}`;

  const draftBanner = $('#activeDraftBanner');
  if (!draftBanner) return;
  let newestDraft = null;
  let newestExam = null;
  let newestTs = -1;
  for (const ex of state.exams || []) {
    const d = readExamDraft(ex.id);
    if (!d) continue;
    const ts = Date.parse(d.updatedAt || '') || 0;
    if (ts >= newestTs) {
      newestTs = ts;
      newestDraft = d;
      newestExam = ex;
    }
  }
  if (!newestDraft || !newestExam) {
    draftBanner.classList.add('is-hidden');
    return;
  }
  const qTotal = newestExam.questions?.length || 0;
  const modeLabel = newestDraft.mode === 'timed' ? 'Thi bấm giờ' : 'Luyện tập';
  const titleEl = $('#activeDraftTitle');
  const infoEl = $('#activeDraftInfo');
  const btnEl = $('#btnResumeActiveDraft');
  if (titleEl) titleEl.textContent = newestExam.title || 'Đề thi Vật lý';
  if (infoEl) infoEl.textContent = `${modeLabel} · Đã làm ${newestDraft.answeredCount}/${qTotal} câu`;
  if (btnEl) {
    btnEl.onclick = () => {
      if (newestExam.kind === 'test') openTestStartModal(newestExam);
      else startExam(newestExam, { mode: newestDraft.mode, draft: newestDraft });
    };
  }
  draftBanner.classList.remove('is-hidden');
}

function resetLibraryFilters() {
  state.filterLevel = 'all';
  state.filterTopic = 'all';
  state.filterSource = 'all';
  state.filterQuery = '';
  state.filterSort = 'newest';
  state.libraryPage = 1;
  $$('#levelFilterChips .chip').forEach((c) => c.classList.toggle('is-selected', c.dataset.level === 'all'));
  populateTopicDropdown($('#filterTopic'), 'all', 'Tất cả chuyên đề');
  if ($('#filterTopic')) $('#filterTopic').value = 'all';
  if ($('#filterSource')) $('#filterSource').value = 'all';
  if ($('#filterSearch')) $('#filterSearch').value = '';
  if ($('#filterSort')) $('#filterSort').value = 'newest';
  renderTopicQuickOverview();
  renderExamList();
}

function renderExamList() {
  const allExams = state.exams || [];
  $('#badgeExamCount').textContent = String(allExams.length);

  const testExams = allExams.filter((e) => e.kind === 'test');
  const practiceExams = allExams.filter((e) => e.kind !== 'test');
  const latestAttempts = getLatestAttemptsByExamId();

  renderHeroSummaryAndDraftBanner(testExams, practiceExams);
  renderTeacherTestCards(testExams, latestAttempts);

  const badgePrac = $('#badgePracticeCount');
  if (badgePrac) badgePrac.textContent = String(practiceExams.length);

  const hasActiveFilter =
    state.filterLevel !== 'all' ||
    state.filterTopic !== 'all' ||
    state.filterSource !== 'all' ||
    Boolean(state.filterQuery) ||
    state.filterSort !== 'newest';
  $('#btnResetFilters')?.classList.toggle('is-hidden', !hasActiveFilter);
  $('#btnClearSearch')?.classList.toggle('is-hidden', !state.filterQuery);

  const container = $('#examList');
  if (!container) return;
  const isTeacher = state.user?.role === 'teacher';

  const filtered = practiceExams.filter((e) => {
    if (state.filterLevel !== 'all' && e.level !== state.filterLevel) return false;
    if (state.filterTopic !== 'all') {
      const hasTopic = e.topicId === state.filterTopic || (e.questions || []).some((q) => q.topicId === state.filterTopic);
      if (!hasTopic) return false;
    }
    if (state.filterSource === 'generated' && !/Tự sinh|định kỳ/i.test(e.source || '')) return false;
    if (state.filterSource === 'online' && !/Online/i.test(e.source || '')) return false;
    if (state.filterSource === 'imported' && !/Nhập|AI|thủ công|biên soạn/i.test(e.source || '')) return false;
    if (state.filterQuery) {
      const hay = `${e.title} ${e.source} ${(e.questions || []).map((q) => q.topicName).join(' ')}`.toLowerCase();
      if (!hay.includes(state.filterQuery.toLowerCase())) return false;
    }
    return true;
  });

  if (state.filterSort === 'questions_desc') {
    filtered.sort((a, b) => (b.questions?.length || 0) - (a.questions?.length || 0));
  } else if (state.filterSort === 'duration_asc') {
    filtered.sort((a, b) => getExamEstimatedMinutes(a) - getExamEstimatedMinutes(b));
  } else if (state.filterSort === 'title_asc') {
    filtered.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'vi'));
  }

  if (!filtered.length) {
    container.innerHTML = `
      <div class="card empty-state-card" style="grid-column: 1 / -1;">
        <div class="empty-state-ico" aria-hidden="true">🔭</div>
        <h4>Không tìm thấy đề ôn tập phù hợp</h4>
        <p class="muted">${isTeacher ? 'Chưa có đề ôn tập nào khớp bộ lọc. Hãy thử xoá bộ lọc, tạo đề mới hoặc gửi đề lên Vux.' : 'Chưa có đề ôn tập nào khớp bộ lọc hiện tại.'}</p>
        ${hasActiveFilter ? '<button type="button" id="btnEmptyResetFilter" class="btn btn-tonal btn-sm mt-sm">↺ Đặt lại bộ lọc</button>' : ''}
      </div>`;
    $('#btnEmptyResetFilter')?.addEventListener('click', resetLibraryFilters);
    renderLibraryPagination({ totalItems: 0, totalPages: 1 });
    return;
  }

  const paged = paginateItems(filtered, state.libraryPage, LIBRARY_PAGE_SIZE);
  state.libraryPage = paged.page;

  container.innerHTML = paged.items
    .map((e) => {
      const qCount = e.questions?.length || 0;
      const estMins = getExamEstimatedMinutes(e);
      const formatsPresent = [...new Set((e.questions || []).map((q) => q.format))];
      const fmtBadge =
        e.format === 'thpt2025'
          ? formatBadge('thpt2025')
          : formatsPresent.length > 1
            ? formatBadge('mixed')
            : formatBadge(formatsPresent[0] || e.format);

      const latest = latestAttempts.get(e.id);
      const latestBadge = latest
        ? `<span class="badge ${latest.score10 >= 8 ? 'badge-success' : latest.score10 >= 5 ? 'badge-warning' : 'badge-danger'}" title="Kết quả làm gần nhất">Gần nhất: ${formatViNumber(latest.score10, 2)}/10</span>`
        : '';

      const draft = readExamDraft(e.id);
      const draftPct = draft && qCount > 0 ? Math.min(100, Math.round((draft.answeredCount / qCount) * 100)) : 0;
      const draftBadge = draft
        ? `<span class="badge badge-gold" title="Có bài làm dở chưa nộp">📌 Dở ${draft.answeredCount}/${qCount}</span>`
        : '';

      const draftStatusBadge = isTeacher && e.status === 'draft' ? '<span class="badge badge-neutral">Nháp</span>' : '';

      return `
        <article class="exam-card is-practice-card ${draft ? 'has-draft' : ''}">
          <div>
            <div class="exam-card-top">
              <div class="exam-card-badges">
                ${levelBadge(e.level)}
                ${fmtBadge}
                ${draftStatusBadge}
                ${latestBadge}
                ${draftBadge}
              </div>
              ${
                isTeacher
                  ? `<div class="btn-row">
                      <button type="button" class="btn btn-text btn-sm" data-share-exam="${escapeHtml(e.id)}" title="Giao đề / Sao chép Link" aria-label="Giao đề">🔗</button>
                      <button type="button" class="btn btn-text btn-sm" data-edit-exam="${escapeHtml(e.id)}" title="Sửa đề" aria-label="Sửa đề">✏️</button>
                      <button type="button" class="btn btn-text btn-sm" data-delete-exam="${escapeHtml(e.id)}" title="Xóa đề" aria-label="Xóa đề">🗑️</button>
                    </div>`
                  : ''
              }
            </div>
            <h3>${escapeHtml(e.title)}</h3>
            <div class="exam-card-meta">
              <span>📝 ${qCount} câu</span>
              <span>·</span>
              <span>⏱ ${estMins} phút</span>
              <span>·</span>
              <span>${escapeHtml(e.source || 'Vux')}</span>
            </div>
            ${
              draft
                ? `<div class="card-draft-track" title="Tiến độ bài làm dở ${draftPct}%"><div class="card-draft-fill" style="width:${draftPct}%"></div></div>`
                : ''
            }
          </div>
          <div class="exam-card-actions">
            <button type="button" class="btn btn-primary btn-sm" data-open-exam="${escapeHtml(e.id)}">${draft ? '▶ Làm tiếp / Thi' : 'Làm đề'}</button>
            <button type="button" class="btn btn-tonal btn-sm" data-practice-exam="${escapeHtml(e.id)}">Luyện tập</button>
          </div>
        </article>`;
    })
    .join('');

  renderLibraryPagination(paged);

  container.querySelectorAll('[data-open-exam]').forEach((btn) => {
    btn.addEventListener('click', () => startExamById(btn.dataset.openExam, false));
  });
  container.querySelectorAll('[data-practice-exam]').forEach((btn) => {
    btn.addEventListener('click', () => startExamById(btn.dataset.practiceExam, true));
  });
  container.querySelectorAll('[data-share-exam]').forEach((btn) => {
    btn.addEventListener('click', () => openShareExamModal(btn.dataset.shareExam));
  });
  container.querySelectorAll('[data-edit-exam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = state.exams.find((item) => item.id === btn.dataset.editExam);
      if (ex) teacherCtrl?.openExamInManualEditor(ex);
    });
  });
  container.querySelectorAll('[data-delete-exam]').forEach((btn) => {
    btn.addEventListener('click', () => deleteExamById(btn.dataset.deleteExam));
  });
}

async function deleteExamById(id) {
  const ok = await confirmAction('Xóa đề thi', 'Bạn có chắc muốn xóa đề này khỏi kho?');
  if (!ok) return;
  try {
    await apiRequest('DELETE', `/api/exams/${encodeURIComponent(id)}`);
    clearExamDraft(id);
    state.exams = state.exams.filter((e) => e.id !== id);
    state.libraryPage = 1;
    renderExamList();
    teacherCtrl?.renderTeacherDashboard();
    showToast('Đã xóa đề thi.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ---------------------------------------------------------------------------
// Schedule & Settings Rendering
// ---------------------------------------------------------------------------
function renderSchedulePanel() {
  const s = state.schedule;
  if (!s) return;
  const setVal = (sel, val) => {
    const el = $(sel);
    if (el) el.value = val;
  };
  const setChk = (sel, val) => {
    const el = $(sel);
    if (el) el.checked = Boolean(val);
  };
  setChk('#schedEnabled', s.enabled);
  setVal('#schedPreset', s.preset || 'daily');
  setVal('#schedInterval', s.intervalMinutes || 1440);
  setVal('#schedExamsPerRun', s.examsPerRun || MIN_DAILY_EXAMS);
  setVal('#schedLevelMode', s.levelMode || 'rotate');
  setVal('#schedFormat', s.format || 'mixed');
  setVal('#schedCount', s.questionCount || 10);
  setChk('#schedIncludeOnline', s.includeOnlineFetch);
  setVal('#schedOnlineSource', s.onlineSourceId || 'vmlu-vi');
  $('#schedOnlineSourceWrap')?.classList.toggle('is-hidden', !s.includeOnlineFetch);

  const badge = $('#scheduleStatusBadge');
  if (badge) {
    badge.textContent = s.enabled ? 'Đang bật' : 'Tạm tắt';
    badge.className = `badge ${s.enabled ? 'badge-success' : 'badge-neutral'}`;
  }
  const lblTodayQuota = $('#lblTodayDailyQuota');
  if (lblTodayQuota) {
    const todayCount = countDailyGeneratedExams(state.exams || [], getVietnamDateKey());
    const minDaily = Math.max(MIN_DAILY_EXAMS, Number(s.minDailyExams) || MIN_DAILY_EXAMS);
    lblTodayQuota.textContent = `${todayCount} / ${minDaily} đề`;
  }
  const lblLast = $('#lblLastRun');
  const lblNext = $('#lblNextRun');
  if (lblLast) lblLast.textContent = formatDateTime(s.lastRunAt);
  if (lblNext) lblNext.textContent = s.enabled ? formatDateTime(s.nextRunAt) : 'Đã tạm tắt';

  const logList = $('#scheduleLogList');
  if (logList) {
    const logs = state.scheduleLogs || [];
    logList.innerHTML = logs.length
      ? logs.map((l) => `<li><strong>${formatDateTime(l.at)}</strong> — ${escapeHtml(l.message)}</li>`).join('')
      : '<li>Chưa có nhật ký chạy định kỳ.</li>';
  }
}

function renderSettingsHint() {
  const s = state.settings || {};
  const selProvider = $('#aiProviderSelect')?.value || (s.aiProvider === 'openai' ? 'openai' : 'gemini');
  const isOpenAi = selProvider === 'openai';

  $('#aiBaseUrlWrap')?.classList.toggle('is-hidden', !isOpenAi);
  const keyInput = $('#aiApiKeyInput');
  if (keyInput) {
    keyInput.placeholder = isOpenAi
      ? 'Dán Unified API Key (freellmapi-...) hoặc OpenAI Key...'
      : 'Dán Gemini API Key (AIza...)...';
  }

  const hasActiveKey = isOpenAi ? Boolean(s.hasAiApiKey) : Boolean(s.hasGeminiApiKey);
  $('#btnClearAiKey')?.classList.toggle('is-hidden', !hasActiveKey);

  const el = $('#aiKeyStatus');
  if (!el) return;

  if (isOpenAi) {
    const endpoint = s.aiBaseUrl || 'http://localhost:3001/v1';
    const model = s.aiModel || 'auto';
    el.textContent = s.hasAiApiKey
      ? `Đang chọn FreeLLMAPI / OpenAI · Đã lưu Key (${s.aiKeyHint}) · Endpoint: ${endpoint} · Model: ${model}`
      : `Đang chọn FreeLLMAPI / OpenAI · Chưa lưu Key (endpoint nội bộ không cần key vẫn thử được) · Endpoint: ${endpoint} · Model: ${model}`;
    return;
  }

  el.textContent = s.hasGeminiApiKey
    ? `Đang chọn Google Gemini · Đã lưu Key (${s.geminiKeyHint}) · Model: ${s.aiModel && s.aiModel !== 'auto' ? s.aiModel : 'gemini-2.5-flash'}`
    : 'Đang chọn Google Gemini · Chưa cấu hình API Key (ứng dụng vẫn tự tạo đề thuật toán đầy đủ không cần key).';
}

function syncAiSettingsForm() {
  const s = state.settings || {};
  const provider = s.aiProvider === 'openai' ? 'openai' : 'gemini';
  const sel = $('#aiProviderSelect');
  const urlInput = $('#aiBaseUrlInput');
  const modelInput = $('#aiModelInput');
  const keyInput = $('#aiApiKeyInput');
  const accordion = $('#aiConfigAccordion');

  if (sel) sel.value = provider;
  if (urlInput) urlInput.value = s.aiBaseUrl || 'http://localhost:3001/v1';
  if (modelInput) {
    modelInput.value = s.aiModel || (provider === 'openai' ? 'auto' : 'gemini-2.5-flash');
  }
  if (keyInput) keyInput.value = '';
  if (accordion && (provider === 'openai' || s.hasAiApiKey || s.hasGeminiApiKey)) {
    accordion.open = true;
  }
  renderSettingsHint();
}

function buildAiUiPayload({ includeKeyOnlyIfTyped = true } = {}) {
  const aiProvider = $('#aiProviderSelect')?.value === 'openai' ? 'openai' : 'gemini';
  const aiModel =
    ($('#aiModelInput')?.value || '').trim() || (aiProvider === 'openai' ? 'auto' : 'gemini-2.5-flash');
  const payload = { aiProvider, aiModel };
  if (aiProvider === 'openai') {
    payload.aiBaseUrl = ($('#aiBaseUrlInput')?.value || '').trim();
  }
  const typedKey = ($('#aiApiKeyInput')?.value || '').trim();
  if (typedKey || !includeKeyOnlyIfTyped) {
    if (aiProvider === 'openai') payload.aiApiKey = typedKey;
    else payload.geminiApiKey = typedKey;
  }
  return payload;
}

// ---------------------------------------------------------------------------
// Stats & Weakness Analytics Tab
// ---------------------------------------------------------------------------
function renderStatsTab() {
  const attempts = state.attempts || [];
  const isTeacher = state.user?.role === 'teacher';
  const avg10 = attempts.length
    ? (attempts.reduce((s, a) => s + (a.score10 || 0), 0) / attempts.length).toFixed(2)
    : '—';
  const totalQuestionsDone = attempts.reduce((s, a) => s + (a.details?.length || 0), 0);
  const topicStats = computeTopicStats(attempts);
  const weakCount = topicStats.filter((t) => t.percent < 65).length;

  $('#statsKpiGrid').innerHTML = `
    <div class="kpi-card"><div class="kpi-value">${attempts.length}</div><div class="kpi-label">Bài thi đã nộp</div></div>
    <div class="kpi-card"><div class="kpi-value">${avg10}</div><div class="kpi-label">Điểm TB (thang 10)</div></div>
    <div class="kpi-card"><div class="kpi-value">${totalQuestionsDone}</div><div class="kpi-label">Tổng câu đã giải</div></div>
    <div class="kpi-card"><div class="kpi-value">${weakCount}</div><div class="kpi-label">Chuyên đề cần ôn (<65%)</div></div>
  `;

  const sparkEl = $('#recentScoreSparkBars');
  if (sparkEl) {
    const recent = [...attempts].slice(0, 10).reverse();
    if (!recent.length) {
      sparkEl.innerHTML = '<p class="muted">Hoàn thành đề thi để xem biểu đồ xu hướng điểm số.</p>';
    } else {
      sparkEl.innerHTML = recent
        .map((a, idx) => {
          const score = Math.max(0, Math.min(10, Number(a.score10) || 0));
          const pct = Math.max(8, Math.round(score * 10));
          const cls = score >= 8 ? 'is-good' : score >= 5 ? 'is-mid' : 'is-weak';
          const shortTitle = escapeHtml((a.examTitle || `Bài ${idx + 1}`).slice(0, 32));
          return `
            <div class="spark-col" title="${shortTitle}: ${formatViNumber(score, 2)}/10">
              <span class="spark-val">${formatViNumber(score, 1)}</span>
              <div class="spark-track"><div class="spark-bar ${cls}" style="height:${pct}%"></div></div>
              <span class="spark-lbl">#${idx + 1}</span>
            </div>`;
        })
        .join('');
    }
  }

  const diffBox = $('#difficultyStatsBox');
  if (diffBox) {
    const diffStats = computeDifficultyStats(attempts);
    diffBox.innerHTML = diffStats.length
      ? diffStats
          .map(
            (d) =>
              `<div class="breakdown-pill"><strong>${escapeHtml(d.label)}:</strong> ${d.percent}% (${d.earned}/${d.max}đ)</div>`
          )
          .join('')
      : '';
  }

  const weakEl = $('#weaknessList');
  if (!topicStats.length) {
    weakEl.innerHTML = '<p class="muted">Hãy hoàn thành ít nhất 1 đề thi để hệ thống thống kê chuyên đề mạnh/yếu.</p>';
  } else {
    weakEl.innerHTML = topicStats
      .map((t) => {
        const cls = t.percent < 50 ? 'is-weak' : t.percent < 75 ? 'is-mid' : '';
        const actionBtn = isTeacher
          ? `<button type="button" class="btn btn-tonal btn-sm" data-drill-topic="${escapeHtml(t.topicId)}" data-drill-level="${escapeHtml(t.level)}">🎯 Tạo đề luyện lại chuyên đề này</button>`
          : `<button type="button" class="btn btn-tonal btn-sm" data-find-topic="${escapeHtml(t.topicId)}">📚 Tìm đề ôn chuyên đề này</button>`;
        return `
          <div class="weakness-row">
            <div class="weakness-top">
              <span>${escapeHtml(t.topicName)}</span>
              <span>${t.percent}% (${t.earned}/${t.max}đ)</span>
            </div>
            <div class="progress-track"><div class="progress-fill ${cls}" style="width:${t.percent}%"></div></div>
            <div class="btn-row">${actionBtn}</div>
          </div>`;
      })
      .join('');

    weakEl.querySelectorAll('[data-drill-topic]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const { exam } = await apiRequest('POST', '/api/exams/generate', {
            level: btn.dataset.drillLevel,
            topicId: btn.dataset.drillTopic,
            format: 'mixed',
            count: 8,
            title: `Luyện chuyên đề yếu · ${TOPICS.find((t) => t.id === btn.dataset.drillTopic)?.name || ''}`
          });
          state.exams.unshift(exam);
          state.libraryPage = 1;
          renderExamList();
          startExam(exam, { mode: 'practice' });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    weakEl.querySelectorAll('[data-find-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filterLevel = 'all';
        state.filterTopic = btn.dataset.findTopic;
        state.libraryPage = 1;
        $$('#levelFilterChips .chip').forEach((c) => c.classList.toggle('is-selected', c.dataset.level === 'all'));
        populateTopicDropdown($('#filterTopic'), 'all', 'Tất cả chuyên đề');
        const sel = $('#filterTopic');
        if (sel) sel.value = state.filterTopic;
        switchTab('library');
        renderExamList();
      });
    });
  }

  const histEl = $('#attemptHistoryList');
  if (!attempts.length) {
    histEl.innerHTML = '<p class="muted">Chưa có bài làm nào được lưu.</p>';
  } else {
    histEl.innerHTML = attempts
      .slice(0, 25)
      .map(
        (a) => `
          <div class="history-item">
            <div>
              <strong>${escapeHtml(a.examTitle)}</strong>
              <div class="muted">
                ${a.kind === 'test' ? '<span class="badge badge-primary">Kiểm tra</span> · ' : ''}
                ${formatDateTime(a.submittedAt)}
              </div>
            </div>
            <span class="badge ${a.score10 >= 8 ? 'badge-success' : a.score10 >= 5 ? 'badge-warning' : 'badge-danger'}">
              ${formatViNumber(a.score10, 2)}/10 (${a.accuracy}%)
            </span>
          </div>`
      )
      .join('');
  }
}

// ---------------------------------------------------------------------------
// Active Exam Runner, Server Practice Check & Test Submission
// ---------------------------------------------------------------------------
function cleanDisplayPrompt(text) {
  return String(text || '').replace(/^\[[^\]]+\]\s*/, '');
}

function hasLocalQuestionAnswer(q) {
  if (!q) return false;
  if (q.format === 'mcq') return Number.isInteger(q.answerIndex);
  if (q.format === 'tf2025') return Array.isArray(q.statements) && q.statements.some((st) => typeof st.isTrue === 'boolean');
  if (q.format === 'short') return Number.isFinite(Number(q.answerValue));
  if (q.format === 'essay') return Array.isArray(q.rubric) && q.rubric.length > 0;
  return false;
}

function getQuestionWithSolution(q) {
  if (!q) return q;
  if (state.submittedAttempt?.solutionsHidden === true) {
    return q;
  }
  const sol = state.questionSolutions?.[q.id];
  if (!sol) return q;

  const merged = {
    ...q,
    solution: sol.solution || q.solution || '',
    explanation: sol.explanation || q.explanation || ''
  };
  if (q.format === 'mcq') {
    if (Number.isInteger(sol.answerIndex)) merged.answerIndex = sol.answerIndex;
  } else if (q.format === 'tf2025') {
    const solMap = new Map((sol.statements || []).map((st) => [st.label, st]));
    merged.statements = (q.statements || []).map((st) => {
      const found = solMap.get(st.label);
      return found ? { ...st, isTrue: found.isTrue } : st;
    });
  } else if (q.format === 'short') {
    if (sol.answerValue !== undefined) merged.answerValue = sol.answerValue;
    if (sol.answerDisplay !== undefined) merged.answerDisplay = sol.answerDisplay;
    if (sol.unit !== undefined) merged.unit = sol.unit;
  } else if (q.format === 'essay') {
    if (Array.isArray(sol.rubric)) merged.rubric = sol.rubric;
  }
  return merged;
}

function isQuestionAnswered(q) {
  const r = state.responses[q.id];
  if (r === undefined || r === null) return false;
  if (q.format === 'mcq') return Number.isInteger(r) && r >= 0;
  if (q.format === 'tf2025') {
    return typeof r === 'object' && Object.values(r).some((v) => typeof v === 'boolean');
  }
  if (q.format === 'short') return String(r).trim().length > 0;
  if (q.format === 'essay') {
    const hasText = String(r?.text || '').trim().length > 0;
    const hasPts =
      r?.selfPoints !== undefined &&
      r?.selfPoints !== null &&
      r?.selfPoints !== '' &&
      Number.isFinite(Number(r.selfPoints));
    return hasText || hasPts;
  }
  return false;
}

function updateSaveStatus(text) {
  const el = $('#examSaveStatus');
  if (el) el.textContent = text;
}

function saveActiveDraft() {
  const exam = state.activeExam;
  if (!exam || exam.isRetrySubset || state.submittedAttempt) return;
  const payload = buildDraftPayload({
    examId: exam.id,
    mode: state.examMode,
    responses: state.responses,
    flagged: state.flagged,
    revealedSolutions: state.revealedSolutions,
    activePart: state.activePartTab,
    practiceIndex: state.practiceIndex,
    remainingSeconds: state.timing?.remainingSeconds || 0,
    elapsedSeconds: state.timing?.elapsedSeconds || 0
  });
  try {
    localStorage.setItem(getDraftStorageKey(exam.id), JSON.stringify(payload));
    if (state.user?.id) {
      localStorage.setItem(`${DRAFT_OWNER_PREFIX}${exam.id}`, state.user.id);
    }
    updateSaveStatus('Đã lưu');
  } catch {
    // ignore storage quota errors
  }
}

function saveActiveDraftIfProgressed() {
  const exam = state.activeExam;
  if (!exam || exam.isRetrySubset || state.submittedAttempt) return;
  const hasExisting = Boolean(readExamDraft(exam.id));
  const hasProgress =
    Object.keys(state.responses || {}).length > 0 ||
    state.flagged.size > 0 ||
    state.revealedSolutions.size > 0 ||
    (state.examMode === 'timed' && (state.timing?.elapsedSeconds || 0) > 0);
  if (hasExisting || hasProgress) saveActiveDraft();
}

function stopExamTimer() {
  if (state.timerIntervalId) {
    clearInterval(state.timerIntervalId);
    state.timerIntervalId = null;
  }
}

function updateTimerDisplay() {
  const timerEl = $('#examTimer');
  const wrapEl = $('#examTimerWrap');
  if (!timerEl || !state.timing) return;
  const isTimed = state.examMode === 'timed';
  const displaySeconds = isTimed ? state.timing.remainingSeconds : state.timing.elapsedSeconds;
  timerEl.textContent = `⏱ ${formatClock(displaySeconds)}`;
  const showWarn = isTimed && (Boolean(state.timing.isWarning) || state.timing.remainingSeconds <= 300);
  timerEl.classList.toggle('is-warning', showWarn);
  if (wrapEl) wrapEl.classList.toggle('is-warning', showWarn);
}

function startExamTimer({ expiredOnResume = false } = {}) {
  stopExamTimer();
  updateTimerDisplay();
  if (expiredOnResume) return;

  state.timerIntervalId = setInterval(() => {
    if (!state.activeExam || state.submittedAttempt || !state.timing) {
      stopExamTimer();
      return;
    }
    state.timing = tickExamTiming(state.timing);
    updateTimerDisplay();

    if (state.examMode === 'timed') {
      if (state.timing.isWarning && !state.timerWarned) {
        state.timerWarned = true;
        showToast('Còn 5 phút làm bài! Hãy rà soát lại các câu chưa trả lời.', 'info');
      }
      if (state.timing.isExpired) {
        stopExamTimer();
        showToast('Đã hết thời gian làm bài! Hệ thống đang tự động nộp bài.', 'info');
        submitActiveExam({ skipConfirm: true });
      }
    }
  }, 1000);
}

function isModalOpen(modalId) {
  const el = $(modalId);
  return Boolean(el && !el.classList.contains('is-hidden'));
}

function openExamModeModal(exam) {
  if (!exam) return;
  if (exam.kind === 'test') {
    openTestStartModal(exam);
    return;
  }
  state.pendingModalExam = exam;
  const draft = readExamDraft(exam.id);
  state.pendingModalDraft = draft;

  const timedSecs = getInitialExamTiming(exam, 'timed').totalSeconds;
  const timedMins = Math.round(timedSecs / 60);
  const qCount = exam.questions?.length || 0;

  $('#modeModalTitle').textContent = exam.title || 'Đề thi Vật lý';
  $('#modeModalMeta').textContent = `${qCount} câu · Thời gian chuẩn: ${timedMins} phút${exam.scoringMode === 'moet2025' ? ' · Thang 10đ Bộ GD&ĐT' : ''}`;

  const draftNotice = $('#modeDraftNotice');
  const draftSummary = $('#modeDraftSummary');
  if (draft) {
    draftNotice.classList.remove('is-hidden');
    const modeLabel = draft.mode === 'timed' ? 'Thi như thật' : 'Luyện từng câu';
    const timeNote = draft.updatedAt ? ` · Lưu lúc ${formatDateTime(draft.updatedAt)}` : '';
    if (draft.mode === 'timed' && draft.isExpired) {
      draftSummary.textContent = `${modeLabel} · Đã trả lời ${draft.answeredCount}/${qCount} câu · ⚠️ Bản nháp đã hết giờ làm bài (00:00).${timeNote}`;
    } else if (draft.mode === 'timed') {
      draftSummary.textContent = `${modeLabel} · Đã trả lời ${draft.answeredCount}/${qCount} câu · Còn lại ${formatClock(draft.remainingSeconds)}${timeNote}`;
    } else {
      draftSummary.textContent = `${modeLabel} · Đã trả lời ${draft.answeredCount}/${qCount} câu · Đã luyện ${formatClock(draft.elapsedSeconds)}${timeNote}`;
    }
  } else {
    draftNotice.classList.add('is-hidden');
    draftSummary.textContent = '';
  }

  $('#examModeModal').classList.remove('is-hidden');
  (draft ? $('#btnResumeDraft') : $('#btnStartTimedExam'))?.focus();
}

function closeExamModeModal() {
  $('#examModeModal')?.classList.add('is-hidden');
  state.pendingModalExam = null;
  state.pendingModalDraft = null;
}

function openTestStartModalById(examId) {
  const exam = state.exams.find((e) => e.id === examId);
  if (!exam) return showToast('Không tìm thấy bài kiểm tra.', 'error');
  openTestStartModal(exam);
}

function openTestStartModal(exam) {
  if (!exam) return;
  const isTeacher = state.user?.role === 'teacher';
  if (!isTeacher) {
    const avail = getTestAvailability(exam);
    if (!avail.allowed) {
      showToast(`Bài kiểm tra hiện không khả dụng (${avail.label}).`, 'error');
      return;
    }
  }

  state.pendingTestExam = exam;
  const draft = readExamDraft(exam.id);
  state.pendingTestDraft = draft;

  const cfg = exam.testConfig || {};
  const qCount = exam.questions?.length || 0;
  const timedMins = exam.durationMinutes || Math.round(getInitialExamTiming(exam, 'timed').totalSeconds / 60);
  const maxAtt = Number(cfg.maxAttempts) || 0;
  const myAtt = Number(exam.myAttemptCount) || 0;
  const needsCode = !isTeacher && Boolean(cfg.hasAccessCode);

  $('#testStartTitle').textContent = exam.title || 'Bài kiểm tra';
  $('#testStartMeta').textContent = `${qCount} câu · Thời lượng: ${timedMins} phút · Lượt làm: ${myAtt}/${maxAtt > 0 ? maxAtt : '∞'}${cfg.closesAt ? ` · Hạn: ${formatDateTime(cfg.closesAt)}` : ''}`;

  const draftNotice = $('#testDraftNotice');
  const draftSummary = $('#testDraftSummary');
  if (draft && draft.mode === 'timed') {
    draftNotice.classList.remove('is-hidden');
    draftSummary.textContent = draft.isExpired
      ? `Đã trả lời ${draft.answeredCount}/${qCount} câu · ⚠️ Bản nháp đã hết giờ (00:00).`
      : `Đã trả lời ${draft.answeredCount}/${qCount} câu · Còn lại ${formatClock(draft.remainingSeconds)}.`;
  } else {
    draftNotice.classList.add('is-hidden');
  }

  const codeWrap = $('#testAccessCodeWrap');
  const codeInput = $('#testAccessCodeInput');
  codeWrap?.classList.toggle('is-hidden', !needsCode);
  if (codeInput) {
    codeInput.value = '';
    codeInput.required = needsCode;
  }

  $('#testStartModal')?.classList.remove('is-hidden');
  if (needsCode) codeInput?.focus();
  else $('#btnConfirmStartTest')?.focus();
}

function closeTestStartModal() {
  $('#testStartModal')?.classList.add('is-hidden');
  state.pendingTestExam = null;
  state.pendingTestDraft = null;
}

function openSubmitConfirmModal(audit) {
  const modal = $('#submitConfirmModal');
  if (!modal) return;
  const parts = [`Bạn đã trả lời ${audit.answeredCount}/${audit.total} câu.`];
  if (audit.unanswered.length > 0) parts.push(`Còn ${audit.unanswered.length} câu chưa làm.`);
  if (audit.flagged.length > 0) parts.push(`Có ${audit.flagged.length} câu đã đánh dấu xem lại.`);
  $('#submitConfirmSummary').textContent = parts.join(' ');

  const unansWrap = $('#submitUnansweredWrap');
  const unansChips = $('#submitUnansweredChips');
  if (audit.unanswered.length > 0) {
    unansWrap.classList.remove('is-hidden');
    unansChips.innerHTML = audit.unanswered
      .map((item) => `<button type="button" class="submit-chip" data-submit-jump="${escapeHtml(item.id)}">${escapeHtml(item.label)}</button>`)
      .join('');
  } else {
    unansWrap.classList.add('is-hidden');
    unansChips.innerHTML = '';
  }

  const flagWrap = $('#submitFlaggedWrap');
  const flagChips = $('#submitFlaggedChips');
  if (audit.flagged.length > 0) {
    flagWrap.classList.remove('is-hidden');
    flagChips.innerHTML = audit.flagged
      .map((item) => `<button type="button" class="submit-chip" data-submit-jump="${escapeHtml(item.id)}">${escapeHtml(item.label)}</button>`)
      .join('');
  } else {
    flagWrap.classList.add('is-hidden');
    flagChips.innerHTML = '';
  }

  modal.querySelectorAll('[data-submit-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qId = btn.dataset.submitJump;
      closeSubmitConfirmModal();
      jumpToQuestionById(qId);
    });
  });

  modal.classList.remove('is-hidden');
  $('#btnCancelSubmit')?.focus();
}

function closeSubmitConfirmModal() {
  $('#submitConfirmModal')?.classList.add('is-hidden');
}

function openPaletteDrawer() {
  $('#examPalette')?.classList.add('is-open');
  $('#examPaletteBackdrop')?.classList.remove('is-hidden');
}

function closePaletteDrawer() {
  $('#examPalette')?.classList.remove('is-open');
  $('#examPaletteBackdrop')?.classList.add('is-hidden');
}

function startExamById(examId, practiceRequested = false) {
  const exam = state.exams.find((e) => e.id === examId);
  if (!exam) return showToast('Không tìm thấy đề thi.', 'error');
  if (exam.kind === 'test') {
    openTestStartModal(exam);
    return;
  }
  if (practiceRequested) {
    const draft = readExamDraft(exam.id);
    if (draft) {
      openExamModeModal(exam);
      return;
    }
    startExam(exam, { mode: 'practice' });
    return;
  }
  openExamModeModal(exam);
}

function getActiveResultMap() {
  const map = {};
  if (state.submittedAttempt) {
    if (state.submittedAttempt.solutionsHidden === true) {
      return map;
    }
    for (const d of state.submittedAttempt.details || []) {
      map[d.questionId] = d;
    }
    return map;
  }
  if (state.examMode === 'practice' && state.checkedResults) {
    return state.checkedResults;
  }
  return map;
}

function getVisibleQuestions() {
  const exam = state.activeExam;
  if (!exam) return [];
  const hasMoetSections = exam.format === 'thpt2025' || exam.questions.some((q) => q.section);
  return filterQuestionsForView(exam.questions, {
    partTab: state.activePartTab || 'all',
    resultFilter: state.submittedAttempt && !state.submittedAttempt.solutionsHidden ? state.resultFilter : 'all',
    resultMap: getActiveResultMap(),
    hasMoetSections
  });
}

function renderPartTabs() {
  const exam = state.activeExam;
  const bar = $('#examPartTabs');
  if (!exam || !bar) return;

  const tabs = getExamPartTabs(exam, (q) => isQuestionAnswered(q));
  if (!tabs.length) {
    bar.classList.add('is-hidden');
    bar.innerHTML = '';
    state.activePartTab = 'all';
    return;
  }

  if (!tabs.some((t) => t.key === state.activePartTab)) state.activePartTab = 'all';

  bar.classList.remove('is-hidden');
  bar.innerHTML = tabs
    .map((t) => {
      const active = t.key === state.activePartTab;
      return `<button type="button" role="tab" class="pt-part-tab ${active ? 'is-active' : ''}" aria-selected="${active ? 'true' : 'false'}" data-part-tab="${escapeHtml(t.key)}">
        <span>${escapeHtml(t.label)}</span>
        <span class="badge">${t.done}/${t.total}</span>
      </button>`;
    })
    .join('');

  bar.querySelectorAll('[data-part-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextPart = btn.dataset.partTab || 'all';
      if (nextPart === state.activePartTab) return;
      haptic('selection');
      state.activePartTab = nextPart;
      state.practiceIndex = 0;
      const visible = getVisibleQuestions();
      state.currentQuestionId = visible[0]?.id || null;
      renderPartTabs();
      renderExamQuestions();
      renderPalette();
      saveActiveDraft();
    });
  });
}

function renderPracticeNavBar(visibleQuestions) {
  const bar = $('#practiceNavBar');
  if (!bar) return;
  const showPracticeNav = Boolean(state.activeExam) && state.examMode === 'practice' && !state.submittedAttempt;
  bar.classList.toggle('is-hidden', !showPracticeNav);
  if (!showPracticeNav) return;

  const total = visibleQuestions.length;
  if (total === 0) {
    $('#practiceProgressText').textContent = '0 / 0';
    $('#btnPracticePrev').disabled = true;
    $('#btnPracticeNext').disabled = true;
    return;
  }

  state.practiceIndex = Math.max(0, Math.min(total - 1, state.practiceIndex));
  $('#practiceProgressText').textContent = `Câu ${state.practiceIndex + 1} / ${total}`;
  $('#btnPracticePrev').disabled = state.practiceIndex <= 0;
  $('#btnPracticeNext').disabled = state.practiceIndex >= total - 1;
}

function updateResultFilterChipsDom() {
  $$('#resultFilterBar [data-result-filter]').forEach((chip) => {
    chip.classList.toggle('is-selected', chip.dataset.resultFilter === state.resultFilter);
  });
}

function startExam(exam, options = {}) {
  const opts = typeof options === 'boolean' ? { mode: options ? 'practice' : 'timed' } : options || {};
  const draft = opts.draft || null;
  const isTest = exam.kind === 'test';
  const isStudentTest = isTest && state.user?.role === 'student';

  // Tests ALWAYS enter timed mode automatically
  const resolvedMode = isTest
    ? 'timed'
    : draft?.mode === 'timed' || draft?.mode === 'practice'
      ? draft.mode
      : opts.mode === 'timed'
        ? 'timed'
        : 'practice';

  haptic('selection');
  stopExamTimer();
  closePaletteDrawer();
  closeSubmitConfirmModal();

  state.activeExam = exam;
  state.activeAccessCode = opts.accessCode || '';
  state.examMode = resolvedMode;
  state.practiceMode = !isTest && resolvedMode === 'practice';
  state.showHintButton = !isTest && resolvedMode === 'practice';
  state.responses = draft ? { ...(draft.responses || {}) } : {};
  state.flagged = new Set(draft?.flagged || []);
  const localAnswerIds = new Set(
    (exam.questions || []).filter((q) => hasLocalQuestionAnswer(q)).map((q) => q.id)
  );
  state.revealedSolutions = isTest
    ? new Set()
    : new Set((draft?.revealedSolutions || []).filter((qId) => localAnswerIds.has(qId)));
  state.checkedResults = {};
  state.questionSolutions = {};
  state.resultFilter = 'all';
  state.isSubmitting = false;
  state.submittedAttempt = null;
  state.timerWarned = false;
  state.examFocusMode = false;

  const baseTiming = getInitialExamTiming(exam, resolvedMode);
  let expiredOnResume = false;
  if (draft && draft.mode === resolvedMode) {
    if (resolvedMode === 'timed') {
      const maxSecs = baseTiming.totalSeconds > 0 ? baseTiming.totalSeconds : draft.remainingSeconds;
      const remaining = Math.max(0, Math.min(maxSecs, draft.remainingSeconds || 0));
      state.timing = {
        mode: 'timed',
        totalSeconds: baseTiming.totalSeconds,
        remainingSeconds: remaining,
        elapsedSeconds: draft.elapsedSeconds || 0
      };
      expiredOnResume = Boolean(draft.isExpired) || remaining <= 0;
    } else {
      state.timing = {
        mode: 'practice',
        totalSeconds: 0,
        remainingSeconds: 0,
        elapsedSeconds: draft.elapsedSeconds || 0
      };
    }
  } else {
    state.timing = baseTiming;
  }

  const tabs = getExamPartTabs(exam, (q) => isQuestionAnswered(q));
  const validTabKeys = new Set(tabs.map((t) => t.key));
  if (draft?.activePart && validTabKeys.has(draft.activePart)) {
    state.activePartTab = draft.activePart;
  } else if (tabs.length > 0 && resolvedMode === 'timed') {
    state.activePartTab = tabs.find((t) => t.key === '1')?.key || tabs.find((t) => t.key !== 'all')?.key || 'all';
  } else {
    state.activePartTab = 'all';
  }
  state.practiceIndex = draft ? Math.max(0, draft.practiceIndex || 0) : 0;

  const visibleInit = getVisibleQuestions();
  if (state.practiceIndex >= visibleInit.length) state.practiceIndex = Math.max(0, visibleInit.length - 1);
  state.currentQuestionId =
    resolvedMode === 'practice'
      ? (visibleInit[state.practiceIndex]?.id || visibleInit[0]?.id || exam.questions[0]?.id || null)
      : (visibleInit[0]?.id || exam.questions[0]?.id || null);

  $$('.tab-panel').forEach((p) => p.classList.remove('is-active'));
  $('#mainNav').classList.add('is-hidden');
  const view = $('#view-exam');
  view.classList.remove('is-hidden', 'is-focus-mode');
  view.classList.add('is-active');
  const focusBtn = $('#btnExamFocusMode');
  if (focusBtn) {
    focusBtn.classList.remove('is-active');
    focusBtn.textContent = '⛶ Tập trung';
  }

  $('#activeExamTitle').textContent = exam.title;
  $('#printExamTitle').textContent = `VUX · ${exam.title}`;
  $('#printExamMeta').textContent = `Nguồn: ${exam.source || 'Vux'} · Số câu: ${exam.questions.length}${exam.scoringMode === 'moet2025' ? ' · Thang 10 điểm chuẩn Bộ GD&ĐT' : ''}`;
  const printStu = $('#printStudentLine');
  if (printStu) {
    printStu.textContent = state.user
      ? `Họ và tên: ${state.user.fullName || state.user.username} · Lớp: ${state.user.className || '................'}`
      : 'Họ và tên: ................................................................. Lớp: ......................';
  }
  $('#examModeBadge').textContent = isTest ? '📝 Bài kiểm tra' : resolvedMode === 'timed' ? '⏱ Thi như thật' : '📖 Luyện từng câu';
  updateSaveStatus(exam.isRetrySubset ? '' : draft ? 'Đã khôi phục nháp' : '');

  const chkPractice = $('#chkPracticeMode');
  if (chkPractice) {
    chkPractice.checked = !isTest && resolvedMode === 'practice';
    chkPractice.disabled = isTest || resolvedMode === 'timed';
    chkPractice.closest('.practice-toggle')?.classList.toggle('is-hidden', isTest || resolvedMode === 'timed');
  }

  // Hide print/export answers during active student tests
  $('#examMoreMenu')?.classList.toggle('is-hidden', isStudentTest);
  document.querySelector('.palette-print-opt')?.classList.toggle('is-hidden', isStudentTest);

  $('#btnSubmitExam').classList.remove('is-hidden');
  $('#btnMobSubmit')?.classList.remove('is-hidden');
  $('#mobileExamBar')?.classList.remove('is-hidden');
  $('#examResultBanner').classList.add('is-hidden');
  $('#resultFilterBar')?.classList.add('is-hidden');
  updateResultFilterChipsDom();

  renderPartTabs();
  renderExamQuestions();
  renderPalette();
  startExamTimer({ expiredOnResume });

  if (expiredOnResume) {
    showToast('Bản nháp đã hết giờ làm bài (00:00). Bạn có thể kiểm tra lại và bấm Nộp bài.', 'error');
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function exitExamView(silent = false) {
  saveActiveDraftIfProgressed();
  stopExamTimer();
  closePaletteDrawer();
  closeSubmitConfirmModal();

  state.activeExam = null;
  state.activeAccessCode = '';
  state.isSubmitting = false;
  state.submittedAttempt = null;
  state.timing = null;
  state.timerWarned = false;
  state.checkedResults = {};
  state.questionSolutions = {};
  state.currentQuestionId = null;
  state.examFocusMode = false;

  $('#view-exam').classList.add('is-hidden');
  $('#view-exam').classList.remove('is-active', 'is-focus-mode');
  $('#practiceNavBar')?.classList.add('is-hidden');
  $('#examPartTabs')?.classList.add('is-hidden');
  $('#resultFilterBar')?.classList.add('is-hidden');
  $('#mobileExamBar')?.classList.add('is-hidden');
  $('#examResultBanner')?.classList.add('is-hidden');
  $('#mainNav').classList.remove('is-hidden');

  renderExamList();
  if (!silent) switchTab(state.activeTab || 'library');
  if (!silent && state.pendingLiveSync && state.user) {
    state.pendingLiveSync = false;
    if (getMiniAppRuntimeMode(IS_ANTIGEM) === 'server') {
      syncServerStateNow({ force: true });
    } else {
      syncStaticExamsFeed({ force: true });
    }
  }
}

function getExamSectionMeta(exam) {
  const qs = exam.questions || [];
  const p1 = qs.filter((q) => q.section === 1 || (!q.section && q.format === 'mcq')).length;
  const p2 = qs.filter((q) => q.section === 2 || (!q.section && q.format === 'tf2025')).length;
  const p3 = qs.filter((q) => q.section === 3 || (!q.section && q.format === 'short')).length;
  return {
    1: {
      title: 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn',
      desc: `Gồm ${p1} câu. Mỗi câu thí sinh chỉ chọn một phương án (${exam.scoringMode === 'moet2025' ? '0,25 điểm/câu' : '1 điểm/câu'}).`
    },
    2: {
      title: 'PHẦN II. Câu trắc nghiệm đúng sai',
      desc: `Gồm ${p2} câu (mỗi câu 4 ý a, b, c, d). Điểm tối đa 1,0đ/câu (đúng 1 ý: 0,1đ · 2 ý: 0,25đ · 3 ý: 0,5đ · 4 ý: 1,0đ).`
    },
    3: {
      title: 'PHẦN III. Câu trắc nghiệm trả lời ngắn',
      desc: `Gồm ${p3} câu. Điền kết quả tối đa 4 ký tự gồm số 0–9, dấu trừ (-) và dấu phẩy (,) (${exam.scoringMode === 'moet2025' ? '0,25 điểm/câu' : '1 điểm/câu'}).`
    }
  };
}

function getShortPreviewCells(rawVal) {
  const norm = String(rawVal || '').trim().replace('.', ',');
  const chars = [...norm];
  const cells = [0, 1, 2, 3].map((i) => chars[i] || '');
  const overLimit = chars.length > 4;
  const invalidChar = norm.length > 0 && !/^-?[\d,]*$/.test(norm);
  return { cells, overLimit, invalidChar };
}

function renderShortPreviewHtml(rawVal) {
  const { cells, overLimit, invalidChar } = getShortPreviewCells(rawVal);
  const boxes = cells.map((c) => `<span class="moet-cell ${c ? 'is-filled' : ''}">${escapeHtml(c || ' ')}</span>`).join('');
  let warn = '';
  if (overLimit) warn = '<span class="moet-bubble-warn">⚠️ Vượt quá 4 ký tự trên phiếu Bộ GD&ĐT</span>';
  else if (invalidChar) warn = '<span class="moet-bubble-warn">⚠️ Chỉ nhập chữ số, dấu - và dấu ,</span>';
  return `<div class="moet-bubble-boxes" title="Mô phỏng 4 ô phiếu trả lời trắc nghiệm Bộ GD&ĐT">${boxes}</div>${warn}`;
}

function setCurrentQuestionCardDom(qId) {
  state.currentQuestionId = qId;
  $$('#examQuestionsContainer .q-card').forEach((card) => {
    card.classList.toggle('is-current', card.id === `qcard_${qId}`);
  });
}

function jumpToQuestionById(qId) {
  const exam = state.activeExam;
  if (!exam) return;
  const targetQ = exam.questions.find((q) => q.id === qId);
  if (!targetQ) return;

  let needsRerender = false;
  state.currentQuestionId = qId;

  if (state.submittedAttempt && !state.submittedAttempt.solutionsHidden && state.resultFilter !== 'all') {
    const curVisible = getVisibleQuestions();
    if (!curVisible.some((q) => q.id === qId)) {
      state.resultFilter = 'all';
      updateResultFilterChipsDom();
      needsRerender = true;
    }
  }

  let visible = getVisibleQuestions();
  if (!visible.some((q) => q.id === qId)) {
    const sec = String(getQuestionSection(targetQ));
    const tabs = getExamPartTabs(exam, (q) => isQuestionAnswered(q));
    state.activePartTab = tabs.some((t) => t.key === sec) ? sec : 'all';
    renderPartTabs();
    visible = getVisibleQuestions();
    needsRerender = true;
  }

  if (state.examMode === 'practice' && !state.submittedAttempt) {
    const idxInVisible = visible.findIndex((q) => q.id === qId);
    if (idxInVisible >= 0 && idxInVisible !== state.practiceIndex) {
      state.practiceIndex = idxInVisible;
      needsRerender = true;
    }
    if (needsRerender) renderExamQuestions();
    else setCurrentQuestionCardDom(qId);
    saveActiveDraft();
  } else {
    if (needsRerender) renderExamQuestions();
    else setCurrentQuestionCardDom(qId);
    document.getElementById(`qcard_${qId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  renderPalette();
  closePaletteDrawer();
}

function navigateRelativeQuestion(delta) {
  const exam = state.activeExam;
  if (!exam) return;
  const visible = getVisibleQuestions();
  if (!visible.length) return;

  if (state.examMode === 'practice' && !state.submittedAttempt) {
    const nextIdx = state.practiceIndex + delta;
    if (nextIdx < 0 || nextIdx >= visible.length) return;
    state.practiceIndex = nextIdx;
    state.currentQuestionId = visible[nextIdx].id;
    renderExamQuestions();
    renderPalette();
    saveActiveDraft();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  const curIdx = visible.findIndex((q) => q.id === state.currentQuestionId);
  const baseIdx = curIdx >= 0 ? curIdx : 0;
  const targetIdx = Math.max(0, Math.min(visible.length - 1, baseIdx + delta));
  const targetQ = visible[targetIdx];
  if (!targetQ) return;
  setCurrentQuestionCardDom(targetQ.id);
  renderPalette();
  document.getElementById(`qcard_${targetQ.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderPalette() {
  const exam = state.activeExam;
  if (!exam) return;
  const grid = $('#paletteGrid');
  const totalDone = exam.questions.filter((q) => isQuestionAnswered(q)).length;
  const totalCount = exam.questions.length;
  const progressText = `${totalDone}/${totalCount}`;
  const prog = $('#paletteProgressBadge');
  if (prog) prog.textContent = progressText;
  const mobProg = $('#mobProgressText');
  if (mobProg) mobProg.textContent = progressText;
  const topFill = $('#examTopProgressFill');
  if (topFill) {
    const pct = totalCount > 0 ? Math.round((totalDone / totalCount) * 100) : 0;
    topFill.style.width = `${pct}%`;
  }

  const resultMap = getActiveResultMap();
  const getBtnClasses = (q) => {
    const done = isQuestionAnswered(q);
    const flagged = state.flagged.has(q.id);
    const isCurrent = state.currentQuestionId === q.id;
    const detail = resultMap[q.id];

    let statusCls = '';
    if (detail) {
      if (detail.status === 'correct') statusCls = 'is-correct';
      else if (detail.status === 'partial') statusCls = 'is-partial';
      else if (detail.status === 'wrong') statusCls = 'is-wrong';
      else if (detail.status === 'unanswered') statusCls = 'is-unanswered';
    } else if (done) {
      statusCls = 'is-done';
    }
    return `palette-btn ${statusCls} ${flagged ? 'is-flagged' : ''} ${isCurrent ? 'is-current' : ''}`.trim();
  };

  const hasMoetSections = exam.format === 'thpt2025' || exam.questions.some((q) => q.section);
  if (hasMoetSections) {
    const groups = [
      { key: 1, label: 'Phần I · Trắc nghiệm' },
      { key: 2, label: 'Phần II · Đúng / Sai' },
      { key: 3, label: 'Phần III · Trả lời ngắn' }
    ];
    grid.innerHTML = groups
      .map((g) => {
        const items = exam.questions
          .map((q, idx) => ({ q, idx }))
          .filter(({ q }) => getQuestionSection(q) === g.key);
        if (!items.length) return '';
        const btns = items
          .map(({ q, idx }) => `<button type="button" class="${getBtnClasses(q)}" data-jump-q="${escapeHtml(q.id)}">${escapeHtml(q.sectionIndex || idx + 1)}</button>`)
          .join('');
        return `<div><div class="palette-section-title">${g.label}</div><div class="palette-grid">${btns}</div></div>`;
      })
      .join('');
  } else {
    grid.innerHTML = `<div class="palette-grid">${exam.questions
      .map((q, idx) => `<button type="button" class="${getBtnClasses(q)}" data-jump-q="${escapeHtml(q.id)}">${idx + 1}</button>`)
      .join('')}</div>`;
  }

  grid.querySelectorAll('[data-jump-q]').forEach((btn) => {
    btn.addEventListener('click', () => jumpToQuestionById(btn.dataset.jumpQ));
  });
}

function updateQuestionSelectionDom(rawQ) {
  const q = getQuestionWithSolution(rawQ);
  const card = document.getElementById(`qcard_${q.id}`);
  if (!card) return;
  const isPractice = state.examMode === 'practice';
  const solutionsHidden = state.submittedAttempt?.solutionsHidden === true;
  const showSol =
    !solutionsHidden &&
    (Boolean(state.submittedAttempt) ||
      (isPractice && (state.revealedSolutions.has(q.id) || Boolean(state.checkedResults[q.id]))));

  if (q.format === 'mcq') {
    const picked = state.responses[q.id];
    card.querySelectorAll('[data-choice]').forEach((btn) => {
      const cIdx = Number(btn.dataset.choice);
      const isPicked = picked === cIdx;
      btn.classList.toggle('is-picked', isPicked);
      btn.classList.toggle('is-right', showSol && Number.isInteger(q.answerIndex) && cIdx === q.answerIndex);
      btn.classList.toggle('is-wrong', showSol && Number.isInteger(q.answerIndex) && isPicked && cIdx !== q.answerIndex);
    });
  } else if (q.format === 'tf2025') {
    const resp = state.responses[q.id] || {};
    card.querySelectorAll('[data-tf]').forEach((btn) => {
      const lbl = btn.dataset.tf;
      const val = btn.dataset.val === 'true';
      btn.classList.toggle('is-picked', resp[lbl] === val);
    });
  }
}

function selectMcqChoice(qId, choiceIdx) {
  const exam = state.activeExam;
  if (!exam || state.submittedAttempt) return;
  const q = exam.questions.find((item) => item.id === qId);
  if (!q || q.format !== 'mcq') return;

  haptic('selection');
  state.responses[qId] = choiceIdx;
  const hadCheck = Boolean(state.checkedResults[qId]);
  if (hadCheck) {
    delete state.checkedResults[qId];
    state.revealedSolutions.delete(qId);
  }
  setCurrentQuestionCardDom(qId);
  if (hadCheck) renderExamQuestions();
  else updateQuestionSelectionDom(q);
  renderPartTabs();
  renderPalette();
  saveActiveDraft();
}

async function checkSingleQuestion(qId) {
  const exam = state.activeExam;
  if (!exam || exam.kind === 'test' || state.examMode !== 'practice' || state.submittedAttempt) return;
  const q = exam.questions.find((item) => item.id === qId);
  if (!q) return;

  let res;
  if (!hasLocalQuestionAnswer(q) && !exam.isRetrySubset) {
    try {
      const apiRes = await apiRequest('POST', '/api/practice/check-question', {
        examId: exam.id,
        questionId: q.id,
        response: state.responses[q.id] ?? null
      });
      state.questionSolutions[q.id] = apiRes;
      res = apiRes.result || apiRes;
    } catch (err) {
      showToast(err.message, 'error');
      return;
    }
  } else {
    const scoringMode = exam.scoringMode || (exam.format === 'thpt2025' ? 'moet2025' : 'standard');
    res = gradeQuestion(q, state.responses[q.id], { scoringMode });
  }

  state.checkedResults[q.id] = res;
  state.revealedSolutions.add(q.id);
  state.currentQuestionId = q.id;

  if (res.status === 'correct') {
    haptic('success');
    showToast('Chính xác!', 'success');
  } else if (res.status === 'partial') {
    haptic('selection');
    showToast(`Đúng ${res.correctSubCount || 0}/${res.totalSubs || 4} ý (+${res.earned}đ).`, 'info');
  } else if (res.status === 'unanswered') {
    showToast('Bạn chưa trả lời câu này — đã mở đáp án & lời giải.', 'info');
  } else {
    haptic('error');
    showToast('Chưa đúng — xem lời giải chi tiết bên dưới.', 'error');
  }

  renderPartTabs();
  renderExamQuestions();
  renderPalette();
  saveActiveDraft();
}

async function revealSingleQuestion(qId) {
  const exam = state.activeExam;
  if (!exam || exam.kind === 'test' || state.examMode !== 'practice' || state.submittedAttempt) return;
  const q = exam.questions.find((item) => item.id === qId);
  if (!q) return;

  if (!state.revealedSolutions.has(qId)) {
    if (!hasLocalQuestionAnswer(q) && !state.questionSolutions[qId] && !exam.isRetrySubset) {
      try {
        const apiRes = await apiRequest('POST', '/api/practice/check-question', {
          examId: exam.id,
          questionId: q.id,
          response: state.responses[q.id] ?? null
        });
        state.questionSolutions[q.id] = apiRes;
      } catch (err) {
        showToast(err.message, 'error');
        return;
      }
    }
    state.revealedSolutions.add(qId);
  } else {
    state.revealedSolutions.delete(qId);
  }
  setCurrentQuestionCardDom(qId);
  renderExamQuestions();
  saveActiveDraft();
}

function renderExamQuestions() {
  const exam = state.activeExam;
  if (!exam) return;
  const container = $('#examQuestionsContainer');
  const resultMap = getActiveResultMap();
  const visibleQuestions = getVisibleQuestions();
  const solutionsHidden = state.submittedAttempt?.solutionsHidden === true;

  renderPracticeNavBar(visibleQuestions);

  let questionsToRender = visibleQuestions;
  if (state.examMode === 'practice' && !state.submittedAttempt) {
    if (visibleQuestions.length > 0) {
      state.practiceIndex = Math.max(0, Math.min(visibleQuestions.length - 1, state.practiceIndex));
      const curQ = visibleQuestions[state.practiceIndex];
      state.currentQuestionId = curQ.id;
      questionsToRender = [curQ];
    } else {
      questionsToRender = [];
    }
  } else if (questionsToRender.length > 0 && !questionsToRender.some((q) => q.id === state.currentQuestionId)) {
    state.currentQuestionId = questionsToRender[0].id;
  }

  if (!questionsToRender.length) {
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:28px;">
        <p class="muted">Không có câu hỏi nào khớp bộ lọc hiện tại.</p>
      </div>`;
    buildPrintAnswerSection();
    return;
  }

  const origIndexById = new Map(exam.questions.map((q, i) => [q.id, i]));
  const hasMoetSections = exam.format === 'thpt2025' || exam.questions.some((q) => q.section);
  const sectionMeta = getExamSectionMeta(exam);
  let lastSectionRendered = null;

  container.innerHTML = questionsToRender
    .map((rawQ, renderIdx) => {
      const q = getQuestionWithSolution(rawQ);
      const origIdx = origIndexById.get(q.id) ?? renderIdx;
      const detail = resultMap[q.id];
      const statusCls = detail ? (detail.status === 'correct' ? 'is-correct' : detail.status === 'partial' ? 'is-partial' : 'is-wrong') : '';
      const currentCls = state.currentQuestionId === q.id ? 'is-current' : '';
      const flagged = state.flagged.has(q.id);
      const isPractice = exam.kind !== 'test' && state.examMode === 'practice';
      const showSol =
        !solutionsHidden &&
        ((Boolean(state.submittedAttempt)) ||
          (isPractice && (state.revealedSolutions.has(q.id) || Boolean(state.checkedResults[q.id]))));

      let sectionBannerHtml = '';
      if (hasMoetSections) {
        const secNum = getQuestionSection(q);
        if (secNum !== lastSectionRendered) {
          lastSectionRendered = secNum;
          const meta = sectionMeta[secNum];
          if (meta) {
            sectionBannerHtml = `<div class="exam-section-header"><h3>${meta.title}</h3><p>${meta.desc}</p></div>`;
          }
        }
      }

      let bodyHtml = '';
      if (q.format === 'mcq') {
        const picked = state.responses[q.id];
        bodyHtml =
          `<div class="choice-list">` +
          (q.choices || [])
            .map((choice, cIdx) => {
              const letter = String.fromCharCode(65 + cIdx);
              const isPicked = picked === cIdx;
              let cls = isPicked ? 'is-picked' : '';
              if (showSol && Number.isInteger(q.answerIndex)) {
                if (cIdx === q.answerIndex) cls += ' is-right';
                else if (isPicked && cIdx !== q.answerIndex) cls += ' is-wrong';
              }
              return `
                <button type="button" class="choice-btn ${cls}" data-q="${escapeHtml(q.id)}" data-choice="${cIdx}" ${state.submittedAttempt ? 'disabled' : ''}>
                  <span class="choice-letter">${letter}</span>
                  <span>${renderPhysicsText(choice)}</span>
                </button>`;
            })
            .join('') +
          `</div>`;
      } else if (q.format === 'tf2025') {
        const resp = state.responses[q.id] || {};
        bodyHtml =
          `<div class="tf-list">` +
          (q.statements || [])
            .map((st) => {
              const val = resp[st.label];
              let feedback = '';
              if (showSol && typeof st.isTrue === 'boolean') {
                const ok = val === st.isTrue;
                feedback = `<span class="badge ${st.isTrue ? 'badge-success' : 'badge-danger'}">Đáp án: ${st.isTrue ? 'Đúng' : 'Sai'}${typeof val === 'boolean' ? (ok ? ' ✓' : ' ✗') : ''}</span>`;
              }
              return `
                <div class="tf-row">
                  <div class="tf-text"><strong>${escapeHtml(st.label)})</strong> ${renderPhysicsText(st.text)} ${feedback}</div>
                  <div class="tf-btns">
                    <button type="button" class="tf-btn ${val === true ? 'is-picked' : ''}" data-q="${escapeHtml(q.id)}" data-tf="${escapeHtml(st.label)}" data-val="true" ${state.submittedAttempt ? 'disabled' : ''}>Đúng</button>
                    <button type="button" class="tf-btn ${val === false ? 'is-picked' : ''}" data-q="${escapeHtml(q.id)}" data-tf="${escapeHtml(st.label)}" data-val="false" ${state.submittedAttempt ? 'disabled' : ''}>Sai</button>
                  </div>
                </div>`;
            })
            .join('') +
          `</div>`;
      } else if (q.format === 'short') {
        const val = state.responses[q.id] ?? '';
        const hasAns = q.answerDisplay !== undefined || Number.isFinite(Number(q.answerValue));
        const ansDisplay = q.answerDisplay || (Number.isFinite(Number(q.answerValue)) ? formatViNumber(q.answerValue, 2) : '');
        bodyHtml = `
          <div class="short-row">
            <div class="short-input-wrap">
              <input type="text" inputmode="decimal" class="input-text" data-short-q="${escapeHtml(q.id)}" value="${escapeHtml(val)}" placeholder="VD: 12,5 hoặc -1,5" ${state.submittedAttempt ? 'disabled' : ''} />
              ${q.unit ? `<span class="badge badge-neutral">${escapeHtml(q.unit)}</span>` : ''}
            </div>
            <div class="moet-bubble-wrap no-print" id="bubble_${escapeHtml(q.id)}">${renderShortPreviewHtml(val)}</div>
          </div>
          ${showSol && hasAns ? `<div class="mt-sm"><strong>Đáp án chuẩn (phiếu TLTN):</strong> <code>${escapeHtml(ansDisplay)}</code> ${escapeHtml(q.unit || '')}</div>` : ''}`;
      } else if (q.format === 'essay') {
        const resp = state.responses[q.id] || { text: '', selfPoints: '' };
        const essayMaxPts = Number.isFinite(Number(q.maxPoints)) && Number(q.maxPoints) > 0 ? Number(q.maxPoints) : 2;
        const rubricHtml =
          Array.isArray(q.rubric) && q.rubric.length > 0 && !solutionsHidden
            ? `<ul>${q.rubric.map((r) => `<li>${renderPhysicsText(r.step)} — <em>${escapeHtml(r.points)}đ</em></li>`).join('')}</ul>`
            : '';
        bodyHtml = `
          <textarea class="input-textarea" rows="4" data-essay-q="${escapeHtml(q.id)}" placeholder="Viết hướng giải / kết quả nháp tại đây..." ${state.submittedAttempt ? 'disabled' : ''}>${escapeHtml(resp.text || '')}</textarea>
          <div class="essay-rubric">
            <strong>Thang điểm (${escapeHtml(essayMaxPts)} điểm):</strong>
            ${rubricHtml}
            <label class="field-row" style="align-items:center; max-width:280px; margin-top:6px;">
              <span>Tự chấm điểm (0–${escapeHtml(essayMaxPts)}):</span>
              <input type="number" step="0.25" min="0" max="${escapeHtml(essayMaxPts)}" class="input-text" data-essay-pts="${escapeHtml(q.id)}" value="${escapeHtml(resp.selfPoints ?? '')}" ${state.submittedAttempt ? 'disabled' : ''} />
            </label>
          </div>`;
      }

      const checkBtn =
        isPractice && !state.submittedAttempt
          ? `<button type="button" class="btn btn-primary btn-sm no-print" data-check-q="${escapeHtml(q.id)}">✓ Kiểm tra câu này</button>`
          : '';

      const hintBtn =
        isPractice && state.showHintButton && !state.submittedAttempt
          ? `<button type="button" class="btn btn-text btn-sm no-print" data-reveal-q="${escapeHtml(q.id)}">${state.revealedSolutions.has(q.id) ? 'Ẩn lời giải' : '💡 Xem gợi ý & Lời giải'}</button>`
          : '';

      const solHtml =
        showSol && (q.solution || q.explanation)
          ? `<div class="solution-box"><strong>📖 Lời giải & Ghi chú:</strong><br/>${renderPhysicsText(q.solution || q.explanation || '')}</div>`
          : '';

      const secNum = getQuestionSection(q);
      const numLabel =
        hasMoetSections && q.sectionIndex && secNum > 1
          ? `Câu ${escapeHtml(q.sectionIndex)} <span class="muted" style="font-weight:500;">(Câu ${origIdx + 1})</span>`
          : `Câu ${escapeHtml(q.sectionIndex || origIdx + 1)}`;
      const scoreInfo = detail
        ? `<span class="badge ${detail.isCorrect ? 'badge-success' : detail.earned > 0 ? 'badge-warning' : 'badge-danger'}">+${detail.earned}/${detail.max}đ${detail.status === 'unanswered' ? ' · Bỏ trống' : ''}</span>`
        : '';

      return `
        ${sectionBannerHtml}
        <article class="q-card ${[statusCls, currentCls].filter(Boolean).join(' ')}" id="qcard_${escapeHtml(q.id)}">
          <div class="q-head">
            <div class="q-head-left">
              <span class="q-num">${numLabel}</span>
              ${q.topicName ? `<span class="q-topic-subtle">${escapeHtml(q.topicName)}</span>` : ''}
              ${state.submittedAttempt && !solutionsHidden ? difficultyBadge(q.difficulty) : ''}
              ${scoreInfo}
            </div>
            <div class="btn-row no-print">
              ${checkBtn}
              ${hintBtn}
              <button type="button" class="btn btn-sm ${flagged ? 'btn-tonal' : 'btn-text'}" data-flag-q="${escapeHtml(q.id)}">
                ${flagged ? '🚩 Đã đánh dấu' : '🏳️ Đánh dấu'}
              </button>
            </div>
          </div>
          <div class="q-prompt">${renderPhysicsText(cleanDisplayPrompt(q.prompt))}</div>
          ${bodyHtml}
          ${solHtml}
        </article>`;
    })
    .join('');

  const qById = Object.fromEntries(exam.questions.map((q) => [q.id, q]));

  container.querySelectorAll('.q-card').forEach((card) => {
    const activateCard = () => {
      const qId = card.id.replace(/^qcard_/, '');
      if (qId && state.currentQuestionId !== qId) {
        setCurrentQuestionCardDom(qId);
        renderPalette();
      }
    };
    card.addEventListener('pointerdown', activateCard);
    card.addEventListener('focusin', activateCard);
  });

  container.querySelectorAll('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => selectMcqChoice(btn.dataset.q, Number(btn.dataset.choice)));
  });

  container.querySelectorAll('[data-tf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('selection');
      const qId = btn.dataset.q;
      const cur = state.responses[qId] && typeof state.responses[qId] === 'object' ? { ...state.responses[qId] } : {};
      cur[btn.dataset.tf] = btn.dataset.val === 'true';
      state.responses[qId] = cur;
      const hadCheck = Boolean(state.checkedResults[qId]);
      if (hadCheck) {
        delete state.checkedResults[qId];
        state.revealedSolutions.delete(qId);
      }
      setCurrentQuestionCardDom(qId);
      const q = qById[qId];
      if (hadCheck) renderExamQuestions();
      else if (q) updateQuestionSelectionDom(q);
      renderPartTabs();
      renderPalette();
      saveActiveDraft();
    });
  });

  container.querySelectorAll('[data-short-q]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const qId = inp.dataset.shortQ;
      state.responses[qId] = inp.value;
      if (state.checkedResults[qId]) {
        delete state.checkedResults[qId];
        document.getElementById(`qcard_${qId}`)?.classList.remove('is-correct', 'is-partial', 'is-wrong');
      }
      setCurrentQuestionCardDom(qId);
      const bubbleEl = document.getElementById(`bubble_${qId}`);
      if (bubbleEl) bubbleEl.innerHTML = renderShortPreviewHtml(inp.value);
      renderPartTabs();
      renderPalette();
      saveActiveDraft();
    });
  });

  container.querySelectorAll('[data-essay-q]').forEach((ta) => {
    ta.addEventListener('input', () => {
      const qId = ta.dataset.essayQ;
      const cur = state.responses[qId] && typeof state.responses[qId] === 'object' ? { ...state.responses[qId] } : {};
      cur.text = ta.value;
      state.responses[qId] = cur;
      setCurrentQuestionCardDom(qId);
      renderPartTabs();
      renderPalette();
      saveActiveDraft();
    });
  });

  container.querySelectorAll('[data-essay-pts]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const qId = inp.dataset.essayPts;
      const cur = state.responses[qId] && typeof state.responses[qId] === 'object' ? { ...state.responses[qId] } : {};
      cur.selfPoints = inp.value === '' ? undefined : Number(inp.value);
      state.responses[qId] = cur;
      setCurrentQuestionCardDom(qId);
      renderPartTabs();
      renderPalette();
      saveActiveDraft();
    });
  });

  container.querySelectorAll('[data-flag-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qId = btn.dataset.flagQ;
      if (state.flagged.has(qId)) state.flagged.delete(qId);
      else state.flagged.add(qId);
      const isFlagged = state.flagged.has(qId);
      btn.className = `btn btn-sm ${isFlagged ? 'btn-tonal' : 'btn-text'}`;
      btn.textContent = isFlagged ? '🚩 Đã đánh dấu' : '🏳️ Đánh dấu';
      setCurrentQuestionCardDom(qId);
      renderPalette();
      saveActiveDraft();
    });
  });

  container.querySelectorAll('[data-check-q]').forEach((btn) => {
    btn.addEventListener('click', () => checkSingleQuestion(btn.dataset.checkQ));
  });

  container.querySelectorAll('[data-reveal-q]').forEach((btn) => {
    btn.addEventListener('click', () => revealSingleQuestion(btn.dataset.revealQ));
  });

  buildPrintAnswerSection();
}

function buildPrintAnswerSection() {
  const exam = state.activeExam;
  const sec = $('#printAnswerSection');
  if (!sec) return;
  const isStudentTest = exam?.kind === 'test' && state.user?.role === 'student';
  if (
    !exam ||
    !$('#chkPrintIncludeAnswers')?.checked ||
    state.submittedAttempt?.solutionsHidden === true ||
    (isStudentTest && !state.submittedAttempt)
  ) {
    sec.innerHTML = '';
    return;
  }

  const hasSec = exam.format === 'thpt2025' || exam.questions.some((q) => q.section);
  let lastSec = null;
  sec.innerHTML =
    `<h2>ĐÁP ÁN & HƯỚNG DẪN GIẢI — ${escapeHtml(exam.title)}</h2>` +
    exam.questions
      .map((rawQ, idx) => {
        const q = getQuestionWithSolution(rawQ);
        let secHead = '';
        if (hasSec) {
          const s = getQuestionSection(q);
          if (s !== lastSec) {
            lastSec = s;
            secHead = `<h3 style="margin:12px 0 6px;">${s === 1 ? 'PHẦN I · Trắc nghiệm nhiều lựa chọn' : s === 2 ? 'PHẦN II · Trắc nghiệm Đúng / Sai' : 'PHẦN III · Trắc nghiệm trả lời ngắn'}</h3>`;
          }
        }
        let keyLine = '';
        if (q.format === 'mcq') keyLine = Number.isInteger(q.answerIndex) ? `Chọn <strong>${String.fromCharCode(65 + q.answerIndex)}</strong>` : 'Chưa mở khóa đáp án';
        else if (q.format === 'tf2025') keyLine = (q.statements || []).map((s) => `${escapeHtml(s.label)}) ${typeof s.isTrue === 'boolean' ? (s.isTrue ? 'Đúng' : 'Sai') : '—'}`).join(' · ');
        else if (q.format === 'short') keyLine = q.answerDisplay || Number.isFinite(Number(q.answerValue)) ? `Đáp số: <strong>${escapeHtml(q.answerDisplay || formatViNumber(q.answerValue, 2))} ${escapeHtml(q.unit || '')}</strong>` : 'Chưa mở khóa đáp án';
        else {
          const essayMaxPts = Number.isFinite(Number(q.maxPoints)) && Number(q.maxPoints) > 0 ? Number(q.maxPoints) : 2;
          keyLine = `Tự luận (${escapeHtml(essayMaxPts)}đ)`;
        }

        return `${secHead}<div style="margin-bottom:10px; border-bottom:1px solid #ddd; padding-bottom:6px;">
          <strong>Câu ${escapeHtml(q.sectionIndex || idx + 1)}:</strong> ${keyLine}<br/>
          <div>${renderPhysicsText(q.solution || '')}</div>
        </div>`;
      })
      .join('');
}

async function submitActiveExam({ skipConfirm = false } = {}) {
  const exam = state.activeExam;
  if (!exam || state.submittedAttempt || state.isSubmitting) return;

  if (!skipConfirm) {
    const audit = auditBeforeSubmit(exam, (q) => isQuestionAnswered(q), state.flagged);
    if (audit.unanswered.length > 0 || audit.flagged.length > 0) {
      openSubmitConfirmModal(audit);
      return;
    }
  }

  state.isSubmitting = true;
  const timeSpentSeconds = state.timing?.elapsedSeconds || 0;

  try {
    let attempt;
    let solutionsHidden = false;

    if (exam.isRetrySubset || exam.isSharedStandalone) {
      if (exam.isSharedStandalone && exam.kind === 'test' && exam.testConfig?.accessCodeHash) {
        const enteredHash = sha256HexShare(String(state.activeAccessCode || '').trim());
        if (enteredHash !== exam.testConfig.accessCodeHash) {
          const codeErr = new Error('Mã truy cập bài kiểm tra không đúng.');
          codeErr.status = 403;
          throw codeErr;
        }
      }
      const graded = gradeExam(exam, state.responses || {});
      attempt = {
        id: `att_${exam.isSharedStandalone ? 'share' : 'retry'}_${Date.now().toString(36)}`,
        examId: exam.id,
        examTitle: exam.title,
        kind: exam.kind || 'practice',
        studentName: state.user?.fullName || '',
        studentClass: state.user?.className || '',
        studentCode: state.user?.studentCode || '',
        username: state.user?.username || '',
        submittedAt: new Date().toISOString(),
        timeSpentSeconds,
        responses: { ...state.responses },
        isRetrySubset: Boolean(exam.isRetrySubset),
        ...graded
      };
      if (exam.isSharedStandalone) {
        solutionsHidden = Boolean(exam.kind === 'test' && exam.testConfig?.showSolutionsAfterSubmit === false);
        attempt.solutionsHidden = solutionsHidden;
        state.attempts.unshift(attempt);
        clearExamDraft(exam.id);
      }
    } else {
      const res = await apiRequest('POST', '/api/attempts', {
        examId: exam.id,
        responses: state.responses,
        timeSpentSeconds,
        accessCode: state.activeAccessCode || undefined
      });
      attempt = res.attempt;
      solutionsHidden = Boolean(res.solutionsHidden || attempt?.solutionsHidden);
      if (!solutionsHidden && res.solutions) {
        state.questionSolutions = { ...state.questionSolutions, ...res.solutions };
      }
      attempt.solutionsHidden = solutionsHidden;
      state.attempts.unshift(attempt);
      exam.myAttemptCount = (exam.myAttemptCount || 0) + 1;
      clearExamDraft(exam.id);
    }

    stopExamTimer();
    state.submittedAttempt = attempt;
    state.activePartTab = 'all';
    state.resultFilter = 'all';
    updateSaveStatus('Đã nộp');
    haptic('success');

    const isStudentTest = exam.kind === 'test' && state.user?.role === 'student';
    if (!solutionsHidden && isStudentTest) {
      $('#examMoreMenu')?.classList.remove('is-hidden');
      document.querySelector('.palette-print-opt')?.classList.remove('is-hidden');
    }

    const details = attempt.details || [];
    const correctCount = details.filter((d) => d.status === 'correct').length;
    const wrongCount = details.filter((d) => d.status === 'wrong' || d.status === 'partial').length;
    const unansCount = details.filter((d) => d.status === 'unanswered').length;
    const spent = attempt.timeSpentSeconds ?? timeSpentSeconds;

    const sectionBarsHtml = ['mcq', 'tf2025', 'short', 'essay']
      .filter((k) => attempt.bySection?.[k])
      .map((k) => {
        const s = attempt.bySection[k];
        const pct = Math.max(0, Math.min(100, Number(s.percent) || 0));
        const fillCls = pct >= 75 ? 'is-good' : pct >= 50 ? 'is-mid' : 'is-weak';
        return `
          <div class="pt-bar-row">
            <span class="pt-bar-label">${escapeHtml(s.label)}</span>
            <div class="pt-bar-track"><div class="pt-bar-fill ${fillCls}" style="width:${pct}%"></div></div>
            <span class="pt-bar-val">${s.earned}/${s.max}đ (${pct}%)</span>
          </div>`;
      })
      .join('');

    const diffPills = ['easy', 'medium', 'hard']
      .filter((k) => attempt.byDifficulty?.[k])
      .map((k) => {
        const d = attempt.byDifficulty[k];
        return `<div class="breakdown-pill">${escapeHtml(d.label)}: <strong>${d.percent}%</strong></div>`;
      })
      .join('');

    const isTeacher = state.user?.role === 'teacher';
    const hiddenNoticeHtml = solutionsHidden
      ? '<div class="auth-alert is-info mt-sm">🔒 Giáo viên đã cấu hình ẩn đáp án và lời giải chi tiết sau khi nộp bài kiểm tra này.</div>'
      : '';

    const scoreNum = Math.max(0, Math.min(10, Number(attempt.score10) || 0));
    const ringRadius = 40;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference * (1 - scoreNum / 10);
    const tierInfo =
      scoreNum >= 8.5
        ? { label: 'Xuất sắc', cls: 'badge-success', stroke: 'var(--green)' }
        : scoreNum >= 6.5
          ? { label: 'Khá tốt', cls: 'badge-primary', stroke: 'var(--navy)' }
          : scoreNum >= 5
            ? { label: 'Đạt yêu cầu', cls: 'badge-warning', stroke: 'var(--warning)' }
            : { label: 'Cần ôn thêm', cls: 'badge-danger', stroke: 'var(--red)' };

    const banner = $('#examResultBanner');
    banner.classList.remove('is-hidden');
    banner.innerHTML = `
      <div class="result-banner-left">
        <div class="score-ring-wrap" aria-label="Điểm ${formatViNumber(scoreNum, 2)} trên 10">
          <svg class="score-ring-svg" viewBox="0 0 96 96">
            <circle class="score-ring-bg" cx="48" cy="48" r="${ringRadius}" />
            <circle class="score-ring-fg" cx="48" cy="48" r="${ringRadius}" style="stroke:${tierInfo.stroke}; stroke-dasharray:${ringCircumference.toFixed(1)}; stroke-dashoffset:${ringOffset.toFixed(1)};" />
          </svg>
          <div class="score-ring-center">
            <strong>${formatViNumber(scoreNum, 2)}</strong>
            <span>/ 10đ</span>
          </div>
        </div>
        <div class="result-banner-info">
          <div class="btn-row">
            <div class="result-score">${formatViNumber(scoreNum, 2)} / 10 điểm</div>
            <span class="badge ${tierInfo.cls}">${tierInfo.label}</span>
          </div>
          <div class="muted mt-sm">Đạt ${attempt.earnedTotal}/${attempt.maxTotal} điểm quy đổi (${attempt.accuracy}%) · Đúng ${correctCount}/${details.length} · Bỏ trống ${unansCount} · ⏱ ${formatClock(spent)}</div>
          ${hiddenNoticeHtml}
          ${sectionBarsHtml ? `<div class="pt-bars">${sectionBarsHtml}</div>` : ''}
          ${diffPills ? `<div class="section-breakdown-grid">${diffPills}</div>` : ''}
        </div>
      </div>
      <div class="btn-row">
        ${!exam.isRetrySubset ? '<button type="button" class="btn btn-gold btn-sm" id="btnCopyResultReceipt">📤 Sao chép Phiếu điểm nộp GV</button>' : ''}
        ${!solutionsHidden ? '<button type="button" class="btn btn-outline btn-sm" id="btnResultPrintQuick">🖨️ In / PDF</button>' : ''}
        ${isTeacher ? '<button type="button" class="btn btn-tonal btn-sm" id="btnRetryNewSame">🔄 Tạo đề mới tương tự</button>' : ''}
        <button type="button" class="btn btn-primary btn-sm" id="btnViewWeakStats">📊 Xem thống kê điểm yếu</button>
      </div>`;

    $('#btnSubmitExam').classList.add('is-hidden');
    $('#btnMobSubmit')?.classList.add('is-hidden');

    const filterBar = $('#resultFilterBar');
    if (filterBar) {
      if (solutionsHidden) {
        filterBar.classList.add('is-hidden');
      } else {
        filterBar.classList.remove('is-hidden');
        const allChip = filterBar.querySelector('[data-result-filter="all"]');
        const wrongChip = filterBar.querySelector('[data-result-filter="wrong"]');
        const unansChip = filterBar.querySelector('[data-result-filter="unanswered"]');
        if (allChip) allChip.textContent = `Tất cả (${details.length})`;
        if (wrongChip) wrongChip.textContent = `Câu sai / Chưa trọn điểm (${wrongCount})`;
        if (unansChip) unansChip.textContent = `Bỏ trống (${unansCount})`;
        updateResultFilterChipsDom();

        const examWithSolutions = { ...exam, questions: (exam.questions || []).map(getQuestionWithSolution) };
        const retryPreview = buildRetryWrongExam(examWithSolutions, details);
        const retryBtn = $('#btnRetryWrongQuestions');
        if (retryBtn) {
          retryBtn.classList.toggle('is-hidden', !retryPreview);
          if (retryPreview) {
            retryBtn.textContent = `🔁 Làm lại ${retryPreview.questions.length} câu chưa đúng`;
          }
        }
      }
    }

    renderPartTabs();
    renderExamQuestions();
    renderPalette();
    if (!exam.isRetrySubset) renderExamList();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Hoàn thành bài thi: ${formatViNumber(attempt.score10, 2)}/10 điểm!`, 'success');

    $('#btnRetryNewSame')?.addEventListener('click', async () => {
      try {
        const res = await apiRequest('POST', '/api/exams/generate', {
          level: exam.level,
          topicId: exam.topicId || 'all',
          format: exam.format || 'thpt2025',
          count: exam.questions.length,
          durationMinutes: exam.durationMinutes
        });
        state.exams.unshift(res.exam);
        state.libraryPage = 1;
        renderExamList();
        startExam(res.exam, { mode: state.examMode });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('#btnCopyResultReceipt')?.addEventListener('click', async () => {
      try {
        const receipt = await encodeResultReceipt({ attempt, user: state.user, exam });
        await copyTextToClipboard(
          receipt,
          'Đã sao chép mã Phiếu điểm VUX-KQ1! Hãy gửi mã này cho Giáo viên để nhập vào bảng điểm.'
        );
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    $('#btnViewWeakStats')?.addEventListener('click', () => {
      exitExamView(true);
      switchTab('stats');
    });
    $('#btnResultPrintQuick')?.addEventListener('click', () => {
      buildPrintAnswerSection();
      window.print();
    });
  } catch (err) {
    if (err.status === 403 && /Mã truy cập/i.test(err.message || '') && exam.kind === 'test') {
      const retryInput = $('#retryAccessCodeInput');
      if (retryInput) retryInput.value = state.activeAccessCode || '';
      $('#accessCodeRetryModal')?.classList.remove('is-hidden');
      retryInput?.focus();
    }
    showToast(err.message, 'error');
  } finally {
    state.isSubmitting = false;
  }
}

function exportActiveExamMarkdown() {
  const exam = state.activeExam;
  if (!exam) return;
  const solutionsHidden =
    state.submittedAttempt?.solutionsHidden === true ||
    (exam.kind === 'test' && state.user?.role === 'student' && !state.submittedAttempt);
  if (solutionsHidden) {
    showToast('Không thể xuất file đáp án cho bài kiểm tra này.', 'error');
    return;
  }

  const lines = [`# ${exam.title}`, `Nguồn: ${exam.source || 'Vux'} | Số câu: ${exam.questions.length}`, ''];
  const hasSec = exam.format === 'thpt2025' || exam.questions.some((q) => q.section);
  let lastSec = null;
  exam.questions.forEach((rawQ, idx) => {
    const q = getQuestionWithSolution(rawQ);
    if (hasSec) {
      const s = q.section || (q.format === 'tf2025' ? 2 : q.format === 'short' ? 3 : 1);
      if (s !== lastSec) {
        lastSec = s;
        lines.push(`## ${s === 1 ? 'PHẦN I. Trắc nghiệm nhiều lựa chọn' : s === 2 ? 'PHẦN II. Trắc nghiệm đúng sai' : 'PHẦN III. Trắc nghiệm trả lời ngắn'}`, '');
      }
    }
    lines.push(`### Câu ${q.sectionIndex || idx + 1} (${q.topicName || 'Vật lý'})`, q.prompt);
    if (q.format === 'mcq') {
      (q.choices || []).forEach((c, i) => lines.push(`- ${String.fromCharCode(65 + i)}. ${c}`));
    } else if (q.format === 'tf2025') {
      (q.statements || []).forEach((s) => lines.push(`- ${s.label}) ${s.text}`));
    }
    lines.push('');
  });

  lines.push('---', '## Đáp án & Lời giải', '');
  let lastAnsSec = null;
  exam.questions.forEach((rawQ, idx) => {
    const q = getQuestionWithSolution(rawQ);
    if (hasSec) {
      const s = q.section || (q.format === 'tf2025' ? 2 : q.format === 'short' ? 3 : 1);
      if (s !== lastAnsSec) {
        lastAnsSec = s;
        lines.push(`### ${s === 1 ? 'PHẦN I · Trắc nghiệm nhiều lựa chọn' : s === 2 ? 'PHẦN II · Trắc nghiệm Đúng / Sai' : 'PHẦN III · Trắc nghiệm trả lời ngắn'}`, '');
      }
    }
    const ans =
      q.format === 'mcq'
        ? Number.isInteger(q.answerIndex)
          ? String.fromCharCode(65 + q.answerIndex)
          : '—'
        : q.format === 'tf2025'
          ? (q.statements || []).map((s) => `${s.label}:${typeof s.isTrue === 'boolean' ? (s.isTrue ? 'Đ' : 'S') : '—'}`).join(' ')
          : q.format === 'short'
            ? `${q.answerDisplay || (Number.isFinite(Number(q.answerValue)) ? formatViNumber(q.answerValue, 2) : '—')} ${q.unit || ''}`
            : 'Tự luận';
    lines.push(`**Câu ${q.sectionIndex || idx + 1}:** ${ans}`, q.solution || '', '');
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${exam.id}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Đã xuất file Markdown (.md).', 'success');
}

// ---------------------------------------------------------------------------
// File Upload & Text Import Preview Helpers
// ---------------------------------------------------------------------------
function renderImportPreview() {
  const box = $('#importPreviewBox');
  const text = $('#importBody')?.value || '';
  const level = $('#importLevel')?.value || 'cap3';
  if (!box) return;

  if (!text.trim()) {
    box.classList.remove('is-hidden');
    box.innerHTML = '<div class="preview-alert is-warn">Chưa có nội dung đề để phân tích.</div>';
    return;
  }

  const questions = parseExamText(text, { level, source: 'Xem trước đề gửi lên' });
  box.classList.remove('is-hidden');
  if (!questions.length) {
    box.innerHTML =
      '<div class="preview-alert is-error"><strong>Không trích xuất được câu hỏi nào.</strong> Hãy đảm bảo mỗi câu bắt đầu bằng "Câu 1:" hoặc dùng định dạng JSON hợp lệ.</div>';
    return;
  }

  const counts = { mcq: 0, tf2025: 0, short: 0, essay: 0 };
  for (const q of questions) counts[q.format] = (counts[q.format] || 0) + 1;

  const previewItems = questions
    .slice(0, 12)
    .map(
      (q, i) => `
      <div class="preview-q-item">
        <div class="preview-q-head"><strong>Câu ${i + 1}</strong> · ${formatBadge(q.format)}</div>
        <div class="mt-sm">${renderPhysicsText(q.prompt)}</div>
      </div>`
    )
    .join('');

  box.innerHTML = `
    <div class="preview-alert is-ok">
      <strong>✅ Trích xuất thành công ${questions.length} câu hỏi</strong>
      (Trắc nghiệm: ${counts.mcq} · Đúng/Sai: ${counts.tf2025} · Trả lời ngắn: ${counts.short} · Tự luận: ${counts.essay})
    </div>
    <div class="preview-q-list">${previewItems}${questions.length > 12 ? `<p class="muted">... và ${questions.length - 12} câu nữa.</p>` : ''}</div>
  `;
}

async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

function renderSourceImportStatusBox(res) {
  const box = $('#sourceImportStatusBox');
  if (!box) return;
  box.classList.remove('is-hidden');
  const count = Array.isArray(res.questions) ? res.questions.length : 0;
  const parserLabel =
    res.parserUsed === 'ai-fallback' ? 'AI sắp xếp lại' : 'Bộ tách chuẩn Vux';
  const fmtBadge = res.detectedFormat ? String(res.detectedFormat).toUpperCase() : 'HTML';
  const warningsHtml =
    Array.isArray(res.warnings) && res.warnings.length
      ? `<div class="mt-xs muted">${res.warnings.map((w) => `• ${escapeHtml(String(w))}`).join('<br/>')}</div>`
      : '';
  const attachmentsHtml =
    Array.isArray(res.attachments) && res.attachments.length
      ? `<div class="attachment-chip-list">${res.attachments
          .map(
            (att) =>
              `<button type="button" class="btn btn-tonal btn-sm" data-import-source-url="${escapeHtml(att.url || '')}">📄 Nhập tệp đính kèm: ${escapeHtml(att.title || 'Tài liệu')}</button>`
          )
          .join('')}</div>`
      : '';

  box.innerHTML = `
    <div class="preview-alert is-ok">
      <div>
        <strong>✅ Đã tách ${count} câu hỏi</strong> · Định dạng: <strong>${escapeHtml(fmtBadge)}</strong> · Phương thức: <strong>${escapeHtml(parserLabel)}</strong>
        ${res.sourceSite ? ` · Nguồn: <strong>${escapeHtml(res.sourceSite)}</strong>` : ''}
      </div>
      ${warningsHtml}
      ${attachmentsHtml}
      <div class="btn-row mt-xs">
        <button type="button" id="btnScrollToImportPreview" class="btn btn-outline btn-sm">⬇️ Xem trước &amp; Gửi đề lên Vux</button>
      </div>
    </div>
  `;
}

function renderSourceSearchResults(data) {
  const box = $('#sourceSearchResults');
  if (!box) return;
  box.classList.remove('is-hidden');

  const statuses = Array.isArray(data?.siteStatuses) ? data.siteStatuses : [];
  const results = Array.isArray(data?.results) ? data.results : [];

  const statusHtml = statuses.length
    ? `<div class="source-status-pills">${statuses
        .map((st) => {
          const cls = st.ok ? (st.count > 0 ? 'badge-success' : 'badge-muted') : 'badge-danger';
          const titleAttr = st.note ? ` title="${escapeHtml(st.note)}"` : '';
          return `<span class="badge ${cls}"${titleAttr}>${escapeHtml(st.name || st.siteId)}: ${st.ok ? `${st.count} đề` : 'Không khả dụng'}</span>`;
        })
        .join('')}</div>`
    : '';

  if (!results.length) {
    box.innerHTML = `${statusHtml}<div class="preview-alert is-warn">Chưa tìm thấy đề phù hợp từ các nguồn đã chọn. Bạn có thể đổi từ khóa ngắn hơn (VD: "vật lý 12") hoặc dán trực tiếp link bài đề ở khung bên trái.</div>`;
    return;
  }

  const listHtml = results
    .map(
      (item) => `
      <div class="source-result-item">
        <div class="source-result-meta">
          <div class="source-result-title">${escapeHtml(item.title || 'Đề thi Vật lý')}</div>
          <div class="source-result-url">
            <span class="badge badge-muted">${escapeHtml(item.siteName || item.siteId || '')}</span>
            <span>${escapeHtml(item.url || '')}</span>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-import-source-url="${escapeHtml(item.url || '')}">📥 Nhập đề này</button>
      </div>`
    )
    .join('');

  box.innerHTML = `${statusHtml}<div class="source-result-list">${listHtml}</div>`;
}

async function importFromExternalUrl(rawUrl, btnEl = null) {
  const cleanUrl = String(rawUrl || '').trim();
  if (!cleanUrl) {
    showToast('Vui lòng nhập link đề thi hoặc file PDF/DOCX.', 'error');
    return;
  }
  const origText = btnEl ? btnEl.textContent : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = '⏳ Đang tải & tách đề...';
  }
  try {
    const level = $('#sourceUrlLevel')?.value || $('#importLevel')?.value || 'cap3';
    const useAiFallback = $('#sourceUseAiFallback')?.checked !== false;
    const res = await apiRequest('POST', '/api/exams/import-url', {
      url: cleanUrl,
      level,
      useAiFallback,
      ...buildAiUiPayload({ includeKeyOnlyIfTyped: true })
    });

    if ($('#importTitle') && res.title) $('#importTitle').value = res.title;
    if ($('#importLevel') && ['cap2', 'cap3', 'daihoc'].includes(level)) $('#importLevel').value = level;
    if ($('#importBody')) $('#importBody').value = res.editableText || '';
    state.pendingImportSource = res.sourceLabel || `Online · ${res.sourceSite || 'Web'} (${cleanUrl})`;

    renderSourceImportStatusBox(res);
    renderImportPreview();
    haptic('success');
    showToast(`Đã tách ${res.questions?.length || 0} câu từ ${res.sourceSite || 'nguồn web'}. Kiểm tra lại rồi bấm Gửi đề lên Vux.`, 'success');
    $('#importPreviewBox')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (err) {
    const statusBox = $('#sourceImportStatusBox');
    if (statusBox) {
      statusBox.classList.remove('is-hidden');
      statusBox.innerHTML = `<div class="preview-alert is-error">${escapeHtml(err.message || 'Không tải được đề từ link này.')}</div>`;
    }
    showToast(err.message, 'error');
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = origText;
    }
  }
}

// ---------------------------------------------------------------------------
// Refresh State & Event Listeners
// ---------------------------------------------------------------------------
async function refreshState() {
  if (!state.user) return;
  const data = await apiRequest('GET', '/api/state');
  if (data.user) state.user = data.user;
  state.exams = data.exams || [];
  state.attempts = data.attempts || [];
  state.practiceAttempts = data.practiceAttempts || [];
  state.testAttempts = data.testAttempts || [];
  state.users = data.users || [];
  state.schedule = data.schedule || null;
  state.scheduleLogs = data.scheduleLogs || [];
  state.settings = data.settings || {};

  applyRoleUI();
  renderTopicQuickOverview();
  renderExamList();
  if (state.user.role === 'teacher') {
    renderSchedulePanel();
    syncAiSettingsForm();
    teacherCtrl?.renderTeacherDashboard();
  }
  if (state.activeTab === 'stats') renderStatsTab();
}

function setupEventListeners() {
  // Tabs & Goto links
  $$('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('selection');
      switchTab(btn.dataset.tab);
    });
  });
  // Horizontal touch swipe between visible main tabs (never steals table/scroll/exam gestures)
  const mainContainer = $('.main-content');
  if (mainContainer) {
    let swipeStart = null;
    const isScrollableOrInteractive = (target) => {
      if (!(target instanceof Element)) return true;
      if (target.closest('input, textarea, select, [contenteditable="true"], .table-scroll, .main-nav, .subtab-bar, .pt-parts, .spark-chart, .guide-table-wrap, .guide-code-row, pre, code, .modal-backdrop')) {
        return true;
      }
      let cur = target;
      while (cur && cur !== mainContainer && cur !== document.body) {
        const cs = getComputedStyle(cur);
        if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && cur.scrollWidth > cur.clientWidth + 2) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };
    mainContainer.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { swipeStart = null; return; }
      const nav = $('#mainNav');
      if (!nav || nav.classList.contains('is-hidden') || state.activeExam) { swipeStart = null; return; }
      if (document.querySelector('.modal-backdrop:not(.is-hidden)')) { swipeStart = null; return; }
      if (isScrollableOrInteractive(e.target)) { swipeStart = null; return; }
      const t = e.touches[0];
      swipeStart = { x: t.clientX, y: t.clientY, time: Date.now() };
    }, { passive: true });
    mainContainer.addEventListener('touchend', (e) => {
      if (!swipeStart || e.changedTouches.length !== 1) { swipeStart = null; return; }
      const t = e.changedTouches[0];
      const dx = t.clientX - swipeStart.x;
      const dy = t.clientY - swipeStart.y;
      const dt = Date.now() - swipeStart.time;
      swipeStart = null;
      if (dt > 600 || Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
      const visibleTabs = $$('#mainNav .nav-tab').filter((btn) => !btn.classList.contains('is-hidden') && btn.dataset.tab);
      if (visibleTabs.length < 2) return;
      const idx = visibleTabs.findIndex((btn) => btn.dataset.tab === state.activeTab);
      if (idx < 0) return;
      const nextIdx = dx < 0 ? idx + 1 : idx - 1;
      if (nextIdx < 0 || nextIdx >= visibleTabs.length) return;
      haptic('selection');
      switchTab(visibleTabs[nextIdx].dataset.tab);
    }, { passive: true });
  }
  $$('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.goto));
  });
  $('#btnJumpToTests')?.addEventListener('click', () => {
    $('#teacherTestsSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Library filters
  $('#levelFilterChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-level]');
    if (!chip) return;
    haptic('selection');
    state.filterLevel = chip.dataset.level;
    state.filterTopic = 'all';
    state.libraryPage = 1;
    $$('#levelFilterChips .chip').forEach((c) => c.classList.toggle('is-selected', c === chip));
    populateTopicDropdown($('#filterTopic'), state.filterLevel, 'Tất cả chuyên đề');
    renderTopicQuickOverview();
    renderExamList();
  });
  $('#filterTopic')?.addEventListener('change', (e) => {
    state.filterTopic = e.target.value;
    state.libraryPage = 1;
    renderExamList();
  });
  $('#filterSource')?.addEventListener('change', (e) => {
    state.filterSource = e.target.value;
    state.libraryPage = 1;
    renderExamList();
  });
  $('#filterSearch')?.addEventListener('input', (e) => {
    state.filterQuery = e.target.value.trim();
    state.libraryPage = 1;
    renderExamList();
  });
  $('#filterSort')?.addEventListener('change', (e) => {
    state.filterSort = e.target.value || 'newest';
    state.libraryPage = 1;
    renderExamList();
  });
  $('#btnClearSearch')?.addEventListener('click', () => {
    state.filterQuery = '';
    if ($('#filterSearch')) {
      $('#filterSearch').value = '';
      $('#filterSearch').focus();
    }
    state.libraryPage = 1;
    renderExamList();
  });
  $('#btnResetFilters')?.addEventListener('click', resetLibraryFilters);

  // 1-click Official MOET THPT Exam (Teacher only)
  $('#btnQuickThptMock')?.addEventListener('click', async () => {
    try {
      const { exam } = await apiRequest('POST', '/api/exams/generate', {
        level: 'cap3',
        topicId: 'all',
        format: 'thpt2025',
        count: 28
      });
      state.exams.unshift(exam);
      state.libraryPage = 1;
      renderExamList();
      haptic('success');
      showToast('Đã tạo Đề thi thử Chuẩn THPT Quốc gia (28 câu)!', 'success');
      openExamModeModal(exam);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Generator Form
  $('#genLevel')?.addEventListener('change', (e) => {
    populateTopicDropdown($('#genTopic'), e.target.value, 'Tổng hợp tất cả chuyên đề của cấp');
  });
  $('#genFormat')?.addEventListener('change', (e) => {
    const isThpt = e.target.value === 'thpt2025';
    $('#moetSpecBox')?.classList.toggle('is-hidden', !isThpt);
    if (isThpt) $('#genCount').value = 28;
    else if (Number($('#genCount').value) === 28) $('#genCount').value = 10;
  });
  const handleGenerate = async (openImmediately) => {
    try {
      const kind = $('#genKind')?.value || 'practice';
      const durVal = $('#genDuration')?.value.trim() || '';
      const payload = {
        level: $('#genLevel').value,
        topicId: $('#genTopic').value,
        format: $('#genFormat').value,
        count: Number($('#genCount').value) || 10,
        title: $('#genTitle').value.trim() || undefined,
        kind
      };
      if (durVal !== '') payload.durationMinutes = Number(durVal);

      const { exam } = await apiRequest('POST', '/api/exams/generate', payload);
      state.exams.unshift(exam);
      state.libraryPage = 1;
      renderExamList();
      teacherCtrl?.renderTeacherDashboard();
      haptic('success');
      showToast(`Đã tạo "${exam.title}" (${exam.questions.length} câu).`, 'success');
      if (openImmediately) openExamModeModal(exam);
      else switchTab(exam.kind === 'test' ? 'teacher-tests' : 'library');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  $('#formGenerate')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleGenerate(true);
  });
  $('#btnGenSaveOnly')?.addEventListener('click', () => handleGenerate(false));

  // Schedule Form
  $('#schedPreset')?.addEventListener('change', (e) => {
    const map = { hourly: 60, daily: 1440, weekly: 10080 };
    if (map[e.target.value]) $('#schedInterval').value = map[e.target.value];
    if (e.target.value === 'daily') {
      const perRunEl = $('#schedExamsPerRun');
      if (perRunEl && (Number(perRunEl.value) || 0) < MIN_DAILY_EXAMS) {
        perRunEl.value = MIN_DAILY_EXAMS;
      }
    }
  });
  $('#schedIncludeOnline')?.addEventListener('change', (e) => {
    $('#schedOnlineSourceWrap')?.classList.toggle('is-hidden', !e.target.checked);
  });
  $('#schedFormat')?.addEventListener('change', (e) => {
    if (e.target.value === 'thpt2025') $('#schedCount').value = 28;
  });
  $('#formSchedule')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const examsPerRunVal = Number($('#schedExamsPerRun')?.value) || MIN_DAILY_EXAMS;
      const res = await apiRequest('POST', '/api/schedule', {
        enabled: $('#schedEnabled').checked,
        preset: $('#schedPreset').value,
        intervalMinutes: Number($('#schedInterval').value) || 1440,
        levelMode: $('#schedLevelMode').value,
        format: $('#schedFormat')?.value || 'mixed',
        questionCount: Number($('#schedCount').value) || 10,
        examsPerRun: examsPerRunVal,
        minDailyExams: Math.max(MIN_DAILY_EXAMS, examsPerRunVal),
        includeOnlineFetch: $('#schedIncludeOnline').checked,
        onlineSourceId: $('#schedOnlineSource').value
      });
      state.schedule = res.schedule;
      state.scheduleLogs = res.scheduleLogs;
      renderSchedulePanel();
      showToast('Đã lưu cấu hình lịch tự tạo đề định kỳ.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  $('#btnRunScheduleNow')?.addEventListener('click', async () => {
    try {
      const res = await apiRequest('POST', '/api/schedule/run-now', {});
      state.exams.unshift(...(res.created || []));
      state.libraryPage = 1;
      state.schedule = res.schedule;
      state.scheduleLogs = res.scheduleLogs;
      renderExamList();
      renderSchedulePanel();
      haptic('success');
      showToast(`Đã chạy chu kỳ định kỳ: thêm ${res.created?.length || 1} đề mới!`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Online Fetcher Form
  $('#onlineSource')?.addEventListener('change', (e) => {
    $('#customUrlWrap')?.classList.toggle('is-hidden', e.target.value !== 'custom-url');
  });
  $('#formOnlineFetch')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#btnFetchOnline');
    btn.disabled = true;
    btn.textContent = '⏳ Đang tải đề từ mạng...';
    try {
      const { exam } = await apiRequest('POST', '/api/exams/fetch-online', {
        sourceId: $('#onlineSource').value,
        level: $('#onlineLevel').value,
        count: Number($('#onlineCount').value) || 10,
        customUrl: $('#onlineCustomUrl').value.trim()
      });
      state.exams.unshift(exam);
      state.libraryPage = 1;
      renderExamList();
      haptic('success');
      showToast(`Đã tải "${exam.title}" (${exam.questions.length} câu)!`, 'success');
      openExamModeModal(exam);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tải đề về kho';
    }
  });

  // Multi-Source Web Search & Link / PDF / DOCX Importer
  $('#btnSwitchToServerFromOnline')?.addEventListener('click', () => {
    $('#btnMiniAppModeTop')?.click();
  });

  $('#formImportUrl')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = $('#sourceUrlInput')?.value.trim() || '';
    await importFromExternalUrl(url, $('#btnImportFromUrl'));
  });

  $('#formSearchSources')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = $('#sourceSearchQuery')?.value.trim() || '';
    if (!query) {
      showToast('Vui lòng nhập từ khóa tìm kiếm đề.', 'error');
      return;
    }
    const sites = $$('#sourceSiteCheckboxes input[name="sourceSite"]:checked').map((el) => el.value);
    const btn = $('#btnSearchSources');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Đang tìm...';
    }
    try {
      const data = await apiRequest('POST', '/api/exams/search-sources', { query, sites });
      renderSourceSearchResults(data);
    } catch (err) {
      const box = $('#sourceSearchResults');
      if (box) {
        box.classList.remove('is-hidden');
        box.innerHTML = `<div class="preview-alert is-error">${escapeHtml(err.message || 'Lỗi tìm kiếm nguồn đề.')}</div>`;
      }
      showToast(err.message, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Tìm đề';
      }
    }
  });

  $('#sourceSearchResults')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-import-source-url]');
    if (!btn) return;
    const url = btn.dataset.importSourceUrl || '';
    if ($('#sourceUrlInput')) $('#sourceUrlInput').value = url;
    await importFromExternalUrl(url, btn);
  });

  $('#sourceImportStatusBox')?.addEventListener('click', async (e) => {
    if (e.target.closest('#btnScrollToImportPreview')) {
      $('#importPreviewBox')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const btn = e.target.closest('[data-import-source-url]');
    if (!btn) return;
    const url = btn.dataset.importSourceUrl || '';
    if ($('#sourceUrlInput')) $('#sourceUrlInput').value = url;
    await importFromExternalUrl(url, btn);
  });

  // Upload File / Paste Import Form
  const impCfgWrap = $('#importTestConfigWrap');
  if (impCfgWrap) impCfgWrap.innerHTML = renderTestConfigFieldsHtml('impTest', {}, 'open');
  $('#importKind')?.addEventListener('change', (e) => {
    impCfgWrap?.classList.toggle('is-hidden', e.target.value !== 'test');
  });

  async function handleImportFile(file) {
    if (!file) return;
    const nameLbl = $('#importFileName');
    if (nameLbl) nameLbl.textContent = file.name;
    try {
      const isBinaryDoc =
        /\.(pdf|docx?)$/i.test(file.name) ||
        file.type === 'application/pdf' ||
        String(file.type || '').includes('wordprocessingml') ||
        file.type === 'application/msword';

      if (isBinaryDoc) {
        if (file.size > 15 * 1024 * 1024) {
          throw new Error('Dung lượng file vượt quá giới hạn 15 MB.');
        }
        if (nameLbl) nameLbl.textContent = `⏳ Đang đọc ${file.name}...`;
        const dataBase64 = await fileToBase64(file);
        const level = $('#importLevel')?.value || 'cap3';
        const res = await apiRequest('POST', '/api/exams/parse-file', {
          fileName: file.name,
          mimeType: file.type || '',
          dataBase64,
          level,
          useAiFallback: $('#sourceUseAiFallback')?.checked !== false,
          ...buildAiUiPayload({ includeKeyOnlyIfTyped: true })
        });
        if (nameLbl) nameLbl.textContent = file.name;
        if ($('#importTitle') && res.title && !$('#importTitle').value.trim()) {
          $('#importTitle').value = res.title;
        }
        if ($('#importBody')) $('#importBody').value = res.editableText || '';
        state.pendingImportSource = res.sourceLabel || `File · ${file.name}`;
        renderSourceImportStatusBox(res);
        renderImportPreview();
        haptic('success');
        showToast(`Đã tách ${res.questions?.length || 0} câu hỏi từ "${file.name}".`, 'success');
        return;
      }

      const content = await file.text();
      $('#importBody').value = content;
      state.pendingImportSource = `File · ${file.name}`;
      const baseName = file.name.replace(/\.(txt|md|json)$/i, '').trim();
      if (/\.json$/i.test(file.name)) {
        try {
          const parsed = JSON.parse(content);
          if (parsed && !Array.isArray(parsed)) {
            if (parsed.title && !$('#importTitle').value.trim()) {
              $('#importTitle').value = String(parsed.title).trim();
            }
            if (parsed.level && ['cap2', 'cap3', 'daihoc'].includes(parsed.level)) $('#importLevel').value = parsed.level;
            if (parsed.durationMinutes) $('#importDuration').value = String(parsed.durationMinutes);
          }
        } catch {
          // ignore JSON metadata sniff errors
        }
      }
      if (!$('#importTitle').value.trim() && baseName) {
        $('#importTitle').value = baseName;
      }
      renderImportPreview();
      showToast(`Đã đọc file "${file.name}".`, 'success');
    } catch (err) {
      if (nameLbl) nameLbl.textContent = file.name;
      showToast(`Không đọc được file: ${err.message}`, 'error');
    }
  }

  $('#importFileInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    await handleImportFile(file);
    e.target.value = '';
  });

  const dropZone = $('#importDropZone');
  if (dropZone) {
    ['dragenter', 'dragover'].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.remove('is-dragover');
      });
    });
    dropZone.addEventListener('drop', async (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) await handleImportFile(file);
    });
  }

  $$('[data-ai-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('selection');
      const topicEl = $('#aiTopic');
      if (topicEl) {
        topicEl.value = btn.dataset.aiTopic || '';
        topicEl.focus();
      }
    });
  });

  $('#btnPreviewImport')?.addEventListener('click', renderImportPreview);

  $('#btnFillSampleImport')?.addEventListener('click', () => {
    state.pendingImportSource = '';
    $('#importTitle').value = 'Đề ôn tập Chuẩn THPT QG (3 Phần)';
    $('#importBody').value = `PHẦN I
Câu 1: Trong hệ SI, đơn vị đo độ lớn cảm ứng từ $B$ là:
A. Tesla (T)
B. Weber (Wb)
C. Henry (H)
D. Volt (V)
Đáp án: A

PHẦN II
Câu 1: Một khối khí lí tưởng đựng trong bình kín ở nhiệt độ $27^\\circ\\text{C}$ có áp suất $2\\text{ atm}$ được đun nóng đẳng tích lên $127^\\circ\\text{C}$.
a) Nhiệt độ tuyệt đối ban đầu của khối khí là $300\\text{ K}$.
b) Mật độ phân tử khí trong bình tăng lên theo nhiệt độ.
c) Áp suất khí lúc sau là $2{,}67\\text{ atm}$.
d) Động năng tịnh tiến trung bình của phân tử khí tăng tỉ lệ thuận với nhiệt độ $T$.
Đáp án: a-Đ, b-S, c-Đ, d-Đ

PHẦN III
Câu 1: Chất phóng xạ có chu kì bán rã $T = 8\\text{ ngày}$, khối lượng ban đầu $m_0 = 80\\text{ g}$. Sau $t = 24\\text{ ngày}$, khối lượng chất phóng xạ còn lại bao nhiêu gam?
Đáp số: 10`;
    renderImportPreview();
  });

  $('#formImportText')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const kind = $('#importKind')?.value || 'practice';
      const durVal = $('#importDuration')?.value.trim() || '';
      const payload = {
        title: $('#importTitle').value.trim(),
        level: $('#importLevel').value,
        kind,
        text: $('#importBody').value,
        ...(state.pendingImportSource ? { source: state.pendingImportSource } : {})
      };
      if (durVal !== '') {
        const dur = Number(durVal);
        if (!Number.isFinite(dur) || dur < 1 || dur > 600) {
          throw new Error('Thời lượng làm bài phải nằm trong khoảng 1–600 phút.');
        }
        payload.durationMinutes = Math.round(dur);
      }
      if (kind === 'test') {
        const cfgRes = readTestConfigFields('impTest');
        payload.status = cfgRes.status;
        payload.testConfig = cfgRes.testConfig;
      }

      const { exam } = await apiRequest('POST', '/api/exams/import-text', payload);
      state.pendingImportSource = '';
      state.exams.unshift(exam);
      state.libraryPage = 1;
      renderExamList();
      teacherCtrl?.renderTeacherDashboard();
      $('#importPreviewBox')?.classList.add('is-hidden');
      haptic('success');
      showToast(`Đã gửi đề "${exam.title}" lên Vux (${exam.questions.length} câu).`, 'success');
      switchTab(exam.kind === 'test' ? 'teacher-tests' : 'library');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Optional AI Provider, Key, Connection Test & Generation
  $('#aiProviderSelect')?.addEventListener('change', (e) => {
    const nextProvider = e.target.value === 'openai' ? 'openai' : 'gemini';
    const modelInput = $('#aiModelInput');
    if (modelInput) {
      const cur = modelInput.value.trim();
      if (nextProvider === 'openai' && (!cur || cur === 'gemini-2.5-flash')) {
        modelInput.value = state.settings?.aiModel || 'auto';
      } else if (nextProvider === 'gemini' && (!cur || cur === 'auto')) {
        modelInput.value =
          state.settings?.aiModel && state.settings.aiModel !== 'auto'
            ? state.settings.aiModel
            : 'gemini-2.5-flash';
      }
    }
    const testBox = $('#aiTestResult');
    if (testBox) {
      testBox.textContent = '';
      testBox.classList.add('is-hidden');
    }
    renderSettingsHint();
  });

  $('#btnSaveApiKey')?.addEventListener('click', async () => {
    try {
      const payload = buildAiUiPayload({ includeKeyOnlyIfTyped: true });
      const res = await apiRequest('POST', '/api/settings', payload);
      state.settings = res;
      if ($('#aiApiKeyInput')) $('#aiApiKeyInput').value = '';
      syncAiSettingsForm();
      showToast('Đã lưu cấu hình AI.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#btnClearAiKey')?.addEventListener('click', async () => {
    try {
      const selProvider = $('#aiProviderSelect')?.value === 'openai' ? 'openai' : 'gemini';
      const res = await apiRequest(
        'POST',
        '/api/settings',
        selProvider === 'openai' ? { clearAiApiKey: true } : { clearGeminiApiKey: true }
      );
      state.settings = res;
      if ($('#aiApiKeyInput')) $('#aiApiKeyInput').value = '';
      const testBox = $('#aiTestResult');
      if (testBox) {
        testBox.textContent = '';
        testBox.classList.add('is-hidden');
      }
      syncAiSettingsForm();
      showToast('Đã xoá API Key đã lưu.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#btnTestAiConn')?.addEventListener('click', async () => {
    const btn = $('#btnTestAiConn');
    const box = $('#aiTestResult');
    const payload = buildAiUiPayload({ includeKeyOnlyIfTyped: true });
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang kiểm tra...';
    }
    try {
      const res = await apiRequest('POST', '/api/settings/ai-test', payload);
      if (box) {
        box.className = 'preview-alert is-ok';
        if (res.provider === 'openai') {
          const sampleModels =
            Array.isArray(res.models) && res.models.length ? ` (VD: ${res.models.slice(0, 5).join(', ')})` : '';
          box.textContent = `✅ Kết nối thành công tới ${res.baseUrl || payload.aiBaseUrl} · Có ${res.modelCount ?? 0} model${sampleModels}.`;
        } else {
          box.textContent = `✅ Cấu hình Gemini hợp lệ · Model: ${res.model || 'gemini-2.5-flash'}.`;
        }
      }
      showToast('Kiểm tra kết nối AI thành công.', 'success');
    } catch (err) {
      if (box) {
        box.className = 'preview-alert is-error';
        box.textContent = `❌ ${err.message}`;
      }
      showToast(err.message, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Kiểm tra kết nối';
      }
    }
  });

  $('#formAiGenerate')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#btnAiGenerateSubmit');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang soạn đề bằng AI...';
    }
    try {
      const aiPayload = buildAiUiPayload({ includeKeyOnlyIfTyped: true });
      const count = Math.min(15, Math.max(1, Number($('#aiCount')?.value) || 5));
      const kind = $('#aiKind')?.value === 'test' ? 'test' : 'practice';
      const { exam } = await apiRequest('POST', '/api/exams/ai-generate', {
        ...aiPayload,
        level: $('#aiLevel').value,
        format: $('#aiFormat').value,
        topicDesc: $('#aiTopic').value.trim() || 'Vật lý tổng hợp',
        count,
        kind
      });
      state.exams.unshift(exam);
      state.libraryPage = 1;
      renderExamList();
      teacherCtrl?.renderTeacherDashboard();
      showToast(`AI đã soạn xong "${exam.title}" (${exam.questions?.length || 0} câu).`, 'success');
      if (exam.kind === 'test') {
        switchTab('teacher-tests');
      } else {
        openExamModeModal(exam);
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '✨ Soạn đề bằng AI';
      }
    }
  });

  // Active Exam Toolbar & Font Size & Focus Mode Controls
  $('#btnExitExam')?.addEventListener('click', () => exitExamView(false));
  $('#btnFontDec')?.addEventListener('click', () => applyExamFontSize(state.examFontSize - 1));
  $('#btnFontInc')?.addEventListener('click', () => applyExamFontSize(state.examFontSize + 1));
  $('#btnExamFocusMode')?.addEventListener('click', () => {
    state.examFocusMode = !state.examFocusMode;
    $('#view-exam')?.classList.toggle('is-focus-mode', state.examFocusMode);
    const btn = $('#btnExamFocusMode');
    if (btn) {
      btn.classList.toggle('is-active', state.examFocusMode);
      btn.textContent = state.examFocusMode ? '⊡ Thoát tập trung' : '⛶ Tập trung';
    }
  });

  // Shortcuts & Share Exam Modals
  $('#btnOpenShortcutsModal')?.addEventListener('click', () => {
    $('#shortcutsModal')?.classList.remove('is-hidden');
  });
  $('#btnCloseShortcutsModal')?.addEventListener('click', () => {
    $('#shortcutsModal')?.classList.add('is-hidden');
  });
  $('#shortcutsModal')?.addEventListener('click', (e) => {
    if (e.target === $('#shortcutsModal')) $('#shortcutsModal')?.classList.add('is-hidden');
  });
  $('#btnCloseShareExamModal')?.addEventListener('click', () => {
    $('#shareExamModal')?.classList.add('is-hidden');
  });
  $('#shareExamModal')?.addEventListener('click', (e) => {
    if (e.target === $('#shareExamModal')) $('#shareExamModal')?.classList.add('is-hidden');
  });
  $('#btnCopyServerShareLink')?.addEventListener('click', () => {
    const val = $('#shareServerLinkInput')?.value || state.lastShareServerLink;
    if (val) copyTextToClipboard(val, 'Đã sao chép Link Phòng Server!');
  });
  $('#btnCopyShareLink')?.addEventListener('click', () => {
    const val = $('#sharePackageLinkInput')?.value || state.lastSharePackageLink;
    if (val) copyTextToClipboard(val, 'Đã sao chép Link giao đề! Hãy gửi cho học sinh.');
  });
  $('#btnNativeShareLink')?.addEventListener('click', async () => {
    const url = $('#sharePackageLinkInput')?.value || state.lastSharePackageLink;
    if (!url) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Vux · Đề Vật lý', url });
        return;
      } catch {
        // user cancelled or unsupported -> fallback to copy
      }
    }
    copyTextToClipboard(url, 'Đã sao chép Link giao đề!');
  });
  $('#chkPracticeMode')?.addEventListener('change', (e) => {
    state.showHintButton = e.target.checked;
    renderExamQuestions();
  });
  $('#chkPrintIncludeAnswers')?.addEventListener('change', buildPrintAnswerSection);
  $('#btnPrintExam')?.addEventListener('click', () => {
    const more = $('#examMoreMenu');
    if (more) more.open = false;
    buildPrintAnswerSection();
    window.print();
  });
  $('#btnExportExamMd')?.addEventListener('click', () => {
    const more = $('#examMoreMenu');
    if (more) more.open = false;
    exportActiveExamMarkdown();
  });
  $('#btnSubmitExam')?.addEventListener('click', () => submitActiveExam({ skipConfirm: false }));

  // Practice Single-Question Nav
  $('#btnPracticePrev')?.addEventListener('click', () => navigateRelativeQuestion(-1));
  $('#btnPracticeNext')?.addEventListener('click', () => navigateRelativeQuestion(1));

  // Mobile Exam Bottom Bar & Palette Drawer
  $('#btnMobPrev')?.addEventListener('click', () => navigateRelativeQuestion(-1));
  $('#btnMobNext')?.addEventListener('click', () => navigateRelativeQuestion(1));
  $('#btnMobPalette')?.addEventListener('click', () => {
    if ($('#examPalette')?.classList.contains('is-open')) closePaletteDrawer();
    else openPaletteDrawer();
  });
  $('#btnMobSubmit')?.addEventListener('click', () => submitActiveExam({ skipConfirm: false }));
  $('#btnClosePaletteDrawer')?.addEventListener('click', closePaletteDrawer);
  $('#examPaletteBackdrop')?.addEventListener('click', closePaletteDrawer);

  // Mode Selection Modal (Practice)
  $('#btnCloseModeModal')?.addEventListener('click', closeExamModeModal);
  $('#examModeModal')?.addEventListener('click', (e) => {
    if (e.target === $('#examModeModal')) closeExamModeModal();
  });
  $('#btnResumeDraft')?.addEventListener('click', () => {
    const exam = state.pendingModalExam;
    const draft = state.pendingModalDraft;
    closeExamModeModal();
    if (exam && draft) startExam(exam, { mode: draft.mode, draft });
  });
  $('#btnDiscardDraft')?.addEventListener('click', () => {
    const exam = state.pendingModalExam;
    if (!exam) return;
    clearExamDraft(exam.id);
    state.pendingModalDraft = null;
    $('#modeDraftNotice')?.classList.add('is-hidden');
    $('#modeDraftSummary').textContent = '';
    renderExamList();
    showToast('Đã xóa bài làm dở.', 'info');
  });
  $('#btnStartTimedExam')?.addEventListener('click', () => {
    const exam = state.pendingModalExam;
    closeExamModeModal();
    if (!exam) return;
    clearExamDraft(exam.id);
    startExam(exam, { mode: 'timed' });
  });
  $('#btnStartPracticeMode')?.addEventListener('click', () => {
    const exam = state.pendingModalExam;
    closeExamModeModal();
    if (!exam) return;
    clearExamDraft(exam.id);
    startExam(exam, { mode: 'practice' });
  });

  // Test Start Modal
  $('#btnCloseTestStartModal')?.addEventListener('click', closeTestStartModal);
  $('#btnCancelTestStart')?.addEventListener('click', closeTestStartModal);
  $('#testStartModal')?.addEventListener('click', (e) => {
    if (e.target === $('#testStartModal')) closeTestStartModal();
  });
  $('#btnDiscardTestDraft')?.addEventListener('click', () => {
    const exam = state.pendingTestExam;
    if (!exam) return;
    clearExamDraft(exam.id);
    state.pendingTestDraft = null;
    $('#testDraftNotice')?.classList.add('is-hidden');
    renderExamList();
    showToast('Đã xóa bản nháp bài kiểm tra.', 'info');
  });
  $('#btnResumeTestDraft')?.addEventListener('click', () => {
    const exam = state.pendingTestExam;
    const draft = state.pendingTestDraft;
    if (!exam || !draft) return;
    const isTeacher = state.user?.role === 'teacher';
    const needsCode = !isTeacher && Boolean(exam.testConfig?.hasAccessCode);
    const code = $('#testAccessCodeInput')?.value.trim() || '';
    if (needsCode && !code) {
      showToast('Vui lòng nhập mã bài kiểm tra trước khi làm tiếp.', 'error');
      $('#testAccessCodeInput')?.focus();
      return;
    }
    closeTestStartModal();
    startExam(exam, { mode: 'timed', draft, accessCode: code });
  });
  $('#formStartTest')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const exam = state.pendingTestExam;
    if (!exam) return;
    const isTeacher = state.user?.role === 'teacher';
    const needsCode = !isTeacher && Boolean(exam.testConfig?.hasAccessCode);
    const code = $('#testAccessCodeInput')?.value.trim() || '';
    if (needsCode && !code) {
      showToast('Vui lòng nhập mã truy cập bài kiểm tra.', 'error');
      $('#testAccessCodeInput')?.focus();
      return;
    }
    closeTestStartModal();
    clearExamDraft(exam.id);
    startExam(exam, { mode: 'timed', accessCode: code });
  });

  // Access Code Retry Modal
  const closeRetryCodeModal = () => $('#accessCodeRetryModal')?.classList.add('is-hidden');
  $('#btnCloseRetryCodeModal')?.addEventListener('click', closeRetryCodeModal);
  $('#btnCancelRetryCode')?.addEventListener('click', closeRetryCodeModal);
  $('#formRetryAccessCode')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('#retryAccessCodeInput')?.value.trim() || '';
    if (!code) return;
    state.activeAccessCode = code;
    closeRetryCodeModal();
    await submitActiveExam({ skipConfirm: true });
  });

  // Submit Confirmation Modal
  $('#btnCancelSubmit')?.addEventListener('click', closeSubmitConfirmModal);
  $('#btnConfirmSubmit')?.addEventListener('click', () => {
    closeSubmitConfirmModal();
    submitActiveExam({ skipConfirm: true });
  });
  $('#submitConfirmModal')?.addEventListener('click', (e) => {
    if (e.target === $('#submitConfirmModal')) closeSubmitConfirmModal();
  });

  // Post-Submit Result Filter & Retry Wrong Questions
  $('#resultFilterBar')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-result-filter]');
    if (!chip || !state.submittedAttempt || state.submittedAttempt.solutionsHidden) return;
    haptic('selection');
    state.resultFilter = chip.dataset.resultFilter || 'all';
    updateResultFilterChipsDom();

    if (state.resultFilter !== 'all' && state.activePartTab !== 'all') {
      const inCurrentPart = getVisibleQuestions();
      if (inCurrentPart.length === 0) {
        const hasAny = filterQuestionsForView(state.activeExam.questions, {
          partTab: 'all',
          resultFilter: state.resultFilter,
          resultMap: getActiveResultMap(),
          hasMoetSections: true
        });
        if (hasAny.length > 0) {
          state.activePartTab = 'all';
          renderPartTabs();
        }
      }
    }
    renderExamQuestions();
    renderPalette();
  });

  $('#btnRetryWrongQuestions')?.addEventListener('click', () => {
    if (!state.activeExam || !state.submittedAttempt || state.submittedAttempt.solutionsHidden) return;
    const examWithSolutions = {
      ...state.activeExam,
      questions: (state.activeExam.questions || []).map(getQuestionWithSolution)
    };
    const retryExam = buildRetryWrongExam(examWithSolutions, state.submittedAttempt.details);
    if (!retryExam) {
      showToast('Bạn đã làm đúng tất cả các câu trong đề này!', 'success');
      return;
    }
    startExam(retryExam, { mode: 'practice' });
  });

  // Close <details> overflow menu on outside click
  document.addEventListener('click', (e) => {
    const more = $('#examMoreMenu');
    if (more?.open && !more.contains(e.target)) more.open = false;
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      for (const mId of [
        '#examModeModal',
        '#testStartModal',
        '#accessCodeRetryModal',
        '#submitConfirmModal',
        '#changePasswordModal',
        '#miniAppModeModal',
        '#manualPreviewModal',
        '#testConfigModal',
        '#attemptDetailModal',
        '#studentResetPwdModal',
        '#studentEditModal',
        '#shortcutsModal',
        '#shareExamModal',
        '#importReceiptsModal'
      ]) {
        if (isModalOpen(mId)) {
          e.preventDefault();
          $(mId)?.classList.add('is-hidden');
          return;
        }
      }
      if ($('#examPalette')?.classList.contains('is-open')) {
        e.preventDefault();
        closePaletteDrawer();
        return;
      }
      const more = $('#examMoreMenu');
      if (more?.open) more.open = false;
      return;
    }

    if (!state.activeExam) return;
    if (
      isModalOpen('#examModeModal') ||
      isModalOpen('#testStartModal') ||
      isModalOpen('#accessCodeRetryModal') ||
      isModalOpen('#submitConfirmModal')
    ) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const activeEl = document.activeElement;
    const tag = activeEl?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) return;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateRelativeQuestion(-1);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      navigateRelativeQuestion(1);
      return;
    }

    if (state.submittedAttempt) return;
    const keyUpper = e.key.length === 1 ? e.key.toUpperCase() : '';
    if (keyUpper === 'F') {
      const targetId = state.currentQuestionId || getVisibleQuestions()[0]?.id;
      if (targetId) {
        e.preventDefault();
        if (state.flagged.has(targetId)) state.flagged.delete(targetId);
        else state.flagged.add(targetId);
        const flagBtn = document.querySelector(`#qcard_${CSS.escape(targetId)} [data-flag-q]`);
        const isFlagged = state.flagged.has(targetId);
        if (flagBtn) {
          flagBtn.className = `btn btn-sm ${isFlagged ? 'btn-tonal' : 'btn-text'}`;
          flagBtn.textContent = isFlagged ? '🚩 Đã đánh dấu' : '🏳️ Đánh dấu';
        }
        renderPalette();
        saveActiveDraft();
      }
      return;
    }
    const choiceKeyMap = { A: 0, B: 1, C: 2, D: 3, 1: 0, 2: 1, 3: 2, 4: 3 };
    if (Object.hasOwn(choiceKeyMap, keyUpper)) {
      const targetId = state.currentQuestionId || getVisibleQuestions()[0]?.id;
      const q = state.activeExam.questions.find((item) => item.id === targetId);
      const choiceIdx = choiceKeyMap[keyUpper];
      if (q && q.format === 'mcq' && choiceIdx < (q.choices?.length || 0)) {
        e.preventDefault();
        selectMcqChoice(q.id, choiceIdx);
      }
    }
  });

  window.addEventListener('pagehide', saveActiveDraftIfProgressed);
}

function stopLiveSync() {
  if (liveEventSource) {
    try {
      liveEventSource.close();
    } catch {
      // ignore close errors
    }
    liveEventSource = null;
  }
  state.sseConnected = false;
}

async function syncServerStateNow({ nextRev = '', force = false } = {}) {
  if (!state.user || getMiniAppRuntimeMode(IS_ANTIGEM) !== 'server') return;
  if (state.activeExam) {
    state.pendingLiveSync = true;
    return;
  }
  if (liveSyncInFlight) {
    liveSyncQueued = true;
    return;
  }
  liveSyncInFlight = true;
  try {
    let resolvedRev = nextRev;
    if (!resolvedRev) {
      const health = await apiRequest('GET', '/api/health');
      resolvedRev = health?.stateRev || '';
    }
    if (!force && resolvedRev && resolvedRev === state.lastServerRev) return;

    const prevExamLen = state.exams.length;
    const prevExamSig = JSON.stringify(state.exams.map((e) => [e.id, e.status, e.updatedAt, e.title]));
    const prevAttemptLen = state.attempts.length;
    const prevAttemptTopId = state.attempts[0]?.id || null;
    const prevUserCount = state.users.length;
    const data = await apiRequest('GET', '/api/state');
    const nextExams = data.exams || [];
    const nextAttempts = data.attempts || [];
    const nextUsers = data.users || [];

    state.lastServerRev = resolvedRev;
    state.pendingLiveSync = false;

    const examsChanged =
      nextExams.length !== prevExamLen ||
      JSON.stringify(nextExams.map((e) => [e.id, e.status, e.updatedAt, e.title])) !== prevExamSig;
    const attemptsChanged =
      nextAttempts.length !== prevAttemptLen || (nextAttempts[0]?.id || null) !== prevAttemptTopId;
    const usersChanged = nextUsers.length !== prevUserCount;

    if (examsChanged || attemptsChanged || usersChanged) {
      state.exams = nextExams;
      state.attempts = nextAttempts;
      state.practiceAttempts = data.practiceAttempts || state.practiceAttempts;
      state.testAttempts = data.testAttempts || state.testAttempts;
      state.users = nextUsers;
      state.schedule = data.schedule || state.schedule;
      state.scheduleLogs = data.scheduleLogs || state.scheduleLogs;
      renderExamList();
      if (state.user.role === 'teacher') {
        renderSchedulePanel();
        teacherCtrl?.renderTeacherDashboard();
      }
      if (nextExams.length > prevExamLen) {
        showToast(`Kho đề Vux vừa cập nhật (+${nextExams.length - prevExamLen} đề mới)!`, 'success');
      } else if (examsChanged) {
        showToast('Kho đề Vux vừa có cập nhật mới!', 'info');
      }
    }
  } catch {
    // silent live sync failure; fallback poll will retry
  } finally {
    liveSyncInFlight = false;
    if (liveSyncQueued && !state.activeExam && state.user) {
      liveSyncQueued = false;
      syncServerStateNow();
    }
  }
}

async function syncStaticExamsFeed({ force = false } = {}) {
  if (!state.user || getMiniAppRuntimeMode(IS_ANTIGEM) !== 'offline') return;
  if (IS_ANTIGEM && !isStaticWebHost()) return;
  if (state.activeExam) {
    state.pendingLiveSync = true;
    return;
  }
  if (liveSyncInFlight) return;
  const nowMs = Date.now();
  if (!force && nowMs - lastFeedCheckAt < 55_000) return;
  lastFeedCheckAt = nowMs;
  liveSyncInFlight = true;
  try {
    const res = await fetch(`./exams-feed.json?t=${nowMs}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return;
    const feed = await res.json().catch(() => null);
    if (!feed || !Array.isArray(feed.exams)) return;
    if (!force && feed.rev && feed.rev === state.lastFeedRev) return;
    const merged = mergePublicExamsFeed(feed);
    state.lastFeedRev = String(feed.rev || '');
    state.pendingLiveSync = false;
    if (merged.addedCount > 0 || merged.updatedCount > 0) {
      await refreshState();
      if (merged.addedCount > 0) {
        showToast(`Đã đồng bộ ${merged.addedCount} đề mới lên web!`, 'success');
      }
    }
  } catch {
    // offline or feed unavailable
  } finally {
    liveSyncInFlight = false;
  }
}

function startLiveSync() {
  stopLiveSync();
  if (!state.user) return;
  const mode = getMiniAppRuntimeMode(IS_ANTIGEM);
  if (mode === 'offline') {
    syncStaticExamsFeed({ force: true });
    return;
  }
  if (typeof EventSource === 'undefined') return;
  const baseUrl = getRuntimeServerUrl(IS_ANTIGEM);
  if ((IS_ANTIGEM || isStaticWebHost()) && !baseUrl) return;
  try {
    const es = new EventSource(`${baseUrl}/api/events`);
    liveEventSource = es;
    es.onopen = () => {
      if (liveEventSource === es) state.sseConnected = true;
    };
    es.addEventListener('state', (evt) => {
      if (liveEventSource !== es) return;
      state.sseConnected = true;
      try {
        const payload = JSON.parse(evt.data || '{}');
        if (payload?.stateRev && payload.stateRev !== state.lastServerRev) {
          syncServerStateNow({ nextRev: payload.stateRev });
        }
      } catch {
        // ignore malformed SSE event
      }
    });
    es.onerror = () => {
      if (liveEventSource === es) state.sseConnected = false;
    };
  } catch {
    state.sseConnected = false;
  }
}

async function bootstrap() {
  initTheme();
  initExamFontSize();

  if (!IS_ANTIGEM && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  if (IS_ANTIGEM) {
    window.AntiGem.onBack(() => {
      for (const mId of [
        '#examModeModal',
        '#testStartModal',
        '#accessCodeRetryModal',
        '#submitConfirmModal',
        '#changePasswordModal',
        '#miniAppModeModal',
        '#manualPreviewModal',
        '#testConfigModal',
        '#attemptDetailModal',
        '#studentResetPwdModal',
        '#studentEditModal',
        '#shortcutsModal',
        '#shareExamModal',
        '#importReceiptsModal'
      ]) {
        if (isModalOpen(mId)) {
          $(mId)?.classList.add('is-hidden');
          return true;
        }
      }
      if ($('#examPalette')?.classList.contains('is-open')) {
        closePaletteDrawer();
        return true;
      }
      if (state.activeExam) {
        exitExamView(false);
        return true;
      }
      if (state.user && state.activeTab !== 'library') {
        switchTab('library');
        return true;
      }
      return false;
    });
  }

  initAuthUI({
    isAntigem: IS_ANTIGEM,
    apiRequest,
    showToast,
    haptic,
    onAuthSuccess: async (user) => {
      state.user = user;
      state.activeTab = 'library';
      hideAuthScreen();
      applyRoleUI();
      switchTab('library');
      await refreshState();
      if (IS_ANTIGEM && getMiniAppRuntimeMode(true) === 'offline' && state.schedule && user.role === 'teacher') {
        await syncMiniAppBackgroundTask(state.schedule);
      }
      startLiveSync();
      await processPendingSharedOrTargetExam();
    },
    onLogoutComplete: async () => {
      closeChangePasswordModal();
      resetUserSessionState();
      await checkAuthAndBoot({ preferredRole: 'student', skipAutoQuickResume: true });
    },
    onSwitchRoleRequested: async () => {
      const targetRole = state.user?.role === 'teacher' ? 'student' : 'teacher';
      closeChangePasswordModal();
      resetUserSessionState();
      await checkAuthAndBoot({ preferredRole: targetRole, skipAutoQuickResume: true });
    },
    onMiniAppModeChanged: async ({ forceLogoutStateReset = false } = {}) => {
      if (forceLogoutStateReset) {
        resetUserSessionState();
      }
      await checkAuthAndBoot({ preferredRole: state.preferredAuthRole || 'student' });
    }
  });

  teacherCtrl = createTeacherController({
    state,
    apiRequest,
    showToast,
    haptic,
    switchTab,
    refreshState,
    renderExamList,
    confirmAction,
    formatDateTime,
    openShareExamModal
  });

  populateTopicDropdown($('#filterTopic'), 'all', 'Tất cả chuyên đề');
  populateTopicDropdown($('#genTopic'), $('#genLevel')?.value || 'cap3', 'Tổng hợp tất cả chuyên đề của cấp');
  setupEventListeners();

  await initDeepLinksAndAutoDiscovery();
  await checkAuthAndBoot();

  // Real-time sync listeners (SSE + tab focus + network reconnect + fallback poll)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !state.user) return;
    if (getMiniAppRuntimeMode(IS_ANTIGEM) === 'server') {
      syncServerStateNow();
    } else {
      syncStaticExamsFeed();
    }
  });
  window.addEventListener('online', () => {
    if (!state.user) return;
    if (getMiniAppRuntimeMode(IS_ANTIGEM) === 'server') {
      startLiveSync();
      syncServerStateNow();
    } else {
      syncStaticExamsFeed({ force: true });
    }
  });
  window.addEventListener('beforeunload', stopLiveSync);

  setInterval(() => {
    if (!state.user || state.activeExam || document.hidden) return;
    if (getMiniAppRuntimeMode(IS_ANTIGEM) === 'server') {
      if (liveEventSource && liveEventSource.readyState === 1 && state.sseConnected) return;
      syncServerStateNow();
    } else {
      syncStaticExamsFeed();
    }
  }, 30_000);
}

bootstrap();
