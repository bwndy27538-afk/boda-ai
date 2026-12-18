// Six things that actually work, each one keeping its last result on the device:
// translate, summarise, read a photo, speak text, calculate (and convert money), and QR.
// Nothing here needs a key he has to buy: the free endpoints are tried first and the
// chat route is the fallback when one of them refuses.
import React from 'react';
import { ask } from './providers';

export type ToolId = 'translate' | 'summary' | 'ocr' | 'tts' | 'calc' | 'qr';

export type ToolMeta = { id: ToolId; name: string; short: string; hint: string; icon: React.ReactNode };

const ic = (d: React.ReactNode) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

export const TOOL_META: ToolMeta[] = [
    {
        id: 'translate', name: 'ترجمة', short: 'ترجمة', hint: 'عربي وإنجليزي وأكتر، من غير ما تفتح حاجة تانية',
        icon: ic(<><path d="M4 6h9M8.5 4v2M11 6c0 4-3 7-7 8" /><path d="M6.5 10c1.2 2.2 3 3.6 5 4.4" /><path d="M13 20l3.6-9 3.6 9M14.4 17h4.4" /></>),
    },
    {
        id: 'summary', name: 'تلخيص', short: 'تلخيص', hint: 'حط نص طويل وطلع منه الزبدة',
        icon: ic(<><path d="M5 5h14M5 9h14M5 13h9M5 17h6" /><path d="M17 15l2 2 3-3" /></>),
    },
    {
        id: 'ocr', name: 'صورة تبقى نص', short: 'صورة→نص', hint: 'صوّر ورقة أو صفحة وطلع الكلام منها',
        icon: ic(<><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M7 15l3-3 2.5 2.5L15 12l2 2" /><circle cx="9" cy="9" r="1.2" /></>),
    },
    {
        id: 'tts', name: 'النص يبقى صوت', short: 'نص→صوت', hint: 'اكتب أو الصق كلام وسمعه بصوت',
        icon: ic(<><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" /></>),
    },
    {
        id: 'calc', name: 'حاسبة وتحويل عملات', short: 'حاسبة', hint: 'حساب عادي وسعر العملة النهارده',
        icon: ic(<><rect x="5" y="3" width="14" height="18" rx="2.5" /><path d="M8 7h8M8 11h2M12 11h2M16 11h.01M8 15h2M12 15h2M16 15h.01M8 18h6" /></>),
    },
    {
        id: 'qr', name: 'كود QR', short: 'QR', hint: 'اعمل كود من لينك أو نص، واقرا كود بكاميرا',
        icon: ic(<><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h6" /></>),
    },
];

const KEY = (id: ToolId) => 'boda_tool_' + id + '_v1';

function load<T extends object>(id: ToolId, base: T): T {
    try {
        const raw = window.localStorage.getItem(KEY(id));
        if (!raw) return base;
        const p = JSON.parse(raw);
        return p && typeof p === 'object' ? Object.assign({}, base, p) : base;
    } catch (e) { return base; }
}

function save(id: ToolId, v: object) {
    try { window.localStorage.setItem(KEY(id), JSON.stringify(v)); } catch (e) { /* storage refused */ }
}

function loadScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('الملف مش راضي ينزل'));
        document.head.appendChild(s);
    });
}

function CopyBtn({ text }: { text: string }) {
    const [done, setDone] = React.useState(false);
    return (
        <button type="button" className="ghost t-copy" disabled={!text} onClick={async () => {
            try { await navigator.clipboard.writeText(text); setDone(true); window.setTimeout(() => setDone(false), 1600); } catch (e) { /* refused */ }
        }}>{done ? 'اتنسخ ✓' : 'انسخ'}</button>
    );
}

function Head({ title, hint, onBack }: { title: string; hint: string; onBack?: () => void }) {
    return (
        <div className="tool-head">
            <div>
                <h2>{title}</h2>
                <p className="g-sub">{hint}</p>
            </div>
            {onBack ? <button type="button" className="ghost tiny" onClick={onBack}>رجوع للشات</button> : null}
        </div>
    );
}

/* ---------------------------------- ترجمة ---------------------------------- */
const LANGS: { code: string; name: string }[] = [
    { code: 'ar', name: 'عربي' }, { code: 'en', name: 'إنجليزي' }, { code: 'fr', name: 'فرنساوي' },
    { code: 'de', name: 'ألماني' }, { code: 'es', name: 'إسباني' }, { code: 'tr', name: 'تركي' },
    { code: 'it', name: 'إيطالي' }, { code: 'ru', name: 'روسي' },
];

function Translate() {
    const base = load('translate', { text: '', to: 'en', out: '', via: '' });
    const [text, setText] = React.useState(base.text);
    const [to, setTo] = React.useState(base.to);
    const [out, setOut] = React.useState(base.out);
    const [via, setVia] = React.useState(base.via);
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');

    React.useEffect(() => { save('translate', { text, to, out, via }); }, [text, to, out, via]);

    const from = /[\u0600-\u06FF]/.test(text) ? 'ar' : 'en';
    const target = to === from ? (from === 'ar' ? 'en' : 'ar') : to;

    const run = async () => {
        const q = text.trim();
        if (!q) { setNote('اكتب حاجة الأول'); return; }
        setBusy(true); setNote('');
        try {
            const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q.slice(0, 900)) + '&langpair=' + from + '|' + target;
            const r = await fetch(url);
            const d = await r.json();
            const t = d && d.responseData && typeof d.responseData.translatedText === 'string' ? d.responseData.translatedText : '';
            if (t && t.trim() && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) {
                setOut(t); setVia('خدمة ترجمة مجانية'); setBusy(false); return;
            }
            throw new Error('empty');
        } catch (e) {
            try {
                const a = await ask([{ role: 'user', text: 'ترجم النص ده ل' + (target === 'ar' ? 'العربي' : 'الإنجليزية') + '. اكتب الترجمة بس من غير أي كلام زيادة:\n\n' + q }], { mode: 'direct' });
                if (a && a.text) { setOut(a.text.trim()); setVia('عن طريق المحادثة'); setNote(''); }
                else setNote('الترجمة مش راضية تشتغل دلوقتي، جرّب تاني.');
            } catch (err) { setNote('الترجمة مش راضية تشتغل دلوقتي، جرّب تاني.'); }
        }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="ترجمة" hint="اكتب أو الصق، واختار اللغة، وهيترجم على طول." />
            <textarea className="t-in" value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="اكتب الكلام هنا…" />
            <div className="t-row">
                <span className="t-chip">{from === 'ar' ? 'من: عربي' : 'من: إنجليزي'}</span>
                <select className="t-sel" value={target} onChange={(e) => setTo(e.target.value)} aria-label="اللغة اللي هيترجم لها">
                    {LANGS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
                </select>
                <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? 'بيترجم…' : 'ترجم'}</button>
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            {out ? (
                <div className="t-out">
                    <p dir="auto">{out}</p>
                    <div className="t-row">
                        <CopyBtn text={out} />
                        {via ? <span className="t-chip">{via}</span> : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
}

/* ---------------------------------- تلخيص ---------------------------------- */
function Summary() {
    const base = load('summary', { text: '', out: '', size: 'متوسط' });
    const [text, setText] = React.useState(base.text);
    const [out, setOut] = React.useState(base.out);
    const [size, setSize] = React.useState(base.size);
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');

    React.useEffect(() => { save('summary', { text, out, size }); }, [text, out, size]);

    const run = async () => {
        const q = text.trim();
        if (q.length < 20) { setNote('حط نص أطول شوية، ٢٠ حرف على الأقل'); return; }
        setBusy(true); setNote('');
        try {
            const a = await ask([{ role: 'user', text: 'لخّص النص ده في ' + size + '. خلّي الملخص بالعربي، نقاط قصيرة واضحة، من غير مقدمات:\n\n' + q.slice(0, 12000) }], { mode: 'direct' });
            if (a && a.text) setOut(a.text.trim()); else setNote('التلخيص مش راضي يشتغل دلوقتي، جرّب تاني.');
        } catch (e) { setNote('التلخيص مش راضي يشتغل دلوقتي، جرّب تاني.'); }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="تلخيص" hint="الصق مقال أو كلام طويل، واختار قد إيه تحب الملخص يبقى." />
            <textarea className="t-in" value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder="الصق النص الطويل هنا…" />
            <div className="t-row">
                {['قصير', 'متوسط', 'مفصل'].map((s) => (
                    <button key={s} type="button" className={'t-chip-btn' + (size === s ? ' on' : '')} onClick={() => setSize(s)}>{s}</button>
                ))}
                <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? 'بيلخص…' : 'لخّص'}</button>
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            {out ? (
                <div className="t-out">
                    <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{out}</p>
                    <div className="t-row"><CopyBtn text={out} /></div>
                </div>
            ) : null}
        </div>
    );
}

/* ------------------------------- صورة تبقى نص ------------------------------- */
function Ocr() {
    const base = load('ocr', { out: '' });
    const [out, setOut] = React.useState(base.out);
    const [shot, setShot] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [prog, setProg] = React.useState(0);
    const [note, setNote] = React.useState('');
    const fileRef = React.useRef<HTMLInputElement | null>(null);
    const camRef = React.useRef<HTMLInputElement | null>(null);

    React.useEffect(() => { save('ocr', { out }); }, [out]);

    const pick = (file: File | null) => {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const max = 1600;
                const k = Math.min(1, max / Math.max(img.width, img.height));
                const c = document.createElement('canvas');
                c.width = Math.round(img.width * k);
                c.height = Math.round(img.height * k);
                const g = c.getContext('2d');
                if (g) g.drawImage(img, 0, 0, c.width, c.height);
                setShot(c.toDataURL('image/jpeg', 0.9));
                setNote('');
            };
            img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
    };

    const run = async () => {
        if (!shot) { setNote('اختار صورة الأول'); return; }
        setBusy(true); setProg(0); setNote('');
        try {
            const w = window as any;
            if (!w.Tesseract) {
                setNote('بننزّل قارئ النصوص أول مرة…');
                await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js');
            }
            const T = (window as any).Tesseract;
            if (!T) throw new Error('no lib');
            const res = await T.recognize(shot, 'ara+eng', {
                logger: (m: any) => { if (m && m.status === 'recognizing text') setProg(Math.round((m.progress || 0) * 100)); },
            });
            const txt = res && res.data && typeof res.data.text === 'string' ? res.data.text.trim() : '';
            setOut(txt);
            if (!txt) setNote('مفيش كلام واضح في الصورة دي. جرّب صورة أقرب وأوضح.');
            else setNote('');
        } catch (e) {
            setNote('قارئ النصوص مش راضي ينزل دلوقتي. اتأكد من النت وجرّب تاني.');
        }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="صورة تبقى نص" hint="صوّر ورقة أو صفحة، والتطبيق يطلع الكلام اللي فيها." />
            <div className="t-row">
                <button type="button" className="t-btn" onClick={() => fileRef.current && fileRef.current.click()}>اختار صورة</button>
                <button type="button" className="ghost" onClick={() => camRef.current && camRef.current.click()}>صوّر</button>
                <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => pick(e.target.files ? e.target.files[0] : null)} />
                <input ref={camRef} type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => pick(e.target.files ? e.target.files[0] : null)} />
            </div>
            {shot ? <img className="t-shot" src={shot} alt="الصورة اللي هتتقرا" /> : null}
            {shot ? <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? ('بيقرا… ' + prog + '%') : 'طلع الكلام'}</button> : null}
            {note ? <p className="g-note">{note}</p> : null}
            {out ? (
                <div className="t-out">
                    <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{out}</p>
                    <div className="t-row"><CopyBtn text={out} /></div>
                </div>
            ) : null}
        </div>
    );
}

/* ------------------------------- النص يبقى صوت ------------------------------- */
function Tts() {
    const base = load('tts', { text: '', rate: 1, voice: '' });
    const [text, setText] = React.useState(base.text);
    const [rate, setRate] = React.useState(base.rate);
    const [voice, setVoice] = React.useState(base.voice);
    const [voices, setVoices] = React.useState<SpeechSynthesisVoice[]>([]);
    const [speaking, setSpeaking] = React.useState(false);
    const [note, setNote] = React.useState('');

    React.useEffect(() => { save('tts', { text, rate, voice }); }, [text, rate, voice]);

    React.useEffect(() => {
        const grab = () => {
            try {
                const list = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
                setVoices(list);
                if (list.length && !voice) {
                    const ar = list.find((v) => /^ar/i.test(v.lang));
                    if (ar) setVoice(ar.name);
                }
            } catch (e) { /* no voices */ }
        };
        grab();
        try { window.speechSynthesis.addEventListener('voiceschanged', grab); } catch (e) { /* old browser */ }
        return () => { try { window.speechSynthesis.removeEventListener('voiceschanged', grab); } catch (e) { /* gone */ } };
    }, [voice]);

    const stop = () => { try { window.speechSynthesis.cancel(); } catch (e) { /* nothing */ } setSpeaking(false); };

    const play = () => {
        const q = text.trim();
        if (!q) { setNote('اكتب الكلام الأول'); return; }
        if (!window.speechSynthesis) { setNote('المتصفح ده مش بيدعم النطق.'); return; }
        stop();
        const u = new SpeechSynthesisUtterance(q.slice(0, 4000));
        u.rate = rate;
        const v = voices.find((x) => x.name === voice);
        if (v) u.voice = v;
        u.onend = () => setSpeaking(false);
        u.onerror = () => { setSpeaking(false); setNote('الصوت وقف. جرّب تاني.'); };
        setSpeaking(true);
        setNote('');
        window.speechSynthesis.speak(u);
    };

    return (
        <div className="tool-wrap">
            <Head title="النص يبقى صوت" hint="اكتب أو الصق كلام، واختار الصوت والسرعة، واسمعه." />
            <textarea className="t-in" value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="الصق الكلام هنا…" />
            <div className="t-row">
                <select className="t-sel" value={voice} onChange={(e) => setVoice(e.target.value)} aria-label="الصوت">
                    <option value="">صوت المتصفح الافتراضي</option>
                    {voices.map((v) => <option key={v.name} value={v.name}>{v.name + ' — ' + v.lang}</option>)}
                </select>
            </div>
            <div className="t-row">
                <span className="t-chip">السرعة {rate.toFixed(1)}×</span>
                <input className="t-range" type="range" min={0.5} max={2} step={0.1} value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="سرعة الكلام" />
            </div>
            <div className="t-row">
                <button type="button" className="t-btn" onClick={play} disabled={speaking}>{speaking ? 'بيتكلم…' : 'شغّل'}</button>
                <button type="button" className="ghost" onClick={stop} disabled={!speaking}>وقّف</button>
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            <p className="hint">{voices.length ? ('الأصوات المتاحة على الجهاز: ' + voices.length) : 'بنقرا الأصوات…'}</p>
        </div>
    );
}

/* --------------------------- حاسبة وتحويل عملات --------------------------- */
const CURS = ['EGP', 'USD', 'EUR', 'GBP', 'SAR', 'AED', 'KWD', 'QAR', 'TRY', 'INR'];

function evalExpr(s: string): string {
    const clean = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[^0-9+\-*/(). ]/g, '');
    if (!clean.trim()) return '';
    try {
        const v = Function('"use strict";return (' + clean + ')')();
        if (typeof v !== 'number' || !isFinite(v)) return 'خطأ';
        return String(Math.round(v * 1e10) / 1e10);
    } catch (e) { return 'خطأ'; }
}

async function getRates(from: string): Promise<{ rates: Record<string, number>; date: string } | null> {
    try {
        const r = await fetch('https://open.er-api.com/v6/latest/' + from);
        if (r.ok) {
            const d = await r.json();
            if (d && d.rates && d.result !== 'error') return { rates: d.rates, date: String(d.time_last_update_utc || '').slice(5, 16) };
        }
    } catch (e) { /* try the next one */ }
    try {
        const r = await fetch('https://api.frankfurter.app/latest?from=' + from);
        if (r.ok) {
            const d = await r.json();
            if (d && d.rates) return { rates: d.rates, date: String(d.date || '') };
        }
    } catch (e) { /* nothing left */ }
    return null;
}

function Calc() {
    const base = load('calc', { expr: '', amount: '100', from: 'USD', to: 'EGP', res: '', rateDate: '', rate: 0 });
    const [tab, setTab] = React.useState<'calc' | 'cur'>('calc');
    const [expr, setExpr] = React.useState(base.expr);
    const [amount, setAmount] = React.useState(base.amount);
    const [from, setFrom] = React.useState(base.from);
    const [to, setTo] = React.useState(base.to);
    const [res, setRes] = React.useState(base.res);
    const [rateDate, setRateDate] = React.useState(base.rateDate);
    const [rate, setRate] = React.useState(base.rate);
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');

    React.useEffect(() => { save('calc', { expr, amount, from, to, res, rateDate, rate }); }, [expr, amount, from, to, res, rateDate, rate]);

    const press = (k: string) => {
        if (k === 'C') { setExpr(''); return; }
        if (k === '=') { setExpr(evalExpr(expr)); return; }
        if (k === '⌫') { setExpr(expr.slice(0, -1)); return; }
        setExpr(expr + k);
    };

    const convert = async () => {
        const n = Number(amount);
        if (!isFinite(n)) { setNote('اكتب رقم صحيح'); return; }
        setBusy(true); setNote('');
        const d = await getRates(from);
        if (!d) { setNote('مش عارفين نجيب سعر العملة دلوقتي. جرّب تاني بعد شوية.'); setBusy(false); return; }
        const rr = d.rates[to];
        if (!rr) { setNote('مفيش سعر للعملة دي.'); setBusy(false); return; }
        setRate(rr);
        setRateDate(d.date);
        setRes((Math.round(n * rr * 100) / 100).toLocaleString('en-US'));
        setBusy(false);
    };

    const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '⌫', '+'];

    return (
        <div className="tool-wrap">
            <Head title="حاسبة وتحويل عملات" hint="حساب عادي، وسعر العملة النهارده من غير ما تفتح حاجة تانية." />
            <div className="t-row">
                <button type="button" className={'t-chip-btn' + (tab === 'calc' ? ' on' : '')} onClick={() => setTab('calc')}>حاسبة</button>
                <button type="button" className={'t-chip-btn' + (tab === 'cur' ? ' on' : '')} onClick={() => setTab('cur')}>عملات</button>
            </div>

            {tab === 'calc' ? (
                <div className="calc">
                    <div className="calc-screen" dir="ltr">{expr || '0'}</div>
                    <div className="calc-keys">
                        {keys.map((k) => (
                            <button key={k} type="button" className={'calc-k' + (/[÷×−+]/.test(k) ? ' op' : '')} onClick={() => press(k)}>{k}</button>
                        ))}
                        <button type="button" className="calc-k wide2" onClick={() => press('C')}>مسح</button>
                        <button type="button" className="calc-k eq" onClick={() => press('=')}>=</button>
                    </div>
                </div>
            ) : (
                <div>
                    <div className="t-row">
                        <input className="t-sel" style={{ flex: '1 1 90px' }} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="المبلغ" />
                        <select className="t-sel" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من عملة">{CURS.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                        <select className="t-sel" value={to} onChange={(e) => setTo(e.target.value)} aria-label="لعملة">{CURS.map((c) => <option key={c} value={c}>{c}</option>)}</select>
                        <button type="button" className="t-btn" onClick={convert} disabled={busy}>{busy ? '…' : 'حوّل'}</button>
                    </div>
                    {note ? <p className="g-note">{note}</p> : null}
                    {res ? (
                        <div className="t-out">
                            <p dir="ltr" style={{ fontSize: 22, fontWeight: 700 }}>{res + ' ' + to}</p>
                            {rate ? <p className="hint" dir="ltr">{'1 ' + from + ' = ' + rate + ' ' + to + (rateDate ? (' · ' + rateDate) : '')}</p> : null}
                            <div className="t-row"><CopyBtn text={res} /></div>
                        </div>
                    ) : null}
                </div>
            )}
        </div>
    );
}

/* ----------------------------------- QR ----------------------------------- */
function Qr() {
    const base = load('qr', { text: '', made: '' });
    const [text, setText] = React.useState(base.text);
    const [tab, setTab] = React.useState<'make' | 'read'>('make');
    const [note, setNote] = React.useState('');
    const [scan, setScan] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
    const videoRef = React.useRef<HTMLVideoElement | null>(null);
    const streamRef = React.useRef<MediaStream | null>(null);
    const timerRef = React.useRef<number>(0);

    React.useEffect(() => { save('qr', { text, made: '' }); }, [text]);

    const draw = async () => {
        const q = text.trim();
        if (!q) { setNote('اكتب لينك أو كلام الأول'); return; }
        setBusy(true); setNote('');
        try {
            const w = window as any;
            if (!w.qrcode) await loadScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js');
            const gen = (window as any).qrcode;
            const c = canvasRef.current;
            if (!gen || !c) throw new Error('no lib');
            const qr = gen(0, 'M');
            qr.addData(q);
            qr.make();
            const url = qr.createDataURL(10, 4);
            const img = new Image();
            await new Promise((res, rej) => { img.onload = () => res(null); img.onerror = () => rej(new Error('bad qr')); img.src = url; });
            const g = c.getContext('2d');
            if (!g) throw new Error('no canvas');
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, c.width, c.height);
            g.imageSmoothingEnabled = false;
            g.drawImage(img, 0, 0, c.width, c.height);
        } catch (e) {
            setNote('مولّد الكود مش راضي ينزل دلوقتي. اتأكد من النت وجرّب تاني.');
        }
        setBusy(false);
    };

    const download = () => {
        const c = canvasRef.current;
        if (!c) return;
        const a = document.createElement('a');
        a.href = c.toDataURL('image/png');
        a.download = 'boda-qr.png';
        a.click();
    };

    const stopScan = () => {
        if (timerRef.current) window.clearInterval(timerRef.current);
        timerRef.current = 0;
        const s = streamRef.current;
        if (s) s.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
    };

    React.useEffect(() => () => stopScan(), []);

    const startScan = async () => {
        const w = window as any;
        if (!w.BarcodeDetector) { setNote('المتصفح ده مش بيقرا الكود بالكاميرا. استخدم كروم على الأندرويد.'); return; }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
            streamRef.current = stream;
            if (videoRef.current) {
                videoRef.current.srcObject = stream;
                await videoRef.current.play();
            }
            const det = new w.BarcodeDetector({ formats: ['qr_code'] });
            timerRef.current = window.setInterval(async () => {
                const v = videoRef.current;
                if (!v) return;
                try {
                    const codes = await det.detect(v);
                    if (codes && codes.length) {
                        setScan(codes[0].rawValue || '');
                        setNote('');
                        stopScan();
                    }
                } catch (e) { /* keep looking */ }
            }, 400);
            setNote('وجّه الكاميرا ناحية الكود…');
        } catch (e) {
            setNote('مش قادرين نفتح الكاميرا. لازم تسمح للموقع بالكاميرا.');
        }
    };

    return (
        <div className="tool-wrap">
            <Head title="كود QR" hint="اعمل كود من أي لينك أو كلام، أو اقرا كود بكاميرا الموبايل." />
            <div className="t-row">
                <button type="button" className={'t-chip-btn' + (tab === 'make' ? ' on' : '')} onClick={() => { setTab('make'); stopScan(); }}>اعمل كود</button>
                <button type="button" className={'t-chip-btn' + (tab === 'read' ? ' on' : '')} onClick={() => { setTab('read'); setScan(''); }}>اقرا كود</button>
            </div>
            {tab === 'make' ? (
                <div>
                    <textarea className="t-in" value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="https://… أو أي كلام" />
                    <div className="t-row">
                        <button type="button" className="t-btn" onClick={draw} disabled={busy}>{busy ? 'بيعمل…' : 'اعمل الكود'}</button>
                        <button type="button" className="ghost" onClick={download}>نزّل الصورة</button>
                    </div>
                    <div className="qr-box"><canvas ref={canvasRef} width={480} height={480} /></div>
                </div>
            ) : (
                <div>
                    <div className="t-row">
                        <button type="button" className="t-btn" onClick={startScan}>افتح الكاميرا</button>
                        <button type="button" className="ghost" onClick={stopScan}>وقّف</button>
                    </div>
                    <video className="qr-video" ref={videoRef} playsInline muted />
                    {scan ? (
                        <div className="t-out">
                            <p dir="auto" style={{ wordBreak: 'break-all' }}>{scan}</p>
                            <div className="t-row"><CopyBtn text={scan} /></div>
                        </div>
                    ) : null}
                </div>
            )}
            {note ? <p className="g-note">{note}</p> : null}
        </div>
    );
}

/* --------------------------------- الغلاف --------------------------------- */
export function ToolScreen({ id, onBack }: { id: ToolId; onBack: () => void }) {
    if (id === 'translate') return <Translate />;
    if (id === 'summary') return <Summary />;
    if (id === 'ocr') return <Ocr />;
    if (id === 'tts') return <Tts />;
    if (id === 'calc') return <Calc />;
    if (id === 'qr') return <Qr />;
    return <div className="tool-wrap"><Head title="قسم" hint="" onBack={onBack} /></div>;
}
