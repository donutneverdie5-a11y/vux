/**
 * Extracts clean exam title, main article text, and embedded/linked PDF/DOCX attachments from HTML pages.
 */

import { decodeHtmlEntities, stripHtmlToText } from '../../public/text-parser.js';
import { isBlockedPrivateUrl } from './http-client.js';

function cleanExtractedTitle(rawTitle) {
  let title = decodeHtmlEntities(String(rawTitle || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  title = title
    .replace(/\s*[-|·•]\s*(?:VietJack(?:\.com)?|L[oờ]i gi[aả]i hay|Loigiaihay(?:\.com)?|Tài Liệu Học Tập|Tailieuhoc(?:\.vn)?|Thư Viện Vật Lý|Thuvienvatly(?:\.com)?|HOC247(?:\.net)?|Tuyensinh247(?:\.com)?|Moon\.vn).*$/i, '')
    .trim();
  return title;
}

export function extractLinkedDocuments(html, pageUrl, { allowLoopback = false } = {}) {
  const seen = new Set();
  const attachments = [];

  const addAttachment = (rawUrl, title, type = 'file') => {
    if (!rawUrl) return;
    let resolved;
    try {
      resolved = new URL(decodeHtmlEntities(rawUrl).trim(), pageUrl).href;
    } catch {
      return;
    }
    if (isBlockedPrivateUrl(resolved, { allowLoopback })) return;
    if (/\/(?:dang-nhap|login|signin)\b/i.test(resolved) || /accounts\.google\.com/i.test(resolved)) return;
    if (seen.has(resolved)) return;
    seen.add(resolved);
    attachments.push({
      title: cleanExtractedTitle(title) || 'Tài liệu đính kèm',
      url: resolved,
      type
    });
  };

  // 1. Direct .pdf / .docx links in <a>, <iframe>, <embed>, <object>
  const linkRe = /<(a|iframe|embed|object)\b([^>]*)>(?:([\s\S]*?)<\/\1>)?/gi;
  for (const m of html.matchAll(linkRe)) {
    const tag = m[1].toLowerCase();
    const attrs = m[2] || '';
    const inner = m[3] || '';
    const urlMatch = attrs.match(/(?:href|src|data|data-src|data-url)\s*=\s*["']([^"']+)["']/i);
    if (!urlMatch) continue;
    const rawRef = decodeHtmlEntities(urlMatch[1]).trim();
    if (!rawRef || rawRef.startsWith('#') || rawRef.startsWith('javascript:')) continue;

    let absUrl;
    try {
      absUrl = new URL(rawRef, pageUrl).href;
    } catch {
      continue;
    }

    // Office Online Viewer -> decode nested src=
    if (/view\.officeapps\.live\.com\/op\/(?:embed|view)\.aspx/i.test(absUrl)) {
      const innerSrc = new URL(absUrl).searchParams.get('src');
      if (innerSrc) {
        addAttachment(innerSrc, 'Tài liệu Word/Office đính kèm', 'docx');
      }
      continue;
    }

    // Google Docs Viewer -> decode nested url=
    if (/docs\.google\.com\/gview/i.test(absUrl)) {
      const innerUrl = new URL(absUrl).searchParams.get('url');
      if (innerUrl) {
        addAttachment(innerUrl, 'Tài liệu xem trực tuyến', 'pdf');
      }
      continue;
    }

    // Google Drive file preview/view
    const driveMatch = absUrl.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})\/(?:preview|view|edit)/i);
    if (driveMatch) {
      addAttachment(
        `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`,
        'File đính kèm (Google Drive)',
        'pdf'
      );
      continue;
    }
    const driveIdMatch = absUrl.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{10,})/i);
    if (driveIdMatch) {
      addAttachment(
        `https://drive.google.com/uc?export=download&id=${driveIdMatch[1]}`,
        'File đính kèm (Google Drive)',
        'pdf'
      );
      continue;
    }

    // Direct .pdf or .docx URLs
    const extMatch = absUrl.match(/\.(pdf|docx)(?:$|[?#])/i);
    if (extMatch) {
      const ext = extMatch[1].toLowerCase();
      const labelMatch = attrs.match(/title\s*=\s*["']([^"']+)["']/i);
      const textLabel = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const label =
        (textLabel.length > 2 && textLabel.length < 120 ? textLabel : '') ||
        (labelMatch ? labelMatch[1] : '') ||
        `Tài liệu ${ext.toUpperCase()} đính kèm`;
      addAttachment(absUrl, label, ext);
    } else if (tag === 'iframe' && /\.(?:pdf|docx)\b/i.test(absUrl)) {
      addAttachment(absUrl, 'Tài liệu nhúng', 'file');
    }
  }

  return attachments.slice(0, 8);
}

/**
 * Extracts title, clean main article text, and attachments from an HTML page.
 */
export function extractHtmlExamContent(html, pageUrl = 'https://example.com', { allowLoopback = false } = {}) {
  const rawHtml = String(html || '');

  // Detect Flutter Web / SPA shells (e.g., Moon.vn)
  const isFlutterSpa =
    /flutter_inappwebview_web|flutter_tex\.js|main\.dart\.js|flutter\.js/i.test(rawHtml) &&
    !/Câu\s+1\b/i.test(rawHtml);
  if (isFlutterSpa) {
    const err = new Error(
      'Trang này (như Moon.vn) chạy ứng dụng SPA bằng JavaScript/Canvas nên không chứa văn bản câu hỏi trong HTML tĩnh. Nếu bạn đã tải file PDF hoặc Word (.docx) của đề, hãy chọn file đó ở mục Gửi đề lên Vux.'
    );
    err.status = 422;
    throw err;
  }

  const h1Match = rawHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const titleTagMatch = rawHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = cleanExtractedTitle(h1Match?.[1] || titleTagMatch?.[1] || '');

  const attachments = extractLinkedDocuments(rawHtml, pageUrl, { allowLoopback });

  // Strip structural boilerplate before extracting text
  let cleanedHtml = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ');

  // Slice from the first <h1> if post-h1 contains questions or substantial body text
  const postH1Idx = cleanedHtml.search(/<h1\b/i);
  if (postH1Idx !== -1) {
    const afterH1 = cleanedHtml.slice(postH1Idx);
    const plainAfterH1 = stripHtmlToText(afterH1);
    if (/Câu\s+1\b/i.test(plainAfterH1) || plainAfterH1.length >= 400) {
      cleanedHtml = afterH1;
    }
  }

  let text = stripHtmlToText(cleanedHtml);

  // Trim obvious trailing related-posts / comment / download-prompt noise if substantial exam text precedes it
  const trailingNoiseRe =
    /\n\s*(?:Bài\s+viết\s+liên\s+quan|Tài\s+liệu\s+liên\s+quan|Các\s+đề\s+thi\s+liên\s+quan|Xem\s+thêm\s+các\s+đề\s+thi\s+khác|Bình\s+luận\s+của\s+bạn|Bạn\s+đang\s+xem\s+\d+\s+trang\s+mẫu)\b/i;
  const noiseMatch = text.match(trailingNoiseRe);
  if (noiseMatch && noiseMatch.index >= 400) {
    text = text.slice(0, noiseMatch.index).trim();
  }

  // Detect generic empty SPA shells with virtually no readable text
  const strippedLen = text.replace(/\s+/g, '').length;
  if (strippedLen < 80 && /<div\s+id=["'](?:root|app|__next)["']/i.test(rawHtml)) {
    const err = new Error(
      'Trang web này tải nội dung hoàn toàn bằng JavaScript (SPA) nên HTML tĩnh không có văn bản đề. Hãy thử link trang khác hoặc tải file PDF/DOCX lên Vux.'
    );
    err.status = 422;
    throw err;
  }

  return {
    title,
    text,
    attachments
  };
}
