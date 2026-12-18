/**
 * Unified entry point for multi-source physics exam search, URL import (HTML/PDF/DOCX),
 * uploaded file parsing, and built-in/AI question structuring.
 */

import path from 'node:path';
import { serializeQuestionsToEditableText } from '../../public/text-parser.js';
import { isBlockedPrivateUrl, safeFetchBuffer } from './http-client.js';
import { detectDocumentFormat, extractTextFromBuffer } from './doc-extractor.js';
import { extractHtmlExamContent } from './html-extractor.js';
import {
  EXAM_SOURCE_SITES,
  getExamSourcesCatalog,
  identifySiteFromUrl,
  parseSearchHtmlForSite,
  searchExamSources
} from './site-adapters.js';
import { shouldUseAiFallback, structureExamTextWithFallback } from './ai-structurer.js';

export {
  EXAM_SOURCE_SITES,
  getExamSourcesCatalog,
  identifySiteFromUrl,
  isBlockedPrivateUrl,
  parseSearchHtmlForSite,
  safeFetchBuffer,
  searchExamSources,
  extractTextFromBuffer,
  extractHtmlExamContent,
  structureExamTextWithFallback,
  shouldUseAiFallback
};

function deriveFileNameFromResponse(urlStr, contentDisposition) {
  const cdMatch = String(contentDisposition || '').match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i);
  if (cdMatch) {
    try {
      return decodeURIComponent(cdMatch[1].trim());
    } catch {
      return cdMatch[1].trim();
    }
  }
  try {
    const pathname = new URL(urlStr).pathname;
    const base = path.posix.basename(pathname);
    return base && base !== '/' ? decodeURIComponent(base) : '';
  } catch {
    return '';
  }
}

function cleanFileBaseTitle(fileName) {
  return String(fileName || '')
    .replace(/\.(pdf|docx?|txt|md|json)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fetches an arbitrary exam URL (HTML, PDF, DOCX, JSON, or text), extracts text,
 * falls back to attached PDF/DOCX or AI if needed, and returns structured preview data.
 */
export async function previewImportFromUrl({
  url,
  level = 'cap3',
  count = 45,
  useAiFallback = true,
  aiConfig = null,
  allowLoopback = false,
  fetchImpl = fetch
} = {}) {
  const safeCount = Math.max(1, Math.min(45, Number(count) || 45));
  const fetched = await safeFetchBuffer(url, { allowLoopback, fetchImpl });

  let finalUrl = fetched.finalUrl;
  let sourceSite = identifySiteFromUrl(finalUrl);
  let sourceLabel = `Online · ${sourceSite} (${finalUrl})`;
  let fileName = deriveFileNameFromResponse(finalUrl, fetched.contentDisposition);
  let detectedFormat = detectDocumentFormat({
    buffer: fetched.buffer,
    fileName,
    contentType: fetched.contentType
  });

  let title = cleanFileBaseTitle(fileName) || `Đề lấy từ ${sourceSite}`;
  let pageCount = null;
  let attachments = [];
  const warnings = [];
  let structured = null;

  if (detectedFormat === 'html') {
    const htmlStr = fetched.buffer.toString('utf8');
    const htmlExtracted = extractHtmlExamContent(htmlStr, finalUrl, { allowLoopback });
    if (htmlExtracted.title) title = htmlExtracted.title;
    attachments = htmlExtracted.attachments || [];

    try {
      structured = await structureExamTextWithFallback({
        rawText: htmlExtracted.text,
        level,
        sourceLabel,
        useAiFallback,
        aiConfig,
        fetchImpl
      });
    } catch (htmlErr) {
      if (attachments.length > 0) {
        // 1-hop fallback to first detected PDF/DOCX/Google Drive attachment
        const firstAtt = attachments[0];
        try {
          const attRes = await safeFetchBuffer(firstAtt.url, { allowLoopback, fetchImpl });
          const attFileName = deriveFileNameFromResponse(attRes.finalUrl, attRes.contentDisposition) || firstAtt.title;
          const attFmt = detectDocumentFormat({
            buffer: attRes.buffer,
            fileName: attFileName,
            contentType: attRes.contentType
          });
          if (attFmt === 'html') {
            throw new Error('Link đính kèm trả về trang web/đăng nhập thay vì tệp PDF/DOCX trực tiếp.');
          }
          const attDoc = await extractTextFromBuffer(attRes.buffer, {
            fileName: attFileName,
            contentType: attRes.contentType
          });
          detectedFormat = attDoc.detectedFormat;
          pageCount = attDoc.pageCount;
          if (attDoc.warnings?.length) warnings.push(...attDoc.warnings);
          warnings.push(`Đã tự động lấy nội dung từ tệp đính kèm: ${firstAtt.title}.`);

          structured = await structureExamTextWithFallback({
            rawText: attDoc.text,
            level,
            sourceLabel,
            useAiFallback,
            aiConfig,
            fetchImpl
          });
        } catch (attErr) {
          const err = new Error(
            `${htmlErr.message} Trang có tệp đính kèm (${firstAtt.title}) nhưng không tải trực tiếp được: ${attErr.message}`
          );
          err.status = attErr.status || htmlErr.status || 422;
          throw err;
        }
      } else {
        throw htmlErr;
      }
    }
  } else {
    const doc = await extractTextFromBuffer(fetched.buffer, {
      fileName,
      contentType: fetched.contentType
    });
    detectedFormat = doc.detectedFormat;
    pageCount = doc.pageCount;
    if (doc.warnings?.length) warnings.push(...doc.warnings);

    if (detectedFormat === 'json') {
      try {
        const parsedJson = JSON.parse(doc.text);
        if (parsedJson && !Array.isArray(parsedJson) && parsedJson.title) {
          title = String(parsedJson.title).trim();
        }
      } catch {
        // ignore JSON title sniff failure
      }
    }

    structured = await structureExamTextWithFallback({
      rawText: doc.text,
      level,
      sourceLabel,
      useAiFallback,
      aiConfig,
      fetchImpl
    });
  }

  const questions = (structured.questions || []).slice(0, safeCount).map((q) => ({
    ...q,
    source: sourceLabel
  }));

  if (structured.warnings?.length) warnings.push(...structured.warnings);
  const editableText = serializeQuestionsToEditableText(questions);

  return {
    title,
    sourceUrl: finalUrl,
    sourceSite,
    sourceLabel,
    detectedFormat,
    pageCount,
    parserUsed: structured.parserUsed,
    editableText,
    questions,
    attachments,
    warnings
  };
}

/**
 * Extracts and structures an uploaded file buffer (PDF, DOCX, TXT, MD, JSON).
 */
export async function previewImportFromFile({
  buffer,
  fileName = 'upload.txt',
  mimeType = '',
  level = 'cap3',
  count = 45,
  useAiFallback = true,
  aiConfig = null,
  fetchImpl = fetch
} = {}) {
  const safeCount = Math.max(1, Math.min(45, Number(count) || 45));
  const cleanName = path.basename(String(fileName || 'upload.txt').trim() || 'upload.txt');
  const doc = await extractTextFromBuffer(buffer, {
    fileName: cleanName,
    contentType: mimeType
  });

  const sourceLabel = `File ${doc.detectedFormat.toUpperCase()} · ${cleanName}`;
  let title = cleanFileBaseTitle(cleanName) || 'Đề tải từ tệp';

  if (doc.detectedFormat === 'json') {
    try {
      const parsedJson = JSON.parse(doc.text);
      if (parsedJson && !Array.isArray(parsedJson) && parsedJson.title) {
        title = String(parsedJson.title).trim();
      }
    } catch {
      // ignore
    }
  }

  const structured = await structureExamTextWithFallback({
    rawText: doc.text,
    level,
    sourceLabel,
    useAiFallback,
    aiConfig,
    fetchImpl
  });

  const questions = (structured.questions || []).slice(0, safeCount).map((q) => ({
    ...q,
    source: sourceLabel
  }));
  const warnings = [...(doc.warnings || []), ...(structured.warnings || [])];
  const editableText = serializeQuestionsToEditableText(questions);

  return {
    title,
    fileName: cleanName,
    sourceLabel,
    detectedFormat: doc.detectedFormat,
    pageCount: doc.pageCount,
    parserUsed: structured.parserUsed,
    editableText,
    questions,
    warnings
  };
}
