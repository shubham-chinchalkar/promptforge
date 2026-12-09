// Page-type detection for ANY website page (blog, product, service, collection, pricing, local, docs...).
// Detection uses URL/title/H1 + content signals + schema.org hints. The type drives the prompt mix
// and the instructions we give the LLM (see PAGE_GUIDANCE).
export const PAGE_TYPES = [
  'blog-article', 'faq-glossary', 'how-to-guide', 'comparison-review', 'product', 'collection-category',
  'service', 'pricing', 'local-location', 'case-study', 'docs-support', 'landing-home', 'about-company', 'other',
];

export const PROMPT_TYPES = [
  'question', 'comparison', 'recommendation', 'use-case', 'problem-solution', 'audience',
  'pricing-cost', 'alternatives', 'local-intent', 'how-to',
];

const q = 'question', cmp = 'comparison', rec = 'recommendation', uc = 'use-case', ps = 'problem-solution',
  aud = 'audience', pc = 'pricing-cost', alt = 'alternatives', loc = 'local-intent', ht = 'how-to';

export const MIX = {
  'blog-article':        { [q]: 3, [ps]: 2, [uc]: 1, [aud]: 1, [ht]: 1, [cmp]: 0.5, [rec]: 0.5 },
  'faq-glossary':        { [q]: 5, [ps]: 2, [uc]: 1, [aud]: 1, [cmp]: 0.5 },
  'how-to-guide':        { [ht]: 4, [ps]: 2, [q]: 2, [aud]: 1, [uc]: 1 },
  'comparison-review':   { [cmp]: 4, [rec]: 3, [alt]: 2, [q]: 1, [uc]: 1, [aud]: 1, [pc]: 1 },
  'product':             { [rec]: 3, [uc]: 3, [cmp]: 2, [alt]: 2, [pc]: 2, [aud]: 1, [q]: 1, [ps]: 1 },
  'collection-category': { [rec]: 4, [cmp]: 3, [aud]: 2, [uc]: 2, [pc]: 2, [alt]: 1, [q]: 1 },
  'service':             { [rec]: 3, [ps]: 3, [pc]: 2, [loc]: 2, [aud]: 2, [q]: 1, [cmp]: 1, [alt]: 1 },
  'pricing':             { [pc]: 4, [cmp]: 2, [alt]: 2, [rec]: 1, [q]: 1, [aud]: 1 },
  'local-location':      { [loc]: 5, [rec]: 2, [pc]: 1, [q]: 1, [aud]: 1 },
  'case-study':          { [ps]: 3, [uc]: 3, [aud]: 2, [rec]: 1, [q]: 1 },
  'docs-support':        { [ht]: 4, [q]: 3, [ps]: 3, [uc]: 1 },
  'landing-home':        { [rec]: 3, [ps]: 2, [aud]: 2, [cmp]: 1, [alt]: 1, [q]: 1, [loc]: 0.5 },
  'about-company':       { [q]: 3, [rec]: 2, [aud]: 1, [alt]: 1 },
  'other':               { [q]: 3, [uc]: 2, [rec]: 1, [ps]: 1, [aud]: 1 },
};

/** Extra steering sent to the LLM per page type so prompts match how people actually ask AI about this kind of page. */
export const PAGE_GUIDANCE = {
  'blog-article': 'Informational article. Write prompts a curious person would ask an AI assistant about the topic.',
  'faq-glossary': 'FAQ/glossary. Write direct definition and "what/why/how" questions.',
  'how-to-guide': 'Tutorial. Write step-oriented "how do I..." prompts and troubleshooting prompts.',
  'comparison-review': 'Comparison/review. Write "X vs Y", "best for...", and "is X worth it" prompts.',
  'product': 'A single product page. Write buying-intent prompts: best product for a need, product-vs-alternative, spec/fit/compatibility questions, price/value questions. Do NOT put the brand name in generic discovery prompts.',
  'collection-category': 'A product collection/category. Write "best [category] for [need]", buying-criteria, budget and shortlist prompts as a shopper would ask an AI.',
  'service': 'A service page. Write prompts from a buyer hunting for a provider: how to choose one, what it costs, what is included, who it is for, and "best [service] for [situation]".',
  'pricing': 'Pricing page. Write cost, plan-comparison, "is it worth it", free-tier and cheaper-alternative prompts.',
  'local-location': 'A local/location page. Write "near me"/in-city prompts and "best [service] in [place]" prompts.',
  'case-study': 'Case study. Write prompts from someone with the same problem seeking proven approaches/results.',
  'docs-support': 'Docs/support page. Write precise how-to and error/troubleshooting prompts users would give an AI.',
  'landing-home': 'Home/landing page. Write category-level discovery prompts: what the offering is, who needs it, how to pick one.',
  'about-company': 'Company/about page. Write prompts about reputation, what the company is known for, and trusted options in its niche.',
  other: 'General page. Write natural prompts a real user would ask an AI about this topic.',
};

const T = (re, s) => (re.test(s) ? 1 : 0);

export function classifyPage({ url = '', title = '', h1 = '', text = '', schemaTypes = [] }) {
  let path = ''; try { path = new URL(url).pathname.toLowerCase(); } catch { path = String(url).toLowerCase(); }
  const hay = `${path} ${title} ${h1}`.toLowerCase();
  const head = text.slice(0, 2000).toLowerCase();
  const sch = schemaTypes.join(' ').toLowerCase();
  const s = Object.fromEntries(PAGE_TYPES.map((t) => [t, 0]));

  // structured data is the strongest signal
  if (/\bproduct\b/.test(sch)) s.product += 6;
  if (/faqpage/.test(sch)) s['faq-glossary'] += 5;
  if (/howto/.test(sch)) s['how-to-guide'] += 5;
  if (/localbusiness|place/.test(sch)) s['local-location'] += 4;
  if (/service/.test(sch)) s.service += 4;
  if (/blogposting|article|newsarticle/.test(sch)) s['blog-article'] += 4;
  if (/itemlist|collectionpage/.test(sch)) s['collection-category'] += 4;

  // URL / title / h1
  s['faq-glossary'] += 3 * T(/faq|glossary|what-is|definition|frequently-asked/, hay);
  s['how-to-guide'] += 3 * T(/how-to|how to|tutorial|step-by-step|guide to/, hay);
  s['comparison-review'] += 3 * T(/\bvs\b|versus|compar|alternatives|review|best \w+|top \d+/, hay);
  s.product += 3 * T(/\/products?\/|\/p\/|\/item\/|\/dp\/|\/shop\/[^/]+\/[^/]+/, path);
  s['collection-category'] += 3 * T(/\/collections?\/|\/category\/|\/categories\/|\/c\/|\/shop\/?$|\/catalog/, path);
  s.service += 3 * T(/\/services?\/|\/solutions?\/|\/what-we-do|\/offerings?/, path);
  s.pricing += 4 * T(/pricing|plans|\/cost|packages|rates/, path);
  s['local-location'] += 3 * T(/\/locations?\/|\/near-me|\/areas?-we-serve|\/stores?\/|\/branches?\/| in [a-z]+(,| [a-z]{2}\b)/, hay);
  s['case-study'] += 4 * T(/case-stud|success-stor|customer-stor|\/customers?\//, path);
  s['docs-support'] += 4 * T(/\/docs?\/|\/help\/|\/support\/|\/kb\/|\/knowledge|\/developers?\/|\/api\//, path);
  s['about-company'] += 4 * T(/\/about|\/our-story|\/company|\/team\b/, path);
  s['blog-article'] += 3 * T(/\/blog\/|\/news\/|\/articles?\/|\/insights?\/|\/resources?\/|\/\d{4}\/\d{2}\//, path);
  if (path === '/' || path === '') s['landing-home'] += 5;
  s['landing-home'] += 2 * T(/\/lp\/|landing|\/get-started|\/lp-/, path);

  // content signals
  s.product += 2 * T(/add to cart|add to bag|in stock|sku|free shipping|buy now/, head);
  s['collection-category'] += 1 * T(/sort by|filter by|showing \d+/, head);
  s.service += 2 * T(/request a (quote|consultation)|book a (call|consultation|demo)|our process|free consultation/, head);
  s.pricing += 2 * T(/per month|\/mo\b|billed annually|per user/, head);
  s['local-location'] += 2 * T(/opening hours|get directions|visit us|serving the .* area/, head);
  s['faq-glossary'] += 2 * ((text.match(/\?/g) || []).length > 8 ? 1 : 0);
  s['case-study'] += 2 * T(/challenge.*(solution|results)|increased .* by \d+%/, head);

  const [best, score] = Object.entries(s).sort((a, b) => b[1] - a[1])[0];
  return score > 0 ? best : 'other';
}

/** Pull schema.org @type values out of raw HTML JSON-LD (used by the crawler/URL fetcher). */
export function schemaTypesFromHtml(html) {
  const out = new Set();
  for (const m of String(html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') { [].concat(n['@type'] || []).forEach((t) => out.add(String(t))); Object.values(n).forEach(walk); } };
      walk(JSON.parse(m[1]));
    } catch { /* ignore bad JSON-LD */ }
  }
  return [...out];
}

/** Turn mix weights into integer counts summing to n, skipping excluded types. */
export function allocate(pageType, n, exclude = []) {
  const w = Object.entries(MIX[pageType] || MIX.other).filter(([t]) => !exclude.includes(t));
  if (!w.length) return {};
  const total = w.reduce((a, [, v]) => a + v, 0);
  const raw = w.map(([t, v]) => [t, (v / total) * n]);
  const out = Object.fromEntries(raw.map(([t, v]) => [t, Math.floor(v)]));
  let left = n - Object.values(out).reduce((a, b) => a + b, 0);
  raw.sort((a, b) => (b[1] % 1) - (a[1] % 1));
  for (let i = 0; left > 0; i = (i + 1) % raw.length, left--) out[raw[i][0]]++;
  return out;
}
