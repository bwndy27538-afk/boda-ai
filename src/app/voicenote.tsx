// فويس نوت جوه الشات: فقاعة فيها تشغيل/إيقاف وموجة ومدة، والنص مكتوب تحتها.
// الصوت بيتطلب من عنوان التطبيق نفسه أول مرة بس، وبعدها بيتشغل من الكاش من غير ما يتولد تاني.
import React from 'react';
import { neuralSpeech } from './edgevoice';

const CORE = 'https://boda-ai.pages.dev';

// الصوت بيتجاب مرة واحدة لكل نص ويتخزن في الصفحة، فإعادة التشغيل مش بتولّد الصوت تاني.
const cache = new Map<string, string>();

// Which engine speaks: 'fast' answers in about a fifth of a second, 'voice' is the cloned
// Egyptian voice and takes seconds to warm up. Speed is the default because a voice note that
// arrives late is worse than one that sounds slightly less like him.
let ENGINE: 'fast' | 'voice' = 'fast';
export function setVoiceEngine(v: string) { ENGINE = v === 'voice' ? 'voice' : 'fast'; }

export function ttsUrl(text: string): string {
    const base = CORE + '/api/tts?t=' + encodeURIComponent(String(text || '').slice(0, 300));
    return ENGINE === 'voice' ? base : base + '&engine=basic';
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

// A voice note is spoken sentence by sentence: short pieces are what these engines handle
// best, and the first one can start playing before the rest exist.
function splitLines(text: string): string[] {
    const parts = String(text || '').split(/(?<=[.!?\u061F\u06D4])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
    const out: string[] = [];
    for (const p of parts) {
        if (p.length <= 140) { out.push(p); continue; }
        let rest = p;
        while (rest.length > 140) {
            let cut = rest.lastIndexOf(' ', 140);
            if (cut < 60) cut = 140;
            out.push(rest.slice(0, cut).trim());
            rest = rest.slice(cut).trim();
        }
        if (rest) out.push(rest);
    }
    return out.length ? out.slice(0, 8) : [String(text || '').slice(0, 140)];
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

    // Sentences are fetched one by one so the first one can play while the rest are still
    // being generated; each sentence is cached by its own text, so a replay costs nothing.
    const [queue, setQueue] = React.useState<string[]>([]);
    const qRef = React.useRef<string[]>([]);
    const putQueue = (list: string[]) => { qRef.current = list; setQueue(list); };
    const qi = React.useRef(0);
    const pulling = React.useRef(false);

    const fetchLine = async (line: string): Promise<string> => {
        const known = cache.get(line);
        if (known) return known;
        const r = await fetch(ttsUrl(line));
        if (!r.ok) throw new Error('tts');
        setEngine(r.headers.get('X-Engine') || '');
        const url = URL.createObjectURL(await r.blob());
        cache.set(line, url);
        return url;
    };

    const playAt = async (i: number) => {
        qi.current = i;
        const src = qRef.current[i];
        if (!src) { setPlaying(false); return; }
        const a = make(src);
        a.onended = () => {
            setPlaying(false);
            setPos(0);
            const next = qi.current + 1;
            if (next < qRef.current.length) { qi.current = next; setPlaying(true); playAt(next); }
        };
        await a.play();
        setPlaying(true);
    };

    const toggle = async () => {
        if (playing && audioRef.current) { audioRef.current.pause(); setPlaying(false); return; }
        setFailed(false);
        if (queue.length) { playAt(qi.current); return; }
        setLoading(true);
        try {
            const lines = splitLines(clean);
            const first = await fetchLine(lines[0]);
            putQueue([first]);
            setLoading(false);
            playAt(0);
            // The rest fill in behind playback.
            if (lines.length > 1) {
                const rest: string[] = [first];
                for (let i = 1; i < lines.length; i += 1) {
                    try { rest[i] = await fetchLine(lines[i]); putQueue(rest.filter(Boolean)); } catch (e) { break; }
                }
                putQueue(rest.filter(Boolean));
            }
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
