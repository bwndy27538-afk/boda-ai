// Voice: speech in through the browser's own recognition, speech out through a free keyless
// text-to-speech service with real voice variety (Microsoft Edge voices, not Google's).
// Everything degrades to "not available here" instead of breaking the text chat.

export type Voice = { id: string; label: string };

// The service wants the exact option string, so the ids carry the descriptor.
export const VOICES: Voice[] = [
    { id: 'ar-EG-SalmaNeural - ar-EG (Female)', label: 'سلمى — مصرية' },
    { id: 'ar-EG-ShakirNeural - ar-EG (Male)', label: 'شاكر — مصري' },
    { id: 'ar-SA-ZariyahNeural - ar-SA (Female)', label: 'زارية — سعودية' },
    { id: 'ar-SA-HamedNeural - ar-SA (Male)', label: 'حامد — سعودي' },
    { id: 'ar-SY-AmanyNeural - ar-SY (Female)', label: 'أماني — شامية' },
    { id: 'ar-MA-MounaNeural - ar-MA (Female)', label: 'منى — مغربية' },
];

const SPACE = 'https://innoai-edge-tts-text-to-speech.hf.space';

export function speechInSupported(): boolean {
    const w = window as any;
    return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function speechOutSupported(): boolean {
    return typeof window !== 'undefined' && typeof window.Audio === 'function';
}

// One request to the Space: it answers with a file URL we then fetch and play.
async function synthesize(text: string, voiceId: string): Promise<string> {
    const post = await fetch(SPACE + '/gradio_api/call/tts_interface', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [text, voiceId, 0, 0] }),
    });
    if (!post.ok) throw new Error('خدمة الصوت مش بترد (' + post.status + ')');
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

export function stopSpeaking(): void {
    if (current) {
        try { current.pause(); } catch (e) { /* already stopped */ }
        current = null;
    }
}

// Speak the text and resolve when playback ends, so the hands-free loop can listen again.
export async function speak(text: string, voiceId: string): Promise<void> {
    stopSpeaking();
    const clean = String(text || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[*_#`>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 900);
    if (!clean) return;
    const url = await synthesize(clean, voiceId);
    const audio = new Audio(url);
    current = audio;
    await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('الصوت مفتحش'));
        audio.play().catch(() => reject(new Error('المتصفح منع التشغيل التلقائي للصوت')));
    });
    if (current === audio) current = null;
}

type ListenHandlers = {
    onPartial: (text: string) => void;
    onFinal: (text: string) => void;
    onError: (message: string) => void;
    onEnd: () => void;
};

export type Listener = { stop: () => void };

export function listen(handlers: ListenHandlers): Listener {
    const w = window as any;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
        handlers.onError('المتصفح ده مش بيدعم الكلام. جرّب كروم على أندرويد.');
        return { stop: () => undefined };
    }
    const rec = new Ctor();
    rec.lang = 'ar-EG';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let finalText = '';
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
        if (code === 'no-speech') handlers.onError('مسمعتش حاجة، جرّب تاني');
        else if (code === 'not-allowed' || code === 'service-not-allowed') handlers.onError('المتصفح رافض يستخدم الميكروفون. لازم تسمح بالصلاحية.');
        else handlers.onError('الميكروفون وقف (' + code + ')');
    };
    rec.onend = () => {
        if (finalText.trim()) handlers.onFinal(finalText.trim());
        handlers.onEnd();
    };
    try {
        rec.start();
    } catch (e) {
        handlers.onError('مقدرتش أبدأ الاستماع');
    }
    return { stop: () => { try { rec.stop(); } catch (e) { /* already stopped */ } } };
}
