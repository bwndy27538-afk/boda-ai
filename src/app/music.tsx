// Music: its own section, kept in one file that imports nothing from App.tsx, so it can be
// dropped in without touching the chat code.
//
// Source, tested live before building on it:
//  - Audius (api.audius.co): free, no key, no account, CORS open, full-length 320 kbps MP3
//    streams that a browser can also save. This is the engine.
//  - iTunes Search: no full songs (its audio is exactly 30s), but the best catalogue and
//    covers. Used to fill the gaps, always labelled as a preview.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './music.css';

const AUDIUS = 'https://api.audius.co';
const APP_NAME = 'BodaAI';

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
function ar(n: number | string): string {
    return String(n).split('').map((d) => (/[0-9]/.test(d) ? AR_DIGITS[Number(d)] : d)).join('');
}
function clock(sec: number): string {
    if (!isFinite(sec) || sec <= 0) return '٠:٠٠';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return ar(m + ':' + (s < 10 ? '0' + s : s));
}

// Arabic search needs the spelling variants folded together, otherwise "ام كلثوم" and
// "أم كلثوم" are two different searches.
function fold(s: string): string {
    return String(s || '')
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[ؤئ]/g, 'ء')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

function dedupeKey(t: Track): string {
    return fold(t.title).replace(/[^\p{L}\p{N} ]/gu, '') + '|' + fold(t.artist).split(' ')[0];
}

async function audiusSearch(q: string, limit = 30): Promise<Track[]> {
    const url = AUDIUS + '/v1/tracks/search?query=' + encodeURIComponent(q) + '&app_name=' + APP_NAME + '&limit=' + limit;
    const res = await fetch(url);
    if (!res.ok) throw new Error('audius ' + res.status);
    const json = await res.json();
    const list: any[] = Array.isArray(json && json.data) ? json.data : [];
    return list.map((t) => ({
        key: 'a:' + t.id,
        source: 'audius' as const,
        title: String(t.title || ''),
        artist: String((t.user && t.user.name) || ''),
        art: String((t.artwork && (t.artwork['480x480'] || t.artwork['150x150'])) || ''),
        art2: String((t.artwork && (t.artwork['150x150'] || t.artwork['480x480'])) || ''),
        art3: String((t.user && t.user.profile_picture && (t.user.profile_picture['150x150'] || t.user.profile_picture['480x480'])) || ''),
        duration: Number(t.duration) || 0,
        stream: AUDIUS + '/v1/tracks/' + t.id + '/stream?app_name=' + APP_NAME,
        full: true,
        plays: Number(t.play_count) || 0,
        ownerId: String((t.user && t.user.id) || ''),
        genre: String(t.genre || ''),
    }));
}

async function audiusUserTop(userId: string, limit = 50): Promise<Track[]> {
    const res = await fetch(AUDIUS + '/v1/users/' + userId + '/tracks?app_name=' + APP_NAME + '&limit=' + limit + '&sort=plays');
    if (!res.ok) throw new Error('audius ' + res.status);
    const json = await res.json();
    const list: any[] = Array.isArray(json && json.data) ? json.data : [];
    return list.map((t) => ({
        key: 'a:' + t.id,
        source: 'audius' as const,
        title: String(t.title || ''),
        artist: String((t.user && t.user.name) || ''),
        art: String((t.artwork && (t.artwork['480x480'] || t.artwork['150x150'])) || ''),
        art2: String((t.artwork && (t.artwork['150x150'] || t.artwork['480x480'])) || ''),
        art3: String((t.user && t.user.profile_picture && (t.user.profile_picture['150x150'] || t.user.profile_picture['480x480'])) || ''),
        duration: Number(t.duration) || 0,
        stream: AUDIUS + '/v1/tracks/' + t.id + '/stream?app_name=' + APP_NAME,
        full: true,
        plays: Number(t.play_count) || 0,
        ownerId: String((t.user && t.user.id) || ''),
        genre: String(t.genre || ''),
    } as Track));
}

async function audiusTrending(limit = 24): Promise<Track[]> {
    const res = await fetch(AUDIUS + '/v1/tracks/trending?app_name=' + APP_NAME + '&limit=' + limit);
    if (!res.ok) throw new Error('audius ' + res.status);
    const json = await res.json();
    const list: any[] = Array.isArray(json && json.data) ? json.data : [];
    return list.map((t) => ({
        key: 'a:' + t.id,
        source: 'audius' as const,
        title: String(t.title || ''),
        artist: String((t.user && t.user.name) || ''),
        art: String((t.artwork && (t.artwork['480x480'] || t.artwork['150x150'])) || ''),
        art2: String((t.artwork && (t.artwork['150x150'] || t.artwork['480x480'])) || ''),
        art3: String((t.user && t.user.profile_picture && (t.user.profile_picture['150x150'] || t.user.profile_picture['480x480'])) || ''),
        duration: Number(t.duration) || 0,
        stream: AUDIUS + '/v1/tracks/' + t.id + '/stream?app_name=' + APP_NAME,
        full: true,
        plays: Number(t.play_count) || 0,
        ownerId: String((t.user && t.user.id) || ''),
        genre: String(t.genre || ''),
    }));
}

async function itunesSearch(q: string, limit = 25): Promise<Track[]> {
    const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(q) + '&entity=song&limit=' + limit;
    const res = await fetch(url);
    if (!res.ok) throw new Error('itunes ' + res.status);
    const json = await res.json();
    const list: any[] = Array.isArray(json && json.results) ? json.results : [];
    return list
        .filter((r) => r && r.previewUrl && r.kind === 'song')
        .map((r) => ({
            key: 'i:' + r.trackId,
            source: 'itunes' as const,
            title: String(r.trackName || ''),
            artist: String(r.artistName || ''),
            art: String(r.artworkUrl100 || '').replace(/\/100x100bb\.(jpg|png)$/, '/600x600bb.$1'),
            art2: String(r.artworkUrl100 || ''),
            duration: Math.round((Number(r.trackTimeMillis) || 0) / 1000),
            stream: String(r.previewUrl),
            full: false,
            genre: String(r.primaryGenreName || ''),
        }));
}

function safeName(t: Track): string {
    const base = (t.title + ' - ' + t.artist).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    return (base || 'track') + (t.full ? '.mp3' : '-preview.m4a');
}

// Covers come from Audius nodes and a few of those nodes are down or hang. Try the big size,
// then the small one, then the artist's own picture, then a drawn plate. A timeout moves the
// chain along, because a hanging image never fires an error at all, and the plate underneath
// means a slow cover never shows up as a black hole.
function Art(props: { src: string; src2?: string; src3?: string; letter?: string }): React.ReactElement {
    const [step, setStep] = React.useState(0);
    const [near, setNear] = React.useState(false);
    const imgRef = React.useRef<HTMLImageElement | null>(null);
    const chain = [props.src, props.src2 || '', props.src3 || ''];
    const url = chain[step] || '';

    React.useEffect(() => {
        const el = imgRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
        const io = new IntersectionObserver((es) => {
            for (const e of es) if (e.isIntersecting) { setNear(true); io.disconnect(); }
        }, { rootMargin: '260px' });
        io.observe(el);
        return () => io.disconnect();
    }, [url]);

    React.useEffect(() => {
        if (!url || !near) return;
        const t = window.setTimeout(() => {
            const el = imgRef.current;
            if (!el || !el.complete || el.naturalWidth === 0) setStep((s2) => s2 + 1);
        }, 5000);
        return () => window.clearTimeout(t);
    }, [url, near]);

    return (
        <React.Fragment>
            {url !== '' && (
                <img
                    ref={imgRef}
                    src={url}
                    alt=""
                    loading={near ? 'eager' : 'lazy'}
                    decoding="async"
                    onError={() => setStep((s2) => s2 + 1)}
                />
            )}
            {url === '' && (
                <span className="m-art-ph" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="34" height="34">
                        <circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
                        <circle cx="12" cy="12" r="6.4" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.3" />
                        <circle cx="12" cy="12" r="2.4" fill="currentColor" opacity="0.55" />
                    </svg>
                    <b>{props.letter || '♪'}</b>
                </span>
            )}
        </React.Fragment>
    );
}


// ---------- the same artist, in both scripts ----------
// Audius is a text search: "Amr Diab" and "عمرو دياب" are two unrelated queries that return
// two different, both incomplete, slices of the catalogue. He types both. So the section
// carries the spellings of the Egyptian/Arab artists people actually search for, runs every
// spelling, and merges the answers.
const ARTISTS: [string, string[]][] = [
    ['عمرو دياب', ['amr diab', 'amro diab', 'amr deab']],
    ['محمد منير', ['mohamed mounir', 'mohamed monir', 'mohammed mounir']],
    ['ام كلثوم', ['om kalthoum', 'umm kulthum', 'um kulthum', 'om kolthoum', 'oum kalthoum']],
    ['عبد الحليم حافظ', ['abdel halim hafez', 'abd el halim hafez', 'abdelhalim hafez', 'abdul halim hafez']],
    ['فيروز', ['fairuz', 'fairouz', 'fayrouz']],
    ['تامر حسني', ['tamer hosny', 'tamer hosni', 'tamer husni']],
    ['شيرين', ['sherine', 'shireen', 'sherin abdel wahab']],
    ['محمد حماقي', ['mohamed hamaki', 'hamaki', 'mohamed hamaky']],
    ['اليسا', ['elissa', 'elisa']],
    ['نانسي عجرم', ['nancy ajram']],
    ['وائل كفوري', ['wael kfoury', 'wael kafoury']],
    ['رامي صبري', ['ramy sabry', 'rami sabry']],
    ['كاظم الساهر', ['kadim al sahir', 'kadim alsaher', 'kazem al saher']],
    ['حسين الجسمي', ['hussein al jasmi', 'husain al jasmi']],
    ['اصالة', ['assala', 'asala', 'assala nasri']],
    ['ماجد المهندس', ['majid al muhandis', 'majed al muhandis']],
    ['محمد عبده', ['mohammed abdo', 'mohamed abdo']],
    ['طلال مداح', ['talal maddah', 'talal madah']],
    ['نجاة', ['nagat al saghira', 'najat']],
    ['وردة', ['warda al jazairia', 'warda']],
    ['هاني شاكر', ['hany shaker', 'hani shaker']],
    ['بهاء سلطان', ['bahaa sultan', 'baha sultan']],
    ['مصطفى حجازي', ['mostafa hegazy', 'mustafa hegazy']],
    ['محمد رمضان', ['mohamed ramadan', 'mohammed ramadan']],
    ['مروان بابلو', ['marwan pablo']],
    ['كايروكي', ['cairokee']],
    ['شارموفرز', ['sharmoofers']],
    ['وسط البلد', ['wust el balad', 'wast el balad']],
    ['مسار اجباري', ['masar egbari']],
    ['انغام', ['angham']],
    ['روبي', ['ruby']],
    ['هيفاء وهبي', ['haifa wehbe', 'haifa wahbe']],
    ['نوال الزغبي', ['nawal al zoghbi', 'nawal el zoghbi']],
    ['ميريام فارس', ['myriam fares', 'miriam fares']],
    ['سعد لمجرد', ['saad lamjarred', 'saad lamjared']],
    ['جورج وسوف', ['george wassouf', 'george wassof']],
    ['عاصي الحلاني', ['assi el hallani', 'assi al hallani']],
    ['راغب علامة', ['ragheb alama', 'ragheb alameh']],
    ['فضل شاكر', ['fadel shaker', 'fadl shaker']],
    ['حمادة هلال', ['hamada helal']],
    ['محمود العسيلي', ['mahmoud el esaily', 'mahmoud el essily']],
    ['احمد سعد', ['ahmed saad', 'ahmad saad']],
    ['محمد فؤاد', ['mohamed fouad', 'mohammed fuad']],
    ['ايهاب توفيق', ['ehab tawfik', 'ihab tawfik']],
    ['عمرو مصطفى', ['amr mostafa']],
    ['حكيم', ['hakim']],
    ['سميرة سعيد', ['samira said']],
    ['مروان خوري', ['marwan khoury']],
    ['عمر خيرت', ['omar khairat']],
    ['داليدا', ['dalida']],
    ['ويجز', ['wegz']],
    ['افروتو', ['afroto']],
];

const hasArabic = (s: string) => /[\u0600-\u06FF]/.test(s);

function uniq(list: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const x of list) {
        const k = fold(x);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        out.push(x.trim());
    }
    return out;
}

// every spelling worth asking for, the one he typed first
function nameForms(q: string): string[] {
    const f = fold(q);
    const out: string[] = [q];
    for (const [ar, lats] of ARTISTS) {
        if (fold(ar) === f) { out.push(...lats); break; }
        if (lats.some((l) => fold(l) === f)) { out.push(ar, ...lats); break; }
    }
    return uniq(out).slice(0, 4);
}

// For an artist nobody listed above: the results themselves carry the other spelling, because
// a track called "Baed El Layale - Amr Diab بعد الليالى - عمرو دياب" contains both.
const STOP = new Set(['remix', 'audio', 'lyrics', 'lyric', 'video', 'official', 'music', 'song', 'ft', 'feat', 'prod', 'original', 'mix', 'version', 'cover', 'live', 'the', 'and', 'with', 'mp3', 'new', 'album']);

function deriveLatin(tracks: Track[]): string[] {
    const counts = new Map<string, number>();
    const bump = (text: string) => {
        const words = (text || '').toLowerCase().match(/[a-z][a-z'’]{2,}/g) || [];
        for (let i = 0; i < words.length; i++) {
            if (STOP.has(words[i])) continue;
            const one = words[i];
            counts.set(one, (counts.get(one) || 0) + 1);
            if (i + 1 < words.length && !STOP.has(words[i + 1])) {
                const two = one + ' ' + words[i + 1];
                counts.set(two, (counts.get(two) || 0) + 1);
            }
        }
    };
    for (const t of tracks.slice(0, 14)) { bump(t.artist); bump(t.title); }
    return [...counts.entries()]
        .filter(([k, n]) => n >= 2 && k.includes(' '))
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k)
        .slice(0, 2);
}

// an uploader who is the artist himself: their whole catalogue is worth pulling in
function artistOwners(tracks: Track[], forms: string[]): string[] {
    const wanted = forms.map(fold);
    const score = new Map<string, { id: string; n: number }>();
    for (const t of tracks) {
        const n = fold(t.artist);
        if (!n) continue;
        if (!wanted.some((w) => n === w || n.startsWith(w + ' ') || w.startsWith(n + ' '))) continue;
        const id = (t as any).ownerId as string;
        if (!id) continue;
        const cur = score.get(id) || { id, n: 0 };
        cur.n += 1;
        score.set(id, cur);
    }
    return [...score.values()].sort((a, b) => b.n - a.n).slice(0, 3).map((x) => x.id);
}

export default function MusicSection({ onBack }: { onBack?: () => void } = {}): React.ReactElement {
    const [q, setQ] = useState('');
    const [tracks, setTracks] = useState<Track[]>([]);
    const [phase, setPhase] = useState<'idle' | 'searching' | 'done' | 'error'>('idle');
    const [seeded, setSeeded] = useState(false);
    const [audiusDown, setAudiusDown] = useState(false);
    const [noFull, setNoFull] = useState(false);

    const [cur, setCur] = useState<Track | null>(null);
    const [playing, setPlaying] = useState(false);
    const [pos, setPos] = useState(0);
    const [dur, setDur] = useState(0);
    const [buffering, setBuffering] = useState(false);
    const [err, setErr] = useState('');

    const [dlKey, setDlKey] = useState<string | null>(null);
    const [dlPct, setDlPct] = useState(0);
    const [toast, setToast] = useState('');

    const audioRef = useRef<HTMLAudioElement | null>(null);
    const seq = useRef(0);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const qRef = useRef('');
    qRef.current = q;

    // one audio element for the whole section, created once
    useEffect(() => {
        const a = new Audio();
        a.preload = 'metadata';
        audioRef.current = a;
        const onTime = () => setPos(a.currentTime || 0);
        const onMeta = () => setDur(isFinite(a.duration) ? a.duration : 0);
        const onPlay = () => setPlaying(true);
        const onPause = () => setPlaying(false);
        const onWait = () => setBuffering(true);
        const onCanPlay = () => setBuffering(false);
        const onEnd = () => {
            setPlaying(false);
            setPos(0);
            nextRef.current(true);
        };
        const onErr = () => {
            setPlaying(false);
            setBuffering(false);
            setErr('المصدر ده مش راضي يشغّل دلوقتي، جرّب أغنية تانية.');
        };
        a.addEventListener('timeupdate', onTime);
        a.addEventListener('loadedmetadata', onMeta);
        a.addEventListener('durationchange', onMeta);
        a.addEventListener('play', onPlay);
        a.addEventListener('pause', onPause);
        a.addEventListener('waiting', onWait);
        a.addEventListener('playing', onCanPlay);
        a.addEventListener('canplay', onCanPlay);
        a.addEventListener('ended', onEnd);
        a.addEventListener('error', onErr);
        return () => {
            a.pause();
            a.removeEventListener('timeupdate', onTime);
            a.removeEventListener('loadedmetadata', onMeta);
            a.removeEventListener('durationchange', onMeta);
            a.removeEventListener('play', onPlay);
            a.removeEventListener('pause', onPause);
            a.removeEventListener('waiting', onWait);
            a.removeEventListener('playing', onCanPlay);
            a.removeEventListener('canplay', onCanPlay);
            a.removeEventListener('ended', onEnd);
            a.removeEventListener('error', onErr);
            audioRef.current = null;
        };
    }, []);

    // the first screen is never empty: trending, so one tap already plays something
    useEffect(() => {
        let dead = false;
        audiusTrending(24)
            .then((t) => { if (!dead && t.length) { setTracks(t); setSeeded(true); setPhase('done'); } })
            .catch(() => { if (!dead) { setAudiusDown(true); setPhase('done'); } });
        return () => { dead = true; };
    }, []);

    const reseed = useCallback(() => {
        setNoFull(false);
        audiusTrending(24)
            .then((t) => { if (t.length) { setTracks(t); setSeeded(true); setPhase('done'); } })
            .catch(() => { setAudiusDown(true); });
    }, []);

    const flash = useCallback((msg: string) => {
        setToast(msg);
        window.setTimeout(() => setToast((t) => (t === msg ? '' : t)), 2600);
    }, []);

    const run = useCallback(async (text: string) => {
        const term = text.trim();
        if (!term) return;
        const mine = ++seq.current;
        setPhase('searching');
        setErr('');

        // every spelling of the name, all at once
        const forms = nameForms(term);
        const [round, itunesList] = await Promise.all([
            Promise.all(forms.map((f) => audiusSearch(f, 50).then((list) => ({ ok: true, list })).catch(() => ({ ok: false, list: [] as Track[] })))),
            itunesSearch(term, 40).catch(() => [] as Track[]),
        ]);
        if (mine !== seq.current) return;

        let anyAudius = round.some((r) => r.ok);
        let pool: Track[] = [];
        for (const r of round) pool = pool.concat(r.list);

        // an artist nobody listed: read the other spelling off the results themselves
        if (pool.length < 6 && hasArabic(term)) {
            const guess = deriveLatin(pool.length ? pool : itunesList).filter((c) => fold(c) !== fold(term));
            if (guess.length) {
                const more = await Promise.all(guess.map((f) => audiusSearch(f, 50).catch(() => [] as Track[])));
                if (mine !== seq.current) return;
                for (const l of more) if (l.length) { anyAudius = true; pool = pool.concat(l); forms.push(...guess); }
            }
        }

        // the artist's own account, when the results show one: pull their catalogue too
        const owners = artistOwners(pool, forms);
        if (owners.length) {
            const tops = await Promise.all(owners.map((id) => audiusUserTop(id).catch(() => [] as Track[])));
            if (mine !== seq.current) return;
            for (const l of tops) pool = pool.concat(l);
        }

        // full songs first, then the ones that actually carry the name, then the most played
        const wanted = forms.map(fold);
        // a name counts as found when a whole spelling is there, or when half its words are
        // (that is what lets "Mohamed mouner" answer "محمد منير" without letting "AMOR TÓXICO" in)
        const parts = wanted.map((w) => w.split(' ').filter((x) => x.length >= 3));
        const hit = (t: Track) => {
            const hay = fold(t.title) + ' ' + fold(t.artist);
            for (let i = 0; i < wanted.length; i++) {
                if (wanted[i] !== '' && hay.includes(wanted[i])) return 1;
                const tk = parts[i];
                if (!tk.length) continue;
                let n = 0;
                for (const x of tk) if (hay.includes(x)) n += 1;
                if (n >= Math.ceil(tk.length / 2)) return 1;
            }
            return 0;
        };
        const all = pool.concat(itunesList);
        all.sort((a, b) => {
            if (a.full !== b.full) return a.full ? -1 : 1;
            const d = hit(b) - hit(a);
            if (d !== 0) return d;
            return (b.plays || 0) - (a.plays || 0);
        });

        // fuzzy search drags in noise ("AMOR TÓXICO" for "Amr Diab"), so once there are enough
        // real name matches the rest is dropped instead of padding the grid with strangers
        const strong = all.filter((t) => hit(t) === 1);
        const list = strong.length >= 6 ? strong : all;

        const seen = new Set<string>();
        const merged: Track[] = [];
        for (const t of list) {
            const k = dedupeKey(t);
            if (seen.has(k)) continue;
            seen.add(k);
            merged.push(t);
            if (merged.length >= 90) break;
        }

        setAudiusDown(!anyAudius);
        setNoFull(merged.length > 0 && !merged.some((t) => t.full));
        setTracks(merged);
        setSeeded(false);
        setPhase('done');
        // no toast on an empty result: the empty state in the page already says it
    }, []);

    // typing searches itself, a beat after the last key, like YouTube's suggestions
    useEffect(() => {
        const term = q.trim();
        if (!term) { setPhase('idle'); return; }
        const t = window.setTimeout(() => { void run(term); }, 320);
        return () => window.clearTimeout(t);
    }, [q, run]);

    const play = useCallback((t: Track) => {
        const a = audioRef.current;
        if (!a) return;
        setErr('');
        setCur(t);
        setPos(0);
        setDur(t.duration || 0);
        setBuffering(true);
        a.src = t.stream;
        a.load();
        const p = a.play();
        if (p && typeof p.catch === 'function') {
            p.catch(() => { setBuffering(false); setPlaying(false); });
        }
    }, []);

    const toggle = useCallback(() => {
        const a = audioRef.current;
        if (!a || !cur) return;
        if (a.paused) { void a.play().catch(() => setErr('مش قادر يشغّل، دوس تاني.')); }
        else a.pause();
    }, [cur]);

    const step = useCallback((dir: number) => {
        if (!tracks.length) return;
        const i = cur ? tracks.findIndex((t) => t.key === cur.key) : -1;
        const n = i < 0 ? (dir > 0 ? 0 : tracks.length - 1) : (i + dir + tracks.length) % tracks.length;
        play(tracks[n]);
    }, [tracks, cur, play]);

    // the ended handler needs the newest step, without re-binding the audio element
    const nextRef = useRef<(auto?: boolean) => void>(() => { });
    nextRef.current = (auto?: boolean) => {
        if (!tracks.length) return;
        const i = cur ? tracks.findIndex((t) => t.key === cur.key) : -1;
        const n = (i + 1) % tracks.length;
        if (auto && i < 0) return;
        play(tracks[n]);
    };

    const seek = useCallback((v: number) => {
        const a = audioRef.current;
        if (!a || !isFinite(a.duration)) return;
        a.currentTime = Math.max(0, Math.min(a.duration, v));
        setPos(a.currentTime);
    }, []);

    const download = useCallback(async (t: Track) => {
        if (dlKey) return;
        setDlKey(t.key);
        setDlPct(0);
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
                        if (total) setDlPct(Math.min(99, Math.round((got / total) * 100)));
                    }
                }
            } else {
                const buf = new Uint8Array(await res.arrayBuffer());
                chunks.push(buf);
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
            setDlPct(100);
            flash(t.full ? 'الأغنية اتحفظت على جهازك.' : 'المعاينة اتحفظت (٣٠ ثانية).');
        } catch (e) {
            // no fetch/CORS for this host: hand the raw file to the browser instead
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
            window.setTimeout(() => { setDlKey(null); setDlPct(0); }, 900);
        }
    }, [dlKey, flash]);

    const shown = useMemo(() => tracks, [tracks]);
    const fullCount = useMemo(() => tracks.filter((t) => t.full).length, [tracks]);
    const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;

    return (
        <section className="music" dir="rtl" aria-label="قسم الأغاني">
            <div className="m-head">
                <div className="m-brand">
                    {onBack && (
                        <button type="button" className="m-back" onClick={onBack} aria-label="رجوع للمحادثة">
                            <svg viewBox="0 0 24 24" width="19" height="19">
                                <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        </button>
                    )}
                    <span className="m-logo" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="22" height="22">
                            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
                            <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
                            <path d="M12 3v3M12 18v3M3 12h3M18 12h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                        </svg>
                    </span>
                    <div className="m-titles">
                        <h2>أغاني</h2>
                        <p>اكتب اسم أغنية أو مغني — دوس على أي واحدة تشتغل على طول</p>
                    </div>
                </div>

                <form
                    className="m-bar"
                    onSubmit={(e) => { e.preventDefault(); void run(q); inputRef.current && inputRef.current.blur(); }}
                    role="search"
                >
                    <span className="m-bar-ico" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="18" height="18">
                            <circle cx="11" cy="11" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
                            <path d="M16 16l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        </svg>
                    </span>
                    <input
                        ref={inputRef}
                        className="m-input"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="دوّر على أغنية أو مغني…"
                        enterKeyHint="search"
                        autoComplete="off"
                        spellCheck={false}
                        aria-label="بحث الأغاني"
                    />
                    {q !== '' && (
                        <button type="button" className="m-clear" aria-label="امسح البحث" onClick={() => { setQ(''); setPhase('idle'); reseed(); if (inputRef.current) inputRef.current.focus(); }}>
                            <svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                        </button>
                    )}
                    <button type="submit" className="m-go">بحث</button>
                </form>

                <div className="m-note">
                    {phase === 'searching' && <span className="m-note-busy"><i />بيدوّر…</span>}
                    {phase === 'done' && tracks.length > 0 && !seeded && (
                        <span>
                            {ar(fullCount) + ' أغنية كاملة'}
                            {tracks.length > fullCount ? ' · ' + ar(tracks.length - fullCount) + ' معاينة ٣٠ ثانية' : ''}
                        </span>
                    )}
                    {phase === 'idle' && !seeded && <span>اكتب اسم الأغنية أو المغني</span>}
                    {seeded && phase === 'done' && <span>{ar(tracks.length) + ' أغنية كاملة · أشهر اللي على Audius دلوقتي'}</span>}
                    {audiusDown && <span className="m-warn">المصدر الكامل مش راضي يرد دلوقتي — دي نتائج الكتالوج بمعاينة ٣٠ ثانية.</span>}
                    {!audiusDown && noFull && <span className="m-warn">مفيش أغاني كاملة بالاسم ده على Audius — دي معاينات ٣٠ ثانية من كتالوج iTunes.</span>}
                </div>
            </div>

            <div className="m-body">
                {phase === 'searching' && tracks.length === 0 && (
                    <div className="m-grid" aria-hidden="true">
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                            <div className="m-card is-sk" key={i}>
                                <div className="m-art is-sk" />
                                <div className="m-meta"><b /><span /></div>
                            </div>
                        ))}
                    </div>
                )}

                {phase === 'idle' && tracks.length === 0 && (
                    <div className="m-empty">
                        <p>دوّر على أي حاجة — عربي أو إنجليزي.</p>
                        <div className="m-chips">
                            {['عمرو دياب', 'أم كلثوم', 'محمد منير', 'The Weeknd', 'لوفاي'].map((s) => (
                                <button type="button" key={s} className="m-chip" onClick={() => { setQ(s); inputRef.current && inputRef.current.focus(); }}>{s}</button>
                            ))}
                        </div>
                    </div>
                )}

                {phase === 'done' && tracks.length === 0 && (
                    <div className="m-empty">
                        <p>مفيش نتائج بالاسم ده. جرّب اسم الأغنية بس، أو اسم المغني لوحده.</p>
                        <div className="m-chips">
                            {['عمرو دياب', 'Amr Diab', 'تامر حسني', 'Weeknd'].map((s) => (
                                <button type="button" key={s} className="m-chip" onClick={() => setQ(s)}>{s}</button>
                            ))}
                        </div>
                    </div>
                )}

                {shown.length > 0 && (
                    <div className="m-grid">
                        {shown.map((t) => {
                            const on = cur && cur.key === t.key;
                            return (
                                <div className={'m-card' + (on ? ' is-on' : '')} key={t.key}>
                                    <button type="button" className="m-hit" onClick={() => play(t)} aria-label={'شغّل ' + t.title}>
                                        <span className="m-art">
                                            <Art src={t.art} src2={t.art2} src3={t.art3} letter={(t.artist || t.title || '♪').trim().charAt(0)} />
                                            <span className="m-art-shade" />
                                            <span className="m-art-play" aria-hidden="true">
                                                {on && playing ? (
                                                    <span className="m-bars"><i /><i /><i /></span>
                                                ) : (
                                                    <svg viewBox="0 0 24 24" width="20" height="20"><path d="M9 6.5v11l9-5.5z" fill="currentColor" /></svg>
                                                )}
                                            </span>
                                            {!t.full && <span className="m-badge">٣٠ ثانية</span>}
                                            {t.duration > 0 && <span className="m-time">{clock(t.duration)}</span>}
                                        </span>
                                        <span className="m-meta">
                                            <b dir="auto">{t.title || 'بدون اسم'}</b>
                                            <span dir="auto">{t.artist || '—'}</span>
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        className={'m-dl' + (dlKey === t.key ? ' is-busy' : '')}
                                        onClick={() => void download(t)}
                                        aria-label={'حمّل ' + t.title}
                                        title="تحميل"
                                    >
                                        {dlKey === t.key ? (
                                            <span className="m-dl-pct">{ar(dlPct) + '٪'}</span>
                                        ) : (
                                            <svg viewBox="0 0 24 24" width="17" height="17">
                                                <path d="M12 4v10m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                            </svg>
                                        )}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {err !== '' && (
                <div className="m-err" role="status">
                    <span>{err}</span>
                    <button type="button" className="m-err-x" onClick={() => setErr('')} aria-label="قفل">×</button>
                </div>
            )}

            {toast !== '' && <div className="m-toast" role="status">{toast}</div>}

            {cur && (
                <div className={'m-player' + (playing ? ' is-playing' : '') + (buffering ? ' is-buffering' : '')} role="region" aria-label="المشغل">
                    <div className="m-seek">
                        <input
                            type="range"
                            min={0}
                            max={Math.max(0.1, dur || cur.duration || 0)}
                            step={0.2}
                            value={Math.min(pos, Math.max(0.1, dur || cur.duration || 0))}
                            onChange={(e) => seek(Number(e.target.value))}
                            aria-label="التقدم في الأغنية"
                            style={{ ['--p' as any]: pct + '%' }}
                        />
                    </div>
                    <div className="m-line">
                        <span className="m-disc" aria-hidden="true">
                            <Art src={cur.art} src2={cur.art2} src3={cur.art3} letter={(cur.artist || cur.title || '♪').trim().charAt(0)} />
                            <i className="m-hole" />
                            <i className="m-sheen" />
                        </span>
                        <div className="m-now">
                            <b dir="auto">{cur.title || 'بدون اسم'}</b>
                            <span dir="auto">
                                {cur.artist || '—'}
                                {!cur.full && <em> · معاينة</em>}
                            </span>
                        </div>
                        <div className="m-ctrl">
                            <button type="button" className="m-btn" onClick={() => step(-1)} aria-label="اللي قبلها">
                                <svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6v12l9-6zM18 6v12" fill="currentColor" /></svg>
                            </button>
                            <button type="button" className="m-btn m-btn-main" onClick={toggle} aria-label={playing ? 'وقف' : 'شغّل'}>
                                {playing ? (
                                    <svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" /></svg>
                                ) : (
                                    <svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg>
                                )}
                            </button>
                            <button type="button" className="m-btn" onClick={() => step(1)} aria-label="اللي بعدها">
                                <svg viewBox="0 0 24 24" width="18" height="18"><path d="M18 6v12L9 12zM6 6v12" fill="currentColor" /></svg>
                            </button>
                            <button type="button" className="m-btn m-btn-dl" onClick={() => void download(cur)} aria-label="تحميل الأغنية">
                                <svg viewBox="0 0 24 24" width="17" height="17">
                                    <path d="M12 4v10m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <button type="button" className="m-btn m-btn-x" onClick={() => { const a = audioRef.current; if (a) a.pause(); setCur(null); setPos(0); }} aria-label="اقفل المشغل">
                                <svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}
