// فويس نوت جوه الشات: فقاعة فيها تشغيل/إيقاف وموجة ومدة، والنص مكتوب تحتها.
// الصوت بيتطلب من عنوان التطبيق نفسه أول مرة بس، وبعدها بيتشغل من الكاش من غير ما يتولد تاني.
import React from 'react';
import { neuralSpeech } from './edgevoice';

const CORE = 'https://boda-ai.pages.dev';

// الصوت بيتجاب مرة واحدة لكل نص ويتخزن في الصفحة، فإعادة التشغيل مش بتولّد الصوت تاني.
const cache = new Map<string, string>();

export function ttsUrl(text: string): string {
    return CORE + '/api/tts?t=' + encodeURIComponent(String(text || '').slice(0, 300));
}

// أعمدة الموجة مش عشوائية: بتتشتق من النص، فالفكرة نفسها بتبان بنفس الشكل كل مرة.
function bars(text: string, n = 26): number[] {
    let h = 0;
    for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) % 100000;
    const out: number[] = [];
    for (let i = 0; i < n; i += 1) {
        h = (h * 1103515245 + 12345) % 2147483648;
        out.push(22 + (h % 70));
    }
    return out;
}

export function VoiceNote({ text }: { text: string }) {
    const clean = String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
    const audioRef = React.useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = React.useState(false);
    const [engine, setEngine] = React.useState('');
    const [loading, setLoading] = React.useState(false);
    const [failed, setFailed] = React.useState(false);
    const [dur, setDur] = React.useState(0);
    const [pos, setPos] = React.useState(0);
    const barsRef = React.useMemo(() => bars(clean), [clean]);

    const make = (src: string) => {
        const a = new Audio(src);
        a.preload = 'auto';
        a.onloadedmetadata = () => setDur(a.duration || 0);
        a.ontimeupdate = () => setPos(a.currentTime || 0);
        a.onended = () => { setPlaying(false); setPos(0); };
        a.onerror = () => { setFailed(true); setLoading(false); setPlaying(false); };
        audioRef.current = a;
        return a;
    };

    const toggle = async () => {
        if (playing && audioRef.current) { audioRef.current.pause(); setPlaying(false); return; }
        setLoading(true);
        setFailed(false);
        try {
            let a = audioRef.current;
            if (!a) {
                const known = cache.get(clean);
                if (known) { a = make(known); }
                else {
                    let url = '';
                    const arabic = /[\u0600-\u06ff]/.test(clean);
                    try {
                        // Arabic first goes to the cloned voice on our own server.
                        if (arabic) {
                            const r = await fetch(ttsUrl(clean));
                            if (!r.ok) throw new Error('tts');
                            setEngine(r.headers.get('X-Engine') || '');
                            url = URL.createObjectURL(await r.blob());
                        } else {
                            const blob = await neuralSpeech(clean);
                            setEngine('neural');
                            url = URL.createObjectURL(blob);
                        }
                    } catch (e) {
                        // Refused or offline: the server voice, then the device's own speech.
                        const r = await fetch(ttsUrl(clean));
                        if (!r.ok) throw new Error('tts');
                        setEngine(r.headers.get('X-Engine') || '');
                        url = URL.createObjectURL(await r.blob());
                    }
                    cache.set(clean, url);
                    a = make(url);
                }
            }
            await a.play();
            setPlaying(true);
        } catch (e) {
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    const pct = dur ? Math.min(1, pos / dur) : 0;
    const mmss = (s: number) => {
        if (!isFinite(s) || s <= 0) return '0:00';
        const m = Math.floor(s / 60), r = Math.round(s % 60);
        return m + ':' + (r < 10 ? '0' + r : String(r));
    };

    return (
        <div className="vnote" dir="rtl">
            <button type="button" className={'vnote-btn' + (playing ? ' on' : '')} onClick={toggle} aria-label={playing ? 'إيقاف الصوت' : 'تشغيل الصوت'}>
                {playing ? <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="3.4" height="14" rx="1" /><rect x="13.6" y="5" width="3.4" height="14" rx="1" /></svg>
                    : <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>}
            </button>
            <div className="vnote-wave" aria-hidden="true">
                {barsRef.map((h, i) => (
                    <span key={i} className={'vnote-bar' + (i / barsRef.length <= pct ? ' done' : '') + (playing ? ' live' : '')} style={{ height: h + '%' }} />
                ))}
            </div>
            <span className="vnote-time" dir="ltr">{failed ? 'الصوت مش متاح دلوقتي' : loading ? '…' : playing ? mmss(pos) + ' / ' + mmss(dur) : mmss(dur)}</span>
            {engine && engine !== 'clone' && !loading && !failed ? <span className="vnote-alt" title="الصوت الأساسي مش متاح دلوقتي، ده صوت بديل">صوت بديل</span> : null}
            {failed && <button type="button" className="ghost tiny" onClick={toggle}>جرّب تاني</button>}
            <p className="vnote-text">{clean}</p>
        </div>
    );
}
