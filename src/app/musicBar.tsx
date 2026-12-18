// The bar that follows him around the app: mount it once, at the app shell, outside every
// screen. It reads the player store, so it keeps showing (and playing) whatever screen he is on.
import React, { useEffect, useState } from 'react';
import { clock, closePlayer, download, isFavourite, onFlash, seek, step, toggle, toggleFavourite, useDownload, useFavourites, useNow, useProgress, clearError } from './musicStore';
import './music.css';

function Art(props: { src: string; src2?: string; src3?: string; letter?: string }): React.ReactElement {
    const [step2, setStep2] = React.useState(0);
    const chain = [props.src, props.src2 || '', props.src3 || ''];
    const url = chain[step2] || '';
    if (url === '') {
        return (
            <span className="m-art-ph" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="26" height="26">
                    <circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
                    <circle cx="12" cy="12" r="2.4" fill="currentColor" opacity="0.55" />
                </svg>
                <b>{props.letter || '♪'}</b>
            </span>
        );
    }
    return <img src={url} alt="" onError={() => setStep2((s) => s + 1)} />;
}

export default function MusicBar(): React.ReactElement | null {
    const { cur, playing, buffering, err } = useNow();
    const { pos, dur } = useProgress();
    const { key: dlKey, pct } = useDownload();
    const favs = useFavourites();
    const [toast, setToast] = useState('');

    // the store asks for one line of feedback now and then; the bar is always mounted, so it shows it
    useEffect(() => {
        onFlash((msg: string) => {
            setToast(msg);
            window.setTimeout(() => setToast((t) => (t === msg ? '' : t)), 2600);
        });
    }, []);

    // while a song is loaded the app shell is lifted by the height of this bar, so the bar sits
    // over the page instead of on top of the chat's composer
    useEffect(() => {
        if (typeof document === 'undefined') return;
        const body = document.body;
        if (!cur) {
            body.classList.remove('music-on');
            return;
        }
        body.classList.add('music-on');
        const h = window.setTimeout(() => {
            const el2 = document.querySelector('.m-player') as HTMLElement | null;
            if (el2) body.style.setProperty('--music-bar-h', Math.round(el2.getBoundingClientRect().height) + 'px');
        }, 30);
        return () => { window.clearTimeout(h); body.classList.remove('music-on'); };
    }, [cur]);

    if (!cur) return null;
    const total = dur > 0 ? dur : cur.duration || 0;
    const pctPlayed = total > 0 ? Math.min(100, (pos / total) * 100) : 0;
    const fav = favs.some((x) => x.key === cur.key);

    return (
        <React.Fragment>
            {err !== '' && (
                <div className="m-err" role="status">
                    <span>{err}</span>
                    <button type="button" className="m-err-x" onClick={clearError} aria-label="قفل">×</button>
                </div>
            )}
            {toast !== '' && <div className="m-toast" role="status">{toast}</div>}
            <div className={'m-player' + (playing ? ' is-playing' : '') + (buffering ? ' is-buffering' : '')} role="region" aria-label="المشغل">
                <div className="m-seek">
                    <input
                        type="range"
                        min={0}
                        max={Math.max(0.1, total)}
                        step={0.2}
                        value={Math.min(pos, Math.max(0.1, total))}
                        onChange={(e) => seek(Number(e.target.value))}
                        aria-label="التقدم في الأغنية"
                        style={{ ['--p' as any]: pctPlayed + '%' }}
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
                        <button type="button" className={'m-btn m-btn-heart' + (fav ? ' is-fav' : '')} onClick={() => toggleFavourite(cur)} aria-label={fav ? 'شيلها من المفضلة' : 'ضيفها للمفضلة'} aria-pressed={fav}>
                            <svg viewBox="0 0 24 24" width="17" height="17">
                                <path d="M12 20s-7-4.4-7-9.2A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7 3.8C19 15.6 12 20 12 20z" fill={fav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                            </svg>
                        </button>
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
                            {dlKey === cur.key ? (
                                <span className="m-dl-pct">{arPct(pct)}</span>
                            ) : (
                                <svg viewBox="0 0 24 24" width="17" height="17">
                                    <path d="M12 4v10m0 0l-4-4m4 4l4-4M5 19h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            )}
                        </button>
                        <button type="button" className="m-btn m-btn-x" onClick={closePlayer} aria-label="اقفل المشغل">
                            <svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                        </button>
                    </div>
                </div>
            </div>
        </React.Fragment>
    );
}

function arPct(n: number): string {
    const d = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(n).split('').map((c) => d[Number(c)] || c).join('') + '٪';
}

// kept for callers that only want the time label
export { clock };
