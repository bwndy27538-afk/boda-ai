// صوري: everything the app has drawn or filmed on this device, kept in the same IndexedDB
// store the chat already uses. No account, no upload, nothing leaves the phone.
import React from 'react';

type Item = { key: string; url: string; kind: 'image' | 'video'; size: number; at: number };

function openDb(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
        try {
            const req = window.indexedDB.open('boda_media', 1);
            req.onupgradeneeded = () => { try { req.result.createObjectStore('clips'); } catch (e) { /* exists */ } };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
    });
}

function mb(bytes: number): string {
    if (!bytes) return '0';
    const v = bytes / 1048576;
    return v < 1 ? (Math.round(bytes / 1024) + ' كيلو') : (v.toFixed(1) + ' ميجا');
}

function when(at: number): string {
    if (!at) return '';
    try {
        const d = new Date(at);
        const two = (n: number) => (n < 10 ? '0' + n : String(n));
        return two(d.getDate()) + '/' + two(d.getMonth() + 1) + ' · ' + two(d.getHours()) + ':' + two(d.getMinutes());
    } catch (e) { return ''; }
}

export default function Gallery({ onBack }: { onBack?: () => void }) {
    const [items, setItems] = React.useState<Item[]>([]);
    const [busy, setBusy] = React.useState(true);
    const [open, setOpen] = React.useState<Item | null>(null);
    const [note, setNote] = React.useState('');
    const urlsRef = React.useRef<string[]>([]);

    const load = React.useCallback(async () => {
        setBusy(true);
        const db = await openDb();
        const found: Item[] = [];
        if (db) {
            await new Promise<void>((resolve) => {
                try {
                    const tx = db.transaction('clips', 'readonly');
                    const req = tx.objectStore('clips').openCursor();
                    req.onsuccess = () => {
                        const cur = req.result;
                        if (!cur) { resolve(); return; }
                        const key = String(cur.key);
                        if (key.indexOf('a:') !== 0 && cur.value instanceof Blob) {
                            const blob = cur.value as Blob;
                            const url = URL.createObjectURL(blob);
                            urlsRef.current.push(url);
                            found.push({
                                key,
                                url,
                                kind: blob.type.indexOf('video') === 0 ? 'video' : 'image',
                                size: blob.size,
                                at: Number(key.replace(/\D/g, '')) || 0,
                            });
                        }
                        cur.continue();
                    };
                    req.onerror = () => resolve();
                } catch (e) { resolve(); }
            });
        }
        found.sort((a, b) => b.at - a.at);
        setItems(found);
        setBusy(false);
    }, []);

    React.useEffect(() => {
        load();
        return () => {
            urlsRef.current.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* gone */ } });
            urlsRef.current = [];
        };
    }, [load]);

    const save = async (it: Item) => {
        try {
            const blob = await (await fetch(it.url)).blob();
            const href = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = href;
            a.download = 'boda-' + (it.at || Date.now()) + (it.kind === 'video' ? '.mp4' : '.jpg');
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.setTimeout(() => { try { URL.revokeObjectURL(href); } catch (e) { /* gone */ } }, 6000);
            setNote('اتحفظ على الجهاز');
        } catch (e) { setNote('مقدرتش أنزّله'); }
    };

    const drop = async (it: Item) => {
        const db = await openDb();
        if (!db) return;
        await new Promise<void>((resolve) => {
            try {
                const tx = db.transaction('clips', 'readwrite');
                tx.objectStore('clips').delete(it.key);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch (e) { resolve(); }
        });
        if (open && open.key === it.key) setOpen(null);
        setNote('اتمسح من الجهاز');
        await load();
    };

    const total = items.reduce((n, it) => n + it.size, 0);

    return (
        <div className="g-wrap" dir="rtl">
            <div className="g-head">
                <div>
                    <h2>صوري</h2>
                    <p className="g-sub">{busy ? 'بجمع اللي على جهازك…' : (items.length ? (items.length + ' ملف · ' + mb(total)) : 'لسه مفيش صور أو فيديو على الجهاز')}</p>
                </div>
                {onBack && (
                    <button type="button" className="icon-btn" onClick={onBack} aria-label="رجوع للمحادثة">
                        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </button>
                )}
            </div>

            {note ? <p className="g-note">{note}</p> : null}

            {!busy && items.length === 0 && (
                <p className="g-empty">أول ما تطلب صورة أو فيديو، هيتحفظ هنا ويقعد على جهازك.</p>
            )}

            <div className="g-grid">
                {items.map((it) => (
                    <div key={it.key} className="g-card">
                        {it.kind === 'video'
                            ? <video className="g-thumb" src={it.url} muted playsInline preload="metadata" onClick={() => setOpen(it)} />
                            : <img className="g-thumb" src={it.url} alt="صورة" onClick={() => setOpen(it)} />}
                        <div className="g-meta">
                            <span className="g-size">{mb(it.size)}</span>
                            <span className="g-date">{when(it.at)}</span>
                        </div>
                        <div className="g-acts">
                            <button type="button" className="ghost tiny" onClick={() => { save(it); }}>نزّل</button>
                            <button type="button" className="ghost tiny" onClick={() => { drop(it); }}>امسح</button>
                        </div>
                    </div>
                ))}
            </div>

            {open && (
                <div className="g-full" role="dialog" aria-modal="true" aria-label="معاينة">
                    <button type="button" className="g-close" onClick={() => setOpen(null)} aria-label="اقفل">✕</button>
                    {open.kind === 'video'
                        ? <video className="g-big" src={open.url} controls autoPlay playsInline />
                        : <img className="g-big" src={open.url} alt="صورة" />}
                    <div className="g-full-acts">
                        <button type="button" className="ghost" onClick={() => { save(open); }}>نزّل على الجهاز</button>
                        <button type="button" className="ghost" onClick={() => { drop(open); }}>امسح</button>
                    </div>
                </div>
            )}
        </div>
    );
}
