// HTML / Markdown / plain text -> { title, h1, metaDescription, text }
import { truncate } from '../util.js';

const decode = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

const squash = (s) => s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

export function extractFromHtml(html) {
  html = String(html || '');
  const pick = (re) => { const m = html.match(re); return m ? squash(decode(m[1].replace(/<[^>]+>/g, ''))) : ''; };
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const h1 = pick(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const md = html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i);
  let body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return { title, h1, metaDescription: md ? decode(md[1]) : '', text: squash(decode(body)) };
}

export function extractFromMarkdown(md) {
  md = String(md || '');
  const h1 = (md.match(/^#\s+(.+)$/m) || [])[1] || '';
  const text = squash(md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`>]/g, ''));
  return { title: h1, h1, metaDescription: '', text };
}

export function extractAuto(raw, nameHint = '') {
  const looksHtml = /\.html?$/i.test(nameHint) || /<html|<body|<p[\s>]|<div[\s>]/i.test(String(raw).slice(0, 2000));
  if (looksHtml) return extractFromHtml(raw);
  if (/\.md$|\.markdown$/i.test(nameHint)) return extractFromMarkdown(raw);
  const text = squash(String(raw || ''));
  return { title: '', h1: '', metaDescription: '', text };
}

export const clip = (text, n = 6000) => truncate(text, n);
