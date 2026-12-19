// Everything that needs a third party goes through Boda's own Worker. The page holds no key
// and knows no provider: it posts a question or a prompt and gets text, links or a picture back.
export const API = 'https://boda-ai-api.pages.dev';

export type WebHit = { title: string; url: string; snippet: string; date?: string };

async function post(path: string, body: unknown, timeoutMs: number): Promise<any> {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const r = await fetch(API + path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
            signal: ctrl.signal,
        });
        if (!r.ok) return null;
        return await r.json();
    } catch (e) {
        return null;
    } finally {
        window.clearTimeout(t);
    }
}

export async function searchWorker(query: string): Promise<WebHit[]> {
    const d = await post('/search', { query }, 14000);
    const rows = d && d.ok && Array.isArray(d.results) ? d.results : [];
    return rows
        .filter((r: any) => r && typeof r.url === 'string' && /^https?:\/\//.test(r.url))
        .map((r: any) => ({ title: String(r.title || ''), url: String(r.url), snippet: String(r.snippet || ''), date: String(r.published_date || '') }));
}

// Generation when there is no input picture, editing when there is one.
export async function makeImage(prompt: string, image?: string): Promise<string> {
    const d = await post('/', { prompt, image, width: 768, height: 768 }, 90000);
    if (d && d.ok && typeof d.image === 'string' && d.image.indexOf('data:image/') === 0) return d.image;
    // The Worker's free image allowance can run out for the day. Generation has a keyless
    // second route so pictures keep working until it resets; editing does not.
    if (!image) {
        const free = await freeImage(prompt);
        if (free) return free;
    }
    throw new Error('الصور مش شغالة دلوقتي');
}

async function freeImage(prompt: string): Promise<string | null> {
    try {
        const url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt.slice(0, 900)) +
            '?width=768&height=768&nologo=true&seed=' + Math.floor(Math.random() * 1e9);
        const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
        if (!r.ok) return null;
        const blob = await r.blob();
        if (!/^image\//.test(blob.type) || blob.size < 2000) return null;
        return await new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result || ''));
            fr.onerror = () => reject(new Error('read failed'));
            fr.readAsDataURL(blob);
        });
    } catch (e) {
        return null;
    }
}

const ASK_IMAGE = /^(ارسم|ارسملي|اعمل|اعملي|صمم|صممي|ولّد|ولد|صورلي|هاتلي صورة|هاتلى صورة|عايز صورة|عاوز صورة)/;

export function wantsImage(text: string): boolean {
    const t = String(text || '').trim();
    return ASK_IMAGE.test(t) && t.length > 4;
}

const EDIT_ASK = /(عدّل|عدل|خليها|غيّر|غير|حوّل|حول|اعملها|خلي الصورة|حولها)/;

export function isEditAsk(text: string): boolean {
    return EDIT_ASK.test(String(text || ''));
}
