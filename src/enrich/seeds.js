import { contentTokens, jaccard } from '../util.js';

/** Parse pasted seeds: one per line. Lines ending with ? or starting with a wh-word are "questions". */
export function parseSeeds(text) {
  return String(text || '').split('\n').map((s) => s.trim().replace(/^[-*\d.\s]+/, '')).filter(Boolean)
    .map((s) => ({ text: s, isQuestion: /\?$|^(what|how|why|when|where|which|who|can|is|are|does|do|should)\b/i.test(s) }));
}

/** Match seeds to pages by overlapping topic words. Returns Map(url -> seeds[]) */
export function matchSeedsToPages(seeds, pages, minOverlap = 0.15) {
  const m = new Map();
  for (const s of seeds) {
    const st = contentTokens(s.text); let best = null; let bs = 0;
    for (const p of pages) {
      const pt = contentTokens(`${p.title} ${p.h1} ${p.url.replace(/[\/\-_.]/g, ' ')} ${p.text.slice(0, 600)}`);
      const overlap = st.filter((t) => pt.includes(t)).length / (st.length || 1);
      const sc = Math.max(overlap, jaccard(st, pt));
      if (sc > bs) { bs = sc; best = p; }
    }
    if (best && bs >= minOverlap) { if (!m.has(best.url)) m.set(best.url, []); m.get(best.url).push(s); }
  }
  return m;
}
