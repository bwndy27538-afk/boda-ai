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
