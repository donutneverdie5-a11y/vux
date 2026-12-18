/**
 * Vux — Authentication, Teacher First-Time Setup, Student Registration & Dual Runtime Switcher UI.
 * Never hardcodes any passwords or credentials.
 */

import { escapeHtml } from './math-render.js';

const WEB_TOKEN_KEY = 'vux_auth_token';
const WEB_OFFLINE_TOKEN_KEY = 'vux_web_auth_token_offline';
const WEB_MODE_KEY = 'vux_web_runtime_mode';
const WEB_MANUAL_OFFLINE_KEY = 'vux_web_manual_offline';
const WEB_SERVER_URL_KEY = 'vux_web_server_url';

const MINIAPP_OFFLINE_TOKEN_KEY = 'vux_auth_token_offline';
const MINIAPP_SERVER_TOKEN_KEY = 'vux_auth_token_server';
const MINIAPP_MODE_KEY = 'vux_miniapp_runtime_mode';
const MINIAPP_SERVER_URL_KEY = 'vux_miniapp_server_url';
const QUICK_STUDENT_CREDS_PREFIX = 'vux_quick_student_creds_';

let currentNeedsTeacherSetup = false;

export function isWebManualOffline() {
  try {
    return localStorage.getItem(WEB_MANUAL_OFFLINE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWebManualOffline(enabled) {
  try {
    if (enabled) localStorage.setItem(WEB_MANUAL_OFFLINE_KEY, '1');
    else localStorage.removeItem(WEB_MANUAL_OFFLINE_KEY);
  } catch {
    // ignore storage errors
  }
}

function getQuickCredsKey(isAntigem) {
  const mode = getMiniAppRuntimeMode(isAntigem);
  const srv = mode === 'server' ? getRuntimeServerUrl(isAntigem) || 'sameorigin' : 'offline';
  return `${QUICK_STUDENT_CREDS_PREFIX}${isAntigem ? 'mini' : 'web'}_${mode}_${srv}`;
}

export function getSavedQuickStudentCreds(isAntigem) {
  try {
    const raw = localStorage.getItem(getQuickCredsKey(isAntigem));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getAnySavedQuickStudentProfile(isAntigem) {
  const exact = getSavedQuickStudentCreds(isAntigem);
  if (exact?.fullName) {
    return {
      fullName: String(exact.fullName),
      className: String(exact.className || ''),
      studentCode: String(exact.studentCode || '')
    };
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(QUICK_STUDENT_CREDS_PREFIX)) continue;
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.fullName === 'string' && parsed.fullName.trim().length >= 2) {
        return {
          fullName: parsed.fullName.trim(),
          className: String(parsed.className || ''),
          studentCode: String(parsed.studentCode || '')
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveQuickStudentCreds(isAntigem, creds) {
  try {
    if (creds) localStorage.setItem(getQuickCredsKey(isAntigem), JSON.stringify(creds));
  } catch {
    // ignore storage errors
  }
}

export function isStaticWebHost(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc) return false;
  if (loc.protocol === 'file:') return true;
  const host = String(loc.hostname || '').toLowerCase();
  return /\.(github\.io|pages\.dev|netlify\.app|vercel\.app|surge\.sh)$/i.test(host);
}

export function getSavedWebRuntimePreference() {
  try {
    return localStorage.getItem(WEB_MODE_KEY) || '';
  } catch {
    return '';
  }
}

export function getMiniAppRuntimeMode(isAntigem) {
  if (isAntigem) {
    try {
      const saved = localStorage.getItem(MINIAPP_MODE_KEY);
      return saved === 'server' ? 'server' : 'offline';
    } catch {
      return 'offline';
    }
  }
  const savedWeb = getSavedWebRuntimePreference();
  if (savedWeb === 'offline') return 'offline';
  if (savedWeb === 'server') return 'server';
  return isStaticWebHost() ? 'offline' : 'server';
}

export function setMiniAppRuntimeMode(mode) {
  try {
    localStorage.setItem(MINIAPP_MODE_KEY, mode === 'server' ? 'server' : 'offline');
  } catch {
    // ignore storage errors
  }
}

export function setRuntimeMode(isAntigem, mode) {
  const normalized = mode === 'server' ? 'server' : 'offline';
  try {
    if (isAntigem) {
      localStorage.setItem(MINIAPP_MODE_KEY, normalized);
    } else {
      localStorage.setItem(WEB_MODE_KEY, normalized);
    }
  } catch {
    // ignore storage errors
  }
}

export function getMiniAppServerUrl() {
  try {
    return String(localStorage.getItem(MINIAPP_SERVER_URL_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getRuntimeServerUrl(isAntigem) {
  if (isAntigem) return getMiniAppServerUrl();
  try {
    return String(localStorage.getItem(WEB_SERVER_URL_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function normalizeServerUrl(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('URL server phải bắt đầu bằng http:// hoặc https:// (VD: http://192.168.1.10:3456).');
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL server không đúng định dạng.');
  }
  return `${parsed.protocol}//${parsed.host}`;
}

export function setMiniAppServerUrl(url) {
  try {
    if (!url) localStorage.removeItem(MINIAPP_SERVER_URL_KEY);
    else localStorage.setItem(MINIAPP_SERVER_URL_KEY, url);
  } catch {
    // ignore storage errors
  }
}

export function setRuntimeServerUrl(isAntigem, url) {
  if (isAntigem) {
    setMiniAppServerUrl(url);
    return;
  }
  try {
    if (!url) localStorage.removeItem(WEB_SERVER_URL_KEY);
    else localStorage.setItem(WEB_SERVER_URL_KEY, url);
  } catch {
    // ignore storage errors
  }
}

function getTokenStorageKey(isAntigem) {
  if (!isAntigem) {
    return getMiniAppRuntimeMode(false) === 'offline' ? WEB_OFFLINE_TOKEN_KEY : WEB_TOKEN_KEY;
  }
  return getMiniAppRuntimeMode(true) === 'server' ? MINIAPP_SERVER_TOKEN_KEY : MINIAPP_OFFLINE_TOKEN_KEY;
}

export function getStoredAuthToken(isAntigem) {
  try {
    return localStorage.getItem(getTokenStorageKey(isAntigem)) || '';
  } catch {
    return '';
  }
}

export function setStoredAuthToken(isAntigem, token) {
  try {
    const key = getTokenStorageKey(isAntigem);
    if (token) localStorage.setItem(key, token);
    else localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function getUserInitials(name, fallback = 'V') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function renderAuthTopbar(user, { isAntigem, miniAppMode, serverUrl } = {}) {
  const badge = document.querySelector('#userBadgePill');
  const btnChg = document.querySelector('#btnOpenChangePassword');
  const btnSwitchRole = document.querySelector('#btnSwitchRoleQuick');
  const btnLogout = document.querySelector('#btnLogout');
  const btnMode = document.querySelector('#btnMiniAppModeTop');

  if (btnMode) {
    btnMode.classList.remove('is-hidden');
    if (isAntigem) {
      btnMode.textContent = miniAppMode === 'server' ? '🌐 Server Vux' : '📱 Offline';
      btnMode.title =
        miniAppMode === 'server'
          ? `Đang kết nối Server: ${serverUrl || 'chưa cấu hình'} (bấm để đổi chế độ)`
          : 'Đang dùng chế độ Offline 1 máy (bấm để đổi chế độ)';
    } else {
      btnMode.textContent = miniAppMode === 'server' ? '🌐 Server Lớp học' : '⚡ Web Độc lập';
      btnMode.title =
        miniAppMode === 'server'
          ? `Đang kết nối Server: ${serverUrl || 'máy chủ hiện tại'} (bấm để đổi chế độ)`
          : 'Đang chạy độc lập trên trình duyệt (bấm để kết nối Server Vux)';
    }
  }

  if (!user) {
    badge?.classList.add('is-hidden');
    if (badge) badge.innerHTML = '';
    btnChg?.classList.add('is-hidden');
    btnSwitchRole?.classList.add('is-hidden');
    btnLogout?.classList.add('is-hidden');
    return;
  }

  if (badge) {
    const displayName = user.fullName || user.username || 'Vux';
    const initials = getUserInitials(displayName, user.role === 'teacher' ? 'GV' : 'HS');
    badge.classList.remove('is-hidden');
    if (user.role === 'teacher') {
      badge.title = `${displayName} · Giáo viên`;
      badge.innerHTML = `
        <span class="user-avatar-chip is-teacher" aria-hidden="true">${escapeHtml(initials)}</span>
        <span class="user-badge-name">${escapeHtml(displayName)}</span>
        <span class="badge badge-gold">Giáo viên</span>
      `;
    } else {
      const clsPart = user.className ? escapeHtml(user.className) : 'Học sinh';
      const codeTip = user.studentCode ? ` · ${escapeHtml(user.studentCode)}` : '';
      badge.title = `${displayName} (${user.className || 'Học sinh'})${user.studentCode ? ` · ${user.studentCode}` : ''}`;
      badge.innerHTML = `
        <span class="user-avatar-chip" aria-hidden="true">${escapeHtml(initials)}</span>
        <span class="user-badge-name">${escapeHtml(displayName)}</span>
        <span class="badge badge-primary">${clsPart}${codeTip}</span>
      `;
    }
  }

  const isQuickStudent =
    user.role === 'student' && getSavedQuickStudentCreds(isAntigem)?.username === user.username;
  btnChg?.classList.toggle('is-hidden', isQuickStudent);
  if (btnSwitchRole) {
    btnSwitchRole.classList.remove('is-hidden');
    btnSwitchRole.textContent = user.role === 'teacher' ? '🎓 Vào làm bài (HS)' : '👨‍🏫 Chuyển Giáo viên';
  }
  btnLogout?.classList.remove('is-hidden');
}

function setInlineError(selector, msg) {
  const el = document.querySelector(selector);
  if (!el) return;
  if (!msg) {
    el.textContent = '';
    el.classList.add('is-hidden');
  } else {
    el.textContent = msg;
    el.classList.remove('is-hidden');
  }
}

export function switchAuthRoleGate(role, { needsTeacherSetup = currentNeedsTeacherSetup } = {}) {
  const normalized = role === 'teacher' ? 'teacher' : 'student';
  currentNeedsTeacherSetup = Boolean(needsTeacherSetup);

  document.querySelector('#btnGateStudent')?.classList.toggle('is-active', normalized === 'student');
  document.querySelector('#btnGateTeacher')?.classList.toggle('is-active', normalized === 'teacher');

  const quickCard = document.querySelector('#quickStudentCard');
  const setupCard = document.querySelector('#authSetupCard');
  const tabsCard = document.querySelector('#authTabsCard');

  setInlineError('#quickStuError', '');
  setInlineError('#setupTeacherError', '');
  setInlineError('#loginError', '');
  setInlineError('#regError', '');

  if (normalized === 'student') {
    quickCard?.classList.remove('is-hidden');
    setupCard?.classList.add('is-hidden');
    tabsCard?.classList.remove('is-hidden');
  } else {
    quickCard?.classList.add('is-hidden');
    if (currentNeedsTeacherSetup) {
      setupCard?.classList.remove('is-hidden');
      tabsCard?.classList.add('is-hidden');
    } else {
      setupCard?.classList.add('is-hidden');
      tabsCard?.classList.remove('is-hidden');
      switchAuthSubTab('login');
    }
  }
}

export function showAuthScreen({
  needsTeacherSetup = false,
  serverError = '',
  isAntigem = false,
  miniAppMode = 'offline',
  serverUrl = '',
  preferredRole = 'student'
} = {}) {
  currentNeedsTeacherSetup = Boolean(needsTeacherSetup);
  document.querySelector('#mainNav')?.classList.add('is-hidden');
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.remove('is-active');
    if (p.id === 'view-exam') p.classList.add('is-hidden');
  });

  const authView = document.querySelector('#view-auth');
  authView?.classList.remove('is-hidden');
  authView?.classList.add('is-active');

  const modeCard = document.querySelector('#miniAppModeCard');
  if (modeCard) {
    modeCard.classList.remove('is-hidden');
    const modeTitleEl = document.querySelector('#miniAppModeTitle');
    const btnOff = document.querySelector('#btnModeOffline');
    const btnSrv = document.querySelector('#btnModeServer');
    if (modeTitleEl) {
      modeTitleEl.textContent = isAntigem ? 'Chế độ chạy AntiGem Mini App' : 'Chế độ chạy Vux trên Web';
    }
    if (btnOff) {
      btnOff.textContent = isAntigem ? '📱 Chế độ Offline (1 máy)' : '⚡ Web Độc lập (Lưu cục bộ)';
      btnOff.classList.toggle('is-selected', miniAppMode === 'offline');
    }
    if (btnSrv) {
      btnSrv.textContent = isAntigem ? '🌐 Chế độ Server Vux (nhiều máy)' : '🖥️ Kết nối Server Vux';
      btnSrv.classList.toggle('is-selected', miniAppMode === 'server');
    }

    document.querySelector('#miniAppServerConfig')?.classList.toggle('is-hidden', miniAppMode !== 'server');
    const urlInput = document.querySelector('#miniAppServerUrl');
    if (urlInput && !urlInput.value && serverUrl) {
      urlInput.value = serverUrl;
    }
    const modeHint = document.querySelector('#miniAppModeHint');
    if (modeHint) {
      if (isAntigem) {
        modeHint.textContent =
          miniAppMode === 'offline'
            ? 'Chế độ Offline (1 máy): dữ liệu, tài khoản giáo viên và học sinh được lưu cục bộ trên máy này để sử dụng không cần mạng.'
            : 'Chế độ Server Vux (nhiều máy): kết nối tới máy chủ Vux trên mạng LAN hoặc localhost để học sinh & giáo viên dùng chung dữ liệu.';
      } else {
        modeHint.textContent =
          miniAppMode === 'offline'
            ? 'Chế độ Web Độc lập: dùng ngay trên trình duyệt không cần backend, hỗ trợ nhận đề qua Link giao đề & xuất Phiếu điểm.'
            : 'Chế độ Server Vux: kết nối trực tiếp tới máy chủ Vux chung để giáo viên & học sinh đồng bộ đề thi và điểm tức thì.';
      }
    }
  }

  const gateSub = document.querySelector('#gateTeacherSub');
  if (gateSub) {
    gateSub.textContent = needsTeacherSetup ? 'Thiết lập tài khoản GV lần đầu' : 'Quản lý đề & bảng điểm';
  }

  const savedCreds = getSavedQuickStudentCreds(isAntigem) || getAnySavedQuickStudentProfile(isAntigem);
  if (savedCreds) {
    const nameEl = document.querySelector('#quickStuFullName');
    const clsEl = document.querySelector('#quickStuClassName');
    const codeEl = document.querySelector('#quickStuCode');
    if (nameEl && !nameEl.value) nameEl.value = savedCreds.fullName || '';
    if (clsEl && !clsEl.value) clsEl.value = savedCreds.className || '';
    if (codeEl && !codeEl.value) codeEl.value = savedCreds.studentCode || '';
  }

  const serverStatusBox = document.querySelector('#authServerStatusMsg');
  const roleSwitch = document.querySelector('#authRoleSwitch');
  const quickCard = document.querySelector('#quickStudentCard');
  const setupCard = document.querySelector('#authSetupCard');
  const tabsCard = document.querySelector('#authTabsCard');

  if (serverError) {
    if (serverStatusBox) {
      serverStatusBox.textContent = serverError;
      serverStatusBox.classList.remove('is-hidden');
    }
    roleSwitch?.classList.add('is-hidden');
    quickCard?.classList.add('is-hidden');
    setupCard?.classList.add('is-hidden');
    tabsCard?.classList.add('is-hidden');
    return;
  }

  serverStatusBox?.classList.add('is-hidden');
  roleSwitch?.classList.remove('is-hidden');
  switchAuthRoleGate(preferredRole, { needsTeacherSetup });
}

export function hideAuthScreen() {
  const authView = document.querySelector('#view-auth');
  authView?.classList.remove('is-active');
  authView?.classList.add('is-hidden');
  document.querySelector('#mainNav')?.classList.remove('is-hidden');
}

export function switchAuthSubTab(tab) {
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.authTab === tab);
  });
  document.querySelector('#formLogin')?.classList.toggle('is-hidden', tab !== 'login');
  document.querySelector('#formRegisterStudent')?.classList.toggle('is-hidden', tab !== 'register');
  setInlineError('#loginError', '');
  setInlineError('#regError', '');
}

export function openChangePasswordModal() {
  setInlineError('#chgPwdError', '');
  const form = document.querySelector('#formChangePassword');
  form?.reset();
  document.querySelector('#changePasswordModal')?.classList.remove('is-hidden');
  document.querySelector('#chgCurrentPassword')?.focus();
}

export function closeChangePasswordModal() {
  document.querySelector('#changePasswordModal')?.classList.add('is-hidden');
}

export function initAuthUI(ctx) {
  const { isAntigem, apiRequest, onAuthSuccess, onLogoutComplete, onMiniAppModeChanged, onSwitchRoleRequested, showToast, haptic } = ctx;

  // Top-level Role Gateway (Student vs Teacher)
  document.querySelectorAll('[data-auth-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('selection');
      switchAuthRoleGate(btn.dataset.authRole);
    });
  });

  // Quick 1-Tap Student Join
  document.querySelector('#formQuickStudent')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setInlineError('#quickStuError', '');
    const fullName = document.querySelector('#quickStuFullName')?.value.trim() || '';
    const className = document.querySelector('#quickStuClassName')?.value.trim() || '';
    const studentCode = document.querySelector('#quickStuCode')?.value.trim() || '';

    if (fullName.length < 2) {
      return setInlineError('#quickStuError', 'Vui lòng nhập họ và tên học sinh (ít nhất 2 ký tự).');
    }

    const saved = getSavedQuickStudentCreds(isAntigem);
    const body = { fullName, className, studentCode };
    if (saved?.username && saved?.quickKey) {
      body.resumeUsername = saved.username;
      body.resumeQuickKey = saved.quickKey;
    }

    const btn = e.target.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const res = await apiRequest('POST', '/api/auth/quick-student', body);
      setStoredAuthToken(isAntigem, res.token);
      if (res.quickCredentials?.username && res.quickCredentials?.quickKey) {
        saveQuickStudentCreds(isAntigem, {
          username: res.quickCredentials.username,
          quickKey: res.quickCredentials.quickKey,
          fullName: res.user.fullName,
          className: res.user.className || '',
          studentCode: res.user.studentCode || ''
        });
      }
      haptic('success');
      showToast(`Xin chào ${res.user.fullName}! Chúc bạn làm bài thật tốt.`, 'success');
      await onAuthSuccess(res.user);
    } catch (err) {
      setInlineError('#quickStuError', err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Password visibility toggles
  document.querySelectorAll('[data-toggle-pwd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.togglePwd;
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;
      const willShow = input.type === 'password';
      input.type = willShow ? 'text' : 'password';
      btn.setAttribute('aria-pressed', willShow ? 'true' : 'false');
      btn.textContent = willShow ? '🙈' : '👁️';
      btn.title = willShow ? 'Ẩn mật khẩu' : 'Hiện mật khẩu';
    });
  });

  // Auth tabs (Login vs Student Register)
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic('selection');
      switchAuthSubTab(btn.dataset.authTab);
    });
  });

  // Runtime Mode Switcher inside Auth Screen
  document.querySelector('#btnModeOffline')?.addEventListener('click', async () => {
    haptic('selection');
    if (!isAntigem) setWebManualOffline(true);
    setRuntimeMode(isAntigem, 'offline');
    await onMiniAppModeChanged({ forceLogoutStateReset: true });
  });

  document.querySelector('#btnModeServer')?.addEventListener('click', async () => {
    haptic('selection');
    if (!isAntigem) setWebManualOffline(false);
    setRuntimeMode(isAntigem, 'server');
    await onMiniAppModeChanged({ forceLogoutStateReset: true });
  });

  document.querySelector('#formMiniAppServer')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const rawUrl = document.querySelector('#miniAppServerUrl')?.value || '';
      const normalized = normalizeServerUrl(rawUrl);
      if (!normalized && (isAntigem || isStaticWebHost())) {
        throw new Error('Vui lòng nhập URL máy chủ Vux (VD: https://your-vux-server.onrender.com hoặc http://192.168.1.10:3456).');
      }
      if (!isAntigem) setWebManualOffline(false);
      setRuntimeServerUrl(isAntigem, normalized);
      setRuntimeMode(isAntigem, 'server');
      await onMiniAppModeChanged({ forceLogoutStateReset: true });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Topbar Runtime Mode button (switch between Local / Server anytime)
  document.querySelector('#btnMiniAppModeTop')?.addEventListener('click', () => {
    const modal = document.querySelector('#miniAppModeModal');
    if (!modal) return;
    const mode = getMiniAppRuntimeMode(isAntigem);
    const url = getRuntimeServerUrl(isAntigem);
    const modalTitle = document.querySelector('#miniAppModeModalTitle');
    if (modalTitle) {
      modalTitle.textContent = isAntigem ? 'Chế độ chạy Vux Mini App' : 'Chế độ chạy Vux Web';
    }
    const offBtn = document.querySelector('#modalModeOfflineBtn');
    const srvBtn = document.querySelector('#modalModeServerBtn');
    if (offBtn) {
      offBtn.textContent = isAntigem ? '📱 Offline (1 máy)' : '⚡ Web Độc lập (Lưu trên máy)';
      offBtn.classList.toggle('is-selected', mode === 'offline');
    }
    if (srvBtn) {
      srvBtn.textContent = isAntigem ? '🌐 Server Vux (nhiều máy)' : '🖥️ Server Vux (Kết nối máy chủ)';
      srvBtn.classList.toggle('is-selected', mode === 'server');
    }
    const urlInput = document.querySelector('#modalMiniAppServerUrl');
    if (urlInput) urlInput.value = url;
    modal.classList.remove('is-hidden');
  });

  document.querySelector('#btnCloseMiniAppModeModal')?.addEventListener('click', () => {
    document.querySelector('#miniAppModeModal')?.classList.add('is-hidden');
  });
  document.querySelector('#miniAppModeModal')?.addEventListener('click', (e) => {
    if (e.target === document.querySelector('#miniAppModeModal')) {
      document.querySelector('#miniAppModeModal')?.classList.add('is-hidden');
    }
  });

  document.querySelector('#modalModeOfflineBtn')?.addEventListener('click', async () => {
    if (!isAntigem) setWebManualOffline(true);
    setRuntimeMode(isAntigem, 'offline');
    document.querySelector('#modalMiniAppServerUrl')?.blur();
    document.querySelector('#miniAppModeModal')?.classList.add('is-hidden');
    await onMiniAppModeChanged({ forceLogoutStateReset: true });
    showToast(isAntigem ? 'Đã chuyển sang chế độ Offline (1 máy).' : 'Đã chuyển sang chế độ Web Độc lập (lưu trên máy).', 'success');
  });

  document.querySelector('#modalModeServerBtn')?.addEventListener('click', () => {
    haptic('selection');
    document.querySelector('#modalModeOfflineBtn')?.classList.remove('is-selected');
    document.querySelector('#modalModeServerBtn')?.classList.add('is-selected');
    const urlInput = document.querySelector('#modalMiniAppServerUrl');
    if (urlInput && !urlInput.value) {
      urlInput.value = getRuntimeServerUrl(isAntigem) || '';
    }
    urlInput?.focus();
  });

  document.querySelector('#formModalMiniAppServer')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const rawUrl = document.querySelector('#modalMiniAppServerUrl')?.value || '';
      const normalized = normalizeServerUrl(rawUrl);
      if (!normalized && (isAntigem || isStaticWebHost())) {
        throw new Error('Vui lòng nhập URL máy chủ Vux.');
      }
      if (!isAntigem) setWebManualOffline(false);
      setRuntimeServerUrl(isAntigem, normalized);
      setRuntimeMode(isAntigem, 'server');
      document.querySelector('#miniAppModeModal')?.classList.add('is-hidden');
      await onMiniAppModeChanged({ forceLogoutStateReset: true });
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Setup First Teacher
  document.querySelector('#formSetupTeacher')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setInlineError('#setupTeacherError', '');
    const username = document.querySelector('#setupTeacherUsername')?.value.trim() || '';
    const fullName = document.querySelector('#setupTeacherName')?.value.trim() || '';
    const password = document.querySelector('#setupTeacherPassword')?.value || '';
    const confirm = document.querySelector('#setupTeacherPasswordConfirm')?.value || '';

    if (username.length < 3 || /\s/.test(username)) {
      return setInlineError('#setupTeacherError', 'Tên đăng nhập phải có ít nhất 3 ký tự và không chứa khoảng trắng.');
    }
    if (!fullName) {
      return setInlineError('#setupTeacherError', 'Vui lòng nhập họ và tên giáo viên.');
    }
    if (password.length < 4) {
      return setInlineError('#setupTeacherError', 'Mật khẩu phải có ít nhất 4 ký tự.');
    }
    if (password !== confirm) {
      return setInlineError('#setupTeacherError', 'Mật khẩu xác nhận không khớp.');
    }

    const btn = e.target.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const res = await apiRequest('POST', '/api/auth/setup-teacher', { username, fullName, password });
      setStoredAuthToken(isAntigem, res.token);
      e.target.reset();
      haptic('success');
      showToast(`Đã khởi tạo tài khoản Giáo viên "${res.user.fullName}"!`, 'success');
      await onAuthSuccess(res.user);
    } catch (err) {
      setInlineError('#setupTeacherError', err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Login
  document.querySelector('#formLogin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setInlineError('#loginError', '');
    const username = document.querySelector('#loginUsername')?.value.trim() || '';
    const password = document.querySelector('#loginPassword')?.value || '';

    if (!username || !password) {
      return setInlineError('#loginError', 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
    }

    const btn = e.target.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const res = await apiRequest('POST', '/api/auth/login', { username, password });
      setStoredAuthToken(isAntigem, res.token);
      e.target.reset();
      haptic('success');
      showToast(`Xin chào ${res.user.fullName || res.user.username}!`, 'success');
      await onAuthSuccess(res.user);
    } catch (err) {
      setInlineError('#loginError', err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Student Register
  document.querySelector('#formRegisterStudent')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setInlineError('#regError', '');
    const username = document.querySelector('#regUsername')?.value.trim() || '';
    const password = document.querySelector('#regPassword')?.value || '';
    const fullName = document.querySelector('#regFullName')?.value.trim() || '';
    const className = document.querySelector('#regClassName')?.value.trim() || '';
    const studentCode = document.querySelector('#regStudentCode')?.value.trim() || '';

    if (username.length < 3 || /\s/.test(username)) {
      return setInlineError('#regError', 'Tên đăng nhập phải có ít nhất 3 ký tự và không chứa khoảng trắng.');
    }
    if (password.length < 4) {
      return setInlineError('#regError', 'Mật khẩu phải có ít nhất 4 ký tự.');
    }
    if (!fullName) {
      return setInlineError('#regError', 'Vui lòng nhập họ và tên học sinh.');
    }

    const btn = e.target.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      const res = await apiRequest('POST', '/api/auth/register', {
        username,
        password,
        fullName,
        className,
        studentCode
      });
      setStoredAuthToken(isAntigem, res.token);
      e.target.reset();
      haptic('success');
      showToast(`Đăng ký học sinh thành công! Xin chào ${res.user.fullName}.`, 'success');
      await onAuthSuccess(res.user);
    } catch (err) {
      setInlineError('#regError', err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Topbar Actions: Change Password & Logout
  document.querySelector('#btnOpenChangePassword')?.addEventListener('click', openChangePasswordModal);
  document.querySelector('#btnCloseChangePwdModal')?.addEventListener('click', closeChangePasswordModal);
  document.querySelector('#btnCancelChangePwd')?.addEventListener('click', closeChangePasswordModal);
  document.querySelector('#changePasswordModal')?.addEventListener('click', (e) => {
    if (e.target === document.querySelector('#changePasswordModal')) closeChangePasswordModal();
  });

  document.querySelector('#formChangePassword')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setInlineError('#chgPwdError', '');
    const currentPassword = document.querySelector('#chgCurrentPassword')?.value || '';
    const newPassword = document.querySelector('#chgNewPassword')?.value || '';
    const confirmPassword = document.querySelector('#chgConfirmPassword')?.value || '';

    if (!currentPassword) return setInlineError('#chgPwdError', 'Vui lòng nhập mật khẩu hiện tại.');
    if (newPassword.length < 4) return setInlineError('#chgPwdError', 'Mật khẩu mới phải có ít nhất 4 ký tự.');
    if (newPassword !== confirmPassword) return setInlineError('#chgPwdError', 'Mật khẩu mới xác nhận không khớp.');

    try {
      await apiRequest('POST', '/api/auth/change-password', { currentPassword, newPassword });
      closeChangePasswordModal();
      haptic('success');
      showToast('Đã đổi mật khẩu thành công!', 'success');
    } catch (err) {
      setInlineError('#chgPwdError', err.message);
    }
  });

  document.querySelector('#btnSwitchRoleQuick')?.addEventListener('click', async () => {
    try {
      await apiRequest('POST', '/api/auth/logout', {});
    } catch {
      // ignore logout error
    }
    setStoredAuthToken(isAntigem, '');
    if (typeof onSwitchRoleRequested === 'function') {
      await onSwitchRoleRequested();
    } else {
      await onLogoutComplete();
    }
  });

  document.querySelector('#btnLogout')?.addEventListener('click', async () => {
    try {
      await apiRequest('POST', '/api/auth/logout', {});
    } catch {
      // ignore logout error if token already expired
    }
    setStoredAuthToken(isAntigem, '');
    await onLogoutComplete();
    showToast('Đã đăng xuất khỏi Vux.', 'info');
  });
}
