// The app's own small endpoint, served by the same platform as the site. Nothing here is named
// anywhere the page can see: the app calls /api/search and /api/chat on its own address.
const ALLOW = [
  'https://bwndy27538-afk.github.io',
];
const WINDOW = 60000;
const PER_MIN = 40;
const hits = new Map();

function corsOf(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
function json(obj, status, h) {
  return new Response(JSON.stringify(obj), { status, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}
function tooFast(ip) {
  const now = Date.now();
  const rec = hits.get(ip) || { at: now, n: 0 };
  if (now - rec.at > WINDOW) { rec.at = now; rec.n = 0; }
  rec.n += 1;
  hits.set(ip, rec);
  if (hits.size > 4000) hits.clear();
  return rec.n > PER_MIN;
}
function clean(s, max) {
  return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max);
}

function parseResults(html) {
  const out = [];
  let m;
  const linkRe = /<a[^>]+class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const snipRe = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/g;
  const links = [];
  while ((m = linkRe.exec(html))) links.push([m[1], m[2]]);
  const snips = [];
  while ((m = snipRe.exec(html))) snips.push(m[1]);
  for (let i = 0; i < links.length && out.length < 20; i += 1) {
    const url = String(links[i][0]).replace(/&amp;/g, '&');
    if (!/^https?:/i.test(url) || /duckduckgo\.com/i.test(url)) continue;
    out.push({
      url,
      title: String(links[i][1]).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200),
      snippet: String(snips[i] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400),
    });
  }
  return out;
}

async function search(q, h) {
  const query = clean(q, 300);
  if (!query) return json({ results: [] }, 200, h);
  const headers = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 11; SM-M017F) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', 'Accept-Language': 'ar,en;q=0.8' };
  const r = await fetch('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(query), { headers });
  if (!r.ok) return json({ results: [] }, 200, h);
  const html = await r.text();
  return json({ results: parseResults(html).slice(0, 15) }, 200, h);
}

async function chat(body, h) {
  const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  if (!messages.length) return json({ error: 'bad request' }, 400, h);
  const payload = {
    model: 'openai',
    messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: clean(m.content, 24000) })),
    stream: !!body.stream,
    max_tokens: Math.min(Number(body.max_tokens) || 4000, 8000),
    temperature: 0.25,
  };
  const r = await fetch('https://text.pollinations.ai/openai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!r.ok) return json({ error: 'busy' }, 503, h);
  return new Response(r.body, { status: 200, headers: { ...h, 'Content-Type': body.stream ? 'text/event-stream; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function onRequest(context) {
  const { request } = context;
  const origin = request.headers.get('Origin') || '';
  const same = (() => { try { return new URL(request.url).origin === origin; } catch (e) { return false; } })();
  const ok = ALLOW.includes(origin) || same;
  const h = ok ? corsOf(origin) : {};
  if (request.method === 'OPTIONS') return new Response(null, { headers: h });
  if (!ok) return json({ error: 'forbidden' }, 403, h);
  const ip = request.headers.get('CF-Connecting-IP') || 'x';
  if (tooFast(ip)) return json({ error: 'slow down' }, 429, h);
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (path.endsWith('/health')) return json({ ok: true }, 200, h);
  if (path.endsWith('/search')) {
    if (request.method === 'POST') {
      let b = {};
      try { b = await request.json(); } catch (e) { b = {}; }
      return search(b.q, h);
    }
    return search(url.searchParams.get('q'), h);
  }
  if (path.endsWith('/chat')) {
    if (request.method !== 'POST') return json({ error: 'not found' }, 404, h);
    let b = {};
    try { b = await request.json(); } catch (e) { return json({ error: 'bad request' }, 400, h); }
    return chat(b, h);
  }
  return json({ error: 'not found' }, 404, h);
}
