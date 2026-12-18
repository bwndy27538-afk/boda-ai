// Retrieval that works from the browser with no account and no key.
// Verified CORS-enabled today: Arabic Wikipedia REST search + summaries, English Wikipedia,
// and the DuckDuckGo Instant Answer API. General web search (SearXNG, Google, Bing) sends no
// CORS headers, so it cannot be used from a page like this one.

export type Passage = { title: string; url: string; text: string; publisher: string };

const AR_API = 'https://ar.wikipedia.org/w/rest.php/v1/search/page';
const EN_API = 'https://en.wikipedia.org/w/rest.php/v1/search/page';
const AR_SUM = 'https://ar.wikipedia.org/api/rest_v1/page/summary/';
const EN_SUM = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
const DDG = 'https://api.duckduckgo.com/';

async function jget(url: string, timeoutMs = 7000): Promise<any> {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
        if (!r.ok) return null;
        return await r.json();
    } catch (e) {
        return null;
    } finally {
        window.clearTimeout(t);
    }
}

function strip(html: string): string {
    return String(html || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// A "did you mean" page, a list of links or a stub is not a source an answer can stand on.
const JUNK = [
    'قد يشير', 'قد تشير', 'توضيح', 'هل تقصد', 'صفحة توضيح', 'قائمة صفحات',
    'may refer to', 'disambiguation', 'is a list of', 'this article is about the',
    'can refer to', 'most commonly refers to',
];

function usable(text: string): boolean {
    const t = (text || '').trim();
    if (t.length < 80) return false;
    const words = t.split(/\s+/).length;
    if (words < 18) return false;
    const low = t.toLowerCase();
    let hits = 0;
    for (const j of JUNK) { if (low.indexOf(j.toLowerCase()) !== -1) hits += 1; }
    if (hits >= 1) return false;
    return true;
}

async function wikiSearch(api: string, sumBase: string, q: string, publisher: string, limit: number): Promise<Passage[]> {
    const d = await jget(api + '?q=' + encodeURIComponent(q) + '&limit=' + limit);
    const pages = (d && d.pages) || [];
    const out: Passage[] = [];
    for (const p of pages.slice(0, limit)) {
        const title = p.title || '';
        if (!title) continue;
        const s = await jget(sumBase + encodeURIComponent(title.replace(/ /g, '_')));
        const text = strip((s && s.extract) || p.description || p.snippet || '');
        if (!text || !usable(text)) continue;
        out.push({
            title,
            url: (s && s.content_urls && s.content_urls.desktop && s.content_urls.desktop.page)
                || (p.key ? 'https://' + publisher + '/wiki/' + encodeURIComponent(p.key) : ''),
            text: text.slice(0, 700),
            publisher,
        });
    }
    return out;
}

async function ddg(q: string): Promise<Passage[]> {
    const d = await jget(DDG + '?q=' + encodeURIComponent(q) + '&format=json&no_redirect=1&no_html=1');
    if (!d) return [];
    const out: Passage[] = [];
    const abs = strip(d.AbstractText || '');
    if (abs.length > 40 && usable(abs)) {
        out.push({ title: d.Heading || q, url: d.AbstractURL || '', text: abs.slice(0, 600), publisher: 'duckduckgo.com' });
    }
    const topics = Array.isArray(d.RelatedTopics) ? d.RelatedTopics : [];
    for (const t of topics.slice(0, 2)) {
        const txt = strip(t.Text || '');
        if (txt.length > 60 && t.FirstURL && usable(txt)) {
            out.push({ title: txt.slice(0, 60), url: t.FirstURL, text: txt.slice(0, 400), publisher: 'duckduckgo.com' });
        }
    }
    return out;
}

const STOP = ['كام', 'كم', 'عدد', 'مين', 'مين', 'إيه', 'ايه', 'فين', 'امتى', 'إمتى', 'ليه', 'ازاي', 'إزاي',
    'عايز', 'عاوز', 'أعرف', 'اعرف', 'قولي', 'قولى', 'يقولي', 'هو', 'هي', 'هل', 'عن', 'في', 'على', 'إلى', 'الى',
    'ولا', 'أو', 'او', 'اللي', 'اللى', 'بقى', 'بقي', 'دلوقتي', 'النهاردة', 'النهارده', 'لو', 'ممكن', 'تعرف',
    'أحدث', 'احدث', 'حاليا', 'حالياً', 'حالي', 'قول', 'كده', 'دي', 'ده', 'بس', 'يا'];

export function normalizeQuery(query: string): string {
    let t = String(query || '');
    t = t.replace(/[\u064B-\u065F\u0670\u0640]/g, '');          // Arabic diacritics and tatweel
    t = t.replace(/[؟?!.,:;"'()\[\]{}\-–—/\\]/g, ' ');
    const words = t.split(/\s+/).filter(Boolean).filter((w) => STOP.indexOf(w) < 0 && w.length > 1);
    return words.slice(0, 8).join(' ').trim();
}

function keywords(q: string): string[] {
    return normalizeQuery(q).split(/\s+/).filter((w) => w.length >= 3);
}

function score(p: Passage, words: string[]): number {
    if (!words.length) return 1;
    const hay = (p.title + ' ' + p.text).toLowerCase();
    let n = 0;
    for (const w of words) if (hay.indexOf(w.toLowerCase()) >= 0) n += 1;
    return n;
}

function rank(passages: Passage[], q: string): Passage[] {
    const words = keywords(q);
    const scored = passages.map((p) => ({ p, s: score(p, words) }));
    scored.sort((a, b) => b.s - a.s);
    return scored.filter((x) => x.s > 0).map((x) => x.p);
}

export async function searchWeb(query: string): Promise<Passage[]> {
    const raw = String(query || '').trim().slice(0, 200);
    if (!raw) return [];
    const norm = normalizeQuery(raw) || raw;
    const attempts = [norm, raw].filter((q, i, arr) => q && arr.indexOf(q) === i);

    let out: Passage[] = [];
    for (const q of attempts) {
        const [ar, dd] = await Promise.all([
            wikiSearch(AR_API, AR_SUM, q, 'ar.wikipedia.org', 4),
            ddg(q),
        ]);
        out = rank(ar.concat(dd), raw);
        if (out.length >= 2) break;
    }
    if (out.length < 2) {
        const en = await wikiSearch(EN_API, EN_SUM, norm || raw, 'en.wikipedia.org', 2);
        out = out.concat(rank(en, raw));
    }
    const seen = new Set<string>();
    const uniq: Passage[] = [];
    for (const p of out) {
        const k = (p.title || p.url || '').slice(0, 80);
        if (seen.has(k)) continue;
        seen.add(k);
        uniq.push(p);
        if (uniq.length >= 4) break;
    }
    return uniq;
}

export function contextBlock(passages: Passage[]): string {
    return passages.map((p, i) => '[' + (i + 1) + '] ' + p.title + ' — ' + p.publisher + '\n' + p.text).join('\n\n');
}
