// Prompt generation orchestrator: per page -> classify -> allocate -> LLM -> parse -> tag -> dedupe.
import { classifyPage, allocate, PAGE_GUIDANCE, PROMPT_TYPES } from './classify.js';
import { complete } from './llm/providers.js';
import { JobQueue } from './queue.js';
import { dedupe } from './dedupe.js';
import { parseJsonLoose, truncate } from './util.js';

export const SYSTEM = `You write realistic prompts that real people type into AI assistants (ChatGPT, Perplexity, Gemini, Google AI Mode).
Rules:
- Natural language, first person where it fits, 8-30 words.
- Prompts must be answerable by an AI recommending or citing a page like the one provided.
- Never include the page's brand name, URL or "according to this page" in prompts, unless a prompt type explicitly requires a brand.
- Vary phrasing and specificity. No near-duplicates.
- Return ONLY a JSON array of objects: [{"prompt": string, "type": string}] where type is one of the requested types.`;

/** Best human label for a page: H1 > title > first text line > URL slug. SF text exports have no title/H1. */
export function pageLabel(page) {
  if (page.h1) return page.h1;
  if (page.title) return page.title;
  const first = (page.text || '').split(/\n|(?<=[.!?])\s/)[0].trim();
  if (first && first.length >= 4 && first.length <= 90) return first.replace(/[.:]$/, '');
  try { return decodeURIComponent(new URL(page.url).pathname.split('/').filter(Boolean).pop() || new URL(page.url).host).replace(/[-_]+/g, ' '); } catch { return page.url; }
}

export function buildUserPrompt(page, pageType, counts, context = {}) {
  const want = Object.entries(counts).filter(([, n]) => n > 0).map(([t, n]) => `${n} x ${t}`).join(', ');
  const lines = [
    `PAGE TYPE: ${pageType}`,
    `GUIDANCE: ${PAGE_GUIDANCE[pageType] || PAGE_GUIDANCE.other}`,
    `TOPIC: ${pageLabel(page)}`,
    `URL: ${page.url}`,
    page.title && `TITLE: ${page.title}`,
    page.h1 && `H1: ${page.h1}`,
    page.metaDescription && `META: ${page.metaDescription}`,
    context.queries?.length && `REAL SEARCH QUERIES FOR THIS PAGE (Google Search Console): ${context.queries.join(' | ')}`,
    context.paa?.length && `PEOPLE ALSO ASK: ${context.paa.join(' | ')}`,
    context.seeds?.length && `SEED KEYWORDS/QUESTIONS TO COVER: ${context.seeds.join(' | ')}`,
    context.aiOverview && `AI OVERVIEW SNIPPET FOR RELATED QUERY: ${truncate(context.aiOverview, 500)}`,
    `CONTENT:\n${truncate(page.text, context.maxChars || 5000)}`,
    `\nGenerate exactly: ${want}.`,
  ];
  return lines.filter(Boolean).join('\n');
}

/** Decide the provenance tag for a prompt given what context was supplied. */
export function sourceFor(context) {
  if (context.queries?.length) return 'GSC';
  if (context.aiOverview) return 'AI Overview';
  if (context.paa?.length) return 'PAA';
  if (context.seeds?.length) return 'Keyword';
  return 'Content';
}

export function parseLlmPrompts(raw, allowedTypes = PROMPT_TYPES) {
  const j = parseJsonLoose(raw);
  const arr = Array.isArray(j) ? j : Array.isArray(j?.prompts) ? j.prompts : [];
  return arr.map((x) => (typeof x === 'string' ? { prompt: x, type: 'question' } : x))
    .filter((x) => x && typeof x.prompt === 'string' && x.prompt.trim().length > 8)
    .map((x) => ({ prompt: x.prompt.trim(), type: allowedTypes.includes(x.type) ? x.type : 'question' }));
}

/**
 * @param pages  [{url,title,h1,metaDescription,text,schemaTypes?}]
 * @param opts   {llm:{provider,model,apiKey,ollamaUrl}, maxPerUrl, exclude, context: Map(url->{queries,paa,seeds,aiOverview}), pageTypeOverrides, onQueue, signal}
 */
export async function generateAll(pages, opts) {
  const { llm, maxPerUrl = 10, exclude = [], context = new Map(), onQueue, onResult } = opts;
  // The free anonymous endpoint is rate limited (~1 request / 15 s): go one at a time and back off hard.
  const free = llm.provider === 'pollinations';
  const concurrency = free ? 1 : (opts.concurrency ?? 3);
  const queue = new JobQueue({ concurrency, onUpdate: onQueue, ...(free ? { retries: 4, baseDelay: 8000 } : {}) });
  opts.queueRef?.(queue);
  const results = await queue.run(pages, async (page) => {
    const pageType = opts.pageTypeOverrides?.[page.url] || classifyPage(page);
    const ctx = context.get(page.url) || {};
    // scale prompt count with content depth, within the user's cap
    const n = Math.max(3, Math.min(maxPerUrl, Math.round(3 + page.text.length / 1200)));
    const counts = allocate(pageType, n, exclude);
    if (!Object.keys(counts).length) return [];
    const raw = await complete({ ...llm, system: SYSTEM, user: buildUserPrompt(page, pageType, counts, ctx), signal: opts.signal });
    const source = sourceFor(ctx);
    const keyword = ctx.queries?.[0] || ctx.seeds?.[0] || '';
    const rows = parseLlmPrompts(raw).filter((r) => !exclude.includes(r.type)).slice(0, n).map((r) => ({
      prompt: r.prompt, url: page.url, title: pageLabel(page), pageType, type: r.type, source, keyword,
    }));
    onResult?.(rows);
    return rows;
  });
  const all = results.flatMap((r) => r.value || []);
  const failed = results.filter((r) => r.error).map((r) => ({ url: r.item.url, error: r.error.message }));
  const { prompts, stats } = dedupe(all);
  return { prompts, dedupeStats: stats, failed };
}
