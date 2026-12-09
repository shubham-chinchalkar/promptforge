// SerpAPI alternative: related questions (PAA) + AI Overview. Requires proxy (no CORS).
import { proxied } from '../ingest/crawler.js';

export async function serpApiFor(keyword, { apiKey, proxy = '', gl = 'us', hl = 'en' }) {
  const u = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(keyword)}&gl=${gl}&hl=${hl}&api_key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(proxied(u, proxy));
  if (!res.ok) { const e = new Error(`SerpAPI ${res.status}`); e.status = res.status; throw e; }
  return parseSerpApi(await res.json());
}

export function parseSerpApi(j) {
  const paa = (j.related_questions || []).map((q) => q.question).filter(Boolean);
  const ai = j.ai_overview?.text_blocks ? [j.ai_overview.text_blocks.map((b) => b.snippet || '').join(' ').trim()].filter(Boolean) : [];
  return { paa, aiOverview: ai };
}
