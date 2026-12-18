// Provider chain for the hosted preview, grounded in retrieved sources.
// No accounts, no keys: free keyless endpoints called from the browser, plus CORS-enabled
// Wikipedia and DuckDuckGo lookups. The model writes; the sources carry the facts.
import { contextBlock, searchWeb, type Passage } from './search';
import { IDENTITY_RULE } from './identity';

// Notes he pinned with the "تذكّر" button: they ride along with every system prompt.
let EXTRA = '';
export function setExtra(v: string) { EXTRA = String(v || ''); }

export type Msg = { role: 'user' | 'assistant'; text: string; image?: string; video?: string; vid?: string; reasoning?: string; model?: string };

type Provider = {
    id: string;
    label: string;
    url: string;
    model: string;
    timeoutMs: number;
    maxTokens: number;
};

const PROVIDERS: Provider[] = [
    {
        id: 'kilo',
        label: 'Kilo',
        url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions',
        // Verified from the page today: z-ai/glm-5.3:free now answers 404 "unavailable model".
        // This one returned a real Arabic sentence in 1.5s.
        model: 'upstage/solar-mini-4-5-free',
        timeoutMs: 25000,
        maxTokens: 500,
    },
    {
        id: 'kilo-nemotron',
        label: 'Kilo (nemotron)',
        url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions',
        model: 'nvidia/nemotron-3.5-lightning:free',
        timeoutMs: 25000,
        maxTokens: 500,
    },
    {
        id: 'grex',
        label: 'GrexLabs',
        url: 'https://www.grexlabs.in/api/v1/chat/completions',
        model: 'auto:free',
        timeoutMs: 20000,
        maxTokens: 500,
    },
];

// Models that actually take an image. Verified from the browser today: both send
// Access-Control-Allow-Origin: * and answered a real picture in Arabic.
const VISION_PROVIDERS: Provider[] = [
    {
        id: 'kilo-vl-nano',
        label: 'Kilo (nemotron omni)',
        url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions',
        model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
        timeoutMs: 30000,
        maxTokens: 900,
    },
    {
        id: 'kilo-vl',
        label: 'Kilo (nemotron VL)',
        url: 'https://ai-gateway.kilo.ai/api/v1/chat/completions',
        model: 'nvidia/nemotron-3.5-super-vl:free',
        timeoutMs: 30000,
        maxTokens: 900,
    },
    {
        id: 'grex-vl',
        label: 'GrexLabs (nemotron VL)',
        url: 'https://www.grexlabs.in/api/v1/chat/completions',
        model: 'nvidia/nemotron-3.5-super-vl:free',
        timeoutMs: 30000,
        maxTokens: 900,
    },
];

const VISION_SYSTEM = [
    IDENTITY_RULE,
    'أنت بتوصف صورة للمستخدم بالعربي المصري الواضح.',
    'قول الصورة فيها إيه: الأشكال والألوان والحيوانات أو الناس أو الحاجات اللي فيها، وأي كلام مكتوب جواها اكتبه زي ما هو.',
    'من سطرين لتلاتة، من غير مقدمات ولا خاتمة، ومن غير ماركداون ولا قوائم.',
    'لو حاجة مش باينة، قول إنها مش باينة. متخمّنش تفاصيل مش شايفها.',
].join(' ');

const SYSTEM = [
    IDENTITY_RULE,
    'أنت كاتب عربي فقط. عندك مقتطفات من مصادر تحت، وهي المصدر الوحيد للحقائق.',
    'استخدم المعلومات اللي في المقتطفات بس. ممنوع تزوّد معلومة من دماغك أو تخمّن.',
    'اكتب من سطرين لتلاتة، عربي واضح ومباشر، من غير مقدمات ولا خاتمة.',
    'بعد كل معلومة حط رقم المصدر بين قوسين مربعة زي [1] أو [2].',
    'ممنوع قوائم مرقّمة أو نقط، وممنوع رموز ماركداون زي ** أو ##.',
    'لو المقتطفات مش فيها إجابة للسؤال، اكتب بالحرف: «البحث مجابش إجابة واضحة» وبعدها جملة واحدة تقول إيه الناقص. متخترعش حاجة.',
].join(' ');

const DIRECT_SYSTEM = [
    IDENTITY_RULE,
    'أنت مساعد عربي. السؤال ده سؤال عادي، جاوب من معرفتك العامة.',
    'اكتب من سطرين لتلاتة، عربي واضح ومباشر، من غير مقدمات ولا خاتمة.',
    'ممنوع قوائم مرقّمة أو نقط إلا لو المستخدم طلب قائمة صراحةً.',
    'من غير رموز ماركداون زي ** أو ##، وقول الفكرة مرة واحدة.',
    'لو مش عارف، قول «مش متأكد» في سطر واحد. متخترعش تفاصيل ولا أرقام.',
].join(' ');

const CACHE_TTL = 10 * 60 * 1000;

// ---- intent routing: ordinary question vs lookup ----
export type Route = 'direct' | 'search' | 'image';

const SEARCH_WORDS = ['ابحث', 'ابحثلي', 'دور', 'دوّر', 'مصادر', 'مصدر', 'لينك', 'رابط', 'بحث', 'هاتلي', 'جيبلي'];
const RECENT_WORDS = ['أحدث', 'احدث', 'سعر', 'أسعار', 'اسعار', 'نتيجة', 'نتائج', 'مباراة', 'ماتش',
    'انتخابات', 'تعداد', 'سكان', 'إصدار', 'اصدار', 'ترتيب', 'تصنيف', 'version'];
const SMALLTALK = ['حالك', 'عامل ايه', 'عامل إيه', 'اخبارك', 'أخبارك', 'صباح', 'مساء', 'شكرا', 'شكراً',
    'ازيك', 'إزيك', 'سلام', 'باي', 'تصبح', 'مبروك', 'تسلم'];

export function isLookup(text: string): boolean {
    const t = String(text || '').toLowerCase().trim();
    if (!t) return false;
    if (SMALLTALK.some((w) => t.indexOf(w) >= 0)) return false;   // greeting / small talk is never a lookup
    if (SEARCH_WORDS.some((w) => t.indexOf(w) >= 0)) return true;
    if (RECENT_WORDS.some((w) => t.indexOf(w) >= 0)) return true;
    if (/\b(19|20)\d{2}\b/.test(t)) return true;            // a year in the question
    if (/[\u0660-\u0669]{4}/.test(t)) return true;           // Arabic-indic year
    if (/https?:\/\//.test(t)) return true;
    return false;
}

const CACHE_MAX = 40;

const cache = new Map<string, { at: number; value: Answer }>();
const health = new Map<string, { at: number; ok: boolean }>();
// No per-hour or per-day counter: a visitor can send as much as they like.

export type Answer = {
    text: string;
    provider: string;
    ms: number;
    cached?: boolean;
    notes?: string[];
    retried?: boolean;
    sources?: Passage[];
    route?: Route;
};

export type AskOptions = { mode?: 'auto' | 'search' | 'direct'; preferred?: string; lang?: 'ar' | 'en' | 'auto' };

function order(preferred?: string): Provider[] {
    if (!preferred || preferred === 'auto') return PROVIDERS.slice();
    const first = PROVIDERS.filter((p) => p.id === preferred);
    return first.concat(PROVIDERS.filter((p) => p.id !== preferred));
}

function disabled(): string[] {
    try {
        const q = new URLSearchParams(window.location.search);
        const v = q.get('off');
        return v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [];
    } catch (e) {
        return [];
    }
}

// There is deliberately no limit here. If a route is busy the chain moves on to the next one.
function capLeft(): number {
    return Number.POSITIVE_INFINITY;
}

function cacheKey(messages: Msg[]): string {
    return messages.slice(-6).map((m) => m.role + ':' + m.text).join('|').slice(0, 2000);
}

function extract(json: any): string {
    const c = json && json.choices && json.choices[0];
    if (!c) return '';
    if (c.message && typeof c.message.content === 'string') return c.message.content;
    if (typeof c.text === 'string') return c.text;
    return '';
}

export function clean(raw: string): string {
    let t = String(raw || '');
    t = t.replace(/```[\s\S]*?```/g, (m) => m.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, ''));
    t = t.replace(/\*\*([^*]+)\*\*/g, '$1');
    t = t.replace(/__([^_]+)__/g, '$1');
    t = t.replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2');
    t = t.replace(/^\s{0,3}#{1,6}\s*/gm, '');
    t = t.replace(/^\s*[-*•]\s+/gm, '');
    t = t.replace(/`([^`\n]+)`/g, '$1');
    t = t.replace(/^\s*\d+[.)]\s+/gm, '');
    t = t.replace(/[ \t]{2,}/g, ' ');
    t = t.replace(/\n{3,}/g, '\n\n');
    // The VL models sometimes drop a stray CJK character into an Arabic sentence.
    t = t.replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]+/g, ' ');
    t = t.replace(/[ \t]{2,}/g, ' ');
    return t.trim();
}

export function shorten(text: string, maxChars = 480): string {
    const t = text.trim();
    if (t.length <= maxChars) return t;
    const cut = t.slice(0, maxChars);
    const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('؟'), cut.lastIndexOf('!'), cut.lastIndexOf('\n'));
    return (end > 80 ? cut.slice(0, end + 1) : cut).trim();
}

export function repetitive(text: string): boolean {
    const lines = text.split(/\n+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 12);
    const seen = new Map<string, number>();
    for (const l of lines) {
        const k = l.slice(0, 60);
        const n = (seen.get(k) || 0) + 1;
        seen.set(k, n);
        if (n >= 2) return true;
    }
    if (lines.length >= 4) {
        const uniq = new Set(lines.map((s) => s.slice(0, 40)));
        if (uniq.size / lines.length < 0.7) return true;
    }
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length < 20) return false;
    const grams: string[] = [];
    for (let i = 0; i + 3 <= words.length; i++) grams.push(words.slice(i, i + 3).join(' '));
    const uniq = new Set(grams);
    return grams.length > 0 && 1 - uniq.size / grams.length > 0.28;
}

const HISTORY_TURNS = 12;

function wireMessages(messages: Msg[], keepImage?: string): any[] {
    const recent = messages.slice(-HISTORY_TURNS);
    return recent.map((m, i) => {
        const isLast = i === recent.length - 1;
        if (m.image && isLast && keepImage) {
            return {
                role: m.role,
                content: [
                    { type: 'text', text: m.text || 'وصّفلي الصورة دي' },
                    { type: 'image_url', image_url: { url: m.image } },
                ],
            };
        }
        const text = m.image ? '[المستخدم بعت صورة] ' + (m.text || '') : (m.video ? '[فيديو] ' + (m.text || '') : m.text);
        return { role: m.role, content: text };
    });
}

async function callOne(p: Provider, messages: Msg[], context: string, hasSources: boolean, lookup: boolean, lang?: 'ar' | 'en' | 'auto'): Promise<string> {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), p.timeoutMs);
    try {
        let sys: string;
        if (lookup && hasSources) {
            sys = SYSTEM + '\n\nالمصادر:\n' + context;
        } else if (lookup) {
            sys = SYSTEM + '\n\nمفيش مصادر متاحة لهذا السؤال، فاكتب «البحث مجابش إجابة واضحة» وسطر واحد يقول إيه الناقص.';
        } else {
            sys = DIRECT_SYSTEM;
        }
        if (EXTRA) sys += '\n' + EXTRA;
        if (lang === 'en') sys += '\nاكتب الرد كله بالإنجليزي.';
        else if (lang === 'ar') sys += '\nاكتب الرد كله بالعربي.';
        const payload = {
            model: p.model,
            messages: [{ role: 'system', content: sys }].concat(wireMessages(messages)),
            max_tokens: p.maxTokens,
            temperature: 0.25,
        };
        const r = await fetch(p.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: ctrl.signal,
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const json = await r.json();
        const text = extract(json).trim();
        if (!text) throw new Error('رد فاضي');
        const fin = json && json.choices && json.choices[0] && json.choices[0].finish_reason;
        if (fin === 'length' && !/[.؟!،:]\s*$/.test(text)) throw new Error('رد مقطوع');
        return text;
    } finally {
        window.clearTimeout(timer);
    }
}

export async function ask(messages: Msg[], opts?: AskOptions): Promise<Answer> {
    const mode = (opts && opts.mode) || 'auto';
    const lang = (opts && opts.lang) || 'ar';
    const key = cacheKey(messages) + '#' + mode + '#' + ((opts && opts.preferred) || 'auto') + '#' + lang;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL) {
        return Object.assign({}, hit.value, { cached: true });
    }
    const off = disabled();
    const errors: string[] = [];
    let retried = false;

    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    let route: Route = mode === 'search' ? 'search'
        : (mode === 'direct' ? 'direct' : (isLookup(lastUser ? lastUser.text : '') ? 'search' : 'direct'));
    let sources: Passage[] = [];
    if (route === 'search') {
        try {
            sources = lastUser ? await searchWeb(lastUser.text) : [];
        } catch (e) {
            sources = [];
        }
        if (sources.length === 0) {
            if (mode === 'search') {
                // He picked Search on purpose, so this stays a search answer: the model is told
                // there are no sources and says so plainly instead of answering from memory.
                errors.push('البحث مجابش مصادر للسؤال ده');
            } else {
                // Automatic routing: answer directly rather than leave him with a dead end.
                route = 'direct';
                errors.push('البحث مجابش مصادر للسؤال ده');
            }
        }
    }
    const ctx = contextBlock(sources);

    let skipHealth = false;
    for (let pass = 0; pass < 2; pass += 1) {
    if (pass === 1) {
        // Every route just failed. Wait a moment and walk the whole chain again before
        // telling him anything: one bad minute is not an outage.
        skipHealth = true;
        await new Promise((r) => window.setTimeout(r, 1500));
        errors.push('محاولة تانية');
    }
    for (const p of order(opts && opts.preferred)) {
        if (off.indexOf(p.id) >= 0) {
            errors.push(p.label + ': متوقف للاختبار');
            continue;
        }
        const h = health.get(p.id);
        if (h && !h.ok && !skipHealth && Date.now() - h.at < 6 * 1000) {
            errors.push(p.label + ': فشل قبل كده');
            continue;
        }
        const t0 = Date.now();
        try {
            let raw = '';
            let lastErr: any = null;
            for (let attempt = 0; attempt < 3; attempt += 1) {
                try {
                    raw = await callOne(p, messages, ctx, sources.length > 0, route === 'search', lang);
                    lastErr = null;
                    break;
                } catch (e) {
                    lastErr = e;
                    // real backoff: 700ms, then 1800ms
                    await new Promise((r) => window.setTimeout(r, attempt === 0 ? 700 : 1800));
                }
            }
            if (lastErr) throw lastErr;
            const text = shorten(clean(raw));
            if (!text || text.replace(/\s/g, '').length < 3) {
                // An empty reply is the worst thing this page can show. If sources were attached,
                // try once more without them; otherwise move to the next provider.
                if (sources.length > 0) {
                    const bare = await callOne(p, messages, '', false, route === 'search');
                    const t2 = shorten(clean(bare));
                    if (t2 && t2.replace(/\s/g, '').length >= 12) {
                        const ms2 = Date.now() - t0;
                        health.set(p.id, { at: Date.now(), ok: true });
                        return { text: t2, provider: p.label, ms: ms2, notes: errors.slice(), retried: true, sources: [], route: 'direct' as Route };
                    }
                }
                health.set(p.id, { at: Date.now(), ok: false });
                errors.push(p.label + ': رد فاضي من غير نص');
                continue;
            }
            if (repetitive(text)) {
                retried = true;
                health.set(p.id, { at: Date.now(), ok: false });
                errors.push(p.label + ': رد مكرر');
                continue;
            }
            const ms = Date.now() - t0;
            health.set(p.id, { at: Date.now(), ok: true });
            // Only show the sources the answer actually leaned on.
            const cited = new Set<number>();
            const reCite = /\[(\d{1,2})\]/g;
            let mc: RegExpExecArray | null;
            while ((mc = reCite.exec(text)) !== null) cited.add(Number(mc[1]));
            const usedSources = sources.filter((_sp, i) => cited.has(i + 1));
            const shownSources = usedSources.length > 0 ? usedSources : sources.slice(0, 1);
            const ans: Answer = { text, provider: p.label, ms, notes: errors.slice(), retried, sources: shownSources, route };
            if (cache.size >= CACHE_MAX) {
                const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
                if (oldest) cache.delete(oldest[0]);
            }
            cache.set(key, { at: Date.now(), value: ans });
            return ans;
        } catch (e) {
            health.set(p.id, { at: Date.now(), ok: false });
            errors.push(p.label + ': ' + ((e as Error).message || 'فشل'));
        }
    }
    }
    throw new Error('مش قادر أجيب رد دلوقتي. جرّب تاني بعد شوية.');
}

export async function describeImage(image: string, question: string): Promise<Answer> {
    const errors: string[] = [];
    for (const p of VISION_PROVIDERS) {
        const t0 = Date.now();
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), p.timeoutMs);
        try {
            const payload = {
                model: p.model,
                messages: [
                    { role: 'system', content: VISION_SYSTEM },
                    {
                        role: 'user',
                        content: [
                            { type: 'text', text: question || 'وصّفلي الصورة دي بالعربي' },
                            { type: 'image_url', image_url: { url: image } },
                        ],
                    },
                ],
                max_tokens: p.maxTokens,
                temperature: 0.3,
            };
            const r = await fetch(p.url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: ctrl.signal,
            });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const json = await r.json();
            const text = shorten(clean(extract(json)), 700);
            if (!text) throw new Error('رد فاضي');
            const fin = json && json.choices && json.choices[0] && json.choices[0].finish_reason;
            if (fin === 'length' && !/[.؟!،:]\s*$/.test(text)) throw new Error('رد مقطوع');
            return { text, provider: p.label, ms: Date.now() - t0, notes: errors.slice(), route: 'image' };
        } catch (e) {
            errors.push(p.label + ': ' + ((e as Error).message || 'فشل'));
        } finally {
            window.clearTimeout(timer);
        }
    }
    throw new Error('قراءة الصور واقفة دلوقتي. جرّب تاني بعد شوية.');
}

export function providersInfo() {
    return PROVIDERS.map((p) => ({ id: p.id, label: p.label, timeout: p.timeoutMs }));
}

export function capState() {
    return { left: capLeft(), cap: 0 };
}
