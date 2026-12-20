import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server.js';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vux-video-test-'));
  const storePath = path.join(tmpDir, 'store.json');
  const { server } = createAppServer({ storePath, enableScheduler: false });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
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

test('Guide video WebM, WebP poster, and WebVTT files exist and are structurally valid', () => {
  const webmPath = path.join(PUBLIC_DIR, 'huong-dan-ket-noi.webm');
  const posterPath = path.join(PUBLIC_DIR, 'huong-dan-poster.webp');
  const vttPath = path.join(PUBLIC_DIR, 'huong-dan-ket-noi.vtt');

  assert.ok(fs.existsSync(webmPath), 'public/huong-dan-ket-noi.webm must exist');
  assert.ok(fs.existsSync(posterPath), 'public/huong-dan-poster.webp must exist');
  assert.ok(fs.existsSync(vttPath), 'public/huong-dan-ket-noi.vtt must exist');

  const webmBuf = fs.readFileSync(webmPath);
  assert.ok(webmBuf.length > 50_000, 'WebM video should be non-trivial');
  assert.ok(webmBuf.length < 2.5 * 1024 * 1024, `WebM size (${webmBuf.length}) must be < 2.5 MB`);

  // EBML magic bytes: 1A 45 DF A3
  assert.deepEqual([...webmBuf.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3], 'EBML header magic bytes');
  assert.ok(webmBuf.includes(Buffer.from('webm', 'ascii')), 'WebM DocType present');
  assert.ok(webmBuf.includes(Buffer.from('V_VP8', 'ascii')), 'VP8 CodecID V_VP8 present');

  const posterBuf = fs.readFileSync(posterPath);
  assert.equal(posterBuf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(posterBuf.subarray(8, 12).toString('ascii'), 'WEBP');

  const vttText = fs.readFileSync(vttPath, 'utf8');
  assert.ok(vttText.startsWith('WEBVTT'), 'VTT must start with WEBVTT');
  for (const ts of ['00:00.000 --> 00:09.000', '00:09.000 --> 00:18.000', '00:18.000 --> 00:30.000', '00:30.000 --> 00:39.000', '00:39.000 --> 00:48.000']) {
    assert.ok(vttText.includes(ts), `VTT should contain chapter cue ${ts}`);
  }
});

test('Server supports video/webm, text/vtt, HEAD, Accept-Ranges, 206 Partial Content, and 416 Range Not Satisfiable', async () => {
  const srv = await startTestServer();
  try {
    const webmBuf = fs.readFileSync(path.join(PUBLIC_DIR, 'huong-dan-ket-noi.webm'));
    const total = webmBuf.length;

    // 1. Full GET (with Accept-Encoding to ensure no gzip/br on binary media)
    const fullRes = await fetch(`${srv.baseUrl}/huong-dan-ket-noi.webm`, {
      headers: { 'Accept-Encoding': 'gzip, deflate, br' }
    });
    assert.equal(fullRes.status, 200);
    assert.equal(fullRes.headers.get('content-type'), 'video/webm');
    assert.equal(fullRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(fullRes.headers.get('content-length'), String(total));
    assert.equal(fullRes.headers.get('content-encoding'), null);
    const fullBody = Buffer.from(await fullRes.arrayBuffer());
    assert.equal(fullBody.length, total);

    // 2. HEAD request
    const headRes = await fetch(`${srv.baseUrl}/huong-dan-ket-noi.webm`, { method: 'HEAD' });
    assert.equal(headRes.status, 200);
    assert.equal(headRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(headRes.headers.get('content-length'), String(total));
    const headBody = Buffer.from(await headRes.arrayBuffer());
    assert.equal(headBody.length, 0);

    // 3. Range: bytes=0-1023 -> 206 Partial Content with 1024 bytes
    const rangeRes = await fetch(`${srv.baseUrl}/huong-dan-ket-noi.webm`, {
      headers: { Range: 'bytes=0-1023' }
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-type'), 'video/webm');
    assert.equal(rangeRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(rangeRes.headers.get('content-range'), `bytes 0-1023/${total}`);
    assert.equal(rangeRes.headers.get('content-length'), '1024');
    const rangeBuf = Buffer.from(await rangeRes.arrayBuffer());
    assert.equal(rangeBuf.length, 1024);
    assert.ok(rangeBuf.equals(webmBuf.subarray(0, 1024)), '206 range bytes must match file slice');

    // 4. Out-of-range -> 416
    const badRangeRes = await fetch(`${srv.baseUrl}/huong-dan-ket-noi.webm`, {
      headers: { Range: `bytes=${total + 100}-` }
    });
    assert.equal(badRangeRes.status, 416);
    assert.equal(badRangeRes.headers.get('content-range'), `bytes */${total}`);

    // 5. VTT & Poster MIME types
    const vttRes = await fetch(`${srv.baseUrl}/huong-dan-ket-noi.vtt`);
    assert.equal(vttRes.status, 200);
    assert.equal(vttRes.headers.get('content-type'), 'text/vtt; charset=utf-8');

    const posterRes = await fetch(`${srv.baseUrl}/huong-dan-poster.webp`);
    assert.equal(posterRes.status, 200);
    assert.equal(posterRes.headers.get('content-type'), 'image/webp');
    assert.equal(posterRes.headers.get('content-encoding'), null);

    // 6. Service Worker invariants
    const swSrc = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
    assert.match(swSrc, /CACHE_NAME\s*=\s*'vux-v11'/);
    assert.match(swSrc, /headers\.has\(['"]range['"]\)/);
    assert.match(swSrc, /\.webm/);
    assert.match(swSrc, /\.mp4/);
    assert.ok(swSrc.includes('/huong-dan.html'));
    assert.ok(swSrc.includes('/huong-dan.js'));

    // 7. huong-dan.html & huong-dan.js served with expected MIME types and structure
    const guideHtmlRes = await fetch(`${srv.baseUrl}/huong-dan.html`);
    assert.equal(guideHtmlRes.status, 200);
    assert.match(guideHtmlRes.headers.get('content-type') || '', /text\/html/);
    const guideHtml = await guideHtmlRes.text();
    for (const needle of [
      'id="guideVideo"',
      'src="./huong-dan-ket-noi.webm"',
      'poster="./huong-dan-poster.webp"',
      'src="./huong-dan-ket-noi.vtt"',
      'src="./huong-dan.js"',
      'href="./index.html"',
      'data-seek="0"',
      'data-seek="9"',
      'data-seek="18"',
      'data-seek="30"',
      'data-seek="39"',
      'pnpm run online-server',
      'http://localhost:3001/v1',
      'Mixed Content'
    ]) {
      assert.ok(guideHtml.includes(needle), `huong-dan.html missing ${needle}`);
    }

    const guideJsRes = await fetch(`${srv.baseUrl}/huong-dan.js`);
    assert.equal(guideJsRes.status, 200);
    assert.match(guideJsRes.headers.get('content-type') || '', /javascript/);

    // 8. index.html links to huong-dan.html from URL/mode/AI/share/help surfaces
    const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
    const guideLinkCount = (indexHtml.match(/href="\.\/huong-dan\.html/g) || []).length;
    assert.ok(guideLinkCount >= 5, `Expected >= 5 contextual guide links in index.html, got ${guideLinkCount}`);
  } finally {
    await srv.close();
  }
});
