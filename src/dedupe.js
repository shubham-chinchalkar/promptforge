// Three-pass dedupe: exact, fuzzy token overlap, near-match to page title.
import { tokens, jaccard } from './util.js';

const norm = (s) => tokens(s).join(' ');

export function dedupe(prompts, { fuzzy = 0.8, titleSim = 0.85 } = {}) {
  const seen = new Set(); const kept = [];
  let stats = { exact: 0, fuzzy: 0, title: 0 };
  for (const p of prompts) {
    const n = norm(p.prompt);
    if (!n) continue;
    if (seen.has(n)) { stats.exact++; continue; }
    const tk = tokens(p.prompt);
    if (p.title && jaccard(tk, tokens(p.title)) > titleSim) { stats.title++; continue; }
    if (kept.some((k) => k.url === p.url && jaccard(tk, tokens(k.prompt)) > fuzzy)) { stats.fuzzy++; continue; }
    seen.add(n); kept.push(p);
  }
  return { prompts: kept, stats };
}
