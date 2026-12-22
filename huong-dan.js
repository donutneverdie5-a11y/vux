(function () {
  const THEME_STORAGE_KEY = 'vatly_theme';
  const CHAPTER_LABELS = {
    0: 'Đang ở Chương 1 (00:00 – 00:09): Tự học một mình hoặc gửi link #share=v1 không cần nhập URL Server.',
    9: 'Đang ở Chương 2 (00:09 – 00:18): Học sinh mở Link Phòng học ?server=... từ Giáo viên để tự động kết nối.',
    18: 'Đang ở Chương 3 (00:18 – 00:30): Giáo viên chạy pnpm run online-server lấy link .lhr.life hoặc Deploy Render.com 24/7.',
    30: 'Đang ở Chương 4 (00:30 – 00:39): Dùng Wi-Fi phòng máy thì gõ thẳng http://IP:3456, tránh dán vào trang HTTPS.',
    39: 'Đang ở Chương 5 (00:39 – 00:48): Cấu hình Base URL AI (http://localhost:3001/v1 hoặc Gemini), tải đề & giao bài.'
  };

  function applySavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      document.documentElement.dataset.theme = saved === 'dark' ? 'dark' : 'light';
    } catch {
      document.documentElement.dataset.theme = 'light';
    }
  }

  let toastTimer = null;
  function showGuideToast(message) {
    const el = document.getElementById('guideToast');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('is-hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add('is-hidden');
    }, 2000);
  }

  applySavedTheme();

  document.getElementById('btnGuideThemeToggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  });

  const video = document.getElementById('guideVideo');
  const chapterBtns = Array.from(document.querySelectorAll('.guide-chapter-btn'));
  const statusEl = document.getElementById('guideVideoStatus');

  function setActiveChapter(seekKey) {
    for (const btn of chapterBtns) {
      btn.classList.toggle('is-active', Number(btn.dataset.seek) === seekKey);
    }
    if (statusEl && CHAPTER_LABELS[seekKey]) {
      statusEl.textContent = CHAPTER_LABELS[seekKey];
    }
  }

  for (const btn of chapterBtns) {
    btn.addEventListener('click', () => {
      const target = Number(btn.dataset.seek) || 0;
      setActiveChapter(target);
      if (!video) return;
      const seekAndPlay = () => {
        try {
          video.currentTime = target;
        } catch {
          // ignore if metadata not yet seekable
        }
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      };
      if (video.readyState >= 1) {
        seekAndPlay();
      } else {
        video.addEventListener('loadedmetadata', seekAndPlay, { once: true });
        video.load();
      }
    });
  }

  video?.addEventListener('timeupdate', () => {
    const t = video.currentTime || 0;
    let activeKey = 0;
    for (const btn of chapterBtns) {
      const start = Number(btn.dataset.seek) || 0;
      if (t >= start) activeKey = start;
    }
    setActiveChapter(activeKey);
  });

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  for (const btn of document.querySelectorAll('[data-copy]')) {
    btn.addEventListener('click', async () => {
      const text = btn.getAttribute('data-copy') || '';
      if (!text) return;
      let copied = false;
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          copied = true;
        }
      } catch {
        copied = false;
      }
      if (!copied) copied = fallbackCopy(text);
      const prev = btn.textContent;
      if (copied) {
        btn.textContent = 'Đã chép';
        showGuideToast(`Đã chép: ${text}`);
        setTimeout(() => {
          btn.textContent = prev;
        }, 1600);
      } else {
        showGuideToast('Không tự sao chép được — hãy bôi đen và chép thủ công.');
      }
    });
  }
})();
