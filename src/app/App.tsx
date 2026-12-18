import React from 'react';
import { ask, capState, describeImage, providersInfo, type Msg } from './providers';
import { clearHistory, loadConvs, loadHistory, loadSettings, probeStorage, saveConvs, saveHistory, saveSettings, type Conv, type Settings } from './memory';
import { ar, countLabel, iso } from './bidi';
import { MARK_SVG } from './logo';
import type { Passage } from './search';
import { VOICES, listen, speak, speechInSupported, speechOutSupported, stopSpeaking, type Listener } from './voice';

function RichText({ text, onCopy }: { text: string; onCopy: (t: string, l: string) => void }) {
    const parts: { code?: string; lang?: string; text?: string }[] = [];
    const re = /```([a-zA-Z0-9+#._-]*)\n?([\s\S]*?)```/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        if (m.index > last) parts.push({ text: text.slice(last, m.index) });
        parts.push({ code: m[2].replace(/\n$/, ''), lang: m[1] || 'code' });
        last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last) });
    return <>
        {parts.map((part, i) => part.code !== undefined ? (
            <div className="code" key={i}>
                <div className="code-head">
                    <span>{part.lang}</span>
                    <button type="button" className="ghost tiny" onClick={() => onCopy(part.code || '', 'الكود')}>نسخ الكود</button>
                </div>
                <pre><code>{part.code}</code></pre>
            </div>
        ) : (
            <p className="txt" key={i}>{iso(part.text || '')}</p>
        ))}
    </>;
}

export type Artifact = { title: string; lang: string; code: string };

// An artifact is something the model produced that deserves its own surface: a page, a component,
// a style sheet, a script. Ordinary short answers and one-line snippets stay in the chat.
export function findArtifact(text: string): Artifact | null {
    const re = /```([a-zA-Z0-9+#._-]*)\n([\s\S]*?)```/g;
    let m: RegExpExecArray | null;
    let best: { lang: string; code: string } | null = null;
    while ((m = re.exec(text)) !== null) {
        const lang = (m[1] || '').toLowerCase();
        const code = m[2] || '';
        const looksPage = /<!doctype|<html|<svg|<body|<style|<script/i.test(code);
        const webLang = /^(html|htm|svg|xml|css|js|javascript|jsx|tsx|vue)$/.test(lang);
        if ((looksPage || webLang) && code.trim().length > 140) {
            if (!best || code.length > best.code.length) best = { lang: lang || 'html', code };
        }
    }
    if (!best && /<!doctype|<html/i.test(text) && text.length > 400) {
        best = { lang: 'html', code: text };
    }
    if (!best) return null;
    const t = best.code.match(/<title>([^<]{2,60})<\/title>/i);
    const title = t ? t[1].trim() : 'قطعة ' + (best.lang || 'html').toUpperCase();
    return { title, lang: best.lang, code: best.code };
}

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
    const [think, setThink] = React.useState<boolean>(() => loadSettings().think);
    const [forceSearch, setForceSearch] = React.useState<boolean>(() => loadSettings().search);
    const [convs, setConvs] = React.useState<Conv[]>(() => loadConvs());
    const [currentId, setCurrentId] = React.useState<string>(() => 'c' + Date.now());
    const [sideOpen, setSideOpen] = React.useState(false);
    const [convQuery, setConvQuery] = React.useState('');
    const [art, setArt] = React.useState<Artifact | null>(null);
    const [artTab, setArtTab] = React.useState<'preview' | 'code'>('preview');
    const [artEdit, setArtEdit] = React.useState('');
    const [artBusy, setArtBusy] = React.useState(false);
    const [listening, setListening] = React.useState(false);
    const [voiceNote, setVoiceNote] = React.useState('');
    const listenerRef = React.useRef<Listener | null>(null);
    const voiceModeRef = React.useRef<boolean>(false);
    const [showDraft, setShowDraft] = React.useState(false);
    const [draftBlock, setDraftBlock] = React.useState<string>(() => {
        try { return window.localStorage.getItem('boda_draft_v1') || ''; } catch (e) { return ''; }
    });
    const copyRef = React.useRef<HTMLTextAreaElement | null>(null);
    const boxRef = React.useRef<HTMLDivElement | null>(null);
    const fileRef = React.useRef<HTMLInputElement | null>(null);

    React.useEffect(() => {
        try { window.localStorage.setItem('boda_draft_v1', draftBlock); } catch (e) { /* storage refused */ }
    }, [draftBlock]);

    React.useEffect(() => { voiceModeRef.current = settings.voiceMode; }, [settings.voiceMode]);

    React.useEffect(() => {
        saveHistory(msgs);
        if (!msgs.length) return;
        const first = msgs.find((m) => m.role === 'user') || msgs[0];
        const title = (first.text || 'محادثة').slice(0, 42);
        setConvs((prev) => {
            const rest = prev.filter((c) => c.id !== currentId);
            const next = [{ id: currentId, title, msgs, at: Date.now() }, ...rest].slice(0, 30);
            saveConvs(next);
            return next;
        });
    }, [msgs]);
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

    const startListening = () => {
        if (listenerRef.current) { listenerRef.current.stop(); listenerRef.current = null; }
        setVoiceNote('');
        setListening(true);
        listenerRef.current = listen({
            onPartial: (text) => setDraft(text),
            onFinal: (text) => {
                setDraft('');
                const next = msgs.concat([{ role: 'user' as const, text }]);
                setMsgs(next);
                runAsk(next, settings.search ? 'search' : settings.mode);
            },
            onError: (m) => { setVoiceNote(m); },
            onEnd: () => { setListening(false); listenerRef.current = null; },
        });
    };

    const toggleListening = () => {
        if (listening) {
            if (listenerRef.current) { listenerRef.current.stop(); listenerRef.current = null; }
            setListening(false);
            return;
        }
        stopSpeaking();
        startListening();
    };

    const runAsk = (base: Msg[], mode: 'auto' | 'search') => {
        setErr('');
        setMeta(null);
        setBusy(true);
        scrollDown();
        // Thinking is a real first pass: the model writes its reasoning, then the answer is
        // written in a second call. Nothing here is canned text.
        const thinkTurn: Msg[] = base.concat([{
            role: 'user' as const,
            text: 'قبل ما تجاوب، فكّر بصوت عالي في تلات أو أربع سطور قصيرة: إيه اللي السؤال محتاجه، وإيه أنسب طريقة ترد بيها، وإيه اللي لازم تتحقق منه. متكتبش الإجابة نفسها هنا.',
        }]);
        const reasoning = think
            ? ask(thinkTurn, { mode: 'direct', preferred: settings.preferred }).then((a) => a.text.trim()).catch(() => '')
            : Promise.resolve('');
        reasoning
            .then((why) => ask(base, { mode, preferred: settings.preferred }).then((a) => ({ a, why })))
            .then(({ a, why }) => {
                setMsgs(base.concat([{ role: 'assistant' as const, text: a.text, reasoning: why || undefined }]));
                if (voiceModeRef.current) {
                    speak(a.text, settings.voice)
                        .catch((e: Error) => setVoiceNote(e.message || 'الصوت مش شغال'))
                        .finally(() => { if (voiceModeRef.current) startListening(); });
                }
                const found = findArtifact(a.text);
                if (found) { setArt(found); setArtTab('preview'); }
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
        runAsk(next, forceSearch ? 'search' : settings.mode);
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

    const newChat = () => {
        setMsgs([]);
        setMeta(null);
        setErr('');
        setCurrentId('c' + Date.now());
        setSideOpen(false);
    };

    const openConv = (id: string) => {
        const c = convs.find((x) => x.id === id);
        if (!c) return;
        setMsgs(c.msgs);
        setCurrentId(c.id);
        setMeta(null);
        setErr('');
        setSideOpen(false);
    };

    const delConv = (id: string) => {
        setConvs((prev) => {
            const next = prev.filter((c) => c.id !== id);
            saveConvs(next);
            return next;
        });
        if (id === currentId) newChat();
    };

    const regen = () => {
        if (busy || !msgs.length) return;
        const base = msgs[msgs.length - 1].role === 'assistant' ? msgs.slice(0, -1) : msgs;
        if (!base.length) return;
        runAsk(base, forceSearch ? 'search' : settings.mode);
    };

    const downloadArtifact = () => {
        if (!art) return;
        const ext = art.lang === 'css' ? 'css' : art.lang === 'js' || art.lang === 'javascript' ? 'js'
            : art.lang === 'svg' ? 'svg' : 'html';
        const blob = new Blob([art.code], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'boda-artifact.' + ext;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    };

    const askArtifactEdit = () => {
        if (!art || !artEdit.trim() || artBusy) return;
        const instruction = artEdit.trim();
        setArtEdit('');
        setArtBusy(true);
        const turn: Msg[] = [{
            role: 'user' as const,
            text: 'دي القطعة الحالية:\n```' + art.lang + '\n' + art.code + '\n```\n\nعدّلها كده: ' + instruction + '\n\nرجّع القطعة كاملة بعد التعديل في بلوك كود واحد بس، من غير أي كلام تاني.',
        }];
        ask(turn, { mode: 'direct', preferred: settings.preferred })
            .then((a) => {
                const next = findArtifact(a.text);
                if (next) { setArt(next); setArtTab('preview'); }
                else { setFlash('التعديل رجع من غير كود، جرّب صيغة أوضح'); }
            })
            .catch((e: Error) => setFlash(e.message || 'التعديل فشل'))
            .finally(() => setArtBusy(false));
    };

    const doCopy = async (text: string, label: string) => {
        const ok = await copyText(text);
        if (ok) { setFlash(label + ' اتنسخت'); return; }
        // The viewer sandbox can refuse the clipboard outright. Do not leave a dead button:
        // show the text, already selected, so one tap on copy finishes it.
        setPanel(false);
        setCopyModal(text);
    };

    const exportChat = () => {
        if (!msgs.length) return;
        const body = msgs.map((m) => {
            const who = m.role === 'user' ? 'أنا' : '𝐵𝑜𝑑𝑎';
            const why = m.reasoning ? '\n[تفكير] ' + m.reasoning : '';
            return who + ': ' + m.text + why;
        }).join('\n\n');
        const blob = new Blob(['\ufeff' + body], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'boda-chat.txt';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        setFlash('المحادثة نزلت كملف نص');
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

    return <div className={'page look-' + settings.look}>
        <div className="drops" aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /></div>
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
            <div className="top-actions">
            <button type="button" className="icon-btn" onClick={() => setSideOpen(true)} aria-label="المحادثات">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M4 7h16M4 12h16M4 17h10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
            </button>
            <button type="button" className="icon-btn" onClick={() => setPanel(true)} aria-label="الإعدادات">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.7-1.2-1.9-3.3-2 .8a7.6 7.6 0 0 0-2.6-1.5L14.2 3h-3.8l-.4 2.3A7.6 7.6 0 0 0 7.4 6.8l-2-.8-1.9 3.3 1.7 1.2a7.7 7.7 0 0 0 0 3l-1.7 1.2 1.9 3.3 2-.8c.8.7 1.7 1.2 2.6 1.5l.4 2.3h3.8l.4-2.3c1-.3 1.8-.8 2.6-1.5l2 .8 1.9-3.3z"
                        fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                </svg>
            </button>
            </div>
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
                                {m.reasoning && (
                                    <details className="reason" open>
                                        <summary>{iso('فكّر الأول — تفكير الموديل نفسه')}</summary>
                                        <p className="reason-body">{iso(m.reasoning)}</p>
                                    </details>
                                )}
                                {m.role === 'assistant'
                                    ? <RichText text={m.text} onCopy={doCopy} />
                                    : <p className="txt">{iso(m.text)}</p>}
                                {m.role === 'assistant' && (
                                    <div className="msg-actions">
                                        <button type="button" className="ghost tiny" onClick={() => doCopy(m.text, 'الرد')}>نسخ</button>
                                        {findArtifact(m.text) && (
                                            <button type="button" className="ghost tiny" onClick={() => { const a = findArtifact(m.text); if (a) { setArt(a); setArtTab('preview'); } }}>افتح في اللوحة</button>
                                        )}
                                        {i === msgs.length - 1 && !busy && (
                                            <button type="button" className="ghost tiny" onClick={regen}>جرّب تاني</button>
                                        )}
                                    </div>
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

                {msgs.length === 0 && <div className="sugs">
                    {['مين فاز بكأس العالم 2022؟', 'كام عدد سكان مصر؟', 'إيه الفرق بين list و tuple؟'].map((s) => (
                        <button key={s} type="button" className="chip" onClick={() => setDraft(s)}>{iso(s)}</button>
                    ))}
                </div>}

                {meta && (
                    <div className="meta-wrap">
                        <p className="meta">
                            {meta.route === 'search' ? 'مسار: بحث في الويب + مصادر'
                                : meta.route === 'image' ? 'مسار: وصف صورة'
                                    : 'مسار: جاوب مباشرة من غير بحث'} · كتبها <b>{iso(meta.provider)}</b> · {meta.cached ? 'من الكاش' : iso(ar(Number((meta.ms / 1000).toFixed(1))) + ' ثانية')}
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

                {showDraft && (
                    <div className="draft-block">
                        <div className="draft-head">
                            <span>مسودة — بتتحفظ لوحدها</span>
                            <div className="draft-btns">
                                <button type="button" className="ghost tiny" onClick={() => doCopy(draftBlock, 'المسودة')} disabled={!draftBlock.trim()}>نسخ</button>
                                <button type="button" className="ghost tiny" onClick={() => { setDraft(draftBlock); setShowDraft(false); }} disabled={!draftBlock.trim()}>حطها في الرسالة</button>
                                <button type="button" className="ghost tiny" onClick={() => setDraftBlock('')} disabled={!draftBlock.trim()}>امسح</button>
                            </div>
                        </div>
                        <textarea
                            className="draft-area"
                            value={draftBlock}
                            onChange={(e) => setDraftBlock(e.target.value)}
                            rows={4}
                            placeholder="اكتب هنا براحتك. الكلام بيتحفظ على جهازك زي ما هو، ومش بيتبعت غير لما تختار تحطه في الرسالة."
                            aria-label="مسودة"
                        />
                    </div>
                )}

                <div className="composer">
                    <div className="composer-inner">
                        <textarea
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={onKey}
                            rows={1}
                            placeholder="اكتب رسالتك… (Enter يرسل، Shift+Enter سطر جديد)"
                            aria-label="رسالتك"
                        />
                        <div className="composer-row">
                            <div className="toggles">
                                <button type="button" className={'tg' + (think ? ' on' : '')} aria-pressed={think}
                                    onClick={() => { const v = !think; setThink(v); setSettings({ ...settings, think: v }); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 3a4 4 0 0 0-4 4 3.5 3.5 0 0 0-1.5 6.6A3.5 3.5 0 0 0 12 21a3.5 3.5 0 0 0 5.5-2.4A3.5 3.5 0 0 0 16 12a4 4 0 0 0-4-9z" /></svg>
                                    {iso('التفكير')}
                                </button>
                                <button type="button" className={'tg' + (showDraft ? ' on' : '')} aria-pressed={showDraft}
                                    onClick={() => setShowDraft(!showDraft)}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 20h16M6 16l9-9 3 3-9 9H6z" /></svg>
                                    {iso('مسودة')}
                                </button>
                                <button type="button" className={'tg' + (forceSearch ? ' on' : '')} aria-pressed={forceSearch}
                                    onClick={() => { const v = !forceSearch; setForceSearch(v); setSettings({ ...settings, search: v }); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                                    {iso('البحث في الويب')}
                                </button>
                            </div>
                            <button type="button" className={'tg' + (listening ? ' on' : '')} onClick={toggleListening} aria-pressed={listening} aria-label="اتكلم">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
                                {iso(listening ? 'بسمع…' : 'اتكلم')}
                            </button>
                            <button type="button" className="attach" onClick={pickImage} disabled={busy} aria-label="ابعت صورة">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                            </button>
                            <input ref={fileRef} type="file" accept="image/*" onChange={onImage} style={{ display: 'none' }} aria-label="اختار صورة" />
                            <button type="button" className="send-round" onClick={send} disabled={busy || !draft.trim()} aria-label="إرسال">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                            </button>
                        </div>
                    </div>
                </div>

                <div className="mem">
                    <span>{iso('الذاكرة: ' + countLabel(asked) + ' · ' + ar(msgs.length) + ' رسالة في المحادثة')}</span>
                    <span className="mem-where">{store.available ? 'محفوظة على الجهاز' : 'في الجلسة بس (مفيش تخزين)'}</span>
                </div>
            </div>
        </section>

        <section className="card facts">
            <div><span>الكتابة</span><b>{iso(providers.map((p) => p.label).join(' ثم '))}</b></div>
            <div><span>مصادر البحث</span><b>{iso('ar.wikipedia.org · en.wikipedia.org · api.duckduckgo.com')}</b></div>
            <div><span>الصور</span><b>{iso('موديلات nvidia على Kilo ثم GrexLabs')}</b></div>
            <div><span>مفتاح أو حساب</span><b>مش مطلوب</b></div>
        </section>

        <footer className="foot">نسخة تجريبية ليك أنت. مفيش دفع، مفيش حساب، ومفيش حاجة من كلامك بتتخزن عندنا.</footer>

        {art && (
            <section className="art" aria-label="لوحة العمل">
                <div className="art-head">
                    <div className="art-title">
                        <span className="art-dot" aria-hidden="true" />
                        <strong>{iso(art.title)}</strong>
                        <span className="art-lang">{art.lang}</span>
                    </div>
                    <div className="art-actions">
                        <button type="button" className={'seg-b' + (artTab === 'preview' ? ' on' : '')} onClick={() => setArtTab('preview')}>معاينة</button>
                        <button type="button" className={'seg-b' + (artTab === 'code' ? ' on' : '')} onClick={() => setArtTab('code')}>الكود</button>
                        <button type="button" className="ghost tiny" onClick={() => doCopy(art.code, 'الكود')}>نسخ</button>
                        <button type="button" className="ghost tiny" onClick={downloadArtifact}>تنزيل</button>
                        <button type="button" className="icon-btn" onClick={() => setArt(null)} aria-label="اقفل اللوحة">✕</button>
                    </div>
                </div>

                <div className="art-body">
                    {artTab === 'preview' ? (
                        <iframe className="art-frame" title="معاينة" sandbox="allow-scripts" srcDoc={art.code} />
                    ) : (
                        <div className="art-code">
                            <pre className="gutter" aria-hidden="true">{art.code.split('\n').map((_l, i) => i + 1).join('\n')}</pre>
                            <textarea
                                className="art-edit"
                                value={art.code}
                                spellCheck={false}
                                onChange={(e) => setArt({ ...art, code: e.target.value })}
                                aria-label="كود القطعة"
                            />
                        </div>
                    )}
                </div>

                <div className="art-foot">
                    <input
                        className="art-input"
                        value={artEdit}
                        onChange={(e) => setArtEdit(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); askArtifactEdit(); } }}
                        placeholder="اطلب تعديل على القطعة دي… (Enter يبعت)"
                        aria-label="اطلب تعديل"
                    />
                    <button type="button" className="send-round" onClick={askArtifactEdit} disabled={artBusy || !artEdit.trim()} aria-label="ابعت التعديل">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                    </button>
                </div>
            </section>
        )}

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

        {sideOpen && (
            <div className="sheet-wrap side-wrap" role="dialog" aria-modal="true" aria-label="المحادثات">
                <div className="sheet-back" onClick={() => setSideOpen(false)} />
                <aside className="side">
                    <div className="side-head">
                        <h2>المحادثات</h2>
                        <button type="button" className="icon-btn" onClick={() => setSideOpen(false)} aria-label="اقفل">✕</button>
                    </div>
                    <button type="button" className="ghost wide" onClick={newChat}>محادثة جديدة</button>
                    <input className="side-search" value={convQuery} onChange={(e) => setConvQuery(e.target.value)}
                        placeholder="دوّر في محادثاتك…" aria-label="دوّر في المحادثات" />
                    <ul className="side-list">
                        {convs.filter((c) => {
                            const q = convQuery.trim().toLowerCase();
                            if (!q) return true;
                            return (c.title + ' ' + c.msgs.map((m) => m.text).join(' ')).toLowerCase().indexOf(q) !== -1;
                        }).map((c) => (
                            <li key={c.id} className={c.id === currentId ? 'on' : ''}>
                                <button type="button" className="side-open" onClick={() => openConv(c.id)}>
                                    <span className="side-title">{iso(c.title || 'محادثة')}</span>
                                    <span className="side-sub">{iso(ar(c.id === currentId ? msgs.length : c.msgs.length) + ' رسالة')}</span>
                                </button>
                                <button type="button" className="side-del" onClick={() => delConv(c.id)} aria-label="امسح المحادثة">✕</button>
                            </li>
                        ))}
                        {!convs.length && <li className="side-empty">مفيش محادثات محفوظة لسه. أول رسالة بتتحفظ لوحدها.</li>}
                    </ul>
                </aside>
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
                        <p className="label">الصوت</p>
                        <div className="seg">
                            {VOICES.map((v) => (
                                <button key={v.id} type="button" className={'seg-b' + (settings.voice === v.id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, voice: v.id })}>{iso(v.label)}</button>
                            ))}
                        </div>
                        <div className="seg" style={{ marginTop: 8 }}>
                            <button type="button" className={'seg-b' + (settings.voiceMode ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, voiceMode: !settings.voiceMode })}>
                                {settings.voiceMode ? 'وضع الصوت مفتوح' : 'وضع الصوت مقفول'}
                            </button>
                        </div>
                        <p className="hint">{!speechInSupported()
                            ? 'المتصفح ده مش بيدعم الكلام. افتح اللينك في كروم على أندرويد.'
                            : !speechOutSupported()
                                ? 'المتصفح بيدعم الكلام، بس مش بيدعم تشغيل الصوت.'
                                : 'لما وضع الصوت يفتح: تتكلم، يرد عليك بالصوت، وبعدها يسمعك تاني لوحده. الأصوات دي مش أصوات جوجل.'}</p>
                        {voiceNote ? <p className="hint">{iso(voiceNote)}</p> : null}
                    </div>

                    <div className="field">
                        <p className="label">المظهر</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.look === 'blood' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, look: 'blood' })}>دمائي كامل</button>
                            <button type="button" className={'seg-b' + (settings.look === 'calm' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, look: 'calm' })}>أهدى (من غير نقط دم)</button>
                        </div>
                        <p className="hint">{settings.look === 'blood'
                            ? 'الخلفية الدمائية ونقط الدم اللي بتنزل شغالة.'
                            : 'نفس التصميم من غير الحركة اللي في الخلفية، لو الحركة بتشتتك.'}</p>
                    </div>

                    <div className="field">
                        <p className="label">الزرارين بيفتحوا على إيه</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.think ? ' on' : '')}
                                onClick={() => { const v = !settings.think; setSettings({ ...settings, think: v }); setThink(v); }}>
                                {settings.think ? 'التفكير مفتوح' : 'التفكير مقفول'}
                            </button>
                            <button type="button" className={'seg-b' + (settings.search ? ' on' : '')}
                                onClick={() => { const v = !settings.search; setSettings({ ...settings, search: v }); setForceSearch(v); }}>
                                {settings.search ? 'البحث مفتوح' : 'البحث مقفول'}
                            </button>
                        </div>
                        <p className="hint">ده الوضع اللي الصفحة بتفتح بيه كل مرة. وتقدر تغيّرهم من تحت خالص في أي وقت.</p>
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
                            <button type="button" className="ghost" onClick={exportChat} disabled={!msgs.length}>نزّل المحادثة كملف</button>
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
                        <p className="label">اقرأ ده قبل ما تعتمد عليه</p>
                        <p className="hint">{iso('الإجابات بتتكتب بخدمات AI مجانية، وممكن توقف في أي وقت. البحث من ويكيبيديا وDuckDuckGo بس، ومتفوتش فيها بيانات شخصية.')}</p>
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
