// Voice: speech in through the browser's own recognition, speech out through a free keyless
// text-to-speech service with real voice variety (Microsoft Edge voices, not Google's).
// The microphone permission is asked for explicitly with getUserMedia before anything listens,
// and every failure carries the sentence that tells the person what to do about it.

import { tashkeel } from './tashkeel';
import { ask } from './providers';

export type Voice = { id: string; label: string };

// The service wants the exact option string, so the ids carry the descriptor.
// The first two are the real Egyptian neural voices; سلمى is the default because she is the
// closest to how people actually talk in Egypt, and شاكر is the male counterpart.
export const VOICES: Voice[] = [
    { id: 'ar-EG-SalmaNeural - ar-EG (Female)', label: 'سلمى — مصرية' },
    { id: 'ar-EG-ShakirNeural - ar-EG (Male)', label: 'شاكر — مصري' },
    { id: 'ar-LY-ImanNeural - ar-LY (Female)', label: 'إيمان — ليبية، قريبة من المصري' },
    { id: 'ar-SA-ZariyahNeural - ar-SA (Female)', label: 'زارية — سعودية' },
    { id: 'ar-SA-HamedNeural - ar-SA (Male)', label: 'حامد — سعودي' },
    { id: 'ar-SY-AmanyNeural - ar-SY (Female)', label: 'أماني — شامية' },
    { id: 'ar-MA-MounaNeural - ar-MA (Female)', label: 'منى — مغربية' },
];

export const SOFT_FEMALE_ID = 'ar-EG-SalmaNeural - ar-EG (Female)';

const SPACE = 'https://innoai-edge-tts-text-to-speech.hf.space';

// The phone itself often carries an Egyptian Arabic voice, which is a different voice from
// the service's and costs nothing. It is used whenever it is there; the service answers when
// the device has none.
export function deviceEgyptianVoice(): any {
    try {
        const w: any = window;
        if (!w.speechSynthesis || !w.SpeechSynthesisUtterance) return null;
        const list = w.speechSynthesis.getVoices() || [];
        for (let i = 0; i < list.length; i += 1) {
            if (/^ar[-_]EG/i.test(String(list[i].lang || ''))) return list[i];
        }
    } catch (e) { /* no device voices */ }
    return null;
}

function speakOnDevice(text: string, voice: any): Promise<void> {
    return new Promise((resolve, reject) => {
        try {
            const w: any = window;
            w.speechSynthesis.cancel();
            const u = new w.SpeechSynthesisUtterance(text);
            u.voice = voice;
            u.lang = voice.lang;
            u.rate = 0.94;
            u.pitch = 1.04;
            u.onend = () => resolve();
            u.onerror = () => reject(new Error('الصوت مش شغال'));
            w.speechSynthesis.speak(u);
        } catch (e) {
            reject(e);
        }
    });
}

// The service takes a rate in percent. A slower rate is what makes a neural voice sound soft
// instead of clipped, so each voice carries its own: سلمى is the gentlest, the men's a touch less.
const RATE: { [id: string]: number } = {
    'ar-EG-SalmaNeural - ar-EG (Female)': -14,
    'ar-LY-ImanNeural - ar-LY (Female)': -14,
    'ar-SA-ZariyahNeural - ar-SA (Female)': -12,
    'ar-SY-AmanyNeural - ar-SY (Female)': -12,
    'ar-MA-MounaNeural - ar-MA (Female)': -12,
    'ar-EG-ShakirNeural - ar-EG (Male)': -6,
    'ar-SA-HamedNeural - ar-SA (Male)': -6,
};

export function speechInSupported(): boolean {
    const w = window as any;
    return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function speechOutSupported(): boolean {
    return typeof window !== 'undefined' && typeof window.Audio === 'function';
}

// ---- microphone permission ----------------------------------------------------------------
// Chrome on Android asks once per origin. When it is refused, the only way back is the lock
// icon in the address bar, so the refusal sentence says exactly that instead of "error".

export type MicReason = 'granted' | 'denied' | 'no-device' | 'busy' | 'insecure' | 'unsupported' | 'error';
export type MicResult = { ok: boolean; reason: MicReason; message: string };

export const MIC_HOWTO = 'دوس على علامة القفل اللي جنب اللينك فوق ← الأذونات ← الميكروفون ← سماح، وبعدها اعمل ريفريش للصفحة وجرّب تاني.';

export async function askMic(): Promise<MicResult> {
    const w = window as any;
    if (typeof w.isSecureContext === 'boolean' && !w.isSecureContext) {
        return { ok: false, reason: 'insecure', message: 'المتصفح مش بيسمح بالمايك غير على https. افتح اللينك زي ما هو.' };
    }
    const md = w.navigator && w.navigator.mediaDevices;
    if (!md || !md.getUserMedia) {
        return { ok: false, reason: 'unsupported', message: 'المتصفح ده مش بيعرف يطلب المايك.' };
    }
    try {
        const stream = await md.getUserMedia({ audio: true });
        try { stream.getTracks().forEach((t: any) => t.stop()); } catch (e) { /* tracks already gone */ }
        return { ok: true, reason: 'granted', message: '' };
    } catch (e: any) {
        const name = e && e.name ? String(e.name) : '';
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
            return { ok: false, reason: 'denied', message: 'المتصفح رفض المايك. ' + MIC_HOWTO };
        }
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
            return { ok: false, reason: 'no-device', message: 'مفيش ميكروفون متوصل بالجهاز ده. لو بتجرب على كمبيوتر، وصّل مايك الأول.' };
        }
        if (name === 'NotReadableError' || name === 'TrackStartError') {
            return { ok: false, reason: 'busy', message: 'المايك مشغول بتطبيق تاني. اقفله وجرّب تاني.' };
        }
        return { ok: false, reason: 'error', message: 'مشكلة في المايك' + (name ? ' (' + name + ')' : '') + '. ' + MIC_HOWTO };
    }
}

// The browser's own record of the permission, when it exposes one.
export async function micPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
    try {
        const w = window as any;
        if (!w.navigator || !w.navigator.permissions || !w.navigator.permissions.query) return 'unknown';
        const st = await w.navigator.permissions.query({ name: 'microphone' });
        const s = String(st && st.state ? st.state : '');
        return s === 'granted' || s === 'denied' || s === 'prompt' ? s : 'unknown';
    } catch (e) {
        return 'unknown';
    }
}

// ---- speech out ----------------------------------------------------------------------------

// One request to the Space: it answers with a file URL we then fetch and play.
async function synthesize(text: string, voiceId: string): Promise<string> {
    const post = await fetch(SPACE + '/gradio_api/call/tts_interface', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [text, voiceId, RATE[voiceId] === undefined ? -8 : RATE[voiceId], 0] }),
    });
    if (!post.ok) throw new Error('الصوت مش راضي يشتغل دلوقتي. جرّب تاني.');
    const { event_id } = await post.json();
    const stream = await fetch(SPACE + '/gradio_api/call/tts_interface/' + event_id);
    const raw = await stream.text();
    let payload: any = null;
    for (const line of raw.split('\n')) {
        if (line.indexOf('data:') !== 0) continue;
        const chunk = line.slice(5).trim();
        if (!chunk || chunk === 'null') continue;
        try { payload = JSON.parse(chunk); } catch (e) { /* keep the last good one */ }
    }
    if (!Array.isArray(payload)) throw new Error('مفيش صوت رجع من الخدمة');
    for (const item of payload) {
        if (item && typeof item === 'object' && (item.url || item.path)) {
            const u = String(item.url || item.path);
            return u.indexOf('/') === 0 ? SPACE + '/gradio_api/file=' + u : u;
        }
    }
    throw new Error('مفيش صوت رجع من الخدمة');
}

let current: HTMLAudioElement | null = null;
let speechRate = 1;

// The speed he picked in Settings, applied to every clip the app plays.
export function setSpeechRate(r: number): void {
    const n = Number(r);
    speechRate = !isFinite(n) || n <= 0 ? 1 : Math.min(1.6, Math.max(0.6, n));
}
const audioCache = new Map<string, string>();

export function stopSpeaking(): void {
    if (current) {
        try { current.pause(); } catch (e) { /* already stopped */ }
        current = null;
    }
}

export function isSpeaking(): boolean {
    return !!current;
}

// Long answers are split into sentences so the first sound starts as soon as the first sentence
// is synthesised, while the rest is synthesised during playback. That is what removes the gap
// between the text finishing and the voice starting.
function chunksOf(text: string, max = 150): string[] {
    const parts = String(text || '').split(/(?<=[.!؟?،;:\n])\s+/).map((s) => s.trim()).filter(Boolean);
    const out: string[] = [];
    let buf = '';
    for (const p of parts) {
        if (!buf) buf = p;
        else if ((buf + ' ' + p).length <= max) buf = buf + ' ' + p;
        else { out.push(buf); buf = p; }
    }
    if (buf) out.push(buf);
    const final: string[] = [];
    for (const c of out) {
        if (c.length <= max * 1.6) { final.push(c); continue; }
        for (let i = 0; i < c.length; i += max) final.push(c.slice(i, i + max));
    }
    return final.slice(0, 8);
}

function playUrl(url: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        const audio = new Audio(url);
        current = audio;
        try { audio.playbackRate = speechRate; } catch (e) { /* keep normal speed */ }
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('الصوت مفتحش'));
        audio.play().catch(() => reject(new Error('المتصفح منع التشغيل التلقائي للصوت')));
    });
}

async function synthCached(text: string, voiceId: string): Promise<string> {
    const key = voiceId + '|' + text;
    const hit = audioCache.get(key);
    if (hit) return hit;
    const url = await synthesize(text, voiceId);
    if (audioCache.size > 40) audioCache.clear();
    audioCache.set(key, url);
    return url;
}

// Speak the text and resolve when playback ends, so the hands-free loop can listen again.
// The word list cannot cover a whole sentence, so the sentence itself is sent through the
// text route and comes back fully diacritised, case endings included. Anything that comes
// back short, long or barely diacritised is thrown away and the plain string is spoken.
const HARA = /[\u064B-\u0652]/g;
function harakaRatio(s: string): number {
    const letters = (s.match(/[\u0621-\u064A]/g) || []).length;
    const marks = (s.match(HARA) || []).length;
    return letters ? marks / letters : 0;
}

export async function diacritise(chunk: string): Promise<string> {
    const src = String(chunk || '').trim();
    if (!src || src.length < 3) return tashkeel(src);
    try {
        const a = await ask([{
            role: 'user',
            text: 'شكّل الجملة الجاية كلها بالحركات الكاملة (فتحة، ضمة، كسرة، سكون، شدة، تنوين) وحركات آخر الكلمات، ورجّع الجملة المشكّلة بس من غير أي شرح ولا علامات اقتباس:\n' + src,
        }], { mode: 'direct', lang: 'ar' });
        const out = String(a.text || '').trim().replace(/^["'«»]+|["'«»]+$/g, '').replace(/\s+/g, ' ');
        const strip = (x: string) => x.replace(HARA, '').replace(/[^\u0621-\u064A\s،.؟!:؛]/g, '').trim();
        const bare = strip(out);
        const srcBare = strip(src);
        if (!bare) return tashkeel(src);
        if (bare.length > srcBare.length * 1.7 || bare.length < srcBare.length * 0.5) return tashkeel(src);
        if (harakaRatio(out) < 0.3) return tashkeel(src);
        return out;
    } catch (e) {
        return tashkeel(src);
    }
}

// The service answers with a temporary link that can expire, so the bytes are fetched once
// and kept: the page never plays a remote URL directly.
async function fetchBytes(url: string): Promise<Blob> {
    const r = await fetch(url);
    if (!r.ok) throw new Error('الصوت مفتحش');
    return await r.blob();
}

// The spoken form of a reply, chunk by chunk, as real audio bytes.
export async function prepareAudio(text: string, voiceId: string): Promise<Blob[]> {
    const clean = String(text || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[*_#`>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 900);
    if (!clean) return [];
    const chunks = chunksOf(clean);
    const out: Blob[] = [];
    for (const c of chunks) {
        const spoken = await diacritise(c);
        out.push(await fetchBytes(await synthesize(spoken, voiceId)));
    }
    return out;
}

// Speech that keeps up with the writing.
//
// A reply is spoken sentence by sentence: each sentence is diacritised and synthesised as soon
// as it exists, while the sentence before it is still playing, so the wait before the first word
// is one sentence rather than the whole answer. The queue keeps the order, never repeats a
// sentence, and stops dead when he sends something new or turns the voice off. Synthesised
// sentences are kept by text and voice, so replaying the same answer costs nothing.
const sentenceAudio = new Map<string, Blob>();

function spokenForm(text: string): string {
    return String(text || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[*_#`>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

async function audioForSentence(sentence: string, voiceId: string): Promise<Blob> {
    const key = voiceId + '|' + sentence;
    const hit = sentenceAudio.get(key);
    if (hit) return hit;
    const spoken = await diacritise(sentence);
    const blob = await fetchBytes(await synthesize(spoken, voiceId));
    if (sentenceAudio.size > 240) sentenceAudio.clear();
    sentenceAudio.set(key, blob);
    return blob;
}

export type SpeechQueue = {
    push: (text: string) => void;
    end: () => Promise<void>;
    stop: () => void;
    spoke: () => boolean;
};

// On-device speech: no network and no round trip, so the sound starts as soon as the first
// sentence exists. It is the default whenever the phone has an Arabic voice, and the service
// stays for phones that have none.
export function deviceSpeechAvailable(): boolean {
    try {
        const w: any = window;
        if (!w.speechSynthesis || !w.SpeechSynthesisUtterance) return false;
        const list = w.speechSynthesis.getVoices() || [];
        for (let i = 0; i < list.length; i += 1) {
            if (/^ar/i.test(String((list[i] && list[i].lang) || ''))) return true;
        }
    } catch (e) { /* no device voices */ }
    return false;
}

export function createDeviceSpeech(onFirstSound?: () => void): SpeechQueue {
    const w: any = window;
    const pick = (): any => {
        try {
            const list = w.speechSynthesis.getVoices() || [];
            const eg = list.filter((v: any) => /^ar[-_]EG/i.test(String((v && v.lang) || '')));
            if (eg.length) return eg[0];
            const ar = list.filter((v: any) => /^ar/i.test(String((v && v.lang) || '')));
            return ar.length ? ar[0] : null;
        } catch (e) { return null; }
    };
    const order: string[] = [];
    let stopped = false;
    let busy = false;
    let said = false;
    const speakNext = () => {
        if (stopped || busy || !order.length) return;
        const sentence = order.shift() as string;
        busy = true;
        try {
            const u = new w.SpeechSynthesisUtterance(sentence);
            const v = pick();
            if (v) { u.voice = v; u.lang = v.lang; }
            u.rate = 0.95;
            u.pitch = 1.02;
            u.onend = () => { busy = false; speakNext(); };
            u.onerror = () => { busy = false; speakNext(); };
            if (!said) { said = true; try { onFirstSound?.(); } catch (e) { /* label only */ } }
            w.speechSynthesis.speak(u);
        } catch (e) {
            busy = false;
        }
    };
    return {
        push(text: string) {
            if (stopped) return;
            const clean = spokenForm(text);
            if (!clean) return;
            for (const part of chunksOf(clean)) order.push(part);
            speakNext();
        },
        end() { return Promise.resolve(); },
        stop() {
            stopped = true;
            order.length = 0;
            try { w.speechSynthesis.cancel(); } catch (e) { /* already stopped */ }
        },
        spoke() { return said; },
    };
}

// One entry point for callers: the phone's own voice when it has Arabic, the service otherwise.
export function createSpeechQueue(voiceId: string, onFirstSound?: () => void): SpeechQueue {
    if (deviceSpeechAvailable()) return createDeviceSpeech(onFirstSound);
    return createCloudSpeech(voiceId, onFirstSound);
}

function createCloudSpeech(voiceId: string, onFirstSound?: () => void): SpeechQueue {
    const order: string[] = [];
    const jobs = new Map<string, Promise<Blob>>();
    let stopped = false;
    let running = false;
    let said = false;
    let drained: (() => void) | null = null;

    const settle = () => {
        if (running || order.length || !drained) return;
        const d = drained; drained = null; d();
    };

    const pump = async () => {
        if (running) return;
        running = true;
        try {
            while (!stopped && order.length) {
                const sentence = order.shift() as string;
                let blob: Blob | null = null;
                try {
                    blob = await (jobs.get(sentence) || audioForSentence(sentence, voiceId));
                } catch (e) {
                    blob = null;
                }
                if (stopped) break;
                if (!blob) continue;
                if (!said) { said = true; try { onFirstSound?.(); } catch (e) { /* label only */ } }
                const url = URL.createObjectURL(blob);
                try {
                    await playUrl(url);
                } finally {
                    URL.revokeObjectURL(url);
                }
                if (!stopped && order.length) await new Promise((r) => window.setTimeout(r, 260));
            }
        } finally {
            running = false;
            settle();
        }
    };

    return {
        push(text: string) {
            if (stopped) return;
            const clean = spokenForm(text);
            if (!clean) return;
            for (const part of chunksOf(clean)) {
                if (order.indexOf(part) >= 0) continue;
                order.push(part);
                if (!jobs.has(part)) jobs.set(part, audioForSentence(part, voiceId));
            }
            pump();
        },
        end() {
            if (stopped || (!running && !order.length)) return Promise.resolve();
            return new Promise<void>((resolve) => { drained = resolve; settle(); });
        },
        stop() {
            stopped = true;
            order.length = 0;
            jobs.clear();
            stopSpeaking();
            settle();
        },
        spoke() { return said; },
    };
}

// The whole reply at once, still spoken sentence by sentence so it starts on the first one.
export async function speakStreaming(
    text: string,
    voiceId: string,
    onStart?: () => void,
): Promise<Blob[]> {
    const clean = spokenForm(text).slice(0, 900);
    if (!clean) return [];
    const chunks = chunksOf(clean);
    const q = createSpeechQueue(voiceId, onStart);
    for (const c of chunks) q.push(c);
    await q.end();
    return chunks.map((c) => sentenceAudio.get(voiceId + '|' + c)).filter(Boolean) as Blob[];
}

export async function playBytes(blobs: Blob[]): Promise<void> {
    for (const b of blobs) {
        const url = URL.createObjectURL(b);
        try {
            await playUrl(url);
        } finally {
            URL.revokeObjectURL(url);
        }
    }
}

export async function speak(text: string, voiceId: string): Promise<void> {
    stopSpeaking();
    const clean = tashkeel(String(text || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[*_#`>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 900));
    if (!clean) return;
    const chunks = chunksOf(clean);
    if (!chunks.length) return;
    if (voiceId === SOFT_FEMALE_ID) {
        const dev = deviceEgyptianVoice();
        if (dev) {
            try {
                await speakOnDevice(clean, dev);
                return;
            } catch (e) { /* fall through to the service */ }
        }
    }
    const pending: (Promise<string> | null)[] = chunks.map(() => null);
    pending[0] = diacritise(chunks[0]).then((t) => synthCached(t, voiceId));
    for (let i = 0; i < chunks.length; i += 1) {
        if (i + 1 < chunks.length && !pending[i + 1]) pending[i + 1] = diacritise(chunks[i + 1]).then((t) => synthCached(t, voiceId));
        const url = await (pending[i] as Promise<string>);
        if (!current && i > 0) return; // stopped between chunks
        await playUrl(url);
    }
    current = null;
}

// ---- speech in -----------------------------------------------------------------------------

type ListenHandlers = {
    onPartial: (text: string) => void;
    onFinal: (text: string) => void;
    onError: (message: string, code?: string) => void;
    onEnd: () => void;
};

export type Listener = { stop: () => void };

export function listen(handlers: ListenHandlers): Listener {
    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
        handlers.onError('المتصفح ده مش بيدعم تحويل الكلام لكلام مكتوب. جرّب كروم على أندرويد.', 'unsupported');
        return { stop: () => undefined };
    }
    const rec = new Ctor();
    rec.lang = 'ar-EG';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = '';
    let ended = false;
    rec.onresult = (e: any) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i += 1) {
            const chunk = e.results[i][0].transcript;
            if (e.results[i].isFinal) finalText += chunk;
            else interim += chunk;
        }
        handlers.onPartial((finalText + ' ' + interim).trim());
    };
    rec.onerror = (e: any) => {
        const code = e && e.error ? String(e.error) : 'unknown';
        if (code === 'no-speech') handlers.onError('مسمعتش حاجة، جرّب تاني', code);
        else if (code === 'not-allowed' || code === 'service-not-allowed') handlers.onError('المتصفح رافض يستخدم الميكروفون. ' + MIC_HOWTO, code);
        else if (code === 'aborted') handlers.onError('', code);
        else handlers.onError('الميكروفون وقف (' + code + ')', code);
    };
    rec.onend = () => {
        if (ended) return;
        ended = true;
        if (finalText.trim()) handlers.onFinal(finalText.trim());
        handlers.onEnd();
    };
    try {
        rec.start();
    } catch (e) {
        handlers.onError('مقدرتش أبدأ الاستماع');
    }
    return {
        stop: () => {
            try { rec.stop(); } catch (e) { /* already stopped */ }
        },
    };
}
