// Image generation goes to Boda's own Cloudflare Worker and nowhere else. A keyless public
// generator was tried and rejected: it watermarked the picture and ignored the prompt, and a
// wrong picture under his name is worse than an honest refusal.
export const IMAGE_WORKER = 'https://boda-ai-api.pages.dev';

const VERBS = ['انشئ', 'أنشئ', 'انشي', 'أنشي', 'انشاء', 'إنشاء', 'اعمل', 'أعمل', 'اعملي', 'أعملي', 'اعمللي',
    'صمم', 'صممي', 'صمملي', 'ارسم', 'ارسمي', 'ارسملي', 'ولد', 'ولّد', 'ولدي', 'تخيل', 'خيال', 'صورلي',
    'generate', 'draw', 'create', 'make', 'design'];
const NOUNS = ['صورة', 'صوره', 'صور', 'رسمة', 'رسمه', 'رسم', 'تصميم', 'بوستر', 'لوجو', 'شعار', 'خلفية',
    'image', 'picture', 'photo', 'poster', 'logo'];
const NOT_GEN = ['وصف', 'وصفلي', 'اشرح', 'حلل', 'اقرا', 'describe', 'explain'];

// "انشئ لي صورة قطه" and every other way of asking for a picture.
export function isImageRequest(text: string): boolean {
    const t = String(text || '').toLowerCase().replace(/[أإآ]/g, 'ا');
    if (!t.trim() || t.length > 200) return false;
    for (const w of NOT_GEN) if (t.indexOf(w) >= 0) return false;
    const wants = VERBS.some((w) => t.indexOf(w.replace(/[أإآ]/g, 'ا')) >= 0)
        || t.indexOf('عايز صورة') >= 0 || t.indexOf('عايزة صورة') >= 0
        || t.indexOf('محتاج صورة') >= 0 || t.indexOf('ممكن صورة') >= 0;
    const about = NOUNS.some((w) => t.indexOf(w) >= 0);
    return wants && about;
}

// With a photo attached, his own words decide what happens to it. A question about the
// picture gets described; anything else is an instruction to change it, in his phrasing,
// with no fixed wording and no required keywords.
const ASK_WORDS = ['ايه', 'إيه', 'مين', 'كام', 'فين', 'ليه', 'لماذا', 'ازاي', 'إزاي', 'هل', 'وصف',
    'وصفلي', 'اشرح', 'اشرحلي', 'حلل', 'اقرا', 'اقرأ', 'describe', 'what', 'who',
    'where', 'why', 'how', 'explain', 'read'];
export function isDescribeRequest(text: string): boolean {
    const t = String(text || '').toLowerCase().replace(/[أإآ]/g, 'ا').trim();
    if (!t) return true;
    // Arabic has no spaces inside a word, so a substring test is wrong: "خليها" contains
    // "ليه" and would be read as a question. Words are compared whole, and a question mark
    // always means he is asking about the picture.
    if (/[?؟]/.test(t)) return true;
    const tokens = t.split(/[^\u0621-\u064Aa-z0-9]+/).filter(Boolean);
    return tokens.some((tok) => ASK_WORDS.some((w) => w.replace(/[أإآ]/g, 'ا') === tok));
}

// Saving the real file, not opening the data URL in a tab: fetch the bytes and hand the
// browser a download with a name, which works on a phone and on a desktop.
export async function saveImage(src: string, name?: string): Promise<void> {
    let href = src;
    try {
        const r = await fetch(src);
        const b = await r.blob();
        href = URL.createObjectURL(b);
    } catch (e) { /* fall back to the raw source */ }
    const a = document.createElement('a');
    a.href = href;
    a.download = name || ('boda-' + Date.now() + '.jpg');
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => { if (href.indexOf('blob:') === 0) URL.revokeObjectURL(href); }, 8000);
}

function endpoint(): string {
    try {
        const custom = window.localStorage.getItem('boda_image_endpoint');
        if (custom) return custom.replace(/\/$/, '');
    } catch (e) { /* storage refused */ }
    return IMAGE_WORKER;
}

// The Worker answers with an image, or with JSON holding a url or a base64 image.
async function readImage(r: Response): Promise<string> {
    const ct = r.headers.get('content-type') || '';
    if (ct.indexOf('image') >= 0) {
        const blob = await r.blob();
        if (blob.size < 1000) throw new Error('empty');
        return URL.createObjectURL(blob);
    }
    const txt = await r.text();
    let data: any = null;
    try { data = JSON.parse(txt); } catch (e) { throw new Error('not json'); }
    const url = data && (data.url || data.image_url || data.output);
    if (typeof url === 'string' && /^https?:\/\//.test(url)) return url;
    const b64 = data && (data.image || data.b64 || data.base64);
    if (typeof b64 === 'string' && b64.length > 500) {
        if (b64.indexOf('data:') === 0) return b64;
        return 'data:image/jpeg;base64,' + b64;
    }
    throw new Error('no image in the answer');
}

async function callWorker(payload: any): Promise<string> {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 90000);
    try {
        const r = await fetch(endpoint() + '/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: ctrl.signal,
        });
        if (!r.ok) throw new Error('worker ' + r.status);
        return await readImage(r);
    } finally {
        window.clearTimeout(timer);
    }
}

// A phone on a weak connection drops the first attempt often enough that one try is not
// enough: three tries with a short wait between them, and only then an honest refusal.
async function withRetries(payload: any): Promise<string> {
    let last: any = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            return await callWorker(payload);
        } catch (e) {
            last = e;
            if (attempt < 2) await new Promise((r) => window.setTimeout(r, attempt === 0 ? 800 : 2000));
        }
    }
    throw last || new Error('image failed');
}

export async function generateImage(prompt: string): Promise<string> {
    return withRetries({ prompt: String(prompt || '').slice(0, 400), width: 768, height: 768 });
}

// The same endpoint edits: the picture plus the instruction as the prompt.
export async function editImage(image: string, instruction: string): Promise<string> {
    return withRetries({ image, prompt: String(instruction || '').slice(0, 400) });
}
