/**
 * Site catalog, HTML link extractors, and polite multi-site keyword search
 * across Vietnamese exam websites (no general search engine scraping).
 */

import { decodeHtmlEntities } from '../../public/text-parser.js';
import { isBlockedPrivateUrl, safeFetchBuffer } from './http-client.js';

export const EXAM_SOURCE_SITES = [
  {
    id: 'thuvienvatly',
    name: 'Thư Viện Vật Lý',
    domain: 'thuvienvatly.com',
    supportsSearch: true,
    supportsUrlImport: true,
    defaultChecked: true,
    note: 'Có trang tìm kiếm riêng; nhiều đề thi, bài tập và file đính kèm.'
  },
  {
    id: 'tailieuhoc',
    name: 'Tài Liệu Học',
    domain: 'tailieuhoc.vn',
    supportsSearch: true,
    supportsUrlImport: true,
    defaultChecked: true,
    note: 'Duyệt theo danh mục lớp/Vật lý (tránh link tìm kiếm chuyển hướng Google).'
  },
  {
    id: 'vietjack',
    name: 'VietJack',
    domain: 'vietjack.com',
    supportsSearch: true,
    supportsUrlImport: true,
    defaultChecked: true,
    note: 'Đề kiểm tra giữa kì, học kì Vật lí các lớp kèm đáp án chi tiết.'
  },
  {
    id: 'loigiaihay',
    name: 'Lời Giải Hay',
    domain: 'loigiaihay.com',
    supportsSearch: true,
    supportsUrlImport: true,
    defaultChecked: true,
    note: 'Kho đề kiểm tra Vật lí THPT theo chương trình mới (KNTT, CTST, Cánh Diều).'
  },
  {
    id: 'hoc247',
    name: 'HOC247',
    domain: 'hoc247.net',
    supportsSearch: true,
    supportsUrlImport: true,
    defaultChecked: true,
    note: 'Bộ đề thi thử THPT QG & đề kiểm tra Vật lí theo lớp.'
  },
  {
    id: 'tuyensinh247',
    name: 'Tuyển Sinh 247',
    domain: 'thi.tuyensinh247.com',
    supportsSearch: true,
    supportsUrlImport: true,
    defaultChecked: true,
    note: 'Đề thi thử THPT QG & đáp án các mã đề môn Vật lí.'
  },
  {
    id: 'moon',
    name: 'Moon.vn',
    domain: 'moon.vn',
    supportsSearch: false,
    supportsUrlImport: false,
    defaultChecked: false,
    note: 'Moon.vn là ứng dụng SPA (Flutter Web), không hỗ trợ tìm/tải HTML trực tiếp — hãy tải file PDF/DOCX của đề lên Vux.'
  }
];

export function getExamSourcesCatalog() {
  return EXAM_SOURCE_SITES.map((s) => ({ ...s }));
}

export function normalizeViText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bvat ly\b/g, 'vat li')
    .replace(/\bmon l[iy]\b/g, 'mon vat li')
    .replace(/\bhoc ky\b/g, 'hoc ki')
    .replace(/\bgiua ky\b/g, 'giua ki')
    .replace(/\bcuoi ky\b/g, 'cuoi ki')
    .replace(/\bky thi\b/g, 'ki thi')
    .replace(/\bly thuyet\b/g, 'li thuyet')
    .replace(/\bkhi ly tuong\b/g, 'khi li tuong')
    .trim();
}

export function identifySiteFromUrl(urlStr) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    const matched = EXAM_SOURCE_SITES.find((s) => host === s.domain || host.endsWith(`.${s.domain}`));
    return matched ? matched.name : host;
  } catch {
    return 'Nguồn web ngoài';
  }
}

function extractAnchorItems(html, baseUrl) {
  const items = [];
  const seen = new Set();
  const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;

  for (const m of String(html || '').matchAll(aRe)) {
    const attrs = m[1] || '';
    const inner = m[2] || '';
    const hrefMatch = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const rawHref = decodeHtmlEntities(hrefMatch[1]).trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:')) {
      continue;
    }

    let absUrl;
    try {
      absUrl = new URL(rawHref, baseUrl).href;
    } catch {
      continue;
    }
    if (isBlockedPrivateUrl(absUrl)) continue;
    if (seen.has(absUrl)) continue;

    const attrTitleMatch = attrs.match(/title\s*=\s*["']([^"']+)["']/i);
    const textTitle = decodeHtmlEntities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const attrTitle = attrTitleMatch ? decodeHtmlEntities(attrTitleMatch[1]).replace(/\s+/g, ' ').trim() : '';
    const title = attrTitle && attrTitle.length >= textTitle.length ? attrTitle : textTitle;
    if (!title || title.length < 10) continue;

    seen.add(absUrl);
    items.push({ title, url: absUrl });
  }
  return items;
}

const OTHER_SUBJECT_RE = /\b(toan hoc|mon toan|ngu van|mon van|tieng anh|mon anh|hoa hoc|mon hoa|sinh hoc|mon sinh|lich su|dia li|dia ly|tin hoc|gdcd|cong nghe|dieu duong|duoc|y hoc)\b/;
const PHYSICS_HINT_RE = /\b(vat l[iy]|mon l[iy]|nhiet|khi li tuong|dao dong|song co|hat nhan|tu truong|dien xoay chieu|co hoc|quang hoc|dien truong|dong hoc)\b/;

function scoreCandidate(item, queryNorm, { isPhysicsHub = false } = {}) {
  const titleNorm = normalizeViText(item.title);
  const urlNorm = normalizeViText(item.url);
  const combined = `${titleNorm} ${urlNorm}`;

  const queryWantsOtherSubject = OTHER_SUBJECT_RE.test(queryNorm);
  const hasPhysicsHint = PHYSICS_HINT_RE.test(combined);
  if (!queryWantsOtherSubject && OTHER_SUBJECT_RE.test(titleNorm) && !hasPhysicsHint) {
    return -100;
  }

  const stopWords = new Set(['de', 'thi', 'mon', 'bai', 'tap', 'kiem', 'tra', 'lop', 'va', 'co', 'dap', 'an']);
  const allTokens = queryNorm.split(/\s+/).filter(Boolean);
  const keyTokens = allTokens.filter((t) => t.length >= 2 && !stopWords.has(t));

  let score = isPhysicsHub ? 2 : 0;
  if (hasPhysicsHint) score += 6;
  if (/\b(de thi|de kiem tra|thi thu|trac nghiem|tot nghiep|giua ki|hoc ki)\b/.test(combined)) {
    score += 4;
  }

  for (const tok of allTokens) {
    if (titleNorm.includes(tok)) score += keyTokens.includes(tok) ? 5 : 2;
    else if (urlNorm.includes(tok)) score += 1;
  }

  // Require at least some relevance when not on a Physics-dedicated hub
  if (!isPhysicsHub && !hasPhysicsHint && score < 5) {
    return -50;
  }
  return score;
}

function detectGradeTokens(queryNorm) {
  const grades = [];
  for (const g of ['12', '11', '10', '9', '8', '7', '6']) {
    if (new RegExp(`\\b(?:lop\\s*)?${g}\\b`).test(queryNorm)) grades.push(g);
  }
  if (!grades.length && /\b(thpt|tot nghiep|quoc gia|dai hoc)\b/.test(queryNorm)) grades.push('12');
  return grades;
}

/**
 * Pure parser for extracting candidate links from a site's HTML page.
 * Exported for deterministic unit testing with HTML fixtures.
 */
export function parseSearchHtmlForSite(siteId, html, baseUrl) {
  const anchors = extractAnchorItems(html, baseUrl);

  if (siteId === 'thuvienvatly') {
    const downloads = anchors.filter(
      (a) =>
        /thuvienvatly\.com\/download\/\d+/i.test(a.url) &&
        !/giao-an|powerpoint/i.test(`${normalizeViText(a.title)} ${a.url}`)
    );
    if (downloads.length > 0) return downloads;
    return anchors.filter(
      (a) =>
        /thuvienvatly\.com\/bai-viet\//i.test(a.url) &&
        !/giao-an|powerpoint/i.test(`${normalizeViText(a.title)} ${a.url}`)
    );
  }

  if (siteId === 'tailieuhoc') {
    const h2Items = [];
    const seen = new Set();
    const h2Re = /<h2\b[^>]*>\s*<a\b([^>]*)>([\s\S]*?)<\/a>\s*<\/h2>/gi;
    for (const m of String(html || '').matchAll(h2Re)) {
      const attrs = m[1] || '';
      const hrefM = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
      if (!hrefM) continue;
      let absUrl;
      try {
        absUrl = new URL(decodeHtmlEntities(hrefM[1]).trim(), baseUrl).href;
      } catch {
        continue;
      }
      if (!/tailieuhoc\.vn\//i.test(absUrl) || seen.has(absUrl)) continue;
      const titleM = attrs.match(/title\s*=\s*["']([^"']+)["']/i);
      const rawTitle = titleM ? titleM[1] : m[2].replace(/<[^>]+>/g, ' ');
      const title = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').trim();
      if (title.length < 10) continue;
      seen.add(absUrl);
      h2Items.push({ title, url: absUrl });
    }
    return h2Items.length ? h2Items : anchors.filter((a) => /tailieuhoc\.vn\/[^/]+-\d+\/?$/i.test(a.url));
  }

  if (siteId === 'vietjack') {
    return anchors.filter(
      (a) =>
        a.url !== baseUrl &&
        /vietjack\.com\/[^"']*\.jsp$/i.test(a.url) &&
        /(?:vat-l[iy]|de-kiem-tra|de-thi)/i.test(a.url) &&
        !/\/(?:giao-an|index\.jsp|ly-thuyet|de-kiem-tra-vat-l[iy]-\d+\.jsp)/i.test(a.url)
    );
  }

  if (siteId === 'loigiaihay') {
    const directExams = anchors.filter((a) => /loigiaihay\.com\/[^"']*-a\d+\.html$/i.test(a.url));
    const subCats = anchors.filter((a) => /loigiaihay\.com\/[^"']*-e\d+\.html$/i.test(a.url));
    return { directExams, subCats };
  }

  if (siteId === 'hoc247') {
    const directExams = anchors.filter((a) =>
      /hoc247\.net\/[^"']*-(?:ktdt|dtid)\d+\.html$/i.test(a.url)
    );
    const sets = anchors.filter((a) => /hoc247\.net\/[^"']*-gtid\d+\.html$/i.test(a.url));
    return { directExams, sets };
  }

  if (siteId === 'tuyensinh247') {
    return anchors.filter((a) => {
      try {
        const u = new URL(a.url);
        return u.hostname === 'thi.tuyensinh247.com' && /-c\d+a\d+\.html$/i.test(u.pathname);
      } catch {
        return false;
      }
    });
  }

  return anchors;
}

async function fetchHtmlForSearch(url) {
  const { buffer, finalUrl } = await safeFetchBuffer(url, {
    maxBytes: 4 * 1024 * 1024,
    timeoutMs: 10000,
    accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8'
  });
  return { html: buffer.toString('utf8'), finalUrl };
}

async function searchSingleSite(siteId, query, queryNorm, grades) {
  const siteMeta = EXAM_SOURCE_SITES.find((s) => s.id === siteId);
  if (!siteMeta) {
    return { siteId, name: siteId, ok: false, count: 0, note: 'Nguồn không tồn tại.', items: [] };
  }
  if (!siteMeta.supportsSearch) {
    return { siteId, name: siteMeta.name, ok: false, count: 0, note: siteMeta.note, items: [] };
  }

  const collected = [];
  const seenUrls = new Set();
  const pushItems = (list, isPhysicsHub) => {
    for (const item of list) {
      if (!item?.url || seenUrls.has(item.url)) continue;
      const score = scoreCandidate(item, queryNorm, { isPhysicsHub });
      if (score < 0) continue;
      seenUrls.add(item.url);
      collected.push({
        siteId,
        siteName: siteMeta.name,
        domain: siteMeta.domain,
        title: item.title,
        url: item.url,
        score
      });
    }
  };

  if (siteId === 'thuvienvatly') {
    const url = `https://thuvienvatly.com/search.php?q=${encodeURIComponent(query)}`;
    const { html, finalUrl } = await fetchHtmlForSearch(url);
    pushItems(parseSearchHtmlForSite('thuvienvatly', html, finalUrl), true);
  } else if (siteId === 'tailieuhoc') {
    const urls = [];
    if (grades.includes('12')) urls.push('https://tailieuhoc.vn/tai-lieu-hoc/lop-12/');
    else if (grades.includes('11')) urls.push('https://tailieuhoc.vn/tai-lieu-hoc/lop-11/');
    else if (grades.includes('10')) urls.push('https://tailieuhoc.vn/tai-lieu-hoc/lop-10/');
    else if (grades.some((g) => ['6', '7', '8', '9'].includes(g))) {
      urls.push('https://tailieuhoc.vn/tai-lieu-hoc/trung-hoc-co-so/');
    } else if (/\b(dai hoc|dai cuong)\b/.test(queryNorm)) {
      urls.push('https://tailieuhoc.vn/tai-lieu-hoc/dai-hoc/');
    } else {
      urls.push('https://tailieuhoc.vn/tai-lieu-hoc/lop-12/', 'https://tailieuhoc.vn/tai-lieu-hoc/vat-ly/');
    }
    for (const u of urls.slice(0, 2)) {
      const { html, finalUrl } = await fetchHtmlForSearch(u);
      pushItems(parseSearchHtmlForSite('tailieuhoc', html, finalUrl), u.endsWith('/vat-ly/'));
    }
  } else if (siteId === 'vietjack') {
    const map = {
      '12': 'https://vietjack.com/de-kiem-tra-lop-12/de-kiem-tra-vat-li-12.jsp',
      '11': 'https://vietjack.com/de-kiem-tra-lop-11/de-kiem-tra-vat-li-11.jsp',
      '10': 'https://vietjack.com/de-kiem-tra-lop-10/de-kiem-tra-vat-li-10.jsp',
      '9': 'https://vietjack.com/de-kiem-tra-lop-9/de-kiem-tra-vat-li-9.jsp',
      '8': 'https://vietjack.com/de-kiem-tra-lop-8/de-kiem-tra-vat-li-8.jsp'
    };
    const hubs = grades.map((g) => map[g]).filter(Boolean);
    const targets = hubs.length ? hubs.slice(0, 2) : [map['12'], map['11']];
    for (const u of targets) {
      const { html, finalUrl } = await fetchHtmlForSearch(u);
      pushItems(parseSearchHtmlForSite('vietjack', html, finalUrl), true);
    }
  } else if (siteId === 'loigiaihay') {
    const map = {
      '12': 'https://loigiaihay.com/de-thi-de-kiem-tra-vat-li-lop-12-ket-noi-tri-thuc-c1961.html',
      '11': 'https://loigiaihay.com/de-thi-de-kiem-tra-vat-li-lop-11-ket-noi-tri-thuc-c1624.html',
      '10': 'https://loigiaihay.com/de-thi-de-kiem-tra-vat-li-lop-10-ket-noi-tri-thuc-c1402.html'
    };
    const target = map[grades[0]] || map['12'];
    const { html, finalUrl } = await fetchHtmlForSearch(target);
    const { directExams, subCats } = parseSearchHtmlForSite('loigiaihay', html, finalUrl);
    pushItems(directExams, true);
    if (subCats.length > 0 && collected.length < 6) {
      const rankedSubs = subCats
        .map((s) => ({ ...s, _s: scoreCandidate(s, queryNorm, { isPhysicsHub: true }) }))
        .sort((a, b) => b._s - a._s);
      const subRes = await fetchHtmlForSearch(rankedSubs[0].url);
      const nested = parseSearchHtmlForSite('loigiaihay', subRes.html, subRes.finalUrl);
      pushItems(nested.directExams, true);
    }
  } else if (siteId === 'hoc247') {
    const g = ['8', '9', '10', '11', '12'].includes(grades[0]) ? grades[0] : '12';
    const hub = `https://hoc247.net/nhom-de-thi-kiem-tra/lop-${g}/vat-ly/`;
    const { html, finalUrl } = await fetchHtmlForSearch(hub);
    const { directExams, sets } = parseSearchHtmlForSite('hoc247', html, finalUrl);
    pushItems(directExams, true);
    if (sets.length > 0) {
      const rankedSets = sets
        .map((s) => ({ ...s, _s: scoreCandidate(s, queryNorm, { isPhysicsHub: true }) }))
        .sort((a, b) => b._s - a._s);
      const setRes = await fetchHtmlForSearch(rankedSets[0].url);
      const nested = parseSearchHtmlForSite('hoc247', setRes.html, setRes.finalUrl);
      pushItems(nested.directExams, true);
    }
  } else if (siteId === 'tuyensinh247') {
    const target = grades.some((g) => g === '10' || g === '9')
      ? 'https://thi.tuyensinh247.com/vao-lop-10-c29.html'
      : 'https://thi.tuyensinh247.com/de-thi-thu-thpt-quoc-gia-mon-ly-e483.html';
    const { html, finalUrl } = await fetchHtmlForSearch(target);
    pushItems(parseSearchHtmlForSite('tuyensinh247', html, finalUrl), true);
  }

  collected.sort((a, b) => b.score - a.score);
  const top = collected.slice(0, 8);
  return {
    siteId,
    name: siteMeta.name,
    ok: true,
    count: top.length,
    note: top.length ? '' : 'Không thấy bài phù hợp từ khóa trên danh mục này.',
    items: top
  };
}

/**
 * Searches multiple curated Vietnamese exam sites politely with bounded concurrency.
 */
export async function searchExamSources({ query, sites } = {}) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    const err = new Error('Vui lòng nhập từ khóa tìm kiếm đề (VD: "đề thi thử vật lý 12").');
    err.status = 400;
    throw err;
  }

  const queryNorm = normalizeViText(cleanQuery);
  const grades = detectGradeTokens(queryNorm);

  const requestedIds = Array.isArray(sites) && sites.length
    ? sites.map((s) => String(s || '').trim()).filter(Boolean)
    : EXAM_SOURCE_SITES.filter((s) => s.defaultChecked).map((s) => s.id);
  const uniqueIds = [...new Set(requestedIds)].slice(0, 7);

  const CONCURRENCY = 3;
  const siteResults = new Array(uniqueIds.length);
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueIds.length) {
      const idx = cursor++;
      const siteId = uniqueIds[idx];
      try {
        siteResults[idx] = await searchSingleSite(siteId, cleanQuery, queryNorm, grades);
      } catch (err) {
        const siteMeta = EXAM_SOURCE_SITES.find((s) => s.id === siteId);
        siteResults[idx] = {
          siteId,
          name: siteMeta?.name || siteId,
          ok: false,
          count: 0,
          note: err?.message || 'Lỗi kết nối nguồn.',
          items: []
        };
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, uniqueIds.length) }, () => worker()));

  const merged = [];
  const siteStatuses = [];
  const perSiteLimit = uniqueIds.length >= 3 ? 6 : 10;
  for (const r of siteResults) {
    if (!r) continue;
    siteStatuses.push({
      siteId: r.siteId,
      name: r.name,
      ok: r.ok,
      count: r.count,
      note: r.note
    });
    for (const item of r.items.slice(0, perSiteLimit)) {
      merged.push(item);
    }
  }

  merged.sort((a, b) => b.score - a.score);
  return {
    query: cleanQuery,
    results: merged.slice(0, 40),
    siteStatuses
  };
}
