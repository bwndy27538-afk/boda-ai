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

function decodeXml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFeed(xml, limit) {
  const out = [];
  for (const it of String(xml || '').split('<item>').slice(1)) {
    const title = decodeXml((it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const link = decodeXml((it.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    const when = decodeXml((it.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');
    if (!title || !/^https?:/i.test(link)) continue;
    out.push({ title: title.slice(0, 200), url: link, snippet: when.slice(0, 40) });
    if (out.length >= limit) break;
  }
  return out;
}

// Two feeds, because one of them regularly refuses traffic that comes from a data centre. The
// first that answers wins; if both answer, the results are merged.
async function newsSearch(query) {
  const ua = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/121 Safari/537.36', 'Accept-Language': 'ar,en;q=0.8' };
  const feeds = [
    'https://www.bing.com/news/search?q=' + encodeURIComponent(query) + '&format=RSS',
    'https://news.google.com/rss/search?q=' + encodeURIComponent(query) + '&hl=ar&gl=EG&ceid=EG:ar',
  ];
  const lists = await Promise.all(feeds.map(async (u) => {
    try {
      const r = await fetch(u, { headers: ua });
      if (!r.ok) return [];
      return parseFeed(await r.text(), 12);
    } catch (e) {
      return [];
    }
  }));
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const item of list) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      out.push(item);
      if (out.length >= 15) return out;
    }
  }
  return out;
}

async function wikiSearch(query, lang) {
  const url = 'https://' + lang + '.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=6&srsearch=' + encodeURIComponent(query);
  const r = await fetch(url, { headers: { 'User-Agent': 'BodaApp/1.0' } });
  if (!r.ok) return [];
  let j = null;
  try { j = await r.json(); } catch (e) { return []; }
  const list = (j && j.query && j.query.search) || [];
  return list.map((x) => ({
    title: String(x.title || '').slice(0, 200),
    url: 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(String(x.title || '').replace(/ /g, '_')),
    snippet: decodeXml(String(x.snippet || '')).slice(0, 300),
  }));
}

async function searchAll(query) {
  const lists = await Promise.all([
    newsSearch(query).catch(() => []),
    wikiSearch(query, 'ar').catch(() => []),
    wikiSearch(query, 'en').catch(() => []),
  ]);
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const item of list) {
      const u = String(item.url || '');
      if (!u || seen.has(u)) continue;
      seen.add(u);
      out.push(item);
      if (out.length >= 15) return out;
    }
  }
  return out;
}

async function search(q, h) {
  const query = clean(q, 300);
  if (!query) return json({ results: [] }, 200, h);
  const results = await searchAll(query);
  return json({ results: results.slice(0, 15) }, 200, h);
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

// Neural speech without an account: the same read-aloud protocol the Edge browser uses. The
// security token is a SHA-256 of the five-minute-rounded clock plus the public client token.
// If this path ever refuses, the caller falls back to the older voice rather than silence.
const EDGE_TRUSTED = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
async function secGec() {
  const ticks = Math.floor(Date.now() / 1000) + 11644473600;
  const rounded = Math.floor(ticks / 300) * 300;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(rounded) + EDGE_TRUSTED));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
async function edgeSpeak(text, voice, rate, pitch) {
  const gec = await secGec();
  const base = 'https://api.msedgeservices.com/tts/cognitiveservices/websocket/v1';
  const url = base + '?TrustedClientToken=' + EDGE_TRUSTED + '&Sec-MS-GEC=' + gec + '&Sec-MS-GEC-Version=1-130.0.2849.68&ConnectionId=' + crypto.randomUUID().replace(/-/g, '');
  const resp = await fetch(url, {
    headers: {
      Upgrade: 'websocket',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
      Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
      Pragma: 'no-cache',
      'Cache-Control': 'no-cache',
    },
  });
  if (resp.status !== 101 || !resp.webSocket) throw new Error('edge handshake ' + resp.status);
  const ws = resp.webSocket;
  ws.accept();
  const parts = [];
  let finished = false;
  const finish = new Promise((resolve) => {
    const stop = () => { if (finished) return; finished = true; resolve(); };
    ws.addEventListener('message', (ev) => {
      const d = ev.data;
      if (typeof d === 'string') { if (d.indexOf('Path:turn.end') >= 0) stop(); return; }
      const b = new Uint8Array(d);
      const headerLen = (b[0] << 8) | b[1];
      parts.push(b.subarray(2 + headerLen));
    });
    ws.addEventListener('close', stop);
    ws.addEventListener('error', stop);
    setTimeout(stop, 20000);
  });
  const stamp = new Date().toISOString();
  ws.send('X-Timestamp:' + stamp + '\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n' +
    JSON.stringify({ context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' }, outputFormat: 'audio-24khz-48kbitrate-mono-mp3' } } } }));
  const ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-EG'><voice name='" + voice + "'><prosody pitch='" + pitch + "' rate='" + rate + "' volume='+0%'>" + esc(text) + '</prosody></voice></speak>';
  ws.send('X-RequestId:' + crypto.randomUUID().replace(/-/g, '') + '\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:' + stamp + '\r\nPath:ssml\r\n\r\n' + ssml);
  await finish;
  try { ws.close(); } catch (e) { /* already closed */ }
  let total = 0;
  parts.forEach((p) => { total += p.length; });
  if (!total) throw new Error('edge empty');
  const out = new Uint8Array(total);
  let at = 0;
  parts.forEach((p) => { out.set(p, at); at += p.length; });
  return out;
}

  // Voice notes: the page asks its own address for the speech, so the audio arrives as a normal
  // same-origin request that can be cached and replayed without regenerating it.
  if (path.endsWith('/tts')) {
    const text = clean(url.searchParams.get('t'), 300);
    if (!text) return json({ error: 'empty' }, 400, h);
    const lang = /[\u0600-\u06ff]/.test(text) ? 'ar' : 'en';
    var edgeErr = 'skipped';
    // The neural voice is the default; the older engine stays as the quiet fallback.
    if (url.searchParams.get('engine') !== 'basic') {
      const voice = url.searchParams.get('v') || (lang === 'ar' ? 'ar-EG-SalmaNeural' : 'en-US-AriaNeural');
      const rate = url.searchParams.get('r') || (lang === 'ar' ? '-8%' : '-4%');
      const pitch = url.searchParams.get('p') || (lang === 'ar' ? '+12Hz' : '+4Hz');
      try {
        const audio = await edgeSpeak(text, clean(voice, 40), clean(rate, 8), clean(pitch, 8));
        return new Response(audio, { status: 200, headers: { ...h, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Engine': 'neural' } });
      } catch (e) {
        // The reason is carried back in a header so a failure is diagnosable without guessing.
        edgeErr = String((e && e.message) || e).slice(0, 120);
      }
    }
    const q = encodeURIComponent(text);
    const upstream = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&ttsspeed=1&tl=' + lang + '&q=' + q;
    var edgeNote = edgeErr;
    const r = await fetch(upstream, { headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/124 Mobile Safari/537.36', Referer: 'https://translate.google.com/' } });
    if (!r.ok) return json({ error: 'tts unavailable' }, 502, h);
    const buf = await r.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: { ...h, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Engine': 'basic', 'X-Edge-Note': edgeNote },
    });
  }
  if (path.endsWith('/chat')) {
    if (request.method !== 'POST') return json({ error: 'not found' }, 404, h);
    let b = {};
    try { b = await request.json(); } catch (e) { return json({ error: 'bad request' }, 400, h); }
    return chat(b, h);
  }
  return json({ error: 'not found' }, 404, h);
}
