// DataForSEO live SERP: PAA + AI Overview. Needs login/password (Basic auth). Calls go from the browser.
// DataForSEO does not send CORS headers on all endpoints; if blocked, route via your proxy (settings > proxy).
import { proxied } from '../ingest/crawler.js';

export async function serpFor(keyword, { login, password, location = 2840, language = 'en', proxy = '' }) {
  const url = proxied('https://api.dataforseo.com/v3/serp/google/organic/live/advanced', proxy);
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Basic ${btoa(`${login}:${password}`)}`, 'content-type': 'application/json' },
    body: JSON.stringify([{ keyword, location_code: location, language_code: language, load_async_ai_overview: true, people_also_ask_click_depth: 1 }]),
  });
  if (!res.ok) { const e = new Error(`DataForSEO ${res.status}`); e.status = res.status; throw e; }
  const items = (await res.json()).tasks?.[0]?.result?.[0]?.items || [];
  return parseSerpItems(items);
}

export function parseSerpItems(items) {
  const paa = []; const ai = [];
  for (const it of items) {
    if (it.type === 'people_also_ask') for (const q of it.items || []) if (q.title) paa.push(q.title);
    if (it.type === 'ai_overview') {
      const t = it.text || (it.items || []).map((x) => x.text).filter(Boolean).join(' ');
      if (t) ai.push(t);
    }
  }
  return { paa, aiOverview: ai };
}
