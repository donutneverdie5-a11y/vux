import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.js';
import { parseExamText, serializeQuestionsToEditableText, stripHtmlToText } from '../public/text-parser.js';
import { handleMiniAppLocalRequest } from '../public/vux-miniapp-local.js';
import {
  extractHtmlExamContent,
  extractTextFromBuffer,
  isBlockedPrivateUrl,
  parseSearchHtmlForSite,
  previewImportFromFile,
  previewImportFromUrl
} from '../lib/exam-sources/index.js';

// ---------------------------------------------------------------------------
// Minimal in-memory .docx (ZIP Store) & .pdf (PDF-1.4) generators (no binary files on disk)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const crc = crc32(dataBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBuf.length, 18);
    local.writeUInt32LE(dataBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, dataBuf);
    centralParts.push(central);
    offset += local.length + dataBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildMinimalDocxBuffer(paragraphs) {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const bodyXml = paragraphs
    .map((p) => `<w:p><w:r><w:t>${escapeXml(p)}</w:t></w:r></w:p>`)
    .join('');
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}</w:body>
</w:document>`;

  return buildZipBuffer([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml }
  ]);
}

function buildMinimalPdfBuffer(lines) {
  const escPdf = (s) => String(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textOps = lines.length
    ? ['BT', '/F1 12 Tf', '50 750 Td', '16 TL', ...lines.map((l) => `(${escPdf(l)}) Tj T*`), 'ET'].join('\n')
    : 'BT ET';
  const streamBytes = Buffer.byteLength(textOps, 'latin1');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamBytes} >>\nstream\n${textOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += obj;
  }
  const xrefOffset = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function startLocalServer(handler) {
  const srv = http.createServer(handler);
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => srv.close(() => r()))
      });
    });
  });
}

function startAppTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-src-'));
  const storePath = path.join(tmpDir, 'store.json');
  const { server, store } = createAppServer({ storePath, enableScheduler: false });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        store,
        close: () =>
          new Promise((r) => {
            server.close(() => {
              fs.rmSync(tmpDir, { recursive: true, force: true });
              r();
            });
          })
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
test('text-parser upgrades: MathML, (A)(B)(C)(D), top/bottom answer tables & editable text round-trip', () => {
  const mathHtml = `
    <p><strong>Câu 1:</strong> Mã câu hỏi: 479731 Cho cường độ <math><mi>i</mi><mo>=</mo><msub><mi>I</mi><mn>0</mn></msub><mi>cos</mi><mo>(</mo><mi>ω</mi><msup><mi>t</mi><mn>2</mn></msup><mo>)</mo></math> và <math><mfrac><mi>U</mi><mi>R</mi></mfrac></math> với <math><msqrt><mn>2</mn></msqrt></math>.</p>
    <p>(A) 10 A</p><p>(B) 20 A</p><p>(C) 30 A</p><p>(D) 40 A</p>
    <p><strong>Câu 2:</strong> Đơn vị đo cảm ứng từ là gì?</p>
    <p>A. Weber</p><p>B. Tesla</p><p>C. Henry</p><p>D. Volt</p>
    <p>BẢNG ĐÁP ÁN</p>
    <p>1.C 2.B</p>
  `;
  const plain = stripHtmlToText(mathHtml);
  assert.doesNotMatch(plain, /Mã câu hỏi/);
  assert.ok(plain.includes('I_0'));
  assert.ok(plain.includes('t^2'));
  assert.ok(plain.includes('(U)/(R)'));
  assert.ok(plain.includes('√(2)'));

  const qs = parseExamText(mathHtml, { level: 'cap3', source: 'Test MathML' });
  assert.equal(qs.length, 2);
  assert.equal(qs[0].format, 'mcq');
  assert.equal(qs[0].answerIndex, 2);
  assert.equal(qs[1].answerIndex, 1);
  assert.equal(qs[1].choices[3], 'Volt');

  // Top 3-part tabular answer block + questions (tuyensinh247 style)
  const topKeyExam = `
Đáp án đề thi THPT 2026 môn Lý
Phần I: Trắc nghiệm nhiều phương án lựa chọn
1. 2.
B D
Phần II: Trắc nghiệm đúng sai
1
DSDS
Phần III: Trắc nghiệm trả lời ngắn
1
2,67

PHẦN I
Câu 1: Nhiệt độ tuyệt đối có đơn vị là gì?
A. Độ C
B. Kelvin (K)
C. Độ F
D. Joule
Câu 2: Áp suất chất khí tỉ lệ thuận với mật độ phân tử ở nhiệt độ không đổi. Đơn vị áp suất SI là:
A. atm
B. mmHg
C. bar
D. Pascal (Pa)

PHẦN II
Câu 1: Xét một khối khí lí tưởng biến đổi đẳng nhiệt ở 300 K:
a) Nhiệt độ tuyệt đối của khí không đổi.
b) Áp suất tỉ lệ thuận với thể tích.
c) Nội năng khí lí tưởng không đổi.
d) Công thực hiện luôn bằng 0 dù giãn nở.

PHẦN III
Câu 1: Tính áp suất cuối (theo đơn vị atm) khi nén đẳng nhiệt từ 4 lít xuống 1,5 lít ở 1 atm?
`;
  const parsed3 = parseExamText(topKeyExam, { level: 'cap3', source: 'Test TopKey' });
  assert.equal(parsed3.length, 4);
  assert.equal(parsed3[0].answerIndex, 1);
  assert.equal(parsed3[1].answerIndex, 3);
  assert.equal(parsed3[2].format, 'tf2025');
  assert.deepEqual(
    parsed3[2].statements.map((s) => s.isTrue),
    [true, false, true, false]
  );
  assert.equal(parsed3[3].format, 'short');
  assert.equal(parsed3[3].answerValue, 2.67);

  // Round-trip serialization across all 4 formats
  const editable = serializeQuestionsToEditableText([
    ...parsed3,
    {
      format: 'essay',
      prompt: 'Giải thích nguyên lý hoạt động của máy biến áp.',
      solution: 'Dựa vào hiện tượng cảm ứng điện từ.'
    }
  ]);
  const reparsed = parseExamText(editable, { level: 'cap3', source: 'RoundTrip' });
  assert.equal(reparsed.length, 5);
  assert.equal(reparsed[0].answerIndex, 1);
  assert.equal(reparsed[2].statements[1].isTrue, false);
  assert.equal(reparsed[3].answerValue, 2.67);
  assert.equal(reparsed[4].format, 'essay');
});

test('DOCX, PDF (text & scanned), and legacy DOC extraction via mammoth & unpdf', async () => {
  // 1. Valid DOCX via mammoth
  const docxBuf = buildMinimalDocxBuffer([
    'Câu 1: Công thức định luật Ôm cho toàn mạch là gì?',
    'A. I = E / (R + r)',
    'B. I = U * R',
    'C. I = E * (R + r)',
    'D. I = R / E',
    'Đáp án: A',
    'Câu 2: Đơn vị của từ thông là gì?',
    'A. Tesla',
    'B. Weber',
    'C. Henry',
    'D. Volt',
    'Đáp án: B'
  ]);
  const docxPreview = await previewImportFromFile({
    buffer: docxBuf,
    fileName: 'de-vat-ly-12.docx',
    level: 'cap3',
    useAiFallback: false
  });
  assert.equal(docxPreview.detectedFormat, 'docx');
  assert.equal(docxPreview.questions.length, 2);
  assert.equal(docxPreview.questions[0].answerIndex, 0);
  assert.equal(docxPreview.questions[1].answerIndex, 1);
  assert.match(docxPreview.sourceLabel, /File DOCX · de-vat-ly-12\.docx/);

  // 2. Valid PDF with text via unpdf
  const pdfBuf = buildMinimalPdfBuffer([
    'Question 1: What is the SI unit of electric current?',
    'A. Volt (V)',
    'B. Ampere (A)',
    'C. Ohm',
    'D. Watt (W)',
    'Answer: B',
    'Question 2: What is the SI unit of frequency?',
    'A. Hertz (Hz)',
    'B. Newton (N)',
    'C. Joule (J)',
    'D. Pascal (Pa)',
    'Answer: A'
  ]);
  const pdfPreview = await previewImportFromFile({
    buffer: pdfBuf,
    fileName: 'physics-exam.pdf',
    level: 'cap3',
    useAiFallback: false
  });
  assert.equal(pdfPreview.detectedFormat, 'pdf');
  assert.equal(pdfPreview.pageCount, 1);
  assert.equal(pdfPreview.questions.length, 2);
  assert.equal(pdfPreview.questions[0].answerIndex, 1);
  assert.equal(pdfPreview.questions[1].answerIndex, 0);
  assert.match(pdfPreview.sourceLabel, /File PDF · physics-exam\.pdf/);

  // 3. Scanned/image-only PDF (no text stream) -> clear Vietnamese 422 error
  const emptyPdf = buildMinimalPdfBuffer([]);
  await assert.rejects(
    () => extractTextFromBuffer(emptyPdf, { fileName: 'scan.pdf' }),
    (err) => err.status === 422 && /scan|ảnh chụp/i.test(err.message)
  );

  // 4. Legacy binary .doc (97-2003) -> clear 400 error
  const docMagic = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
  await assert.rejects(
    () => extractTextFromBuffer(docMagic, { fileName: 'old.doc' }),
    (err) => err.status === 400 && /\.docx/i.test(err.message)
  );
});

test('Site adapters parse HTML fixtures accurately and detect Moon SPA & Google Drive attachments', () => {
  const tlhHtml = `
    <div class="doc-item"><h2><a href="https://tailieuhoc.vn/de-thi-thu-vat-li-12-ma-001-6125/" title="Đề thi thử Vật lí 12 Mã 001">Đề thi thử Vật lí 12...</a></h2></div>
  `;
  const tlh = parseSearchHtmlForSite('tailieuhoc', tlhHtml, 'https://tailieuhoc.vn/tai-lieu-hoc/lop-12/');
  assert.equal(tlh.length, 1);
  assert.equal(tlh[0].url, 'https://tailieuhoc.vn/de-thi-thu-vat-li-12-ma-001-6125/');

  const vjHtml = `<a href="../de-kiem-tra-lop-12/de-thi-vat-li-12-giua-ki-1-ket-noi-tri-thuc.jsp">Đề thi Giữa kì 1 Vật Lí 12</a><a href="../giao-an-vat-li-12/index.jsp">Giáo án</a>`;
  const vj = parseSearchHtmlForSite('vietjack', vjHtml, 'https://vietjack.com/de-kiem-tra-lop-12/de-kiem-tra-vat-li-12.jsp');
  assert.equal(vj.length, 1);
  assert.match(vj[0].url, /de-thi-vat-li-12-giua-ki-1/);

  const tvvlHtml = `<a href="/download/56288">Đề Vật lý Chính thức 2026 Mã đề 224</a>`;
  const tvvl = parseSearchHtmlForSite('thuvienvatly', tvvlHtml, 'https://thuvienvatly.com/search.php?q=vat+ly');
  assert.equal(tvvl.length, 1);
  assert.equal(tvvl[0].url, 'https://thuvienvatly.com/download/56288');

  const lghHtml = `<a href="https://m.loigiaihay.com/de-thi-giua-hoc-ki-1-e37808.html">Đề giữa kì 1 Vật lí 12</a><a href="https://m.loigiaihay.com/de-so-1-a172337.html">Đề thi giữa kì 1 - Đề số 1</a>`;
  const lgh = parseSearchHtmlForSite('loigiaihay', lghHtml, 'https://loigiaihay.com/c1961.html');
  assert.equal(lgh.directExams.length, 1);
  assert.equal(lgh.subCats.length, 1);

  const h247Html = `<a href="https://hoc247.net/bo-de-thi-thu-vat-li-gtid1886.html">Bộ đề thi thử Vật lí 12</a><a href="https://hoc247.net/thi-online-vat-li-12-ktdt20375.html">Đề minh họa Vật lí 12</a>`;
  const h247 = parseSearchHtmlForSite('hoc247', h247Html, 'https://hoc247.net/nhom-de-thi-kiem-tra/lop-12/vat-ly/');
  assert.equal(h247.directExams.length, 1);
  assert.equal(h247.sets.length, 1);

  const tsHtml = `
    <a href="http://tin.tuyensinh247.com/tin-tuc-c77a25239.html">Tin tức (dead host)</a>
    <a href="/dap-an-de-thi-tot-nghiep-thpt-2026-mon-ly-ma-de-0242-c28a90161.html">Đáp án đề thi THPT 2026 môn Lý 0242</a>
  `;
  const ts = parseSearchHtmlForSite('tuyensinh247', tsHtml, 'https://thi.tuyensinh247.com/de-thi-thu-thpt-quoc-gia-mon-ly-e483.html');
  assert.equal(ts.length, 1);
  assert.equal(ts[0].url, 'https://thi.tuyensinh247.com/dap-an-de-thi-tot-nghiep-thpt-2026-mon-ly-ma-de-0242-c28a90161.html');

  // Moon SPA detection
  assert.throws(
    () =>
      extractHtmlExamContent(
        '<html><head><script src="assets/flutter_tex.js"></script><script src="/assets/packages/flutter_inappwebview_web/assets/web/web_support.js"></script></head><body></body></html>',
        'https://moon.vn/'
      ),
    (err) => err.status === 422 && /Moon\.vn|SPA/i.test(err.message)
  );

  // Google Drive embed resolution & article slicing
  const extracted = extractHtmlExamContent(
    `<html><body>
      <nav>Trang chủ · Đăng nhập</nav>
      <h1>Đề thi thử Vật lí 2026 - Mã 224</h1>
      <p>Câu 1: Chu kì dao động con lắc đơn phụ thuộc vào yếu tố nào?</p>
      <p>A. Chiều dài và gia tốc trọng trường</p><p>B. Khối lượng</p><p>C. Biên độ nhỏ</p><p>D. Màu sắc</p>
      <iframe src="https://drive.google.com/file/d/1ypx89qns14pIz7CVnfaC-yxvUNzRsfDb/preview"></iframe>
    </body></html>`,
    'https://thuvienvatly.com/download/56288'
  );
  assert.equal(extracted.title, 'Đề thi thử Vật lí 2026 - Mã 224');
  assert.equal(extracted.attachments.length, 1);
  assert.equal(
    extracted.attachments[0].url,
    'https://drive.google.com/uc?export=download&id=1ypx89qns14pIz7CVnfaC-yxvUNzRsfDb'
  );
});

test('Security guards: SSRF private IPs, search-engine/login redirects, and Cloudflare/CAPTCHA refusal', async () => {
  for (const bad of [
    'http://127.0.0.1/test',
    'http://localhost:3456/api/health',
    'http://10.0.0.1/admin',
    'http://192.168.1.50/router',
    'http://169.254.169.254/latest/meta-data',
    'file:///etc/passwd',
    'http://2130706433/'
  ]) {
    assert.ok(isBlockedPrivateUrl(bad), `Should block ${bad}`);
  }

  const mockSrv = await startLocalServer((req, res) => {
    if (req.url === '/cf') {
      res.writeHead(403, { 'Content-Type': 'text/html' });
      res.end('<html><title>Just a moment...</title><div>cf-browser-verification</div></html>');
      return;
    }
    if (req.url === '/captcha') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<div class="g-recaptcha">Verify</div>');
      return;
    }
    if (req.url === '/redir-google') {
      res.writeHead(302, { Location: 'https://www.google.com/search?q=site:tailieuhoc.vn' });
      res.end();
      return;
    }
    if (req.url === '/redir-ssrf') {
      res.writeHead(302, { Location: 'http://10.0.0.5/internal' });
      res.end();
      return;
    }
    if (req.url === '/redir-login') {
      res.writeHead(302, { Location: 'https://tailieuhoc.vn/dang-nhap/' });
      res.end();
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  try {
    await assert.rejects(
      () => previewImportFromUrl({ url: `${mockSrv.baseUrl}/cf`, allowLoopback: true }),
      (err) => err.status === 403 && /Cloudflare|CAPTCHA/i.test(err.message)
    );
    await assert.rejects(
      () => previewImportFromUrl({ url: `${mockSrv.baseUrl}/captcha`, allowLoopback: true }),
      (err) => err.status === 403 && /Cloudflare|CAPTCHA/i.test(err.message)
    );
    await assert.rejects(
      () => previewImportFromUrl({ url: `${mockSrv.baseUrl}/redir-google`, allowLoopback: true }),
      (err) => err.status === 403 && /tìm kiếm|chống bot/i.test(err.message)
    );
    await assert.rejects(
      () => previewImportFromUrl({ url: `${mockSrv.baseUrl}/redir-ssrf`, allowLoopback: true }),
      (err) => err.status === 400 && /private IP|nội bộ/i.test(err.message)
    );
    await assert.rejects(
      () => previewImportFromUrl({ url: `${mockSrv.baseUrl}/redir-login`, allowLoopback: true }),
      (err) => err.status === 403 && /đăng nhập/i.test(err.message)
    );
  } finally {
    await mockSrv.close();
  }
});

test('AI fallback structures unstructured exam prose when built-in parser returns empty', async () => {
  const aiMock = await startLocalServer((req, res) => {
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify([
                  {
                    format: 'mcq',
                    question: 'Khi đun nóng đẳng tích một khối khí lí tưởng, đại lượng nào tăng theo nhiệt độ tuyệt đối?',
                    choices: ['Thể tích', 'Áp suất', 'Khối lượng', 'Khối lượng riêng'],
                    answerIndex: 1,
                    solution: 'Theo định luật Charles/Gay-Lussac về đẳng tích, áp suất tỉ lệ thuận với nhiệt độ tuyệt đối.'
                  }
                ])
              }
            }
          ]
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const unstructured =
      'Tài liệu ôn tập Vật lí 12: Xét quá trình biến đổi trạng thái đẳng tích của một khối khí lí tưởng trong bình kín khi nhiệt độ tăng từ 300 K lên 600 K thì áp suất thay đổi thế nào giữa bốn lựa chọn thể tích, áp suất, khối lượng hay khối lượng riêng.';
    const res = await previewImportFromFile({
      buffer: Buffer.from(unstructured, 'utf8'),
      fileName: 'unstructured.txt',
      level: 'cap3',
      useAiFallback: true,
      aiConfig: {
        provider: 'openai',
        baseUrl: `${aiMock.baseUrl}/v1`,
        apiKey: 'test-key-123',
        model: 'auto'
      }
    });
    assert.equal(res.parserUsed, 'ai-fallback');
    assert.equal(res.questions.length, 1);
    assert.equal(res.questions[0].answerIndex, 1);
    assert.equal(res.questions[0].source, 'File TEXT · unstructured.txt');
  } finally {
    await aiMock.close();
  }
});

test('Server REST endpoints & MiniApp offline parity for multi-source catalog, parse-file, import-url & source attribution', async () => {
  const srv = await startAppTestServer();
  try {
    const setupRes = await fetch(`${srv.baseUrl}/api/auth/setup-teacher`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'gv_imp', fullName: 'Thầy Import', password: 'imp_password_123' })
    });
    const { token } = await setupRes.json();

    // 1. Catalog
    const catRes = await fetch(`${srv.baseUrl}/api/exams/sources-catalog`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(catRes.status, 200);
    const catData = await catRes.json();
    assert.equal(catData.sites.length, 7);
    assert.equal(catData.sites.find((s) => s.id === 'moon')?.supportsSearch, false);

    // 2. Parse uploaded DOCX via /api/exams/parse-file
    const docxBuf = buildMinimalDocxBuffer([
      'Câu 1: Bước sóng ánh sáng đỏ trong chân không lớn hơn bước sóng ánh sáng tím. Phát biểu nào đúng?',
      'A. Tần số ánh sáng đỏ lớn hơn tím',
      'B. Bước sóng ánh sáng đỏ lớn hơn tím',
      'C. Tốc độ ánh sáng đỏ trong chân không lớn hơn tím',
      'D. Chiết suất thuỷ tinh với đỏ lớn hơn tím',
      'Đáp án: B'
    ]);
    const parseRes = await fetch(`${srv.baseUrl}/api/exams/parse-file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        fileName: 'song-anh-sang.docx',
        dataBase64: docxBuf.toString('base64'),
        level: 'cap3'
      })
    });
    assert.equal(parseRes.status, 200);
    const parseData = await parseRes.json();
    assert.equal(parseData.detectedFormat, 'docx');
    assert.equal(parseData.questions.length, 1);
    assert.equal(parseData.questions[0].answerIndex, 1);

    // 3. SSRF blocked on /api/exams/import-url
    const ssrfRes = await fetch(`${srv.baseUrl}/api/exams/import-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ url: 'http://127.0.0.1:9999/secret' })
    });
    assert.equal(ssrfRes.status, 400);

    // 4. Custom source attribution preserved on /api/exams/import-text
    const impTextRes = await fetch(`${srv.baseUrl}/api/exams/import-text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        title: 'Đề từ VietJack',
        level: 'cap3',
        source: 'Online · VietJack (https://vietjack.com/test.jsp)',
        text: parseData.editableText
      })
    });
    assert.equal(impTextRes.status, 201);
    const impExam = (await impTextRes.json()).exam;
    assert.equal(impExam.source, 'Online · VietJack (https://vietjack.com/test.jsp)');
    assert.equal(impExam.questions[0].source, 'Online · VietJack (https://vietjack.com/test.jsp)');
  } finally {
    await srv.close();
  }

  // 5. MiniApp offline parity: student -> 403, teacher -> 501 explaining Server Vux needed
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const map = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      clear: () => map.clear()
    }
  });
  try {
    const gv = await handleMiniAppLocalRequest('POST', '/api/auth/setup-teacher', {
      username: 'gv_local_src',
      fullName: 'GV Local',
      password: 'local_src_password'
    });
    const stu = await handleMiniAppLocalRequest('POST', '/api/auth/quick-student', {
      fullName: 'HS Local',
      className: '12A1'
    });
    await assert.rejects(
      () => handleMiniAppLocalRequest('POST', '/api/exams/search-sources', { query: 'vật lý' }, stu.token),
      (err) => err.status === 403
    );
    for (const ep of ['/api/exams/search-sources', '/api/exams/import-url', '/api/exams/parse-file']) {
      await assert.rejects(
        () => handleMiniAppLocalRequest('POST', ep, {}, gv.token),
        (err) => err.status === 501 && /Server Vux/i.test(err.message)
      );
    }
  } finally {
    if (prevStorage) Object.defineProperty(globalThis, 'localStorage', prevStorage);
    else delete globalThis.localStorage;
  }
});
