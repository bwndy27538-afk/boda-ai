import React from 'react';
import { ask, capState, describeImage, providersInfo, type Msg } from './providers';
import { clearHistory, loadHistory, loadSettings, probeStorage, saveHistory, saveSettings, type Settings } from './memory';
import { ar, countLabel, iso } from './bidi';
import { MARK_SVG } from './logo';
import type { Passage } from './search';

function Mark({ size = 40 }: { size?: number }) {
    return <span className="mark" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: MARK_SVG }} />;
}

function fileToDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('مقدرتش أقرا الصورة'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('الملف ده مش صورة مقدرتش أفتحها'));
            img.onload = () => {
                const max = 1024;
                const scale = Math.min(1, max / Math.max(img.width, img.height));
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.width * scale));
                c.height = Math.max(1, Math.round(img.height * scale));
                const g = c.getContext('2d');
                if (!g) { resolve(String(reader.result || '')); return; }
                g.drawImage(img, 0, 0, c.width, c.height);
                resolve(c.toDataURL('image/jpeg', 0.82));
            };
            img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
    });
}

async function copyText(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch (e) { /* sandbox refused */ }
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
    } catch (e) {
        return false;
    }
}

type Meta = {
    provider: string;
    ms: number;
    cached?: boolean;
    notes?: string[];
    sources?: Passage[];
    route?: string;
};

export function App() {
    const [msgs, setMsgs] = React.useState<Msg[]>(() => loadHistory());
    const [settings, setSettings] = React.useState<Settings>(() => loadSettings());
    const [store] = React.useState(() => probeStorage());
    const [draft, setDraft] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState('');
    const [flash, setFlash] = React.useState('');
    const [meta, setMeta] = React.useState<Meta | null>(null);
    const [panel, setPanel] = React.useState(false);
    const [installEvt, setInstallEvt] = React.useState<any>(null);
    const [installNote, setInstallNote] = React.useState('');
    const [copyModal, setCopyModal] = React.useState('');
    const copyRef = React.useRef<HTMLTextAreaElement | null>(null);
    const boxRef = React.useRef<HTMLDivElement | null>(null);
    const fileRef = React.useRef<HTMLInputElement | null>(null);

    React.useEffect(() => { saveHistory(msgs); }, [msgs]);
    React.useEffect(() => { saveSettings(settings); }, [settings]);

    React.useEffect(() => {
        const onPrompt = (e: any) => { e.preventDefault(); setInstallEvt(e); };
        window.addEventListener('beforeinstallprompt', onPrompt);
        return () => window.removeEventListener('beforeinstallprompt', onPrompt);
    }, []);

    React.useEffect(() => {
        if (!copyModal || !copyRef.current) return;
        copyRef.current.focus();
        copyRef.current.select();
    }, [copyModal]);

    React.useEffect(() => {
        if (!flash) return;
        const t = window.setTimeout(() => setFlash(''), 2500);
        return () => window.clearTimeout(t);
    }, [flash]);

    const scrollDown = () => {
        window.setTimeout(() => {
            if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
        }, 30);
    };

    const runAsk = (base: Msg[], mode: 'auto' | 'search') => {
        setErr('');
        setMeta(null);
        setBusy(true);
        scrollDown();
        ask(base, { mode, preferred: settings.preferred })
            .then((a) => {
                setMsgs(base.concat([{ role: 'assistant' as const, text: a.text }]));
                setMeta({ provider: a.provider, ms: a.ms, cached: a.cached, notes: a.notes, sources: a.sources, route: a.route });
            })
            .catch((e: Error) => setErr(e.message || 'حصلت مشكلة'))
            .finally(() => { setBusy(false); scrollDown(); });
    };

    const send = () => {
        const text = draft.trim();
        if (!text || busy) return;
        setDraft('');
        const next = msgs.concat([{ role: 'user' as const, text }]);
        setMsgs(next);
        runAsk(next, settings.mode);
    };

    const sendAgain = () => {
        if (busy) return;
        const base = msgs.length && msgs[msgs.length - 1].role === 'assistant' ? msgs.slice(0, -1) : msgs;
        if (!base.length) return;
        runAsk(base, 'search');
    };

    const pickImage = () => { if (fileRef.current) fileRef.current.click(); };

    const onImage = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files && e.target.files[0];
        if (e.target) e.target.value = '';
        if (!f || busy) return;
        if (!/^image\//.test(f.type)) { setErr('الملف ده مش صورة.'); return; }
        if (f.size > 12 * 1024 * 1024) { setErr('الصورة كبيرة أوي، خليها أقل من ١٢ ميجا.'); return; }
        const q = draft.trim() || 'وصّفلي الصورة دي بالعربي';
        setDraft('');
        setErr('');
        setMeta(null);
        setBusy(true);
        fileToDataUrl(f)
            .then((dataUrl) => {
                const next = msgs.concat([{ role: 'user' as const, text: q, image: dataUrl }]);
                setMsgs(next);
                scrollDown();
                return describeImage(dataUrl, q).then((a) => {
                    setMsgs(next.concat([{ role: 'assistant' as const, text: a.text }]));
                    setMeta({ provider: a.provider, ms: a.ms, notes: a.notes, sources: [], route: a.route });
                });
            })
            .catch((e: Error) => setErr(e.message || 'حصلت مشكلة في الصورة'))
            .finally(() => { setBusy(false); scrollDown(); });
    };

    const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
        }
    };

    const doCopy = async (text: string, label: string) => {
        const ok = await copyText(text);
        if (ok) { setFlash(label + ' اتنسخت'); return; }
        // The viewer sandbox can refuse the clipboard outright. Do not leave a dead button:
        // show the text, already selected, so one tap on copy finishes it.
        setPanel(false);
        setCopyModal(text);
    };

    const doInstall = async () => {
        if (installEvt) {
            installEvt.prompt();
            try {
                const choice = await installEvt.userChoice;
                setInstallNote(choice && choice.outcome === 'accepted' ? 'اتثبّت، هتلاقيه على الشاشة الرئيسية.' : 'مثبتش. تقدر تجرب تاني من هنا.');
            } catch (e) {
                setInstallNote('المتصفح مكمّلش التثبيت.');
            }
            setInstallEvt(null);
            return;
        }
        const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
        if (standalone) { setInstallNote('التطبيق مفتوح مثبت بالفعل.'); return; }
        setInstallNote('المتصفح ده مش بيسمح بالتثبيت من جوه الصفحة دي. افتح اللينك في كروم على الأندرويد، وبعدين من القائمة اختار «إضافة إلى الشاشة الرئيسية».');
    };

    const lastReply = [...msgs].reverse().find((m) => m.role === 'assistant');
    const left = capState().left;
    const cap = capState().cap;
    const providers = providersInfo();
    const transcript = msgs.map((m) => (m.role === 'user' ? 'أنا: ' : '𝐵𝑜𝑑𝑎: ') + m.text).join('\n');
    const asked = msgs.filter((m) => m.role === 'user').length;

    return <div className="page">
        <div className="glow glow-a" aria-hidden="true" />
        <div className="glow glow-b" aria-hidden="true" />

        <header className="top">
            <div className="brand">
                <Mark size={44} />
                <div className="brand-txt">
                    <h1>𝐵𝑜𝑑𝑎</h1>
                    <p>مساعد عربي بيبحث ويجيب المصادر</p>
                </div>
            </div>
            <button type="button" className="icon-btn" onClick={() => setPanel(true)} aria-label="الإعدادات">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.7-1.2-1.9-3.3-2 .8a7.6 7.6 0 0 0-2.6-1.5L14.2 3h-3.8l-.4 2.3A7.6 7.6 0 0 0 7.4 6.8l-2-.8-1.9 3.3 1.7 1.2a7.7 7.7 0 0 0 0 3l-1.7 1.2 1.9 3.3 2-.8c.8.7 1.7 1.2 2.6 1.5l.4 2.3h3.8l.4-2.3c1-.3 1.8-.8 2.6-1.5l2 .8 1.9-3.3z"
                        fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                </svg>
            </button>
        </header>

        <section className="card chat-card">
            <div className="chat" dir="rtl">
                <div className="msgs" ref={boxRef} aria-live="polite">
                    {msgs.length === 0 && (
                        <div className="empty">
                            <Mark size={56} />
                            <p>اكتب سؤالك، أو ابعت صورة. السؤال العادي بيتجاوب على طول، والبحث بيرجع بمصادر.</p>
                        </div>
                    )}
                    {msgs.map((m, i) => (
                        <div key={i} className={'row ' + (m.role === 'user' ? 'is-user' : 'is-bot')}>
                            <div className="bubble">
                                {m.image && <img className="thumb" src={m.image} alt="الصورة اللي بعتها" />}
                                <p className="txt">{iso(m.text)}</p>
                                {m.role === 'assistant' && (
                                    <button type="button" className="ghost tiny" onClick={() => doCopy(m.text, 'الرد')}>نسخ</button>
                                )}
                            </div>
                        </div>
                    ))}
                    {busy && (
                        <div className="row is-bot">
                            <div className="bubble thinking">
                                <span className="dot" /><span className="dot" /><span className="dot" />
                            </div>
                        </div>
                    )}
                    {err && <p className="err">{iso(err)}</p>}
                </div>

                <div className="sugs">
                    {['مين فاز بكأس العالم 2022؟', 'كام عدد سكان مصر؟', 'إيه الفرق بين list و tuple؟'].map((s) => (
                        <button key={s} type="button" className="chip" onClick={() => setDraft(s)}>{iso(s)}</button>
                    ))}
                </div>

                {meta && (
                    <div className="meta-wrap">
                        <p className="meta">
                            {meta.route === 'search' ? 'مسار: بحث في الويب + مصادر'
                                : meta.route === 'image' ? 'مسار: وصف صورة'
                                    : 'مسار: جاوب مباشرة من غير بحث'} · كتبها <b>{iso(meta.provider)}</b> · {meta.cached ? 'من الكاش' : iso(ar((meta.ms / 1000).toFixed(1)) + ' ثانية')}
                        </p>
                        {meta.route === 'direct' && (
                            <button type="button" className="ghost" onClick={sendAgain}>دوّر على مصادر للسؤال ده</button>
                        )}
                        {meta.notes && meta.notes.length > 0 && (
                            <p className="note">{iso('خدمات اتخطت: ' + meta.notes.join(' · '))}</p>
                        )}
                        {meta.sources && meta.sources.length > 0 ? (
                            <div className="srcs">
                                <p className="srcs-h">{iso('المصادر (' + ar(meta.sources.length) + ') — الإجابة مبنية عليها:')}</p>
                                <ol>
                                    {meta.sources.map((sp, i) => (
                                        <li key={i}>
                                            <a href={sp.url} target="_blank" rel="noopener noreferrer">{iso(sp.title)}</a>
                                            <span> · {iso(sp.publisher)}</span>
                                        </li>
                                    ))}
                                </ol>
                            </div>
                        ) : (meta.route === 'search' ? (
                            <p className="note">البحث مجابش مصادر لهذا السؤال، فالإجابة مكتوبة من غير مصادر.</p>
                        ) : null)}
                    </div>
                )}

                <div className="composer">
                    <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={onKey}
                        rows={2}
                        placeholder="اكتب رسالتك… (Enter يرسل، Shift+Enter سطر جديد)"
                        aria-label="رسالتك"
                    />
                    <div className="composer-row">
                        <button type="button" className="send" onClick={send} disabled={busy || !draft.trim()}>
                            {busy ? 'بيشتغل…' : 'إرسال'}
                        </button>
                        <button type="button" className="ghost" onClick={pickImage} disabled={busy}>ابعت صورة</button>
                        <input ref={fileRef} type="file" accept="image/*" onChange={onImage} style={{ display: 'none' }} aria-label="اختار صورة" />
                        <span className="cap">{iso(ar(left) + ' رسالة فاضلة في الساعة')}</span>
                    </div>
                </div>

                <div className="mem">
                    <span>{iso('الذاكرة: ' + countLabel(asked) + ' · ' + ar(msgs.length) + ' رسالة في المحادثة')}</span>
                    <span className="mem-where">{store.available ? 'محفوظة على الجهاز' : 'في الجلسة بس (مفيش تخزين)'}</span>
                </div>
            </div>
        </section>

        <section className="card notice">
            <h2>اقرأ ده قبل ما تعتمد عليه</h2>
            <p>{iso('الإجابات بتتكتب بخدمات AI مجانية، وممكن توقف في أي وقت. البحث من ويكيبيديا وDuckDuckGo بس، ومتفوتش فيها بيانات شخصية.')}</p>
        </section>

        <section className="card facts">
            <div><span>الكتابة</span><b>{iso(providers.map((p) => p.label).join(' ثم '))}</b></div>
            <div><span>مصادر البحث</span><b>{iso('ar.wikipedia.org · en.wikipedia.org · api.duckduckgo.com')}</b></div>
            <div><span>الصور</span><b>{iso('موديلات nvidia على Kilo ثم GrexLabs')}</b></div>
            <div><span>مفتاح أو حساب</span><b>مش مطلوب</b></div>
        </section>

        <footer className="foot">نسخة تجريبية ليك أنت. مفيش دفع، مفيش حساب، ومفيش حاجة من كلامك بتتخزن عندنا.</footer>

        {flash && <div className="toast" role="status">{iso(flash)}</div>}

        {copyModal && (
            <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label="انسخ من هنا">
                <div className="sheet-back" onClick={() => setCopyModal('')} />
                <div className="copy-card">
                    <h2>انسخ من هنا</h2>
                    <p className="hint">المتصفح رفض النسخ التلقائي في الصفحة دي، والنص تحت متحدد جاهز: اضغط نسخ على تليفونك أو Ctrl+C.</p>
                    <textarea ref={copyRef} readOnly value={copyModal} rows={8} dir="auto" />
                    <div className="btns">
                        <button type="button" className="ghost" onClick={() => { if (copyRef.current) { copyRef.current.select(); } }}>حدد الكل تاني</button>
                        <button type="button" className="danger" onClick={() => setCopyModal('')}>اقفل</button>
                    </div>
                </div>
            </div>
        )}

        {panel && (
            <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label="الإعدادات">
                <div className="sheet-back" onClick={() => setPanel(false)} />
                <div className="sheet">
                    <div className="sheet-head">
                        <h2>الإعدادات</h2>
                        <button type="button" className="icon-btn" onClick={() => setPanel(false)} aria-label="اقفل">✕</button>
                    </div>

                    <div className="field">
                        <p className="label">طريقة الإجابة</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.mode === 'auto' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, mode: 'auto' })}>تلقائي</button>
                            <button type="button" className={'seg-b' + (settings.mode === 'search' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, mode: 'search' })}>بحث في الويب دايمًا</button>
                        </div>
                        <p className="hint">{settings.mode === 'auto'
                            ? 'الصفحة بتقرر: سؤال عادي = إجابة مباشرة، وبحث = مصادر.'
                            : 'كل رسالة هتبحث في الويب وترجع بمصادر.'}</p>
                    </div>

                    <div className="field">
                        <p className="label">الخدمة المفضلة للكتابة</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.preferred === 'auto' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, preferred: 'auto' })}>تلقائي</button>
                            {providers.map((p) => (
                                <button key={p.id} type="button" className={'seg-b' + (settings.preferred === p.id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, preferred: p.id })}>{iso(p.label)}</button>
                            ))}
                        </div>
                        <p className="hint">لو الخدمة المختارة وقعت، اللي بعدها بتكمل لوحدها.</p>
                    </div>

                    <div className="field">
                        <p className="label">العداد</p>
                        <div className="bar"><span style={{ width: Math.round((left / cap) * 100) + '%' }} /></div>
                        <p className="hint">{iso(ar(left) + ' من ' + ar(cap) + ' رسالة فاضلة في الساعة على الجهاز ده.')}</p>
                    </div>

                    <div className="field">
                        <p className="label">المحادثة</p>
                        <div className="btns">
                            <button type="button" className="ghost" onClick={() => doCopy(transcript, 'المحادثة')} disabled={!msgs.length}>نسخ المحادثة</button>
                            <button type="button" className="danger" onClick={() => { clearHistory(); setMsgs([]); setMeta(null); setErr(''); setPanel(false); }} disabled={!msgs.length}>امسح المحادثة</button>
                        </div>
                        <p className="hint">{iso('الذاكرة: ' + countLabel(asked) + '. ' + store.where + '.')}</p>
                    </div>

                    <div className="field">
                        <p className="label">التطبيق</p>
                        <button type="button" className="ghost wide" onClick={doInstall}>
                            {installEvt ? 'ثبّت التطبيق على الشاشة' : 'إزاي أثبّت التطبيق؟'}
                        </button>
                        <p className="hint">{installNote || (installEvt
                            ? 'التثبيت بيشتغل من المتصفح على طول، من غير ملف APK.'
                            : 'مفيش ملف APK هنا. التثبيت من المتصفح مباشرة: الصفحة بتتثبت كتطبيق وبتفتح على طول من غير شريط العنوان.')}</p>
                    </div>

                    <div className="field">
                        <p className="label">الخدمات</p>
                        <p className="hint">{iso(providers.map((p) => p.label).join(' ثم ') + ' للكتابة، وموديلات nvidia للصور. كلها مجانية ومن غير مفتاح.')}</p>
                    </div>
                </div>
            </div>
        )}
    </div>;
}
