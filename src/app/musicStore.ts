// The music player lives here, outside React, so it survives every screen change.
//
// The section, the chat, the settings sheet: all of them can mount and unmount as much as they
// like. The <audio> element and the current track are module state, created once, and React
// only subscribes to read them. That is what keeps a song playing when he leaves the music page.
import { useSyncExternalStore } from 'react';

export type Track = {
    key: string;
    source: 'audius' | 'itunes';
    title: string;
    artist: string;
    art: string;
    art2: string;
    art3?: string;
    duration: number;
    stream: string;
    full: boolean;
    plays?: number;
    ownerId?: string;
    genre?: string;
};

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export function ar(n: number | string): string {
    return String(n).split('').map((d) => (/[0-9]/.test(d) ? AR_DIGITS[Number(d)] : d)).join('');
}
export function clock(sec: number): string {
    if (!isFinite(sec) || sec <= 0) return '٠:٠٠';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return ar(m + ':' + (s < 10 ? '0' + s : s));
}
export function safeName(t: Track): string {
    const base = (t.title + ' - ' + t.artist).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    return (base || 'track') + (t.full ? '.mp3' : '-preview.m4a');
}

// ---------- tiny store helpers ----------
function slice<T>(initial: T) {
    let value = initial;
    const subs = new Set<() => void>();
    return {
        get: () => value,
        set(patch: Partial<T>) {
            value = { ...value, ...patch };
            subs.forEach((f) => f());
        },
        subscribe(cb: () => void) {
            subs.add(cb);
            return () => { subs.delete(cb); };
        },
    };
}

export type Now = { cur: Track | null; queue: Track[]; playing: boolean; buffering: boolean; err: string };
export type Progress = { pos: number; dur: number };
export type Dl = { key: string | null; pct: number };

const nowS = slice<Now>({ cur: null, queue: [], playing: false, buffering: false, err: '' });
const progS = slice<Progress>({ pos: 0, dur: 0 });
const dlS = slice<Dl>({ key: null, pct: 0 });

export function useNow(): Now {
    return useSyncExternalStore(nowS.subscribe, nowS.get, nowS.get);
}
export function useProgress(): Progress {
    return useSyncExternalStore(progS.subscribe, progS.get, progS.get);
}
export function useDownload(): Dl {
    return useSyncExternalStore(dlS.subscribe, dlS.get, dlS.get);
}

// ---------- the audio element, created once ----------
let el: HTMLAudioElement | null = null;
let toast = '';

function audio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (el) return el;
    const a = new Audio();
    a.preload = 'metadata';
    a.addEventListener('timeupdate', () => progS.set({ pos: a.currentTime || 0 }));
    a.addEventListener('loadedmetadata', () => progS.set({ dur: isFinite(a.duration) ? a.duration : 0 }));
    a.addEventListener('durationchange', () => progS.set({ dur: isFinite(a.duration) ? a.duration : 0 }));
    a.addEventListener('play', () => nowS.set({ playing: true }));
    a.addEventListener('pause', () => nowS.set({ playing: false }));
    a.addEventListener('waiting', () => nowS.set({ buffering: true }));
    a.addEventListener('playing', () => nowS.set({ buffering: false }));
    a.addEventListener('canplay', () => nowS.set({ buffering: false }));
    a.addEventListener('ended', () => { nowS.set({ playing: false }); step(1); });
    a.addEventListener('error', () => {
        nowS.set({ playing: false, buffering: false, err: 'المصدر ده مش راضي يشغّل دلوقتي، جرّب أغنية تانية.' });
    });
    el = a;
    return a;
}

// the phone's lock screen: title, cover, and working buttons
function announce(t: Track) {
    try {
        const ms = (navigator as any).mediaSession;
        if (!ms) return;
        const MM = (window as any).MediaMetadata;
        if (MM) ms.metadata = new MM({ title: t.title || 'بدون اسم', artist: t.artist || '𝐵𝑜𝑑𝑎', album: '𝐵𝑜𝑑𝑎', artwork: t.art ? [{ src: t.art, sizes: '480x480', type: 'image/jpeg' }] : [] });
        ms.setActionHandler('play', () => { void audio()?.play(); });
        ms.setActionHandler('pause', () => audio()?.pause());
        ms.setActionHandler('previoustrack', () => step(-1));
        ms.setActionHandler('nexttrack', () => step(1));
    } catch (e) { /* older browser: no lock screen controls */ }
}

export function play(t: Track, queue?: Track[]) {
    const a = audio();
    if (!a) return;
    nowS.set({ cur: t, queue: queue && queue.length ? queue : nowS.get().queue, err: '', buffering: true });
    progS.set({ pos: 0, dur: t.duration || 0 });
    a.src = t.stream;
    a.load();
    const p = a.play();
    if (p && typeof p.catch === 'function') p.catch(() => nowS.set({ buffering: false, playing: false }));
    announce(t);
}

export function toggle() {
    const a = audio();
    const { cur } = nowS.get();
    if (!a || !cur) return;
    if (a.paused) { const p = a.play(); if (p && typeof p.catch === 'function') p.catch(() => nowS.set({ err: 'مش قادر يشغّل، دوس تاني.' })); }
    else a.pause();
}

export function step(dir: number) {
    const { cur, queue } = nowS.get();
    if (!queue.length) return;
    const i = cur ? queue.findIndex((t) => t.key === cur.key) : -1;
    const n = i < 0 ? (dir > 0 ? 0 : queue.length - 1) : (i + dir + queue.length) % queue.length;
    play(queue[n]);
}

export function seek(v: number) {
    const a = audio();
    if (!a || !isFinite(a.duration)) return;
    a.currentTime = Math.max(0, Math.min(a.duration, v));
    progS.set({ pos: a.currentTime });
}

export function closePlayer() {
    const a = audio();
    if (a) a.pause();
    nowS.set({ cur: null, playing: false, buffering: false });
    progS.set({ pos: 0, dur: 0 });
}

export function clearError() {
    nowS.set({ err: '' });
}

let flashFn: (msg: string) => void = () => { };
export function onFlash(fn: (msg: string) => void) { flashFn = fn; }
export function flash(msg: string) { flashFn(msg); }

// ---------- saving a file ----------
export async function download(t: Track) {
    if (dlS.get().key) return;
    dlS.set({ key: t.key, pct: 0 });
    try {
        const res = await fetch(t.stream);
        if (!res.ok) throw new Error('http ' + res.status);
        const total = Number(res.headers.get('content-length') || 0);
        let got = 0;
        const chunks: Uint8Array[] = [];
        const body = res.body;
        if (body && typeof body.getReader === 'function') {
            const reader = body.getReader();
            for (; ;) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value) {
                    chunks.push(value);
                    got += value.length;
                    if (total) dlS.set({ pct: Math.min(99, Math.round((got / total) * 100)) });
                }
            }
        } else {
            chunks.push(new Uint8Array(await res.arrayBuffer()));
        }
        const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('content-type') || (t.full ? 'audio/mpeg' : 'audio/mp4') });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = safeName(t);
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 20000);
        dlS.set({ pct: 100 });
        flash(t.full ? 'الأغنية اتحفظت على جهازك.' : 'المعاينة اتحفظت (٣٠ ثانية).');
    } catch (e) {
        // no CORS for this host: hand the raw file to the browser instead
        try {
            const a = document.createElement('a');
            a.href = t.stream;
            a.download = safeName(t);
            a.rel = 'noopener';
            a.target = '_blank';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            flash('التحميل اتفتح في تاب جديد، احفظه من هناك.');
        } catch (e2) {
            flash('التحميل مش راضي يشتغل على المتصفح ده.');
        }
    } finally {
        window.setTimeout(() => dlS.set({ key: null, pct: 0 }), 900);
    }
}

// ---------- favourites, on the device ----------
const FAV_KEY = 'boda.music.favs.v1';

function loadFavs(): Track[] {
    try {
        const raw = localStorage.getItem(FAV_KEY);
        const list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) return [];
        return list.filter((t) => t && typeof t.key === 'string' && typeof t.stream === 'string').slice(0, 300);
    } catch (e) { return []; }
}

const favS = slice<{ list: Track[] }>({ list: [] });
let favLoaded = false;

function ensureFavs() {
    if (favLoaded || typeof window === 'undefined') return;
    favLoaded = true;
    favS.set({ list: loadFavs() });
}

export function useFavourites(): Track[] {
    ensureFavs();
    return useSyncExternalStore(favS.subscribe, () => favS.get().list, () => favS.get().list);
}

export function isFavourite(t: Track): boolean {
    ensureFavs();
    return favS.get().list.some((x) => x.key === t.key);
}

export function toggleFavourite(t: Track): boolean {
    ensureFavs();
    const list = favS.get().list;
    const has = list.some((x) => x.key === t.key);
    const next = has ? list.filter((x) => x.key !== t.key) : [t, ...list].slice(0, 300);
    favS.set({ list: next });
    try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch (e) { /* private mode: this session only */ }
    flash(has ? 'شيلناها من المفضلة.' : 'بقت في المفضلة.');
    return !has;
}
