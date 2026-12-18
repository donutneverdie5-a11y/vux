/**
 * Server-side document format detection and text extraction for PDF (unpdf),
 * Word .docx (mammoth), JSON, HTML, and plain text.
 */

import mammoth from 'mammoth';
import { extractText } from 'unpdf';

const DOC_BINARY_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export function detectDocumentFormat({ buffer, fileName = '', contentType = '' } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  const lowerName = String(fileName || '').trim().toLowerCase();
  const lowerType = String(contentType || '').trim().toLowerCase();

  // Magic-byte checks first
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'pdf';
  }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(DOC_BINARY_MAGIC)) {
    return 'doc-legacy';
  }
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    if (
      lowerName.endsWith('.docx') ||
      lowerType.includes('wordprocessingml') ||
      buf.includes('word/document.xml')
    ) {
      return 'docx';
    }
  }

  // Extension & Content-Type checks
  if (lowerName.endsWith('.pdf') || lowerType.includes('application/pdf')) return 'pdf';
  if (lowerName.endsWith('.docx') || lowerType.includes('wordprocessingml')) return 'docx';
  if (lowerName.endsWith('.doc') || lowerType.includes('application/msword')) return 'doc-legacy';
  if (lowerName.endsWith('.json') || lowerType.includes('application/json')) return 'json';
  if (
    lowerName.endsWith('.html') ||
    lowerName.endsWith('.htm') ||
    lowerType.includes('text/html') ||
    lowerType.includes('application/xhtml+xml')
  ) {
    return 'html';
  }

  // Sniff UTF-8 text head
  const head = buf.subarray(0, 2048).toString('utf8').trimStart();
  if (/^(?:<!doctype\s+html|<html\b|<head\b|<body\b)/i.test(head)) return 'html';
  if (head.startsWith('{') || head.startsWith('[')) {
    try {
      JSON.parse(buf.toString('utf8'));
      return 'json';
    } catch {
      // fall through as plain text
    }
  }

  return 'text';
}

export function cleanExtractedDocumentText(rawText) {
  let s = String(rawText || '').replace(/\r\n?/g, '\n');

  // Ensure major section markers and question boundaries start on new lines
  s = s.replace(/([^\n])\s+(PHẦN\s+(?:III|II|I|3|2|1)\b)/gi, '$1\n$2');
  s = s.replace(/([^\n])\s+(BẢNG\s+ĐÁP\s+ÁN\b)/gi, '$1\n$2');
  s = s.replace(/([.?!:)\]])\s+((?:Câu|Bài)\s+\d+\s*[:.)\-])/g, '$1\n$2');
  s = s.replace(/([^\n])\s+((?:Đáp\s+án(?:\s+đúng)?|Đáp\s+số|Lời\s+giải|Hướng\s+dẫn\s+giải)\s*[:.])/gi, '$1\n$2');

  // Split collapsed single-line A. B. C. D. options (common in multi-column PDFs)
  s = s
    .split('\n')
    .map((line) => {
      if (/\bA\.\s+.*\bB\.\s+.*\bC\.\s+.*\bD\.\s+/.test(line)) {
        return line.replace(/\s+(?=(?:[B-D]\.\s+))/g, '\n');
      }
      if (/\ba\)\s+.*\bb\)\s+.*\bc\)\s+.*\bd\)\s+/.test(line)) {
        return line.replace(/\s+(?=(?:[b-d]\)\s+))/g, '\n');
      }
      return line;
    })
    .join('\n');

  s = s.replace(/[ \t]+\n/g, '\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

/**
 * Extracts readable text from PDF, DOCX, JSON, HTML, or plain text buffers.
 */
export async function extractTextFromBuffer(buffer, { fileName = '', contentType = '' } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  if (!buf.length) {
    const err = new Error('Tệp tin rỗng, không có dữ liệu để trích xuất.');
    err.status = 400;
    throw err;
  }

  const detectedFormat = detectDocumentFormat({ buffer: buf, fileName, contentType });
  const warnings = [];

  if (detectedFormat === 'doc-legacy') {
    const err = new Error(
      'Vux chưa hỗ trợ định dạng Word cũ (.doc 97-2003). Vui lòng mở bằng Word/Google Docs và lưu lại thành .docx hoặc .pdf rồi tải lên.'
    );
    err.status = 400;
    throw err;
  }

  if (detectedFormat === 'docx') {
    let rawResult;
    try {
      rawResult = await mammoth.extractRawText({ buffer: buf });
    } catch (e) {
      const err = new Error(`Không đọc được file Word (.docx): ${e?.message || 'File hỏng hoặc không hợp lệ.'}`);
      err.status = 400;
      throw err;
    }

    const cleaned = cleanExtractedDocumentText(rawResult?.value || '');
    const nonWsCount = cleaned.replace(/\s+/g, '').length;
    if (nonWsCount < 20) {
      const err = new Error(
        'File Word (.docx) không có nội dung văn bản (có thể chỉ chứa ảnh chụp). Vux hiện chỉ đọc được file .docx chứa chữ.'
      );
      err.status = 422;
      throw err;
    }

    for (const msg of rawResult?.messages || []) {
      if (msg?.message) warnings.push(String(msg.message));
    }

    return {
      detectedFormat: 'docx',
      text: cleaned,
      pageCount: null,
      warnings: warnings.slice(0, 5)
    };
  }

  if (detectedFormat === 'pdf') {
    let pdfResult;
    try {
      pdfResult = await extractText(new Uint8Array(buf), { mergePages: true });
    } catch (e) {
      const err = new Error(
        `Không đọc được file PDF (có thể file bị hỏng hoặc đặt mật khẩu): ${e?.message || 'Lỗi giải mã PDF'}`
      );
      err.status = 400;
      throw err;
    }

    const cleaned = cleanExtractedDocumentText(pdfResult?.text || '');
    const nonWsCount = cleaned.replace(/\s+/g, '').length;
    if (nonWsCount < 30) {
      const err = new Error(
        'File PDF này là bản scan/ảnh chụp không có lớp chữ. Vux hiện chỉ hỗ trợ PDF có chữ, file Word (.docx) và trang web HTML.'
      );
      err.status = 422;
      throw err;
    }

    return {
      detectedFormat: 'pdf',
      text: cleaned,
      pageCount: Number(pdfResult?.totalPages) || null,
      warnings
    };
  }

  const rawStr = buf.toString('utf8');
  return {
    detectedFormat,
    text: detectedFormat === 'text' ? cleanExtractedDocumentText(rawStr) : rawStr.trim(),
    pageCount: null,
    warnings
  };
}
