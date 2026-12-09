// Google Search Console via Google Identity Services token flow (read-only). User supplies their own OAuth client ID.
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';

export function loadGis() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve; s.onerror = () => reject(new Error('Could not load Google sign-in')); document.head.appendChild(s);
  });
}

export async function signIn(clientId) {
  await loadGis();
  return new Promise((resolve, reject) => {
    const c = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: (r) => (r.error ? reject(new Error(r.error)) : resolve(r.access_token)),
    });
    c.requestAccessToken();
  });
}

const api = async (token, path, body) => {
  const res = await fetch(`https://www.googleapis.com/webmasters/v3/${path}`, {
    method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  });
  if (!res.ok) { const e = new Error(`GSC ${res.status}`); e.status = res.status; throw e; }
  return res.json();
};

export const listSites = async (token) => (await api(token, 'sites')).siteEntry?.map((s) => s.siteUrl) || [];

export function dateRange(days) {
  const end = new Date(Date.now() - 2 * 864e5); const start = new Date(end.getTime() - days * 864e5);
  const f = (d) => d.toISOString().slice(0, 10); return { startDate: f(start), endDate: f(end) };
}

/** Top queries per page. Returns Map(url -> [{query, clicks, impressions, position}]) */
export async function topQueriesByPage(token, siteUrl, days = 90, perPage = 8) {
  const j = await api(token, `sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    { ...dateRange(days), dimensions: ['page', 'query'], rowLimit: 25000 });
  const m = new Map();
  for (const r of j.rows || []) {
    const [page, query] = r.keys; if (!m.has(page)) m.set(page, []);
    m.get(page).push({ query, clicks: r.clicks, impressions: r.impressions, position: r.position });
  }
  for (const [k, v] of m) m.set(k, v.sort((a, b) => b.impressions - a.impressions).slice(0, perPage));
  return m;
}
