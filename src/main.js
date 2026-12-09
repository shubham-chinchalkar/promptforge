import { PROVIDERS } from './llm/providers.js';
import { PAGE_TYPES, PROMPT_TYPES, classifyPage } from './classify.js';
import { pagesFromSfText, parseCrawlerCsv, mergeMeta } from './ingest/screamingfrog.js';
import { fetchPages, crawlSite } from './ingest/crawler.js';
import { extractAuto } from './ingest/extract.js';
import { parseSeeds, matchSeedsToPages } from './enrich/seeds.js';
import * as gsc from './enrich/gsc.js';
import { serpFor } from './enrich/dataforseo.js';
import { serpApiFor } from './enrich/serpapi.js';
import { generateAll } from './generate.js';
import { toCsv, toPlainList, toXlsxBlob, download } from './export.js';
import { save, load } from './storage.js';
import { normUrl } from './util.js';

const $ = (id) => document.getElementById(id);
const S = { pages: [], overrides: {}, prompts: [], gscData: new Map(), gscToken: null, queue: null };

// ---------- source tabs ----------
$('srcTabs').onclick = (e) => {
  const t = e.target.dataset.t; if (!t) return;
  document.querySelectorAll('#srcTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  document.querySelectorAll('.pane').forEach((p) => (p.hidden = p.dataset.p !== t));
};
const status = (m) => ($('srcStatus').textContent = m);
const proxy = () => $('proxy').value.trim() || ($('pubProxy').checked ? 'https://api.allorigins.win/raw' : '');
const firstErr = (arr) => (arr.length ? ` First problem: ${arr[0]}` : '');
function addPages(list) {
  const m = new Map(S.pages.map((p) => [p.url, p]));
  for (const p of list) { const prev = m.get(p.url); m.set(p.url, prev ? { ...prev, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v && v.length !== 0)) } : p); }
  S.pages = [...m.values()]; renderPages(); save('pages', S.pages).catch(() => {});
}
const readFiles = (files) => Promise.all([...files].map(async (f) => ({ name: f.webkitRelativePath || f.name, text: await f.text() })));

$('sfFiles').onchange = async (e) => {
  let pages = pagesFromSfText(await readFiles(e.target.files));
  const meta = $('sfMeta').files[0]; if (meta) pages = mergeMeta(pages, parseCrawlerCsv(await meta.text()));
  addPages(pages); status(`${pages.length} pages loaded from Screaming Frog text export.`);
};
$('sfMeta').onchange = async (e) => {
  const rows = parseCrawlerCsv(await e.target.files[0].text()); S.pages = mergeMeta(S.pages, rows); renderPages(); status(`Merged metadata for ${rows.length} rows.`);
};
$('csvFile').onchange = async (e) => {
  try {
    const rows = parseCrawlerCsv(await e.target.files[0].text()); addPages(rows); status(`${rows.length} URLs imported.`);
    if ($('csvFetch').checked && rows.length) { status('Fetching page text…'); const got = await fetchPages(rows.map((r) => r.url), { proxy: proxy(), onProgress: (p) => status(`Fetching ${p.done}/${p.total}${p.error ? ' (some failed – check proxy)' : ''}`) }); addPages(got); status(`Fetched text for ${got.length}/${rows.length} pages.`); }
  } catch (err) { status(err.message); }
};
$('fetchUrls').onclick = async () => {
  const urls = $('urlList').value.split('\n').map((s) => s.trim()).filter(Boolean);
  const errs = [];
  const got = await fetchPages(urls, { proxy: proxy(), onProgress: (p) => { if (p.error) errs.push(p.error); status(`Fetching ${p.done}/${p.total}`); } });
  addPages(got); status(`Fetched ${got.length}/${urls.length} pages.${firstErr(errs)}`);
};
$('crawlGo').onclick = async () => {
  const errs = [];
  status('Crawling…');
  try {
    const got = await crawlSite($('crawlStart').value.trim(), { proxy: proxy(), maxPages: +$('crawlMax').value, useSitemap: $('useSitemap').checked, onError: (e) => errs.push(e), onProgress: (p) => status(`Crawled ${p.done}/${p.total}`) });
    addPages(got); status(`Crawled ${got.length} pages.${got.length ? '' : firstErr(errs) || ' Nothing found.'}`);
  } catch (e) { status(`Crawl failed: ${e.message}`); }
};
$('rawFiles').onchange = async (e) => {
  const fs = await readFiles(e.target.files);
  addPages(fs.map((f) => ({ url: f.name, ...extractAuto(f.text, f.name), origin: 'file' }))); status(`${fs.length} files added.`);
};
$('addPaste').onclick = () => {
  const text = $('pasteText').value; if (!text.trim()) return;
  addPages([{ url: $('pasteUrl').value.trim() || `pasted-${S.pages.length + 1}`, ...extractAuto(text), origin: 'paste' }]); $('pasteText').value = ''; status('Page added.');
};

// ---------- pages table ----------
function renderPages() {
  $('pageCount').textContent = `(${S.pages.length})`;
  $('pagesTbl').tBodies[0].innerHTML = S.pages.map((p, i) => {
    const t = S.overrides[p.url] || classifyPage(p);
    return `<tr><td title="${esc(p.title)}">${esc(p.url)}</td><td><select data-i="${i}">${PAGE_TYPES.map((x) => `<option ${x === t ? 'selected' : ''}>${x}</option>`).join('')}</select></td><td>${p.text.length}</td><td><button data-x="${i}">✕</button></td></tr>`;
  }).join('');
}
$('pagesTbl').onchange = (e) => { if (e.target.dataset.i) S.overrides[S.pages[e.target.dataset.i].url] = e.target.value; };
$('pagesTbl').onclick = (e) => { if (e.target.dataset.x) { S.pages.splice(+e.target.dataset.x, 1); renderPages(); } };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- LLM config ----------
$('provider').innerHTML = Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
function syncProvider() {
  const p = PROVIDERS[$('provider').value];
  $('modelList').innerHTML = p.models.map((m) => `<option>${m}</option>`).join(''); $('model').value = p.models[0];
  $('keyWrap').hidden = !p.needsKey; $('ollamaWrap').hidden = $('provider').value !== 'ollama';
}
$('provider').onchange = syncProvider; syncProvider();
$('apiKey').value = sessionStorage.getItem('pf_key') || ''; $('apiKey').oninput = () => sessionStorage.setItem('pf_key', $('apiKey').value);

// ---------- GSC ----------
$('gscSignIn').onclick = async () => {
  try { S.gscToken = await gsc.signIn($('gscClient').value.trim()); const sites = await gsc.listSites(S.gscToken); $('gscSite').innerHTML = sites.map((s) => `<option>${esc(s)}</option>`).join(''); $('gscStatus').textContent = `Signed in. ${sites.length} properties.`; }
  catch (e) { $('gscStatus').textContent = e.message; }
};
$('gscPull').onclick = async () => {
  try { S.gscData = await gsc.topQueriesByPage(S.gscToken, $('gscSite').value, +$('gscDays').value); $('gscStatus').textContent = `Queries for ${S.gscData.size} URLs.`; }
  catch (e) { $('gscStatus').textContent = e.message; }
};

// ---------- generate ----------
$('excl').innerHTML = PROMPT_TYPES.map((t) => `<label><input type="checkbox" value="${t}" checked> ${t}</label>`).join('');
$('maxPer').oninput = () => ($('maxPerVal').textContent = $('maxPer').value);

async function buildContext() {
  const ctx = new Map(); const seedMap = matchSeedsToPages(parseSeeds($('seeds').value), S.pages);
  for (const p of S.pages) {
    const g = S.gscData.get(p.url) || S.gscData.get(p.url + '/') || [...S.gscData].find(([k]) => normUrl(k) === p.url)?.[1];
    ctx.set(p.url, { queries: g?.map((x) => x.query).slice(0, 6), seeds: seedMap.get(p.url)?.map((s) => s.text) });
  }
  const login = $('serpLogin').value.trim();
  if (login) {
    const svc = $('serpSvc').value;
    await Promise.all(S.pages.slice(0, 200).map(async (p) => {
      const c = ctx.get(p.url); const kw = c.queries?.[0] || p.h1 || p.title; if (!kw) return;
      try {
        const r = svc === 'dfs' ? await serpFor(kw, { login, password: $('serpPass').value, proxy: proxy() }) : await serpApiFor(kw, { apiKey: login, proxy: proxy() });
        c.paa = r.paa.slice(0, 6); c.aiOverview = r.aiOverview[0];
      } catch { /* enrichment is best-effort */ }
    }));
  }
  return ctx;
}

$('go').onclick = async () => {
  if (!S.pages.length) return alert('Add some pages first.');
  const provider = $('provider').value;
  if (provider === 'pollinations') $('queue').textContent = 'Free endpoint is rate limited: expect roughly one page every 10-20 s. Leave this tab open.';
  if (PROVIDERS[provider].needsKey && !$('apiKey').value) return alert('Enter an API key.');
  $('go').disabled = true; $('stop').hidden = false;
  const exclude = [...document.querySelectorAll('#excl input:not(:checked)')].map((i) => i.value);
  try {
    const context = await buildContext();
    const res = await generateAll(S.pages, {
      llm: { provider, model: $('model').value, apiKey: $('apiKey').value, ollamaUrl: $('ollamaUrl').value },
      maxPerUrl: +$('maxPer').value, exclude, context, pageTypeOverrides: S.overrides, concurrency: +$('conc').value,
      queueRef: (q) => (S.queue = q),
      onQueue: (s) => ($('queue').innerHTML = `<span>queued <b>${s.queued}</b></span><span>running <b>${s.running}</b></span><span>done <b>${s.done}</b></span><span class="f">failed <b>${s.failed}</b></span><span>retries <b>${s.retried}</b></span>`),
    });
    S.prompts = res.prompts; save('prompts', S.prompts).catch(() => {}); renderPrompts();
    if (res.failed.length) $('queue').insertAdjacentHTML('beforeend', `<div class="f">Failed: ${res.failed.slice(0, 3).map((f) => esc(f.error)).join(' | ')}</div>`);
  } finally { $('go').disabled = false; $('stop').hidden = true; }
};
$('stop').onclick = () => S.queue?.cancel();

// ---------- results ----------
const F = { fUrl: 'url', fPage: 'pageType', fType: 'type', fSrc: 'source' };
function fillFilters() {
  for (const [id, k] of Object.entries(F)) { const cur = $(id).value; const first = $(id).options[0].outerHTML;
    $(id).innerHTML = first + [...new Set(S.prompts.map((p) => p[k]))].filter(Boolean).map((v) => `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join(''); }
}
const filtered = () => S.prompts.filter((p) => Object.entries(F).every(([id, k]) => !$(id).value || p[k] === $(id).value));
function renderPrompts() {
  fillFilters(); const rows = filtered(); $('rowCount').textContent = `(${rows.length})`;
  $('promptTbl').tBodies[0].innerHTML = rows.map((r) => `<tr><td>${esc(r.prompt)}</td><td>${esc(r.url)}</td><td>${esc(r.pageType)}</td><td>${esc(r.type)}</td><td>${esc(r.source)}</td><td>${esc(r.keyword)}</td></tr>`).join('');
}
Object.keys(F).forEach((id) => ($(id).onchange = renderPrompts));
$('expCsv').onclick = () => download('prompts.csv', toCsv(filtered()));
$('expXlsx').onclick = async () => download('prompts.xlsx', await toXlsxBlob(filtered()));
$('copyAll').onclick = () => navigator.clipboard.writeText(toPlainList(filtered()));

// resume previous session
load('pages').then((p) => { if (p?.length) { S.pages = p; renderPages(); status(`Restored ${p.length} pages from your last session.`); } }).catch(() => {});
load('prompts').then((p) => { if (p?.length) { S.prompts = p; renderPrompts(); } }).catch(() => {});

// demo data
$('loadDemo').onclick = () => {
  const mk = (path, title, text) => ({ url: `https://www.trailco.example/${path}`, title, h1: title, metaDescription: '', text: (title + '. ' + text + ' ').repeat(6), origin: 'demo' });
  addPages([
    mk('products/apex-trail-shoe', 'Apex Trail Running Shoe', 'Add to cart. Free shipping. Rock plate, wide toe box, Vibram outsole.'),
    mk('collections/trail-running-shoes', 'Trail Running Shoes', 'Showing 24 products. Sort by price. Filter by cushioning and terrain.'),
    mk('services/gait-analysis', 'Gait Analysis Service', 'Book a free consultation. Our process: 3D scan, fitting, follow-up.'),
    mk('pricing', 'Pricing', 'Starter $19 per month billed annually. Compare plans.'),
    mk('locations/denver', 'Running Store in Denver', 'Visit us. Opening hours 9-7. Get directions.'),
    mk('blog/how-to-choose-trail-shoes', 'How to Choose Trail Running Shoes', 'Beginner guide: lugs, rock plates, drop and fit.'),
  ]);
  status('Demo pages loaded. Choose the “Demo (offline)” provider and hit Generate.');
};
