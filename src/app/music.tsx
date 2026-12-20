// The music section: a search bar, a grid of covers, and hearts. The player itself is not here
// any more; it lives in musicStore.ts and is drawn by musicBar.tsx at the app shell, so a song
// keeps playing when he walks away from this screen.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ar, clock, download, play, toggleFavourite, useDownload, useFavourites, useNow, type Track } from './musicStore';
import './music.css';

const AUDIUS = 'https://api.audius.co';
const APP_NAME = 'BodaAI';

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

function mapAudius(t: any): Track {
    return {
        key: 'a:' + t.id,
        source: 'audius',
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
    };
}

async function audiusSearch(q: string, limit = 50): Promise<Track[]> {
    const res = await fetch(AUDIUS + '/v1/tracks/search?query=' + encodeURIComponent(q) + '&app_name=' + APP_NAME + '&limit=' + limit);
    if (!res.ok) throw new Error('audius ' + res.status);
    const json = await res.json();
    return (Array.isArray(json && json.data) ? json.data : []).map(mapAudius);
}

async function audiusTrending(limit = 24): Promise<Track[]> {
    const res = await fetch(AUDIUS + '/v1/tracks/trending?app_name=' + APP_NAME + '&limit=' + limit);
    if (!res.ok) throw new Error('audius ' + res.status);
    const json = await res.json();
    return (Array.isArray(json && json.data) ? json.data : []).map(mapAudius);
}

async function audiusUserTop(userId: string, limit = 50): Promise<Track[]> {
    const res = await fetch(AUDIUS + '/v1/users/' + userId + '/tracks?app_name=' + APP_NAME + '&limit=' + limit + '&sort=plays');
    if (!res.ok) throw new Error('audius ' + res.status);
    const json = await res.json();
    return (Array.isArray(json && json.data) ? json.data : []).map(mapAudius);
}

async function itunesSearch(q: string, limit = 40): Promise<Track[]> {
    // The Egyptian store first: an Egyptian artist's catalogue is not in the US store, so a
    // search without a country came back empty and the grid filled up with strangers.
    const res = await fetch('https://itunes.apple.com/search?term=' + encodeURIComponent(q) + '&entity=song&limit=' + limit + '&country=EG');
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

// ---------- the same artist, in both scripts ----------
// Audius is a text search: "Amr Diab" and "عمرو دياب" are two unrelated queries that return two
// different, both incomplete, slices of the catalogue. He types both, so both are asked for.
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
    for (const [ar2, lats] of ARTISTS) {
        if (fold(ar2) === f) { out.push(...lats); break; }
        if (lats.some((l) => fold(l) === f)) { out.push(ar2, ...lats); break; }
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
        const id = t.ownerId || '';
        if (!id) continue;
        const cur = score.get(id) || { id, n: 0 };
        cur.n += 1;
        score.set(id, cur);
    }
    return [...score.values()].sort((a, b) => b.n - a.n).slice(0, 3).map((x) => x.id);
}

// Covers come from Audius nodes and a few of those nodes are down or hang. Try the big size,
// then the small one, then the artist's own picture, then a drawn plate. A timeout moves the
// chain along, because a hanging image never fires an error at all.
export function Art(props: { src: string; src2?: string; src3?: string; letter?: string }): React.ReactElement {
    const [step, setStep] = React.useState(0);
    const [near, setNear] = React.useState(false);
    const imgRef = React.useRef<HTMLImageElement | null>(null);
    const chain = [props.src, props.src2 || '', props.src3 || ''];
    const url = chain[step] || '';

    React.useEffect(() => {
        const e = imgRef.current;
        if (!e || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
        const io = new IntersectionObserver((es) => {
            for (const x of es) if (x.isIntersecting) { setNear(true); io.disconnect(); }
        }, { rootMargin: '260px' });
        io.observe(e);
        return () => io.disconnect();
    }, [url]);

    React.useEffect(() => {
        if (!url || !near) return;
        const t = window.setTimeout(() => {
            const e = imgRef.current;
            if (!e || !e.complete || e.naturalWidth === 0) setStep((s) => s + 1);
        }, 5000);
        return () => window.clearTimeout(t);
    }, [url, near]);

    return (
        <React.Fragment>
            {url !== '' && (
                <img ref={imgRef} src={url} alt="" loading={near ? 'eager' : 'lazy'} decoding="async" onError={() => setStep((s) => s + 1)} />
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

export default function MusicSection({ onBack }: { onBack?: () => void } = {}): React.ReactElement {
    const [q, setQ] = useState('');
    const [tracks, setTracks] = useState<Track[]>([]);
    const [phase, setPhase] = useState<'idle' | 'searching' | 'done' | 'error'>('idle');
    const [seeded, setSeeded] = useState(false);
    const [audiusDown, setAudiusDown] = useState(false);
    const [noFull, setNoFull] = useState(false);
    const [view, setView] = useState<'search' | 'favs'>('search');

    const { cur, playing } = useNow();
    const dl = useDownload();
    const favs = useFavourites();

    const seq = useRef(0);
    const inputRef = useRef<HTMLInputElement | null>(null);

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
            .catch(() => setAudiusDown(true));
    }, []);

    const run = useCallback(async (text: string) => {
        const term = text.trim();
        if (!term) return;
        const mine = ++seq.current;
        setView('search');
        setPhase('searching');

        // every spelling of the name, all at once
        const forms = nameForms(term);
        const [round, itunesList] = await Promise.all([
            Promise.all(forms.map((f) => audiusSearch(f, 50).then((list) => ({ ok: true, list })).catch(() => ({ ok: false, list: [] as Track[] })))),
            itunesSearch(term, 40).catch(() => [] as Track[]),
        ]);
        if (mine !== seq.current) return;

        // An Arabic name and its Latin spelling are the same artist. The catalogue that carries
        // Arabic tracks spells him in Latin, so the spelling is read off its own results and
        // searched too, instead of showing whatever else the fuzzy search dragged in.
        if (hasArabic(term) && itunesList.length) {
            const counts = new Map<string, number>();
            for (const t of itunesList.slice(0, 14)) {
                const a = String(t.artist || '').trim();
                if (a) counts.set(a, (counts.get(a) || 0) + 1);
            }
            const best = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
            if (best && best[0] && fold(best[0]) !== fold(term) && !forms.some((f) => fold(f) === fold(best[0]))) {
                forms.push(best[0]);
                const extra = await audiusSearch(best[0], 50).catch(() => [] as Track[]);
                if (mine !== seq.current) return;
                if (extra.length) { round.push({ ok: true, list: extra }); }
            }
        }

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
        // The uploader is not the singer. A re-upload of his song carries the uploader's name in
        // the artist field, so the card reads "Mohammed Khaled" under a Sasa track. When the same
        // title sits in the store with the real artist, or the title carries the name he typed,
        // that name is the one shown.
        const byTitle = new Map<string, string>();
        for (const t of itunesList) {
            const k = fold(t.title).replace(/[^\p{L}\p{N} ]/gu, '');
            const a = String(t.artist || '').trim();
            if (k && a && !byTitle.has(k)) byTitle.set(k, a);
        }
        const typed = String(term || '').trim();
        for (const t of all) {
            if (t.source !== 'audius') continue;
            const k = fold(t.title).replace(/[^\p{L}\p{N} ]/gu, '');
            const real = byTitle.get(k);
            if (real && fold(real) !== fold(t.artist)) { t.artist = real; continue; }
            if (typed && fold(t.title).includes(fold(typed)) && !fold(t.artist).includes(fold(typed))) t.artist = typed;
        }
        all.sort((a, b) => {
            // The artist he typed comes before everything else, even before a full stream: a
            // full song by a stranger is not an answer to his search.
            const d = hit(b) - hit(a);
            if (d !== 0) return d;
            if (a.full !== b.full) return a.full ? -1 : 1;
            return (b.plays || 0) - (a.plays || 0);
        });

        // fuzzy search drags in noise ("AMOR TÓXICO" for "Amr Diab"), so once there are enough
        // real name matches the rest is dropped instead of padding the grid with strangers
        const strong = all.filter((t) => hit(t) === 1);
        const list = strong.length >= 2 ? strong : all;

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
    }, []);

    // typing searches itself, a beat after the last key, like YouTube's suggestions
    useEffect(() => {
        const term = q.trim();
        if (!term) { setPhase('idle'); return; }
        const t = window.setTimeout(() => { void run(term); }, 320);
        return () => window.clearTimeout(t);
    }, [q, run]);

    const shown = view === 'favs' ? favs : tracks;
    // every number in the header is counted off the list that is actually rendered, so the
    // header cannot disagree with the grid
    const fullCount = shown.filter((t) => t.full).length;
    const prevCount = shown.length - fullCount;
    const artistCount = new Set(shown.map((t) => fold(t.artist)).filter(Boolean)).size;

    const card = (t: Track) => {
        const on = cur && cur.key === t.key;
        const fav = favs.some((x) => x.key === t.key);
        return (
            <div className={'m-card' + (on ? ' is-on' : '')} key={t.key}>
                <button type="button" className="m-hit" onClick={() => play(t, shown)} aria-label={'شغّل ' + t.title}>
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
                <div className="m-tools">
                    <button
                        type="button"
                        className={'m-dl m-heart' + (fav ? ' is-fav' : '')}
                        onClick={() => toggleFavourite(t)}
                        aria-label={fav ? 'شيلها من المفضلة' : 'ضيفها للمفضلة'}
                        aria-pressed={fav}
                    >
                        <svg viewBox="0 0 24 24" width="16" height="16">
                            <path d="M12 20s-7-4.4-7-9.2A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7 3.8C19 15.6 12 20 12 20z" fill={fav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                        </svg>
                    </button>
                    <button
                        type="button"
                        className={'m-dl' + (dl.key === t.key ? ' is-busy' : '')}
                        onClick={() => void download(t)}
                        aria-label={'حمّل ' + t.title}
                        title="تحميل"
                    >
                        {dl.key === t.key ? (
                            <span className="m-dl-pct">{ar(dl.pct) + '٪'}</span>
                        ) : (
                            <svg viewBox="0 0 24 24" width="17" height="17">
                                <path d="M12 4v10m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        )}
                    </button>
                </div>
            </div>
        );
    };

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
                    <button
                        type="button"
                        className={'m-favtab' + (view === 'favs' ? ' is-on' : '')}
                        onClick={() => setView(view === 'favs' ? 'search' : 'favs')}
                        aria-pressed={view === 'favs'}
                    >
                        <svg viewBox="0 0 24 24" width="15" height="15">
                            <path d="M12 20s-7-4.4-7-9.2A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7 3.8C19 15.6 12 20 12 20z" fill={view === 'favs' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                        </svg>
                        <span>المفضلة</span>
                        {favs.length > 0 && <b>{ar(favs.length)}</b>}
                    </button>
                </div>

                <form
                    className="m-bar"
                    onSubmit={(e) => { e.preventDefault(); void run(q); if (inputRef.current) inputRef.current.blur(); }}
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
                        <button type="button" className="m-clear" aria-label="امسح البحث" onClick={() => { setQ(''); setPhase('idle'); setView('search'); reseed(); if (inputRef.current) inputRef.current.focus(); }}>
                            <svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                        </button>
                    )}
                    <button type="submit" className="m-go">بحث</button>
                </form>

                <div className="m-note">
                    {view === 'favs' && <span>{favs.length ? ar(favs.length) + ' أغنية محفوظة على جهازك' : 'لسه مفيش حاجة محفوظة'}</span>}
                    {view === 'search' && phase === 'searching' && <span className="m-note-busy"><i />بيدوّر…</span>}
                    {view === 'search' && phase === 'done' && shown.length > 0 && !seeded && (
                        <span>
                            {ar(fullCount) + ' أغنية كاملة'}
                            {prevCount > 0 ? ' · ' + ar(prevCount) + ' معاينة ٣٠ث' : ''}
                            {artistCount > 0 ? ' · ' + ar(artistCount) + ' مغني' : ''}
                        </span>
                    )}
                    {view === 'search' && phase === 'idle' && !seeded && <span>اكتب اسم الأغنية أو المغني</span>}
                    {view === 'search' && seeded && phase === 'done' && (
                        <span>{ar(fullCount) + ' أغنية كاملة'}{artistCount > 0 ? ' · ' + ar(artistCount) + ' مغني' : ''} · أشهر اللي على Audius دلوقتي</span>
                    )}
                    {view === 'search' && audiusDown && <span className="m-warn">المصدر الكامل مش راضي يرد دلوقتي — دي نتائج الكتالوج بمعاينة ٣٠ ثانية.</span>}
                    {view === 'search' && !audiusDown && noFull && <span className="m-warn">مفيش أغاني كاملة بالاسم ده على Audius — دي معاينات ٣٠ ثانية من كتالوج iTunes.</span>}
                </div>
            </div>

            <div className="m-body">
                {view === 'search' && phase === 'searching' && tracks.length === 0 && (
                    <div className="m-grid" aria-hidden="true">
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                            <div className="m-card is-sk" key={i}>
                                <div className="m-art is-sk" />
                                <div className="m-meta"><b /><span /></div>
                            </div>
                        ))}
                    </div>
                )}

                {view === 'search' && phase === 'idle' && tracks.length === 0 && (
                    <div className="m-empty">
                        <p>دوّر على أي حاجة — عربي أو إنجليزي.</p>
                        <div className="m-chips">
                            {['عمرو دياب', 'أم كلثوم', 'محمد منير', 'The Weeknd', 'لوفاي'].map((s) => (
                                <button type="button" key={s} className="m-chip" onClick={() => { setQ(s); if (inputRef.current) inputRef.current.focus(); }}>{s}</button>
                            ))}
                        </div>
                    </div>
                )}

                {view === 'search' && phase === 'done' && tracks.length === 0 && (
                    <div className="m-empty">
                        <p>مفيش نتائج بالاسم ده. جرّب اسم الأغنية بس، أو اسم المغني لوحده.</p>
                        <div className="m-chips">
                            {['عمرو دياب', 'Amr Diab', 'تامر حسني', 'Weeknd'].map((s) => (
                                <button type="button" key={s} className="m-chip" onClick={() => setQ(s)}>{s}</button>
                            ))}
                        </div>
                    </div>
                )}

                {view === 'favs' && favs.length === 0 && (
                    <div className="m-empty">
                        <p>المفضلة فاضية. دوس على القلب في أي أغنية وهتلاقيها هنا، وبتفضل محفوظة على جهازك حتى بعد ما تقفل.</p>
                        <div className="m-chips">
                            <button type="button" className="m-chip" onClick={() => setView('search')}>رجّعني للبحث</button>
                        </div>
                    </div>
                )}

                {shown.length > 0 && <div className="m-grid">{shown.map(card)}</div>}
            </div>
        </section>
    );
}
