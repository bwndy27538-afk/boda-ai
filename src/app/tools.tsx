// Six things that actually work, each one keeping its last result on the device:
// translate, summarise, read a photo, speak text, calculate (and convert money), and QR.
// Nothing here needs a key he has to buy: the free endpoints are tried first and the
// chat route is the fallback when one of them refuses.
import React from 'react';
import { runCode } from './sandbox';
import { iso } from './bidi';
import { CodeArea } from './highlight';
import { ask } from './providers';
import { CORE } from './api';

export type ToolId = 'translate' | 'summary' | 'ocr' | 'tts' | 'calc' | 'qr' | 'remind' | 'weather' | 'pdf' | 'dict' | 'fetch' | 'run' | 'social';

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
        id: 'social', name: 'بروفايل بالاسم', short: 'بروفايل', hint: 'اكتب يوزر نيم وتشوف البروفايل العام: الصورة والاسم والبايو',
        icon: ic(<><circle cx="12" cy="8.5" r="3.6" /><path d="M4.8 20c.7-3.6 3.6-5.6 7.2-5.6s6.5 2 7.2 5.6" /></>),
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
    {
        id: 'remind', name: 'تذكيرات', short: 'تذكيرات', hint: 'اكتب حاجة ووقّتها، وهيطلعلك تذكير في وقته',
        icon: ic(<><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>),
    },
    {
        id: 'weather', name: 'طقس', short: 'طقس', hint: 'الطقس دلوقتي في أي مدينة، من غير مفتاح ولا حساب',
        icon: ic(<><path d="M7 17h9a3.4 3.4 0 0 0 .3-6.8A5 5 0 0 0 7 9.4 3.9 3.9 0 0 0 7 17z" /><path d="M12 4.5V3M5.5 6.5l-1-1M18.5 6.5l1-1" /></>),
    },
    {
        id: 'pdf', name: 'صور تبقى PDF', short: 'صور→PDF', hint: 'اختار كام صورة وطلع منهم ملف PDF واحد',
        icon: ic(<><path d="M7 3.5h7l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V5A1.5 1.5 0 0 1 7.5 3.5z" /><path d="M14 3.5V8h4" /><path d="M9 13h6M9 16.5h4" /></>),
    },
    {
        id: 'dict', name: 'قاموس', short: 'قاموس', hint: 'معنى كلمة عربي-إنجليزي ومعاها مثال',
        icon: ic(<><path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z" /><path d="M17 7.5h2v12.5h-2" /><path d="M8.5 9h5M8.5 12h4" /></>),
    },
    {
        id: 'fetch', name: 'تحميل من لينك', short: 'تحميل لينك', hint: 'حط لينك ملف مباشر ونزّله على جهازك',
        icon: ic(<><path d="M12 4v10" /><path d="M8 10.5l4 4 4-4" /><path d="M5 18.5h14" /></>),
    },
    {
        id: 'run', name: 'تشغيل كود', short: 'تشغيل كود', hint: 'اكتب جافاسكريبت وشوف الناتج والأخطاء، في صندوق معزول',
        icon: ic(<><path d="M8.5 8.5 5 12l3.5 3.5" /><path d="M15.5 8.5 19 12l-3.5 3.5" /><path d="M13 6.5l-2 11" /></>),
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

/* -------------------------------- تذكيرات -------------------------------- */
type Rem = { id: string; text: string; at: number; done: boolean };

function Reminders() {
    const base = load('remind', { list: [] as Rem[] });
    const [list, setList] = React.useState<Rem[]>(Array.isArray(base.list) ? base.list : []);
    const [text, setText] = React.useState('');
    const [fired, setFired] = React.useState('');
    const pad = (n: number) => String(n).padStart(2, '0');
    const soon = () => {
        const d = new Date(Date.now() + 10 * 60000);
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    };
    const [when, setWhen] = React.useState(soon);
    const [note, setNote] = React.useState('');
    const timers = React.useRef<Record<string, number>>({});

    React.useEffect(() => { save('remind', { list }); }, [list]);

    // Armed again after every reload, so a reminder set at noon still fires at nine.
    React.useEffect(() => {
        list.filter((r) => !r.done).forEach((r) => {
            const left = r.at - Date.now();
            if (left <= 0 || left > 24 * 3600 * 1000 || timers.current[r.id]) return;
            timers.current[r.id] = window.setTimeout(() => {
                setList((cur) => cur.map((x) => (x.id === r.id ? { ...x, done: true } : x)));
                setFired(r.text);
                try { (navigator as any).vibrate && (navigator as any).vibrate(250); } catch (e) { /* no motor */ }
                try {
                    const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
                    if (AC) {
                        const c = new AC();
                        const o = c.createOscillator();
                        const g = c.createGain();
                        o.connect(g); g.connect(c.destination);
                        o.frequency.value = 880; g.gain.value = 0.12;
                        o.start();
                        window.setTimeout(() => { try { o.stop(); c.close(); } catch (e) { /* closed */ } }, 700);
                    }
                } catch (e) { /* no audio */ }
                try {
                    if ('Notification' in window && Notification.permission === 'granted') new Notification('تذكير من 𝐵𝑜𝑑𝑎', { body: r.text });
                } catch (e) { /* notifications refused */ }
            }, left);
        });
    }, [list]);

    const add = async () => {
        const t = text.trim();
        if (!t) { setNote('اكتب التذكير الأول'); return; }
        const at = new Date(when).getTime();
        if (!isFinite(at)) { setNote('اختار وقت صحيح'); return; }
        if (at < Date.now() - 60000) { setNote('الوقت ده عدّى. اختار وقت جاي.'); return; }
        setList((cur) => [{ id: 'r' + Date.now(), text: t, at, done: false }, ...cur]);
        setText('');
        setNote('اتحفظ. هيفضل محفوظ حتى لو قفلت الصفحة ورجعت.');
        try {
            if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
        } catch (e) { /* he can refuse */ }
    };

    const del = (id: string) => setList((cur) => cur.filter((r) => r.id !== id));
    // Egyptian display: 12-hour clock with ص/م, and النهاردة / بكرة instead of a bare date.
    const clock = (t: number) => {
        const d = new Date(t);
        const h24 = d.getHours();
        const h = h24 % 12 === 0 ? 12 : h24 % 12;
        return h + ':' + pad(d.getMinutes()) + ' ' + (h24 < 12 ? 'ص' : 'م');
    };
    const day = (t: number) => {
        const d = new Date(t);
        const now = new Date();
        const one = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const diff = Math.round((one(d) - one(now)) / 86400000);
        if (diff === 0) return 'النهاردة';
        if (diff === 1) return 'بكرة';
        if (diff === -1) return 'امبارح';
        return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
    };
    const fmt = (t: number) => day(t) + ' · ' + clock(t);

    return (
        <div className="tool-wrap">
            <Head title="تذكيرات" hint="اكتب التذكير ووقّته. بيشتغل والتطبيق مفتوح، ويفضل محفوظ بعد ما تقفل." />
            {fired ? <p className="t-out" dir="auto">{'⏰ ' + fired}</p> : null}
            <textarea className="t-in" value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="مثال: أكلّم ماما الساعة ٨" />
            <div className="t-row">
                <input className="t-sel" style={{ flex: '1 1 150px' }} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="وقت التذكير" />
                <button type="button" className="t-btn" onClick={add}>ضيف</button>
            </div>
            <p className="hint">{'هيطلع: ' + fmt(new Date(when).getTime() || Date.now())}</p>
            {note ? <p className="g-note">{note}</p> : null}
            <div className="t-out">
                {list.length === 0 ? <p className="hint">مفيش تذكيرات لسه.</p> : list.map((r) => (
                    <div key={r.id} className="t-row" style={{ alignItems: 'center', opacity: r.done ? 0.55 : 1 }}>
                        <span style={{ flex: '1 1 auto', textDecoration: r.done ? 'line-through' : 'none' }} dir="auto">{r.text}</span>
                        <span className="t-chip" dir="ltr">{fmt(r.at)}</span>
                        <button type="button" className="t-chip-btn" onClick={() => del(r.id)} aria-label="امسح">✕</button>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* ---------------------------------- طقس ---------------------------------- */
function wcode(c: number): string {
    if (c === 0) return 'صافي';
    if (c <= 3) return 'غيوم خفيفة';
    if (c <= 48) return 'شبورة';
    if (c <= 57) return 'رذاذ';
    if (c <= 67) return 'مطر';
    if (c <= 77) return 'تلج';
    if (c <= 82) return 'مطر متقطع';
    if (c <= 86) return 'تلج متقطع';
    return 'عاصفة رعدية';
}

function Weather() {
    const base = load('weather', { city: 'القاهرة', out: null as any });
    const [city, setCity] = React.useState(base.city || 'القاهرة');
    const [out, setOut] = React.useState<any>(base.out || null);
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');

    const run = async () => {
        const q = city.trim();
        if (!q) { setNote('اكتب اسم المدينة'); return; }
        setBusy(true); setNote('');
        try {
            const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ar&name=' + encodeURIComponent(q))).json();
            const place = g && g.results && g.results[0];
            if (!place) { setNote('مالقيتش المدينة دي. جرّب اسمها بالإنجليزي.'); setBusy(false); return; }
            const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + place.latitude + '&longitude=' + place.longitude
                + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto';
            const w = await (await fetch(u)).json();
            const c = w && w.current;
            if (!c) { setNote('خدمة الطقس مش راضية ترد دلوقتي. جرّب تاني.'); setBusy(false); return; }
            const o = {
                city: (place.name || q) + (place.country ? '، ' + place.country : ''),
                temp: Math.round(c.temperature_2m),
                hum: Math.round(c.relative_humidity_2m),
                wind: Math.round(c.wind_speed_10m),
                desc: wcode(Number(c.weather_code)),
                at: String(w.current.time || '').replace('T', ' '),
            };
            setOut(o);
            save('weather', { city, out: o });
        } catch (e) {
            setNote('خدمة الطقس مش راضية ترد دلوقتي. جرّب تاني.');
        }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="طقس" hint="اكتب اسم المدينة، وهيطلعلك الطقس دلوقتي مع اليوم." />
            <div className="t-row">
                <input className="t-sel" style={{ flex: '1 1 140px' }} value={city} onChange={(e) => setCity(e.target.value)} placeholder="القاهرة" aria-label="المدينة" />
                <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? '…' : 'هات الطقس'}</button>
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            {out ? (
                <div className="t-out">
                    <p style={{ fontSize: 20, fontWeight: 700 }} dir="auto">{out.city}</p>
                    <p style={{ fontSize: 30, fontWeight: 800 }} dir="ltr">{out.temp + '°'}</p>
                    <p>{out.desc + ' · ريح ' + out.wind + ' كم/س · رطوبة ' + out.hum + '%'}</p>
                    <p className="hint" dir="ltr">{out.at}</p>
                </div>
            ) : null}
        </div>
    );
}

/* ------------------------------- صور تبقى PDF ------------------------------- */
function Pdf() {
    const [pics, setPics] = React.useState<{ src: string; name: string }[]>([]);
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');
    const [made, setMade] = React.useState('');
    const inputRef = React.useRef<HTMLInputElement | null>(null);

    const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
        const fs = Array.from(e.target.files || []);
        if (e.target) e.target.value = '';
        fs.forEach((f) => {
            if (!/^image\//.test(f.type)) return;
            const r = new FileReader();
            r.onload = () => setPics((cur) => cur.concat([{ src: String(r.result || ''), name: f.name }]));
            r.readAsDataURL(f);
        });
    };

    const build = async () => {
        if (!pics.length) { setNote('اختار صورة واحدة على الأقل'); return; }
        setBusy(true); setNote('');
        try {
            await loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
            const JsPDF = (window as any).jspdf && (window as any).jspdf.jsPDF;
            if (!JsPDF) throw new Error('no jspdf');
            const doc = new JsPDF({ unit: 'pt', format: 'a4' });
            const PW = doc.internal.pageSize.getWidth();
            const PH = doc.internal.pageSize.getHeight();
            const M = 24;
            for (let i = 0; i < pics.length; i += 1) {
                const img = await new Promise<HTMLImageElement>((res, rej) => {
                    const im = new Image();
                    im.onload = () => res(im);
                    im.onerror = rej;
                    im.src = pics[i].src;
                });
                const scale = Math.min((PW - M * 2) / img.width, (PH - M * 2) / img.height);
                const w = img.width * scale;
                const h = img.height * scale;
                if (i > 0) doc.addPage();
                doc.addImage(pics[i].src, 'JPEG', (PW - w) / 2, (PH - h) / 2, w, h);
            }
            const url = doc.output('bloburl');
            setMade(String(url));
            const a = document.createElement('a');
            a.href = String(url);
            a.download = 'boda-' + Date.now() + '.pdf';
            a.rel = 'noopener';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setNote('الملف جاهز: ' + pics.length + ' صفحة.');
        } catch (e) {
            setNote('مقدرتش أطلع الـ PDF دلوقتي. جرّب تاني، أو صوّر عدد أقل.');
        }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="صور تبقى PDF" hint="اختار كام صورة بالترتيب اللي تحبه، وهيطلعلك ملف PDF واحد تنزّله." />
            <div className="t-row">
                <button type="button" className="t-btn" onClick={() => inputRef.current && inputRef.current.click()} disabled={busy}>اختار صور</button>
                <button type="button" className="t-btn" onClick={build} disabled={busy || !pics.length}>{busy ? 'بيبني…' : 'اعمل PDF'}</button>
                {pics.length ? <button type="button" className="t-chip-btn" onClick={() => { setPics([]); setMade(''); setNote(''); }}>امسح الكل</button> : null}
                <input ref={inputRef} type="file" accept="image/*" multiple onChange={pick} style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} aria-label="صور" />
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            {made ? (
                <div className="t-row">
                    <a className="t-btn" href={made} download={'boda-' + Date.now() + '.pdf'}>نزّل الـ PDF تاني</a>
                </div>
            ) : null}
            <div className="t-row" style={{ flexWrap: 'wrap' }}>
                {pics.map((p, i) => (
                    <span key={i} className="t-row" style={{ width: 'auto', gap: 6, alignItems: 'center' }}>
                        <img src={p.src} alt={p.name} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
                        <button type="button" className="t-chip-btn" onClick={() => setPics((cur) => cur.filter((_, k) => k !== i))} aria-label="شيل">✕</button>
                    </span>
                ))}
            </div>
        </div>
    );
}

/* --------------------------------- قاموس --------------------------------- */
function Dict() {
    const base = load('dict', { word: '', out: null as any });
    const [word, setWord] = React.useState(base.word || '');
    const [out, setOut] = React.useState<any>(base.out || null);
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');

    const run = async () => {
        const w = word.trim();
        if (!w) { setNote('اكتب كلمة'); return; }
        setBusy(true); setNote('');
        const latin = /^[a-zA-Z][a-zA-Z' -]*$/.test(w);
        try {
            if (latin) {
                const d = await (await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w))).json();
                const e = Array.isArray(d) && d[0];
                const m = e && e.meanings && e.meanings[0];
                if (m && m.definitions && m.definitions[0]) {
                    const o = {
                        word: e.word,
                        pos: m.partOfSpeech || '',
                        def: m.definitions[0].definition || '',
                        example: m.definitions[0].example || '',
                        ar: '',
                    };
                    // the meaning in Arabic comes from the chat route, which costs nothing
                    try {
                        const a = await ask([{ role: 'user', text: 'اكتب معنى الكلمة الإنجليزية دي بالعربي المصري في كلمة أو اتنين بس، من غير أي كلام زيادة: ' + w }], { mode: 'direct' });
                        if (a && a.text) o.ar = a.text.trim().slice(0, 120);
                    } catch (err) { /* the English meaning is enough */ }
                    setOut(o);
                    save('dict', { word, out: o });
                    setBusy(false);
                    return;
                }
            }
            const a = await ask([{
                role: 'user',
                text: 'انت قاموس. الكلمة: ' + w + '. اكتب بالشكل ده بالظبط وبس: السطر الأول: المعنى بالعربي في كلمة أو اتنين. السطر التاني: معناها بالإنجليزي. السطر التالت: مثال قصير.',
            }], { mode: 'direct' });
            const lines = String((a && a.text) || '').split('\n').map((x) => x.trim()).filter(Boolean);
            if (!lines.length) { setNote('مالقيتش معنى للكلمة دي.'); setBusy(false); return; }
            const o = { word: w, pos: '', ar: lines[0] || '', def: lines[1] || '', example: lines[2] || '', viaChat: true };
            setOut(o);
            save('dict', { word, out: o });
        } catch (e) {
            setNote('القاموس مش راضي يرد دلوقتي. جرّب تاني.');
        }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="قاموس" hint="كلمة عربي أو إنجليزي، وتطلعلك معناها ومعاها مثال." />
            <div className="t-row">
                <input className="t-sel" style={{ flex: '1 1 140px' }} value={word} onChange={(e) => setWord(e.target.value)} placeholder="كلمة…" aria-label="الكلمة" />
                <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? '…' : 'دوّر'}</button>
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            {out ? (
                <div className="t-out">
                    <p style={{ fontSize: 20, fontWeight: 700 }} dir="auto">{out.word}{out.pos ? ' · ' + out.pos : ''}</p>
                    {out.ar ? <p dir="auto">{out.ar}</p> : null}
                    {out.def ? <p dir="auto" style={{ opacity: 0.9 }}>{out.def}</p> : null}
                    {out.example ? <p className="hint" dir="auto">{'مثال: ' + out.example}</p> : null}
                    <div className="t-row"><CopyBtn text={[out.word, out.ar, out.def, out.example].filter(Boolean).join(' — ')} /></div>
                </div>
            ) : null}
        </div>
    );
}

/* ----------------------------- تحميل من لينك ----------------------------- */
function FetchFile() {
    const base = load('fetch', { url: '' });
    const [url, setUrl] = React.useState(base.url || '');
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');
    const [ok, setOk] = React.useState('');
    React.useEffect(() => { save('fetch', { url }); }, [url]);

    const run = async () => {
        const u = url.trim();
        if (!/^https?:\/\//i.test(u)) { setNote('حط لينك كامل يبدأ بـ http أو https'); return; }
        setBusy(true); setNote(''); setOk('');
        try {
            const r = await fetch(u, { mode: 'cors' });
            if (!r.ok) { setNote('السيرفر رد بـ ' + r.status + '. مفيش ملف اتنزّل.'); setBusy(false); return; }
            const b = await r.blob();
            const name = (u.split('/').pop() || 'file').split('?')[0].slice(0, 60) || 'file';
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b);
            a.download = name;
            a.rel = 'noopener';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setOk(name + ' · ' + Math.round(b.size / 1024) + ' كيلوبايت');
        } catch (e) {
            // An honest refusal: most sites do not allow another page to read their files.
            setNote('الموقع ده مش بيسمح لصفحة تانية تنزّل منه (حماية CORS). افتح اللينك بنفسك من الزرار اللي تحت.');
        }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="تحميل من لينك" hint="حط لينك ملف مباشر (صورة، PDF، صوت) وهيحصلك على الجهاز." />
            <textarea className="t-in" value={url} onChange={(e) => setUrl(e.target.value)} rows={2} dir="ltr" placeholder="https://example.com/file.pdf" />
            <div className="t-row">
                <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? 'بينزّل…' : 'نزّل'}</button>
                {/^https?:\/\//i.test(url.trim()) ? <a className="t-chip" href={url.trim()} target="_blank" rel="noopener noreferrer">افتح اللينك</a> : null}
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            {ok ? <p className="t-out" dir="ltr">{'✓ ' + ok}</p> : null}
            <p className="hint">مش كل المواقع بتسمح بالتحميل من صفحة تانية، وده مش عيب في التطبيق: اللينك اللي مش بيتحمّل بيتفتح من الزرار اللي جنبه.</p>
        </div>
    );
}

/* ------------------------------- تشغيل كود ------------------------------- */
function RunJs() {
    const [code, setCode] = React.useState("const items = [1, 2, 3, 4];\nconsole.log('العدد:', items.length);\nitems.map((n) => n * 2);");
    const [out, setOut] = React.useState<{ kind: string; text: string }[]>([]);
    const [busy, setBusy] = React.useState(false);
    const [ms, setMs] = React.useState(0);
    const run = async () => {
        if (busy) return;
        setBusy(true);
        setOut([]);
        const started = Date.now();
        await runCode(code, 2000, (e) => setOut((prev) => prev.concat([e])));
        setMs(Date.now() - started);
        setBusy(false);
    };
    const tone = (k: string) => (k === 'err' ? 'run-line run-err' : k === 'warn' ? 'run-line run-warn' : k === 'ret' ? 'run-line run-ret' : k === 'timeout' ? 'run-line run-timeout' : 'run-line');
    const label = (k: string) => (k === 'err' ? 'خطأ' : k === 'warn' ? 'تنبيه' : k === 'ret' ? 'الناتج' : k === 'timeout' ? 'وقفت' : 'سجل');
    return (
        <div className="tool-wrap">
            <Head title="تشغيل كود" hint="جافاسكريبت بس، في صندوق معزول عن الصفحة: مفيش وصول لبيانات التطبيق ولا للتخزين، ولو الكود عدّى ثانيتين بيتوقف لوحده." />
            <CodeArea value={code} onChange={setCode} ariaLabel="الكود" className="run-code" minHeight={168} />
            <div className="t-row">
                <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? 'بيشغّل…' : 'شغّل'}</button>
                <button type="button" className="t-btn ghost" onClick={() => { setOut([]); setMs(0); }}>امسح الناتج</button>
                {!!ms && <span className="hint">{iso(String(ms) + ' مللي ثانية')}</span>}
            </div>
            <div className="run-out" dir="auto" aria-live="polite">
                {out.length === 0 && <p className="hint">{iso('الناتج هيظهر هنا.')}</p>}
                {out.map((o, i) => (
                    <div key={i} className={tone(o.kind)}>
                        <span className="run-tag">{iso(label(o.kind))}</span>
                        <span className="run-txt" dir="ltr">{o.text}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* --------------------------- بروفايل بالاسم ---------------------------
   Public profiles only, and only by handle: nothing here takes a phone number.
   Telegram and YouTube hand back their preview card; Instagram and TikTok
   answer a data-centre fetch with a login wall, and the card says so plainly
   instead of pretending the profile is empty. */
type Prof = { ok: boolean; platform: string; handle: string; url: string; name?: string; bio?: string; photo?: string; count?: string; error?: string };

const PLATFORMS: { id: string; name: string }[] = [
    { id: 'telegram', name: 'تيليجرام' },
    { id: 'youtube', name: 'يوتيوب' },
    { id: 'instagram', name: 'إنستجرام' },
    { id: 'tiktok', name: 'تيك توك' },
];

function Social() {
    const base = load('social', { platform: 'telegram', handle: '', out: null as any });
    const [platform, setPlatform] = React.useState(base.platform || 'telegram');
    const [handle, setHandle] = React.useState(base.handle || '');
    const [out, setOut] = React.useState<Prof | null>(base.out || null);
    const [busy, setBusy] = React.useState(false);
    const [note, setNote] = React.useState('');

    const run = async () => {
        const u = handle.trim().replace(/^@/, '').replace(/^https?:\/\/[^/]+\//, '').replace(/\/.*$/, '');
        if (!u) { setNote('اكتب اسم المستخدم من غير @'); return; }
        setBusy(true); setNote('');
        try {
            const r = await fetch(CORE + '/api/profile?p=' + encodeURIComponent(platform) + '&u=' + encodeURIComponent(u), { signal: AbortSignal.timeout(14000) });
            const d = await r.json();
            setOut(d);
            save('social', { platform, handle, out: d });
        } catch (e) {
            setNote('مش قادر أوصل دلوقتي. جرّب تاني.');
        }
        setBusy(false);
    };

    return (
        <div className="tool-wrap">
            <Head title="بروفايل بالاسم" hint="بالـ يوزر نيم بس. مفيش بحث برقم تليفون، ولا هيبقى." />
            <div className="t-row">
                {PLATFORMS.map((p) => (
                    <button key={p.id} type="button" className={'t-btn ghost' + (platform === p.id ? ' on' : '')} onClick={() => { setPlatform(p.id); setOut(null); }}>{p.name}</button>
                ))}
            </div>
            <div className="t-row">
                <input className="t-sel" style={{ flex: '1 1 140px' }} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="durov" aria-label="اسم المستخدم" dir="ltr" />
                <button type="button" className="t-btn" onClick={run} disabled={busy}>{busy ? '…' : 'هات البروفايل'}</button>
            </div>
            {note ? <p className="g-note">{note}</p> : null}
            {out ? (
                <div className="prof">
                    {out.photo ? <img className="prof-img" src={out.photo} alt="" /> : null}
                    <div className="prof-txt">
                        <strong className="prof-name" dir="auto">{iso(out.name || '@' + out.handle)}</strong>
                        {out.count ? <span className="prof-count">{iso(out.count)}</span> : null}
                        {out.bio ? <p className="prof-bio" dir="auto">{iso(out.bio)}</p> : null}
                        {!out.ok ? <p className="prof-bio">{iso(out.error === 'blocked' ? 'البروفايل ده مش بيسمح بالقراءة من برّه. تقدر تفتحه من اللينك تحت.' : 'مالقيتش بروفايل بالاسم ده.')}</p> : null}
                        <a className="t-btn ghost" href={out.url} target="_blank" rel="noopener noreferrer">افتح البروفايل</a>
                    </div>
                </div>
            ) : null}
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
    if (id === 'remind') return <Reminders />;
    if (id === 'weather') return <Weather />;
    if (id === 'pdf') return <Pdf />;
    if (id === 'dict') return <Dict />;
    if (id === 'fetch') return <FetchFile />;
    if (id === 'run') return <RunJs />;
    if (id === 'social') return <Social />;
    return <div className="tool-wrap"><Head title="قسم" hint="" onBack={onBack} /></div>;
}
