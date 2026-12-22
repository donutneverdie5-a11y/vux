/**
 * Vux — Zero-dependency Excel (.xlsx) & CSV student importer + password generator.
 * Works identically in browsers, Android WebView Mini App, and Node.js 20+.
 */

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_UNCOMPRESSED_XML_BYTES = 20 * 1024 * 1024; // 20 MB per zip entry
export const MAX_IMPORT_STUDENTS = 500;

export function stripVietnameseDiacritics(value) {
  return String(value ?? '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function slugifyAlnum(value) {
  return stripVietnameseDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeHeaderKey(value) {
  return stripVietnameseDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9#]+/g, ' ')
    .trim();
}

export function normalizeStt(rawStt, fallbackIndex = 1) {
  const s = String(rawStt ?? '').trim();
  const digitsMatch = s.match(/\d+/);
  const num = digitsMatch ? Number.parseInt(digitsMatch[0], 10) : fallbackIndex;
  if (!Number.isFinite(num) || num <= 0) {
    return String(Math.max(1, fallbackIndex)).padStart(2, '0');
  }
  return num < 10 ? String(num).padStart(2, '0') : String(num);
}

/**
 * Generates password from STT + class (default) or STT + school.
 * Falls back to the other field if the chosen field is empty so teachers get
 * a helpful result even on partially filled sheets.
 */
export function buildStudentPassword({
  stt,
  className = '',
  schoolName = '',
  passwordRule = 'stt_class',
  index = 1
} = {}) {
  const rule = passwordRule === 'stt_school' ? 'stt_school' : 'stt_class';
  const sttPart = normalizeStt(stt, index);
  const classSlug = slugifyAlnum(className);
  const schoolSlug = slugifyAlnum(schoolName);

  const primarySlug = rule === 'stt_school' ? schoolSlug : classSlug;
  const fallbackSlug = rule === 'stt_school' ? classSlug : schoolSlug;
  const targetSlug = primarySlug || fallbackSlug;
  const usedFallback = Boolean(!primarySlug && fallbackSlug);

  if (!targetSlug) {
    return {
      password: '',
      usedFallback: false,
      error: rule === 'stt_school'
        ? 'Thiếu thông tin Trường (hoặc Lớp) để tạo mật khẩu.'
        : 'Thiếu thông tin Lớp (hoặc Trường) để tạo mật khẩu.'
    };
  }

  const password = `${sttPart}${targetSlug}`;
  if (password.length < 4) {
    return {
      password,
      usedFallback,
      error: 'Mật khẩu tạo ra ngắn hơn 4 ký tự. Hãy nhập Lớp hoặc Trường đầy đủ hơn.'
    };
  }
  return { password, usedFallback, error: null };
}

export function generateStudentUsername({
  fullName,
  className = '',
  schoolName = '',
  stt = '01',
  existingUsernames = new Set()
} = {}) {
  const nameSlug = slugifyAlnum(fullName);
  const classSlug = slugifyAlnum(className);
  const schoolSlug = slugifyAlnum(schoolName);
  const sttPart = normalizeStt(stt, 1);

  let base = nameSlug;
  if (base.length < 3) {
    base = `hs${classSlug || schoolSlug || ''}${sttPart}`;
  }
  if (base.length < 3) base = `hs_${sttPart}`;

  const candidates = [base];
  if (classSlug) candidates.push(`${base}_${classSlug}`);
  candidates.push(`${base}${sttPart}`);
  if (classSlug) candidates.push(`${base}_${classSlug}${sttPart}`);

  for (const cand of candidates) {
    const lower = cand.toLowerCase();
    if (lower.length >= 3 && !existingUsernames.has(lower)) {
      return lower;
    }
  }

  let suffix = 2;
  while (existingUsernames.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

// ---------------------------------------------------------------------------
// CSV Parsing (RFC 4180 + BOM strip + delimiter auto-detect)
// ---------------------------------------------------------------------------

function detectCsvDelimiter(text) {
  const firstLine = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i += 1;
        continue;
      }
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (firstLine.join('').trim()) break;
      firstLine.length = 0;
      continue;
    }
    firstLine.push(ch);
  }
  const sample = firstLine.join('');
  const countOutside = (delim) => {
    let count = 0;
    let q = false;
    for (let i = 0; i < sample.length; i += 1) {
      const c = sample[i];
      if (c === '"') {
        if (q && sample[i + 1] === '"') { i += 1; continue; }
        q = !q;
      } else if (!q && c === delim) {
        count += 1;
      }
    }
    return count;
  };
  const tabs = countOutside('\t');
  const semis = countOutside(';');
  const commas = countOutside(',');
  if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
  if (semis > commas) return ';';
  return ',';
}

export function parseCsvRows(inputText) {
  const text = String(inputText ?? '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  const delim = detectCsvDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

// ---------------------------------------------------------------------------
// Minimal Pure-JS XLSX (ZIP + XML) Reader (zero dependencies)
// ---------------------------------------------------------------------------

function decodeXmlEntities(str) {
  return String(str ?? '').replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g,
    (match, entity) => {
      switch (entity) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
        default: {
          if (entity.startsWith('#x')) {
            const cp = Number.parseInt(entity.slice(2), 16);
            return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
          }
          if (entity.startsWith('#')) {
            const cp = Number.parseInt(entity.slice(1), 10);
            return Number.isFinite(cp) ? String.fromCodePoint(cp) : match;
          }
          return match;
        }
      }
    }
  );
}

function getXmlAttr(attrText, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const m = String(attrText || '').match(re);
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? '') : '';
}

function extractTextRuns(xmlChunk) {
  const parts = [];
  const tRe = /<(?:[a-zA-Z0-9_]+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?t>/g;
  let m;
  while ((m = tRe.exec(xmlChunk)) !== null) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join('');
}

function parseSharedStringsXml(xmlText) {
  const strings = [];
  const siRe = /<(?:[a-zA-Z0-9_]+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?si>/g;
  let m;
  while ((m = siRe.exec(xmlText)) !== null) {
    strings.push(extractTextRuns(m[1]));
  }
  return strings;
}

function colLettersToIndex(ref) {
  const letters = String(ref || '').match(/^[A-Za-z]+/)?.[0];
  if (!letters) return -1;
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.toUpperCase().charCodeAt(i) - 64);
  }
  return col - 1;
}

function resolveZipTarget(baseDir, target) {
  const clean = String(target || '').replace(/\\/g, '/');
  if (clean.startsWith('/')) return clean.slice(1);
  const stack = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const part of clean.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

function findFirstSheetPath(entriesMap) {
  const workbookXml = entriesMap.get('xl/workbook.xml');
  const relsXml = entriesMap.get('xl/_rels/workbook.xml.rels');
  if (workbookXml && relsXml) {
    const sheetMatch = workbookXml.match(/<(?:[a-zA-Z0-9_]+:)?sheet\b([^>]*)\/?>/);
    if (sheetMatch) {
      const rId = getXmlAttr(sheetMatch[1], 'r:id') || getXmlAttr(sheetMatch[1], 'id');
      if (rId) {
        const relRe = /<(?:[a-zA-Z0-9_]+:)?Relationship\b([^>]*)\/?>/g;
        let rel;
        while ((rel = relRe.exec(relsXml)) !== null) {
          if (getXmlAttr(rel[1], 'Id') === rId) {
            const target = getXmlAttr(rel[1], 'Target');
            if (target) {
              return resolveZipTarget('xl', target);
            }
          }
        }
      }
    }
  }
  if (entriesMap.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  for (const name of entriesMap.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) return name;
  }
  return null;
}

function parseWorksheetXml(xmlText, sharedStrings = []) {
  const rows = [];
  const rowRe = /<(?:[a-zA-Z0-9_]+:)?row\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?row>/g;
  let rMatch;
  while ((rMatch = rowRe.exec(xmlText)) !== null) {
    const rowBody = rMatch[1];
    const rowValues = [];
    let nextCol = 0;
    const cellRe = /<(?:[a-zA-Z0-9_]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?c>)/g;
    let cMatch;
    while ((cMatch = cellRe.exec(rowBody)) !== null) {
      const attrs = cMatch[1] || '';
      const inner = cMatch[2] || '';
      const ref = getXmlAttr(attrs, 'r');
      const colIdx = ref ? colLettersToIndex(ref) : nextCol;
      if (colIdx < 0 || colIdx > 100) continue;
      while (rowValues.length < colIdx) rowValues.push('');

      const type = getXmlAttr(attrs, 't');
      let value = '';
      if (type === 'inlineStr') {
        const isMatch = inner.match(/<(?:[a-zA-Z0-9_]+:)?is\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?is>/);
        value = isMatch ? extractTextRuns(isMatch[1]) : extractTextRuns(inner);
      } else {
        const vMatch = inner.match(/<(?:[a-zA-Z0-9_]+:)?v\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?v>/);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (type === 's') {
          const idx = Number.parseInt(rawV, 10);
          value = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else if (type === 'b') {
          value = rawV === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = rawV;
        }
      }
      rowValues[colIdx] = String(value ?? '').trim();
      nextCol = colIdx + 1;
    }
    if (rowValues.some((v) => v !== '')) rows.push(rowValues);
  }
  return rows;
}

async function inflateDeflateRaw(compressedBytes, maxBytes = MAX_UNCOMPRESSED_XML_BYTES) {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Trình duyệt hiện tại không hỗ trợ giải nén .xlsx. Hãy lưu file dưới dạng .csv (UTF-8) rồi thử lại.');
  }
  const stream = new Blob([compressedBytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('File Excel vượt quá giới hạn giải nén an toàn.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function readZipCentralDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minScan = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minScan; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('File .xlsx không đúng định dạng ZIP hợp lệ.');
  }
  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > bytes.byteLength) {
    throw new Error('Cấu trúc file .xlsx bị lỗi hoặc bị cắt cụt.');
  }

  const decoder = new TextDecoder('utf-8');
  const entries = new Map();
  let ptr = cdOffset;
  for (let i = 0; i < entryCount && ptr + 46 <= bytes.byteLength; i += 1) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const flags = view.getUint16(ptr + 8, true);
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const uncompSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen)).replace(/\\/g, '/');
    ptr += 46 + nameLen + extraLen + commentLen;
    entries.set(name, { name, flags, method, compSize, uncompSize, localOffset });
  }
  return entries;
}

async function readZipEntryText(bytes, entry) {
  if (!entry) return '';
  if ((entry.flags & 1) !== 0) {
    throw new Error('File Excel đang đặt mật khẩu bảo vệ. Hãy bỏ mật khẩu trước khi nhập.');
  }
  if (entry.uncompSize > MAX_UNCOMPRESSED_XML_BYTES) {
    throw new Error('File Excel quá lớn sau khi giải nén.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lo = entry.localOffset;
  if (lo + 30 > bytes.byteLength || view.getUint32(lo, true) !== 0x04034b50) {
    throw new Error('Entry trong file .xlsx bị lỗi.');
  }
  const nameLen = view.getUint16(lo + 26, true);
  const extraLen = view.getUint16(lo + 28, true);
  const dataStart = lo + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compSize;
  if (dataEnd > bytes.byteLength) {
    throw new Error('Dữ liệu trong file .xlsx bị thiếu.');
  }
  const slice = bytes.subarray(dataStart, dataEnd);
  let rawBytes;
  if (entry.method === 0) {
    if (slice.byteLength > MAX_UNCOMPRESSED_XML_BYTES) {
      throw new Error('File Excel vượt quá giới hạn giải nén an toàn.');
    }
    rawBytes = slice;
  } else if (entry.method === 8) {
    rawBytes = await inflateDeflateRaw(slice, MAX_UNCOMPRESSED_XML_BYTES);
  } else {
    throw new Error('Thuật toán nén trong file .xlsx chưa được hỗ trợ.');
  }
  return new TextDecoder('utf-8').decode(rawBytes);
}

export async function parseXlsxRows(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('Dung lượng file Excel tối đa là 5 MB.');
  }
  const dir = readZipCentralDirectory(bytes);

  const wanted = new Map();
  for (const name of ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml']) {
    if (dir.has(name)) wanted.set(name, await readZipEntryText(bytes, dir.get(name)));
  }
  for (const name of dir.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) {
      wanted.set(name, ''); // marker so findFirstSheetPath can see it
    }
  }
  const sheetPath = findFirstSheetPath(wanted);
  if (!sheetPath || !dir.has(sheetPath)) {
    throw new Error('Không tìm thấy trang tính (sheet) nào trong file .xlsx.');
  }
  const sheetXml = await readZipEntryText(bytes, dir.get(sheetPath));
  const sharedStrings = wanted.has('xl/sharedStrings.xml')
    ? parseSharedStringsXml(wanted.get('xl/sharedStrings.xml'))
    : [];
  return parseWorksheetXml(sheetXml, sharedStrings);
}

export async function parseStudentSpreadsheet({ fileName = '', buffer } = {}) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
  if (!bytes.byteLength) {
    throw new Error('File tải lên đang rỗng.');
  }
  if (bytes.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error('Dung lượng file tối đa là 5 MB.');
  }
  const isOle2Xls =
    bytes.byteLength >= 4 &&
    bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  const lowerName = String(fileName || '').toLowerCase();
  if (isOle2Xls || (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx'))) {
    throw new Error('Định dạng Excel cũ (.xls) chưa được hỗ trợ trực tiếp. Hãy mở file bằng Excel/Google Sheets rồi lưu thành .xlsx hoặc .csv.');
  }
  const isZip =
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05);
  if (isZip || lowerName.endsWith('.xlsx')) {
    return parseXlsxRows(bytes);
  }
  if (/\.(csv|tsv|txt)$/i.test(lowerName) || !lowerName.includes('.')) {
    return parseCsvRows(new TextDecoder('utf-8').decode(bytes));
  }
  throw new Error('Chỉ hỗ trợ file Excel (.xlsx) hoặc file CSV (.csv, .tsv).');
}

// ---------------------------------------------------------------------------
// Header Mapping & Row Preparation
// ---------------------------------------------------------------------------

function matchColumnRole(rawHeader) {
  const key = normalizeHeaderKey(rawHeader);
  if (!key) return null;
  if (key === 'stt' || key === 'so thu tu' || key === 'thu tu' || key === 'no' || key === '#' || key === 'tt') {
    return 'stt';
  }
  if (key === 'ho va ten' || key === 'ho ten' || key === 'fullname' || key === 'full name' || key === 'name' || key === 'hoc sinh' || key === 'ten hoc sinh') {
    return 'fullName';
  }
  if (key === 'ho dem' || key === 'ho lot' || key === 'ho') {
    return 'lastName';
  }
  if (key === 'ten' || key === 'ten goi' || key === 'given name') {
    return 'firstName';
  }
  if (key === 'lop' || key === 'ten lop' || key === 'class' || key === 'classname' || key === 'class name' || key === 'lop hoc') {
    return 'className';
  }
  if (key === 'truong' || key === 'ten truong' || key === 'school' || key === 'schoolname' || key === 'school name' || key === 'truong hoc') {
    return 'schoolName';
  }
  if (key === 'ma hs' || key === 'ma hoc sinh' || key === 'mahs' || key === 'mhs' || key === 'student code' || key === 'studentcode' || key === 'ma so') {
    return 'studentCode';
  }
  if (key === 'username' || key === 'ten dang nhap' || key === 'tai khoan' || key === 'tk' || key === 'user' || key === 'login') {
    return 'username';
  }
  if (key === 'mat khau' || key === 'password' || key === 'mk' || key === 'pass') {
    return 'password';
  }
  return null;
}

export function extractStudentRecordsFromRows(rows = []) {
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error('Không tìm thấy dữ liệu nào trong file.');
  }

  let headerRowIdx = -1;
  let colMap = null;
  let bestScore = 0;

  const scanLimit = Math.min(rows.length, 12);
  for (let r = 0; r < scanLimit; r += 1) {
    const candidate = rows[r];
    if (!Array.isArray(candidate)) continue;
    const mapped = {};
    let score = 0;
    for (let c = 0; c < candidate.length; c += 1) {
      const role = matchColumnRole(candidate[c]);
      if (role && mapped[role] === undefined) {
        mapped[role] = c;
        score += role === 'fullName' || role === 'firstName' ? 2 : 1;
      }
    }
    const hasNameCol = mapped.fullName !== undefined || mapped.firstName !== undefined || mapped.lastName !== undefined;
    if (hasNameCol && score > bestScore) {
      bestScore = score;
      headerRowIdx = r;
      colMap = mapped;
    }
  }

  if (headerRowIdx < 0 || !colMap) {
    throw new Error('Không nhận diện được dòng tiêu đề. Hãy đảm bảo file có cột "Họ và tên" (cùng các cột tùy chọn: STT, Lớp, Trường, Mã HS, Username).');
  }

  const records = [];
  for (let r = headerRowIdx + 1; r < rows.length; r += 1) {
    const line = rows[r];
    if (!Array.isArray(line)) continue;
    const cell = (role) => (colMap[role] !== undefined ? String(line[colMap[role]] ?? '').trim() : '');

    let fullName = cell('fullName');
    if (!fullName) {
      fullName = [cell('lastName'), cell('firstName')].filter(Boolean).join(' ').trim();
    }
    const stt = cell('stt');
    const className = cell('className');
    const schoolName = cell('schoolName');
    const studentCode = cell('studentCode');
    const username = cell('username');

    if (!fullName && !stt && !studentCode && !username) continue;
    records.push({
      rowNumber: r + 1,
      stt,
      fullName,
      className,
      schoolName,
      studentCode,
      username
    });
    if (records.length > MAX_IMPORT_STUDENTS) {
      throw new Error(`Mỗi lần chỉ nhập tối đa ${MAX_IMPORT_STUDENTS} học sinh.`);
    }
  }

  if (!records.length) {
    throw new Error('File không có dòng dữ liệu học sinh nào bên dưới dòng tiêu đề.');
  }
  return records;
}

export function prepareBulkStudents({
  rows = [],
  passwordRule = 'stt_class',
  defaultClassName = '',
  defaultSchoolName = '',
  existingUsernames = []
} = {}) {
  const rule = passwordRule === 'stt_school' ? 'stt_school' : 'stt_class';
  const defClass = String(defaultClassName ?? '').trim();
  const defSchool = String(defaultSchoolName ?? '').trim();
  const usedNames = new Set(
    Array.from(existingUsernames, (u) => String(u ?? '').trim().toLowerCase()).filter(Boolean)
  );

  const items = [];
  let validCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;

  rows.forEach((raw, idx) => {
    const rowNumber = raw?.rowNumber || idx + 1;
    const fullName = String(raw?.fullName ?? '').trim();
    const className = String(raw?.className ?? '').trim() || defClass;
    const schoolName = String(raw?.schoolName ?? '').trim() || defSchool;
    const studentCode = String(raw?.studentCode ?? '').trim();
    const stt = normalizeStt(raw?.stt, idx + 1);
    const providedUsername = String(raw?.username ?? '').trim();

    if (!fullName) {
      errorCount += 1;
      items.push({
        rowNumber, stt, fullName: '', className, schoolName, studentCode,
        username: providedUsername, password: '', status: 'error', reason: 'Thiếu họ và tên.'
      });
      return;
    }

    const pwdResult = buildStudentPassword({
      stt,
      className,
      schoolName,
      passwordRule: rule,
      index: idx + 1
    });
    if (pwdResult.error) {
      errorCount += 1;
      items.push({
        rowNumber, stt, fullName, className, schoolName, studentCode,
        username: providedUsername, password: '', status: 'error', reason: pwdResult.error
      });
      return;
    }

    let username = providedUsername;
    if (username) {
      if (username.length < 3 || /\s/.test(username)) {
        errorCount += 1;
        items.push({
          rowNumber, stt, fullName, className, schoolName, studentCode,
          username, password: pwdResult.password, status: 'error',
          reason: 'Username phải ≥ 3 ký tự và không chứa khoảng trắng.'
        });
        return;
      }
      const lower = username.toLowerCase();
      if (usedNames.has(lower)) {
        duplicateCount += 1;
        items.push({
          rowNumber, stt, fullName, className, schoolName, studentCode,
          username, password: pwdResult.password, status: 'duplicate',
          reason: 'Tên đăng nhập đã tồn tại hoặc bị trùng trong file.'
        });
        return;
      }
      usedNames.add(lower);
    } else {
      username = generateStudentUsername({
        fullName,
        className,
        schoolName,
        stt,
        existingUsernames: usedNames
      });
      usedNames.add(username.toLowerCase());
    }

    validCount += 1;
    items.push({
      rowNumber,
      stt,
      fullName,
      className,
      schoolName,
      studentCode,
      username,
      password: pwdResult.password,
      status: 'ok',
      reason: pwdResult.usedFallback
        ? (rule === 'stt_school' ? 'Tạm dùng Lớp vì thiếu Trường' : 'Tạm dùng Trường vì thiếu Lớp')
        : ''
    });
  });

  return { passwordRule: rule, validCount, duplicateCount, errorCount, items };
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) && !/^-\d+(?:[.,]\d+)?$/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildSampleStudentsCsv() {
  const headers = ['STT', 'Họ và tên', 'Lớp', 'Trường', 'Mã HS', 'Username'];
  const sampleRows = [
    ['1', 'Nguyễn Văn An', '12A1', 'THPT Chu Văn An', 'HS001', ''],
    ['2', 'Trần Thị Bình', '12A1', 'THPT Chu Văn An', 'HS002', ''],
    ['3', 'Lê Minh Châu', '12A1', 'THPT Chu Văn An', 'HS003', 'minhchau12a1']
  ];
  return '\uFEFF' + [headers, ...sampleRows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

export function buildCredentialsCsv(createdStudents = []) {
  const headers = ['STT', 'Họ và tên', 'Lớp', 'Trường', 'Mã HS', 'Username', 'Mật khẩu khởi tạo'];
  const rows = createdStudents.map((s, idx) => [
    s.stt || normalizeStt('', idx + 1),
    s.fullName || '',
    s.className || '',
    s.schoolName || '',
    s.studentCode || '',
    s.username || '',
    s.initialPassword || s.password || ''
  ]);
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}
