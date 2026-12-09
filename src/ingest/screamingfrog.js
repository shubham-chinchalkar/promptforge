// Screaming Frog "Bulk Export > Web > All Page Text" (one .txt per URL) + standard internal export.
import { parseCsv, normUrl } from '../util.js';

/** Rebuild a URL from an SF all_page_text filename. e.g. https_example.com_blog_post.txt */
export function urlFromFilename(name, baseHost = '') {
  let n = String(name).replace(/^.*[\\/]/, '').replace(/\.txt$/i, '');
  const m = n.match(/^(https?)_(.+)$/i);
  if (m) {
    const rest = m[2];
    const idx = rest.indexOf('_');
    const host = idx === -1 ? rest : rest.slice(0, idx);
    const path = idx === -1 ? '' : rest.slice(idx).replace(/_/g, '/');
    return normUrl(`${m[1].toLowerCase()}://${host}${path}`);
  }
  if (baseHost) return normUrl(`https://${baseHost}/${n.replace(/_/g, '/')}`);
  return n;
}

/** files: [{name, text}] -> pages */
export function pagesFromSfText(files) {
  return files.filter((f) => /\.txt$/i.test(f.name)).map((f) => ({
    url: urlFromFilename(f.name), title: '', h1: '', metaDescription: '', text: f.text.trim(), origin: 'screaming-frog',
  }));
}

const COLS = {
  url: ['address', 'url', 'page', 'page url', 'landing page', 'source url', 'current url'],
  title: ['title 1', 'page title', 'title', 'meta title'],
  h1: ['h1-1', 'h1', 'h1 1', 'heading 1'],
  meta: ['meta description 1', 'meta description', 'description'],
  status: ['status code', 'status', 'http status code'],
  indexability: ['indexability'],
};
const find = (header, keys) => {
  const low = header.map((h) => h.trim().toLowerCase());
  for (const k of keys) { const i = low.indexOf(k); if (i >= 0) return i; }
  return -1;
};

/**
 * Parse any crawler CSV (Screaming Frog internal_all, Sitebulb, Ahrefs Site Audit, Semrush, generic).
 * Auto-maps URL / title / H1 / meta columns by header name. Drops non-200 and non-indexable rows when present.
 */
export function parseCrawlerCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const header = rows[0];
  const ci = Object.fromEntries(Object.entries(COLS).map(([k, v]) => [k, find(header, v)]));
  if (ci.url < 0) throw new Error('No URL column found (expected Address / URL / Page).');
  const out = [];
  for (const r of rows.slice(1)) {
    const url = (r[ci.url] || '').trim();
    if (!/^https?:\/\//i.test(url)) continue;
    if (ci.status >= 0 && r[ci.status] && !/^2\d\d$/.test(r[ci.status].trim())) continue;
    if (ci.indexability >= 0 && /non-indexable/i.test(r[ci.indexability] || '')) continue;
    out.push({
      url: normUrl(url),
      title: ci.title >= 0 ? r[ci.title] || '' : '',
      h1: ci.h1 >= 0 ? r[ci.h1] || '' : '',
      metaDescription: ci.meta >= 0 ? r[ci.meta] || '' : '',
      text: '', origin: 'csv',
    });
  }
  return out;
}

/** Merge structured metadata onto pages that came from text exports. */
export function mergeMeta(pages, metaRows) {
  const m = new Map(metaRows.map((r) => [normUrl(r.url), r]));
  return pages.map((p) => {
    const r = m.get(normUrl(p.url));
    return r ? { ...p, title: p.title || r.title, h1: p.h1 || r.h1, metaDescription: p.metaDescription || r.metaDescription } : p;
  });
}
