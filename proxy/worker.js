// Optional Cloudflare Worker CORS proxy so the browser app can crawl sites / call APIs without CORS errors.
// Deploy: `npx wrangler deploy proxy/worker.js --name promptforge-proxy`, then paste the worker URL in Settings > CORS proxy.
// Lock it down: set ALLOWED_ORIGIN to your app origin and (optionally) restrict TARGETS.
const ALLOWED_ORIGIN = '*';           // e.g. 'https://yourname.github.io'
const TARGETS = null;                  // e.g. ['example.com', 'serpapi.com']; null = any public host

export default {
  async fetch(req) {
    const cors = { 'access-control-allow-origin': ALLOWED_ORIGIN, 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const target = new URL(req.url).searchParams.get('url');
    if (!target) return new Response('missing ?url=', { status: 400, headers: cors });
    let u; try { u = new URL(target); } catch { return new Response('bad url', { status: 400, headers: cors }); }
    if (!/^https?:$/.test(u.protocol) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(u.hostname)) return new Response('blocked', { status: 403, headers: cors });
    if (TARGETS && !TARGETS.some((t) => u.hostname === t || u.hostname.endsWith(`.${t}`))) return new Response('host not allowed', { status: 403, headers: cors });
    const headers = new Headers(); for (const h of ['authorization', 'content-type']) if (req.headers.get(h)) headers.set(h, req.headers.get(h));
    headers.set('user-agent', 'PromptForgeBot/1.0');
    const res = await fetch(u, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : req.body, redirect: 'follow' });
    const out = new Response(res.body, res); Object.entries(cors).forEach(([k, v]) => out.headers.set(k, v)); return out;
  },
};
