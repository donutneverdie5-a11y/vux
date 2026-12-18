/**
 * Safe HTTP client for external exam sources with SSRF protection,
 * bounded streaming downloads, redirect validation, and anti-bot refusal.
 */

import { detectCloudflareOrCaptcha } from '../../public/text-parser.js';

const DEFAULT_MAX_BYTES = 15 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_REDIRECTS = 5;

export function isBlockedPrivateUrl(urlStr, { allowLoopback = false } = {}) {
  try {
    const u = new URL(String(urlStr || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return 'Chỉ hỗ trợ giao thức http:// hoặc https://.';
    }
    const rawHost = u.hostname.toLowerCase();
    const h = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;
    if (!h) return 'URL thiếu tên miền.';

    // Block obfuscated integer or hex IPv4 hosts
    if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) {
      return 'Không cho phép địa chỉ IP dạng số nguyên/hex.';
    }

    const isLoopback =
      h === 'localhost' ||
      h.endsWith('.localhost') ||
      h === '127.0.0.1' ||
      h.startsWith('127.') ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h === '::' ||
      h.startsWith('::ffff:127.');

    if (isLoopback && !allowLoopback) {
      return 'Không cho phép fetch địa chỉ mạng nội bộ/localhost.';
    }

    const strippedV4 = h.startsWith('::ffff:') ? h.slice(7) : h;
    if (
      strippedV4.startsWith('10.') ||
      strippedV4.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(strippedV4) ||
      strippedV4.startsWith('169.254.') ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      /^f[cd][0-9a-f]{2}:/i.test(h) ||
      /^fe[89ab][0-9a-f]:/i.test(h)
    ) {
      return 'Không cho phép fetch địa chỉ mạng nội bộ/private IP.';
    }

    return null;
  } catch {
    return 'URL không hợp lệ.';
  }
}

function classifyBlockedRedirect(nextUrl) {
  try {
    const u = new URL(nextUrl);
    const host = u.hostname.toLowerCase();
    const path = u.pathname.toLowerCase();

    if (
      ((host === 'google.com' || host.endsWith('.google.com')) &&
        (path.startsWith('/search') || path.startsWith('/cse') || path.startsWith('/sorry'))) ||
      ((host === 'bing.com' || host.endsWith('.bing.com')) && path.startsWith('/search')) ||
      ((host === 'duckduckgo.com' || host.endsWith('.duckduckgo.com')) && (path === '/' || path.startsWith('/html')))
    ) {
      return 'Trang nguồn chuyển hướng sang công cụ tìm kiếm (Google/Bing/DuckDuckGo) có bảo vệ chống bot. Vui lòng dán link trực tiếp của bài đề.';
    }

    if (
      host === 'accounts.google.com' ||
      /\/(?:dang-nhap|login|signin|sign-in)\b/i.test(path)
    ) {
      return 'Trang hoặc tệp đính kèm yêu cầu đăng nhập trên website gốc nên Vux không tự tải được. Hãy tải file về máy rồi chọn tại mục Gửi đề lên Vux.';
    }
  } catch {
    return 'URL chuyển hướng không hợp lệ.';
  }
  return null;
}

async function readStreamWithLimit(res, maxBytes) {
  if (!res.body || typeof res.body.getReader !== 'function') {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      const err = new Error(`Dung lượng tệp vượt quá giới hạn ${Math.round(maxBytes / (1024 * 1024))} MB.`);
      err.status = 413;
      throw err;
    }
    return Buffer.from(ab);
  }

  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          const err = new Error(`Dung lượng tệp vượt quá giới hạn ${Math.round(maxBytes / (1024 * 1024))} MB.`);
          err.status = 413;
          throw err;
        }
        chunks.push(Buffer.from(value));
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

/**
 * Safely fetches a remote URL (following limited validated redirects) and enforces size & anti-bot checks.
 */
export async function safeFetchBuffer(
  urlStr,
  {
    maxBytes = DEFAULT_MAX_BYTES,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
    accept = 'text/html,application/xhtml+xml,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/json,text/plain;q=0.9,*/*;q=0.8',
    allowLoopback = false,
    headers = {},
    fetchImpl = fetch
  } = {}
) {
  let currentUrl = String(urlStr || '').trim();
  const initialErr = isBlockedPrivateUrl(currentUrl, { allowLoopback });
  if (initialErr) {
    const err = new Error(initialErr);
    err.status = 400;
    throw err;
  }

  for (let hop = 0; hop <= maxRedirects; hop++) {
    let res;
    try {
      res = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; VuxExamImporter/1.0)',
          Accept: accept,
          'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.7',
          ...headers
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (fetchErr) {
      const err = new Error(`Không kết nối được tới ${currentUrl}: ${fetchErr?.message || 'Lỗi mạng'}`);
      err.status = 502;
      throw err;
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) {
        const err = new Error(`Máy chủ trả về chuyển hướng ${res.status} nhưng thiếu Location.`);
        err.status = 502;
        throw err;
      }
      if (hop >= maxRedirects) {
        const err = new Error('URL chuyển hướng quá nhiều lần.');
        err.status = 502;
        throw err;
      }
      let nextUrl;
      try {
        nextUrl = new URL(loc, currentUrl).href;
      } catch {
        const err = new Error('URL chuyển hướng không hợp lệ.');
        err.status = 400;
        throw err;
      }
      const ssrfErr = isBlockedPrivateUrl(nextUrl, { allowLoopback });
      if (ssrfErr) {
        const err = new Error(ssrfErr);
        err.status = 400;
        throw err;
      }
      const gateErr = classifyBlockedRedirect(nextUrl);
      if (gateErr) {
        const err = new Error(gateErr);
        err.status = 403;
        throw err;
      }
      currentUrl = nextUrl;
      continue;
    }

    const contentLength = Number(res.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      if (res.body?.cancel) await res.body.cancel().catch(() => {});
      const err = new Error(`Dung lượng tệp vượt quá giới hạn ${Math.round(maxBytes / (1024 * 1024))} MB.`);
      err.status = 413;
      throw err;
    }

    const buffer = await readStreamWithLimit(res, maxBytes);
    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    const contentDisposition = String(res.headers.get('content-disposition') || '');

    const looksTextOrHtml =
      !contentType ||
      contentType.includes('text/') ||
      contentType.includes('html') ||
      contentType.includes('json') ||
      contentType.includes('xml');

    if (looksTextOrHtml) {
      const sample = buffer.subarray(0, 65536).toString('utf8');
      if (detectCloudflareOrCaptcha(res.status, sample)) {
        const err = new Error(
          'Trang web đích được bảo vệ bởi Cloudflare/CAPTCHA (chống bot). Vux tôn trọng quy tắc bảo mật và không vượt rào; vui lòng chọn nguồn mở khác hoặc copy nội dung / tải file đề lên Vux.'
        );
        err.status = 403;
        throw err;
      }
    }

    if (!res.ok) {
      const err = new Error(`Không tải được URL (HTTP ${res.status}).`);
      err.status = res.status >= 400 && res.status < 600 ? res.status : 502;
      throw err;
    }

    return {
      buffer,
      finalUrl: res.url || currentUrl,
      status: res.status,
      contentType,
      contentDisposition
    };
  }

  const err = new Error('URL chuyển hướng quá nhiều lần.');
  err.status = 502;
  throw err;
}
