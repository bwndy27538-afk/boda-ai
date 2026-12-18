// Image generation from the page itself: a keyless, CORS-enabled generator that answers with a
// real JPEG. Verified from the deployed page: HTTP 200, image/jpeg, about 2.7 seconds.
const GEN = 'https://image.pollinations.ai/prompt/';

const VERBS = ['انشئ', 'أنشئ', 'انشي', 'أنشي', 'انشاء', 'إنشاء', 'اعمل', 'أعمل', 'اعملي', 'أعملي', 'اعمللي',
    'صمم', 'صممي', 'صمملي', 'ارسم', 'ارسمي', 'ارسملي', 'ولد', 'ولّد', 'ولدي', 'تخيل', 'خيال', 'صورلي',
    'generate', 'draw', 'create', 'make', 'design'];
const NOUNS = ['صورة', 'صوره', 'صور', 'رسمة', 'رسمه', 'رسم', 'تصميم', 'بوستر', 'لوجو', 'شعار', 'خلفية',
    'image', 'picture', 'photo', 'poster', 'logo'];
const NOT_GEN = ['وصف', 'وصفلي', 'اشرح', 'حلل', 'اقرا', 'describe', 'explain'];

// "انشئ لي صورة قطة" and every other way of asking for a picture, not just one phrasing.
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

export async function generateImage(prompt: string): Promise<string> {
    const seed = Math.floor(Math.random() * 1000000);
    const url = GEN + encodeURIComponent(String(prompt || '').slice(0, 300))
        + '?width=768&height=768&nologo=true&seed=' + seed;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 45000);
    try {
        const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
        if (!r.ok) throw new Error('no image');
        const blob = await r.blob();
        if (!blob || blob.size < 1000) throw new Error('empty image');
        return URL.createObjectURL(blob);
    } finally {
        window.clearTimeout(timer);
    }
}
