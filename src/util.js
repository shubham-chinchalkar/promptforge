// Small shared helpers (pure, DOM-free).
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function tokens(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

const STOP = new Set('a an and are as at be by for from how i in is it of on or that the this to was what when where which who why will with you your can do does should vs'.split(' '));
export const contentTokens = (s) => tokens(s).filter((t) => !STOP.has(t) && t.length > 1);

export function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n) : s;
}

export function normUrl(u) {
  try {
    const x = new URL(u);
    x.hash = '';
    let p = x.pathname.replace(/\/+$/, '') || '/';
    return `${x.protocol}//${x.host.toLowerCase()}${p}${x.search}`;
  } catch { return String(u || '').trim(); }
}

export function csvEscape(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC4180-ish CSV parser. Returns array of arrays. */
export function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  text = String(text).replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

export function parseJsonLoose(text) {
  const t = String(text).trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const m = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (m) { try { return JSON.parse(m[1]); } catch { /* */ } }
  const a = t.indexOf('['), b = t.lastIndexOf(']');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* */ } }
  const c = t.indexOf('{'), d = t.lastIndexOf('}');
  if (c >= 0 && d > c) { try { return JSON.parse(t.slice(c, d + 1)); } catch { /* */ } }
  return null;
}
