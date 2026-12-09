import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPage, allocate, schemaTypesFromHtml, PAGE_TYPES, MIX } from '../src/classify.js';
import { urlFromFilename, parseCrawlerCsv, mergeMeta } from '../src/ingest/screamingfrog.js';
import { dedupe } from '../src/dedupe.js';
import { parseLlmPrompts, buildUserPrompt, sourceFor, generateAll, pageLabel } from '../src/generate.js';
import { parseSitemapXml, extractLinks, proxied } from '../src/ingest/crawler.js';
import { extractFromHtml, extractFromMarkdown } from '../src/ingest/extract.js';
import { toCsv } from '../src/export.js';
import { parseSeeds, matchSeedsToPages } from '../src/enrich/seeds.js';
import { parseSerpItems } from '../src/enrich/dataforseo.js';
import { parseSerpApi } from '../src/enrich/serpapi.js';
import { JobQueue } from '../src/queue.js';
import { parseCsv } from '../src/util.js';

test('classifies many page types, not just blogs', () => {
  const c = (url, extra = {}) => classifyPage({ url, title: '', h1: '', text: '', ...extra });
  assert.equal(c('https://s.com/products/trail-shoe', { text: 'Add to cart free shipping' }), 'product');
  assert.equal(c('https://s.com/collections/running-shoes'), 'collection-category');
  assert.equal(c('https://s.com/services/seo-audit', { text: 'Request a quote' }), 'service');
  assert.equal(c('https://s.com/pricing'), 'pricing');
  assert.equal(c('https://s.com/locations/austin'), 'local-location');
  assert.equal(c('https://s.com/case-studies/acme'), 'case-study');
  assert.equal(c('https://s.com/docs/api/auth'), 'docs-support');
  assert.equal(c('https://s.com/blog/what-we-learned'), 'blog-article');
  assert.equal(c('https://s.com/'), 'landing-home');
  assert.equal(c('https://s.com/x', { schemaTypes: ['Product'] }), 'product');
  assert.equal(c('https://s.com/zzz'), 'other');
});

test('every page type has a mix and allocate sums to n', () => {
  for (const t of PAGE_TYPES) {
    assert.ok(MIX[t], t);
    const a = allocate(t, 9); assert.equal(Object.values(a).reduce((x, y) => x + y, 0), 9);
  }
  assert.equal(allocate('product', 6, ['pricing-cost'])['pricing-cost'], undefined);
});

test('schema types from JSON-LD', () => {
  const h = '<script type="application/ld+json">{"@graph":[{"@type":"Product"},{"@type":["Offer","Thing"]}]}</script>';
  assert.deepEqual(schemaTypesFromHtml(h).sort(), ['Offer', 'Product', 'Thing']);
});

test('screaming frog filename -> url', () => {
  assert.equal(urlFromFilename('https_www.example.com_blog_post.txt'), 'https://www.example.com/blog/post');
  assert.equal(urlFromFilename('https_example.com.txt'), 'https://example.com/');
});

test('crawler csv: maps columns, drops non-200 and non-indexable', () => {
  const csv = 'Address,Status Code,Indexability,Title 1,H1-1,Meta Description 1\nhttps://a.com/x,200,Indexable,T,H,M\nhttps://a.com/y,404,Indexable,,,\nhttps://a.com/z,200,Non-Indexable,,,';
  const r = parseCrawlerCsv(csv); assert.equal(r.length, 1); assert.equal(r[0].h1, 'H');
  assert.throws(() => parseCrawlerCsv('foo,bar\n1,2'));
  const m = mergeMeta([{ url: 'https://a.com/x', title: '', h1: '', metaDescription: '', text: 't' }], r); assert.equal(m[0].title, 'T');
});

test('dedupe: exact, fuzzy, title', () => {
  const p = (prompt, title = '') => ({ prompt, url: 'u', title });
  const { prompts, stats } = dedupe([p('Best running shoes for flat feet?'), p('best running shoes for flat feet'), p('Best running shoes for flat feet today'), p('How to pick trail gear', 'How to pick trail gear'), p('Is Pilates good for back pain')]);
  assert.equal(prompts.length, 2); assert.equal(stats.exact, 1); assert.equal(stats.fuzzy, 1); assert.equal(stats.title, 1);
});

test('llm output parsing tolerates fences and bad types', () => {
  const r = parseLlmPrompts('```json\n[{"prompt":"What is the best CRM for a 5 person agency?","type":"recommendation"},{"prompt":"x","type":"q"},{"prompt":"Compare two CRMs for agencies please","type":"weird"}]\n```');
  assert.equal(r.length, 2); assert.equal(r[1].type, 'question');
});

test('prompt builder includes page-type guidance and enrichment', () => {
  const u = buildUserPrompt({ url: 'https://s.com/p/a', title: 'T', h1: 'H', text: 'body' }, 'product', { recommendation: 2 }, { queries: ['q1'], paa: ['p1'] });
  assert.match(u, /single product page/); assert.match(u, /q1/); assert.match(u, /2 x recommendation/);
  assert.equal(sourceFor({ queries: ['a'] }), 'GSC'); assert.equal(sourceFor({}), 'Content');
});

test('generateAll end-to-end with a stubbed LLM', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify([
    { prompt: 'What is the best trail running shoe for wide feet under $150?', type: 'recommendation' },
    { prompt: 'How does this trail shoe compare to Hoka Speedgoat for rocky terrain?', type: 'comparison' }]) } }] }) });
  try {
    const res = await generateAll([{ url: 'https://s.com/products/a', title: 'Trail', h1: 'Trail', text: 'x'.repeat(2000) }],
      { llm: { provider: 'openai', model: 'm', apiKey: 'k' }, maxPerUrl: 5 });
    assert.equal(res.prompts.length, 2); assert.equal(res.prompts[0].pageType, 'product'); assert.equal(res.failed.length, 0);
  } finally { globalThis.fetch = realFetch; }
});

test('sitemap, links, proxy url, extraction', () => {
  assert.deepEqual(parseSitemapXml('<sitemapindex><sitemap><loc>https://a.com/s1.xml</loc></sitemap></sitemapindex>'), { isIndex: true, locs: ['https://a.com/s1.xml'] });
  assert.deepEqual(extractLinks('<a href="/a#x">1</a><a href="https://other.com/">2</a><a href="/i.png">3</a>', 'https://a.com/'), ['https://a.com/a']);
  assert.equal(proxied('https://a.com/x', 'https://p.dev'), 'https://p.dev?url=https%3A%2F%2Fa.com%2Fx');
  const e = extractFromHtml('<title>T</title><meta name="description" content="D"><nav>menu</nav><h1>Hi</h1><p>Body &amp; text</p><script>x()</script>');
  assert.equal(e.title, 'T'); assert.equal(e.h1, 'Hi'); assert.equal(e.metaDescription, 'D'); assert.match(e.text, /Body & text/); assert.doesNotMatch(e.text, /menu|x\(\)/);
  assert.equal(extractFromMarkdown('# Title\n\nSome [link](http://x) text').h1, 'Title');
});

test('csv export round trip and seeds', () => {
  const csv = toCsv([{ prompt: 'a, "b"', url: 'u', pageType: 'p', type: 't', source: 's', keyword: 'k' }]);
  assert.deepEqual(parseCsv(csv)[1], ['a, "b"', 'u', 'p', 't', 's', 'k']);
  const seeds = parseSeeds('- how to choose a standing desk?\nbest ergonomic chair');
  assert.equal(seeds[0].isQuestion, true);
  const m = matchSeedsToPages(seeds, [{ url: 'https://s.com/desks', title: 'Standing desks', h1: '', text: 'choose standing desk height' }, { url: 'https://s.com/chairs', title: 'Ergonomic chairs', h1: '', text: 'ergonomic chair lumbar' }]);
  assert.equal(m.get('https://s.com/desks').length, 1); assert.equal(m.get('https://s.com/chairs').length, 1);
});

test('serp parsers', () => {
  assert.deepEqual(parseSerpItems([{ type: 'people_also_ask', items: [{ title: 'Q?' }] }, { type: 'ai_overview', text: 'AI' }]), { paa: ['Q?'], aiOverview: ['AI'] });
  assert.deepEqual(parseSerpApi({ related_questions: [{ question: 'Q?' }] }), { paa: ['Q?'], aiOverview: [] });
});

test('queue retries 429 with backoff then succeeds; non-retryable fails fast', async () => {
  const q = new JobQueue({ concurrency: 2, retries: 2, baseDelay: 5 }); let n = 0;
  const r = await q.run(['a', 'b'], async (x) => { if (x === 'a' && n++ < 1) { const e = new Error('rl'); e.status = 429; throw e; } if (x === 'b') { const e = new Error('bad'); e.status = 400; throw e; } return x; });
  assert.equal(q.stats.done, 1); assert.equal(q.stats.failed, 1); assert.equal(q.stats.retried, 1); assert.equal(r.length, 2);
});

test('demo provider returns parseable prompts for requested counts', async () => {
  const { complete } = await import('../src/llm/providers.js');
  const raw = await complete({ provider: 'demo', user: 'TOPIC: Trail Shoes\nGenerate exactly: 2 x recommendation, 1 x pricing-cost.' });
  const r = parseLlmPrompts(raw); assert.equal(r.length, 3); assert.equal(r[2].type, 'pricing-cost');
});

test('pageLabel falls back from H1 to first line to URL slug', () => {
  assert.equal(pageLabel({ h1: 'H', title: 'T', text: '', url: 'https://a.com/x' }), 'H');
  assert.equal(pageLabel({ text: 'Apex Trail Shoe. Add to cart.', url: 'https://a.com/x' }), 'Apex Trail Shoe');
  assert.equal(pageLabel({ text: '', url: 'https://a.com/products/apex-trail-shoe' }), 'apex trail shoe');
});

test('crawler reports a clear error instead of silently returning 0 pages', async () => {
  const { crawlSite, fetchText } = await import('../src/ingest/crawler.js');
  const real = globalThis.fetch; globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  try {
    const errs = []; const pages = await crawlSite('https://a.com/', { maxPages: 2, onError: (e) => errs.push(e) });
    assert.equal(pages.length, 0); assert.match(errs[0], /CORS/);
    await assert.rejects(fetchText('https://a.com', { proxy: 'https://p.dev' }), /Proxy request failed/);
  } finally { globalThis.fetch = real; }
});

test('free pollinations provider posts OpenAI-style body and parses reply', async () => {
  const { complete } = await import('../src/llm/providers.js');
  const real = globalThis.fetch; let seen;
  globalThis.fetch = async (u, o) => { seen = { u, b: JSON.parse(o.body) }; return { ok: true, json: async () => ({ choices: [{ message: { content: '[]' } }] }) }; };
  try { assert.equal(await complete({ provider: 'pollinations', model: 'openai', system: 's', user: 'u' }), '[]'); assert.match(seen.u, /pollinations/); assert.equal(seen.b.messages.length, 2); }
  finally { globalThis.fetch = real; }
});
