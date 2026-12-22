/**
 * Vux 3D Tactile UI Controller (zero dependencies).
 * - Fine-pointer hover tilt + specular sheen for key cards via delegated rAF-throttled listeners
 * - Automatic lite mode on low-memory/low-CPU devices or prefers-reduced-motion
 * - Pauses decorative CSS 3D animations when tab is hidden
 * Never tilts question cards (.q-card) or answer choices (.choice-btn) while reading.
 */

export const TILT_SELECTOR = '.exam-card, .role-gate-btn, .guide-method-card, .guide-chapter-btn, .stat-card';
export const MAX_TILT_DEG = 5.5;

export function shouldUseLite3D({ reducedMotion = false, deviceMemory, hardwareConcurrency } = {}) {
  if (reducedMotion) return true;
  if (Number.isFinite(deviceMemory) && deviceMemory > 0 && deviceMemory <= 2) return true;
  if (Number.isFinite(hardwareConcurrency) && hardwareConcurrency > 0 && hardwareConcurrency <= 2) return true;
  return false;
}

export function computeTiltAngles(clientX, clientY, rect, maxDeg = MAX_TILT_DEG) {
  if (!rect || !rect.width || !rect.height) {
    return { rx: 0, ry: 0, gx: 50, gy: 50 };
  }
  const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  const ry = (px - 0.5) * 2 * maxDeg;
  const rx = (0.5 - py) * 2 * maxDeg;
  return {
    rx: Number(rx.toFixed(2)),
    ry: Number(ry.toFixed(2)),
    gx: Number((px * 100).toFixed(1)),
    gy: Number((py * 100).toFixed(1))
  };
}

function resetTiltElement(el) {
  if (!el) return;
  el.classList.remove('is-tilting');
  el.style.removeProperty('--tilt-rx');
  el.style.removeProperty('--tilt-ry');
  el.style.removeProperty('--tilt-gx');
  el.style.removeProperty('--tilt-gy');
}

export function initVux3D(doc = typeof document !== 'undefined' ? document : null, win = typeof window !== 'undefined' ? window : null) {
  if (!doc || !win) return () => {};
  const root = doc.documentElement;
  const nav = win.navigator || {};

  const motionQuery = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const pointerQuery = win.matchMedia?.('(hover: hover) and (pointer: fine)');

  const syncMode = () => {
    const lite = shouldUseLite3D({
      reducedMotion: Boolean(motionQuery?.matches),
      deviceMemory: nav.deviceMemory,
      hardwareConcurrency: nav.hardwareConcurrency
    });
    root.classList.toggle('ui-3d-lite', lite);
    root.classList.toggle('ui-3d-enabled', !lite);
    return lite;
  };

  let isLite = syncMode();
  let activeEl = null;
  let rafId = 0;
  let pending = null;

  const flushTilt = () => {
    rafId = 0;
    if (!pending) return;
    const { el, clientX, clientY } = pending;
    pending = null;
    if (!el || !el.isConnected) {
      resetTiltElement(activeEl);
      activeEl = null;
      return;
    }
    const { rx, ry, gx, gy } = computeTiltAngles(clientX, clientY, el.getBoundingClientRect());
    el.classList.add('is-tilting');
    el.style.setProperty('--tilt-rx', `${rx}deg`);
    el.style.setProperty('--tilt-ry', `${ry}deg`);
    el.style.setProperty('--tilt-gx', `${gx}%`);
    el.style.setProperty('--tilt-gy', `${gy}%`);
  };

  const onPointerMove = (event) => {
    if (isLite || !pointerQuery?.matches || event.pointerType === 'touch') return;
    const target = event.target instanceof win.Element ? event.target.closest(TILT_SELECTOR) : null;
    if (target !== activeEl) {
      resetTiltElement(activeEl);
      activeEl = target;
    }
    if (!activeEl) return;
    pending = { el: activeEl, clientX: event.clientX, clientY: event.clientY };
    if (!rafId) rafId = win.requestAnimationFrame(flushTilt);
  };

  const clearActive = () => {
    if (rafId) {
      win.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    pending = null;
    resetTiltElement(activeEl);
    activeEl = null;
  };

  const onPointerOut = (event) => {
    if (!activeEl) return;
    const related = event.relatedTarget;
    if (!related || !(related instanceof win.Node) || !activeEl.contains(related)) {
      clearActive();
    }
  };

  const onVisibility = () => {
    root.classList.toggle('is-tab-hidden', Boolean(doc.hidden));
    if (doc.hidden) clearActive();
  };

  const onMotionChange = () => {
    isLite = syncMode();
    if (isLite) clearActive();
  };

  onVisibility();
  doc.addEventListener('pointermove', onPointerMove, { passive: true });
  doc.addEventListener('pointerleave', clearActive, { passive: true });
  doc.addEventListener('pointerout', onPointerOut, { passive: true });
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('blur', clearActive);
  motionQuery?.addEventListener?.('change', onMotionChange);

  return () => {
    clearActive();
    doc.removeEventListener('pointermove', onPointerMove);
    doc.removeEventListener('pointerleave', clearActive);
    doc.removeEventListener('pointerout', onPointerOut);
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('blur', clearActive);
    motionQuery?.removeEventListener?.('change', onMotionChange);
  };
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initVux3D(), { once: true });
  } else {
    initVux3D();
  }
}
