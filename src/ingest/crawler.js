// Built-in sitemap + link crawler and "paste URLs" fetcher.
// Browsers block cross-origin reads, so requests go through a CORS proxy (see /proxy/worker.js).
import { normUrl, sleep } from '../util.js';
import { extractFromHtml } from './extract.js';
import { schemaTypesFromHtml } from '../classify.js';

export function proxied(url, proxy) {
  if (!proxy) return url;
  return proxy.includes('{url}') ? proxy.replace('{url}', encodeURIComponent(url)) : `${proxy}${proxy.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`;
}

export async function fetchText(url, { proxy = '', signal } = {}) {
  let res;
  try { res = await fetch(proxied(url, proxy), { signal }); }
  catch (e) {
    // A network-level TypeError from a browser nearly always means CORS (no proxy) or a dead proxy.
    throw new Error(proxy ? `Proxy request failed for ${url} (proxy down or blocked?)` : `Blocked by the browser (CORS) for ${url} - enable a CORS proxy`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

export function parseSitemapXml(xml) {
  const locs = [...String(xml).matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1].trim());
  const isIndex = /<sitemapindex/i.test(xml);
  return { isIndex, locs };
}

export async function discoverSitemapUrls(site, opts = {}, limit = 200) {
  const origin = new URL(site).origin;
  let queue = [`${origin}/sitemap.xml`];
  try {
    const robots = await fetchText(`${origin}/robots.txt`, opts);
    for (const m of robots.matchAll(/^sitemap:\s*(\S+)/gim)) queue.unshift(m[1]);
  } catch { /* robots optional */ }
  const seen = new Set(); const pages = new Set();
  while (queue.length && pages.size < limit) {
    const sm = queue.shift();
    if (seen.has(sm)) continue; seen.add(sm);
    try {
      const { isIndex, locs } = parseSitemapXml(await fetchText(sm, opts));
      if (isIndex) queue.push(...locs); else locs.forEach((l) => pages.add(normUrl(l)));
    } catch (e) { opts.onError?.(e.message); }
  }
  return [...pages].slice(0, limit);
}

export function extractLinks(html, baseUrl) {
  const base = new URL(baseUrl); const out = new Set();
  for (const m of String(html).matchAll(/<a\s[^>]*href=["']([^"']+)["']/gi)) {
    try {
      const u = new URL(m[1], base);
      if (u.host !== base.host || !/^https?:$/.test(u.protocol)) continue;
      if (/\.(jpg|jpeg|png|gif|svg|webp|pdf|zip|css|js|xml|ico|mp4|woff2?)$/i.test(u.pathname)) continue;
      out.add(normUrl(u.href));
    } catch { /* ignore */ }
  }
  return [...out];
}

/** Fetch a list of URLs and return pages. onProgress({done,total,url,error}) */
export async function fetchPages(urls, { proxy = '', concurrency = 4, onProgress = () => {}, signal } = {}) {
  const pages = []; let i = 0; let done = 0;
  async function worker() {
    while (i < urls.length) {
      const url = urls[i++];
      try {
        const html = await fetchText(url, { proxy, signal });
        const ex = extractFromHtml(html);
        if (ex.text.length > 80) pages.push({ url: normUrl(url), ...ex, schemaTypes: schemaTypesFromHtml(html), origin: 'fetch' });
        onProgress({ done: ++done, total: urls.length, url });
      } catch (e) { onProgress({ done: ++done, total: urls.length, url, error: e.message }); }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return pages;
}

/** Crawl: sitemap first, falling back to breadth-first link following from the start page. */
export async function crawlSite(start, { proxy = '', maxPages = 50, onProgress = () => {}, onError = () => {}, signal, useSitemap = true } = {}) {
  let urls = useSitemap ? await discoverSitemapUrls(start, { proxy, signal, onError }, maxPages) : [];
  if (!urls.length) {
    const seen = new Set([normUrl(start)]); const q = [normUrl(start)]; urls = [];
    while (q.length && urls.length < maxPages) {
      const u = q.shift(); urls.push(u);
      try {
        const html = await fetchText(u, { proxy, signal });
        for (const l of extractLinks(html, u)) if (!seen.has(l)) { seen.add(l); q.push(l); }
      } catch (e) { onError(e.message); }
      await sleep(50);
    }
  }
  return fetchPages(urls.slice(0, maxPages), { proxy, onProgress: (p) => { if (p.error) onError(p.error); onProgress(p); }, signal });
}
