// Image generation goes to Boda's own Cloudflare Worker and nowhere else. A keyless public
// generator was tried and rejected: it watermarked the picture and ignored the prompt, and a
// wrong picture under his name is worse than an honest refusal.
export const IMAGE_WORKER = 'https://boda-ai-api.pages.dev';

// Asking for a picture has many shapes in Egyptian Arabic, and one missed shape means the app
// tells him it cannot draw when it can. The detector works on the shape of the sentence, not on
// one exact phrase: a drawing verb is enough on its own ("ارسم لي قطة"), and a picture word plus
// any way of asking for something is enough too ("نفسي في صورة...", "خليها صورة", "اعمل لي صورة").
const DRAW_VERBS = ['ارسم', 'ارسمل', 'رسملي', 'draw', 'sketch', 'illustrate', 'paint'];
const MAKE_VERBS = ['اعمل', 'عملي', 'انشئ', 'انشي', 'صمم', 'ولد', 'ولّد', 'خلي', 'خلى', 'حول', 'حولها',
    'طلع', 'طلعلي', 'جيب', 'generate', 'create', 'make', 'design'];
const IMAGE_NOUNS = ['صورة', 'صوره', 'صور', 'رسمة', 'رسمه', 'رسم', 'تصميم', 'بوستر', 'لوجو', 'شعار',
    'خلفية', 'ايقونة', 'أيقونة', 'image', 'picture', 'photo', 'poster', 'logo', 'art'];
const DESIRE = ['نفسي في', 'نفسى في', 'نفسي', 'عايز', 'عاوز', 'محتاج', 'محتاجة', 'ممكن', 'اريد', 'أريد', 'بحب'];
const ASK_START = ['وصف', 'وصفلي', 'اشرح', 'اشرحلي', 'حلل', 'اقرا', 'اقرأ', 'يعني', 'ايه معنى',
    'describe', 'explain', 'read'];

// One spelling for matching: hamza forms, ya/alef maqsura, ta marbuta, tashkeel, tatweel.
function flat(s: string): string {
    return String(s || '')
        .toLowerCase()
        .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/\s+/g, ' ')
        .trim();
}

// "انشئ لي صورة قطه", "ارسم لي قطة مصرية", "نفسي في صورة قمر", "خليها صورة" — all of them.
export function isImageRequest(text: string): boolean {
    const t = flat(text);
    if (!t || t.length > 300) return false;
    if (ASK_START.some((w) => t.indexOf(flat(w)) === 0)) return false;
    const noun = IMAGE_NOUNS.some((w) => t.indexOf(flat(w)) >= 0);
    const draw = DRAW_VERBS.some((w) => t.indexOf(flat(w)) >= 0);
    const make = MAKE_VERBS.some((w) => t.indexOf(flat(w)) >= 0);
    const wants = DESIRE.some((w) => t.indexOf(flat(w)) >= 0);
    // A drawing verb is the request itself; no picture word is needed after it.
    if (draw) return true;
    // A picture word with any way of asking for it.
    if (noun && (make || wants)) return true;
    // A bare picture phrase, no question mark: "صورة قطة بتشرب شاي".
    if (noun && t.length <= 140 && !/[?؟]/.test(t)) return true;
    return false;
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

// The endpoint only takes the picture itself, so a picture the app is holding as a blob
// (the one it just made) or a link is turned into bytes first. Without this the worker got
// a blob: link it cannot open and every change to a picture he had just made failed.
export async function imageToDataUrl(src: string): Promise<string> {
    if (/^data:/i.test(src)) return src;
    const r = await fetch(src);
    const b = await r.blob();
    return await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => reject(new Error('read failed'));
        fr.readAsDataURL(b);
    });
}

// The same endpoint edits: the picture plus the instruction as the prompt.
export async function editImage(image: string, instruction: string): Promise<string> {
    const data = await imageToDataUrl(image);
    return withRetries({ image: data, prompt: String(instruction || '').slice(0, 400) });
}

// A change to a picture that is already on screen, said in his own words: "خليها بقبعة
// صفراء", "شيل الكرسي", "لونها أزرق". A question about the picture is not a change, and a
// new picture request is not a change either — both are handled before this is asked.
const CHANGE_VERBS = ['خلي', 'خلى', 'غير', 'غيّر', 'عدل', 'عدّل', 'ضيف', 'حط', 'شيل', 'امسح',
    'احذف', 'بدل', 'لون', 'كبر', 'صغر', 'قص', 'اعكس', 'زود', 'قلل', 'لبسها', 'البسها', 'افتح',
    'اعملها', 'عملها', 'حولها', 'بدلها', 'اضف', 'زودلي',
    'add', 'remove', 'change', 'make', 'turn', 'put', 'delete', 'edit', 'replace', 'color',
    'colour', 'bigger', 'smaller', 'crop', 'without'];

export function isEditRequest(text: string): boolean {
    const t = flat(text);
    if (!t || t.length > 200) return false;
    if (isDescribeRequest(t)) return false;
    return CHANGE_VERBS.some((w) => t.indexOf(flat(w)) >= 0);
}
