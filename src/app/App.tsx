import React from 'react';

// Bumped with public/version.json on every release. A mismatch means a newer build exists.
const BUILD_ID = '2026-12-18-2045';
import { ask, askStream, cleanTitle, convBucket, convTopic, describeImage, makeTitle, routeAsk, type Msg, setExtra } from './providers';
import { clearHistory, loadConvs, loadHistory, loadSettings, probeStorage, saveConvs, saveHistory, saveSettings, type Conv, type Settings } from './memory';
import { ar, countLabel, dirOf, iso } from './bidi';
import { MARK_SVG } from './logo';
import type { Passage } from './search';
import { VOICES, askMic, listen, micPermission, speak, speechInSupported, speechOutSupported, stopSpeaking, type Listener, SOFT_FEMALE_ID } from './voice';
import { BODA0_LINE, MODELS, MODEL_NOTE, modelById } from './models';
import { IDENTITY_REPLY, isIdentityQuestion } from './identity';
import { editImage, generateImage, isDescribeRequest, isEditRequest, isImageRequest, saveImage } from './images';
import { generateSceneVideo, isSceneVideoRequest } from './sceneVideo';
import MusicSection from './music';
import { readCsv, readPdf, readXlsx } from './files';
import { Highlighted, CodeArea } from './highlight';
import { WIDGET_LANG, parseWidget, WidgetBlock, widgetFence, parseCopyBlock, plainOf, CopyBox } from './widgets';
import { partsOf, codeBoxes, isCodeLabel, arNum, bareCodeLabel } from './markup';
import { VoiceNote, setVoiceEngine } from './voicenote';
import { ACTION_LANG, ActionCard, parseAction, runAction, NEEDS_CONFIRM, type ActionCtx } from './actions';
import Gallery from './Gallery';
import { TOOL_META, ToolScreen, type ToolId } from './tools';
import MusicBar from './musicBar';
import { generateRealVideo, REAL_ENGINE_NOTE, STILLS_ENGINE_NOTE } from './realVideo';
import { createDeviceSpeech, createSpeechQueue, deviceSpeechAvailable, prepareAudio, playBytes, setSpeechRate, speakStreaming } from './voice';

// Voice mode is its own surface: idle waits, listening hears, thinking waits on the model,
// speaking plays the answer back, error means the microphone did not open.
type VoicePhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

// A short two-tone chime built in the browser: no audio file, no request.
function chime(): void {
    try {
        const w = window as any;
        const Ctx = w.AudioContext || w.webkitAudioContext;
        if (!Ctx) return;
        const ac = new Ctx();
        const now = ac.currentTime;
        [880, 1180].forEach((freq, i) => {
            const osc = ac.createOscillator();
            const gain = ac.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, now + i * 0.12);
            gain.gain.exponentialRampToValueAtTime(0.08, now + i * 0.12 + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.16);
            osc.connect(gain); gain.connect(ac.destination);
            osc.start(now + i * 0.12); osc.stop(now + i * 0.12 + 0.2);
        });
        window.setTimeout(() => { try { ac.close(); } catch (e) { /* already closed */ } }, 700);
    } catch (e) { /* no audio here */ }
}

function buzz(ms: number): void {
    try {
        const n = navigator as any;
        if (n && typeof n.vibrate === 'function') n.vibrate(ms);
    } catch (e) { /* no haptics here */ }
}

// Every line gets its own direction, so an English sentence inside an Arabic reply reads
// left to right instead of having its words reordered by the right-to-left paragraph.
// The name is drawn with the page's own font, not with special Unicode letters that some phones
// render as a broken glyph.
function renderBrand(line: string): React.ReactNode {
    const parts = String(line).split('Boda');
    if (parts.length === 1) return line;
    const out: React.ReactNode[] = [];
    parts.forEach((piece, i) => {
        if (piece) out.push(<React.Fragment key={'p' + i}>{piece}</React.Fragment>);
        if (i < parts.length - 1) out.push(<span className="brand" key={'b' + i}>Boda</span>);
    });
    return out;
}

// A section title set between two asterisks comes out as a real heading, the way the reference
// app separates its steps. Nothing else is interpreted: the words stay the words.
function boldParts(text: string): { t: string; bold: boolean }[] {
    const out: { t: string; bold: boolean }[] = [];
    const re = /\*\*([^*]+)\*\*/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        if (m.index > last) out.push({ t: text.slice(last, m.index), bold: false });
        out.push({ t: m[1], bold: true });
        last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ t: text.slice(last), bold: false });
    return out;
}

function TextLines({ text }: { text: string }) {
    const lines = String(text || '').split('\n');
    return <>
        {lines.map((line, i) => {
            if (!line.trim()) return <span className="txt-gap" key={i} aria-hidden="true" />;
            const d = dirOf(line);
            return (
                <span className="txt" key={i} dir={d}
                    style={{ display: 'block', textAlign: d === 'ltr' ? 'left' : 'right' }}>
                    {boldParts(d === 'ltr' ? line : iso(line)).map((seg, k) => (seg.bold ? <strong key={k} className="txt-b">{seg.t}</strong> : <React.Fragment key={k}>{seg.t}</React.Fragment>))}
                </span>
            );
        })}
    </>;
}

// Source card fields, tolerant of whichever shape the search layer hands over.
const srcText = (sp: any): string => String(sp && (sp.excerpt || sp.text || '')).replace(/\s+/g, ' ').trim().slice(0, 160);
const srcHost = (sp: any): string => String((sp && (sp.publisher || sp.domain)) || '').replace(/^www\./, '');
const srcWhen = (sp: any): string => String((sp && (sp.date || sp.published || sp.published_date)) || '').slice(0, 24);

// A file he sent in comes back as a file he can keep: the edited text is saved with the name it
// arrived under, so what lands on his phone is the file itself, not a block he has to copy by hand.
export function saveTextFile(name: string, text: string) {
    const safe = String(name || 'boda-file.txt').replace(/[\\/:*?"<>|]/g, '_');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safe;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function RichText({ text, onCopy, fileName, actCtx, acted }: { text: string; onCopy: (t: string, l: string) => void; fileName?: string; actCtx?: ActionCtx; acted?: (id: string) => boolean }) {
    const parts: { code?: string; lang?: string; label?: string; text?: string }[] = partsOf(text);
    // Code boxes are numbered across the whole message: three copy:python boxes are one script
    // in three parts, whichever way the model labelled them.
    const codeMarks = new Map<number, { label: string; code: boolean }>();
    {
        const codeParts = parts
            .map((p, k) => ({ p, k }))
            .filter((x) => x.p.code !== undefined && String(x.p.lang || '').split(':')[0] === 'copy'
                && isCodeLabel(parseCopyBlock(x.p.lang || '', x.p.code || '').label));
        codeParts.forEach((x, n) => {
            const base = bareCodeLabel(parseCopyBlock(x.p.lang || '', x.p.code || '').label);
            const label = codeParts.length > 1 ? base + ' · الجزء ' + arNum(n + 1) + ' من ' + arNum(codeParts.length) : base;
            codeMarks.set(x.k, { label, code: true });
        });
    }
    let biggest = -1;
    let biggestLen = -1;
    parts.forEach((p, i) => { if (p.code !== undefined && (p.code || '').length > biggestLen) { biggestLen = (p.code || '').length; biggest = i; } });
    return <>
        {parts.map((part, i) => part.code !== undefined && part.lang === WIDGET_LANG ? (
            <WidgetBlock key={i} spec={parseWidget(part.code || '')} fallback={part.code || ''} />
        ) : part.code !== undefined && part.lang.split(':')[0] === 'copy' ? (() => {
            const box = parseCopyBlock(part.lang, part.code || '');
            const mark = codeMarks.get(i);
            return <CopyBox key={i} label={mark ? mark.label : box.label} body={box.body} onCopy={onCopy} code={!!(mark && mark.code)} />;
        })() : part.code !== undefined && part.lang === ACTION_LANG ? (
            <ActionCard key={i} spec={parseAction(part.code || '')} raw={part.code || ''} ctx={actCtx as ActionCtx} done={!!(acted && acted((part.code || '').trim()))} />
        ) : part.code !== undefined && part.lang.split(':')[0] === 'voice' ? (
            <VoiceNote key={i} text={part.code || ''} />
        ) : part.code !== undefined ? (
            <>
                {codeBoxes(part.lang || 'code', part.code || '').map((box, k) => (
                    <CopyBox key={i + 'c' + k} label={box.label} body={box.body} onCopy={onCopy} code />
                ))}
                {fileName && i === biggest ? (
                    <button type="button" className="ghost tiny" onClick={() => saveTextFile(fileName, part.code || '')}>نزّل الملف</button>
                ) : null}
            </>
        ) : (
            <div className="txtblock" key={i}><TextLines text={part.text || ''} /></div>
        ))}
    </>;
}

// A conversation in a link: the words are packed into the address itself, so the link opens the
// same thread anywhere with no account and nothing stored on a server.
const b64u = (bytes: Uint8Array) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (text: string): Uint8Array => {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
    return out;
};
export async function packConversation(msgs: Msg[]): Promise<string> {
    const payload = JSON.stringify(msgs.map((m) => ({ r: m.role, t: m.text || '' })));
    const raw = new TextEncoder().encode(payload);
    try {
        const cs = new CompressionStream('deflate-raw');
        const stream = new Blob([raw]).stream().pipeThrough(cs);
        const buf = await new Response(stream).arrayBuffer();
        return 'z' + b64u(new Uint8Array(buf));
    } catch (e) {
        return 'p' + b64u(raw);
    }
}
export async function unpackConversation(code: string): Promise<Msg[] | null> {
    try {
        const z = code.charAt(0) === 'z';
        const bytes = unb64u(code.slice(1));
        let raw: Uint8Array = bytes;
        if (z) {
            const ds = new DecompressionStream('deflate-raw');
            const stream = new Blob([bytes]).stream().pipeThrough(ds);
            raw = new Uint8Array(await new Response(stream).arrayBuffer());
        }
        const list = JSON.parse(new TextDecoder().decode(raw));
        if (!Array.isArray(list)) return null;
        return list.slice(0, 200).map((m: any) => ({ role: m.r === 'assistant' ? 'assistant' as const : 'user' as const, text: String(m.t || '').slice(0, 20000) }));
    } catch (e) {
        return null;
    }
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

// How close to the end of the thread counts as "reading the live answer".
function nearBottomOf(el: HTMLElement): boolean {
    return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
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
    model?: string;
    ms: number;
    cached?: boolean;
    notes?: string[];
    sources?: Passage[];
    route?: string;
};

export function App() {
    const [msgs, setMsgs] = React.useState<Msg[]>(() => {
        // Come back to the conversation he was reading, not to an empty box.
        try {
            const last = window.localStorage.getItem('boda_last_conv_v1') || '';
            if (last) {
                const hit = loadConvs().find((c) => c.id === last);
                if (hit && hit.msgs && hit.msgs.length) return hit.msgs;
            }
        } catch (e) { /* storage refused */ }
        return loadHistory();
    });
    const [settings, setSettings] = React.useState<Settings>(() => {
        const s0 = loadSettings();
        // A saved choice of the removed voice moves to the soft one instead of going silent.
        if (String(s0.voice || '').indexOf('SalmaNeural') >= 0) s0.voice = SOFT_FEMALE_ID;
        return s0;
    });
    const [store] = React.useState(() => probeStorage());
    const [draft, setDraft] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [thinkLive, setThinkLive] = React.useState('');
    const [err, setErr] = React.useState('');
    const [flash, setFlash] = React.useState('');
    const [meta, setMeta] = React.useState<Meta | null>(null);
    const [panel, setPanel] = React.useState(false);
    const [tab, setTab] = React.useState<'chat' | 'cat' | 'hist' | 'set'>('chat');
    const [capsOpen, setCapsOpen] = React.useState(false);
    const [dlOpen, setDlOpen] = React.useState(false);
    const [dl, setDl] = React.useState<{ count: number; size: number; tag: string } | null>(null);
    React.useEffect(() => {
        if (!dlOpen || dl) return;
        // The count comes from GitHub itself: each visitor asks with their own quota, so the
        // number is real instead of a shared-IP guess. The server route is the fallback.
        const fromGitHub = async () => {
            const r = await fetch('https://api.github.com/repos/bwndy27538-afk/boda-ai/releases/tags/v1.0.0', { headers: { Accept: 'application/vnd.github+json' } });
            if (!r.ok) throw new Error('gh ' + r.status);
            const j = await r.json();
            const a = (j.assets || [])[0] || {};
            return { count: Number(a.download_count), size: Number(a.size), tag: String(j.tag_name || '') };
        };
        const fromServer = async () => {
            const r = await fetch('https://boda-ai.pages.dev/api/downloads');
            if (!r.ok) throw new Error('srv ' + r.status);
            const j = await r.json();
            if (!j || !j.github) throw new Error('shape');
            return { count: Number(j.github.count), size: Number(j.github.size), tag: String(j.github.tag || '') };
        };
        fromGitHub().catch(() => fromServer()).then((v) => setDl(v)).catch(() => setDl({ count: -1, size: 0, tag: '' }));
    }, [dlOpen, dl]);
    const [installEvt, setInstallEvt] = React.useState<any>(null);
    const [installNote, setInstallNote] = React.useState('');
    // A newer build on the server covers the screen until he updates. If the version file cannot
    // be read at all, nothing happens: a broken check must never lock him out of a working app.
    const [mustUpdate, setMustUpdate] = React.useState(false);
    // The install entry lives in Settings and in the tools menu, never as a bar over the page.
    const [instOpen, setInstOpen] = React.useState(false);
    const [copyModal, setCopyModal] = React.useState('');
    const [think, setThink] = React.useState<boolean>(() => loadSettings().think);
    // Thinking levels, the same ladder the reference app shows: instant at the top, then deeper.
    const LEVELS = ['instant', 'low', 'medium', 'high', 'max'] as const;
    const THINK_LABEL: Record<string, string> = { instant: 'فوري', low: 'منخفض', medium: 'متوسط', high: 'عالي', max: 'أقصى' };
    const [level, setLevel] = React.useState<string>(() => (loadSettings().think ? 'medium' : 'instant'));
    const cycleThink = () => {
        const i = LEVELS.indexOf(level as (typeof LEVELS)[number]);
        const next = LEVELS[(i + 1) % LEVELS.length];
        setLevel(next);
        setThink(next !== 'instant');
    };
    const [forceSearch, setForceSearch] = React.useState<boolean>(() => loadSettings().search);
    const [convs, setConvs] = React.useState<Conv[]>(() => loadConvs());
    const [currentId, setCurrentId] = React.useState<string>(() => {
        try { return window.localStorage.getItem('boda_last_conv_v1') || 'c' + Date.now(); } catch (e) { return 'c' + Date.now(); }
    });
    const scrollMapRef = React.useRef<Record<string, number>>((() => {
        try { return JSON.parse(window.localStorage.getItem('boda_scroll_v1') || '{}') || {}; } catch (e) { return {}; }
    })());
    const scrollSaveRef = React.useRef<number>(0);
    // True while he is reading the live end of the thread. A restored position turns it off, so a
    // new answer arriving does not yank him away from where he was reading.
    const stickRef = React.useRef<boolean>(true);
    const [sideOpen, setSideOpen] = React.useState(false);
    const [convQuery, setConvQuery] = React.useState('');
    const [projFilter, setProjFilter] = React.useState('');
    const [newProj, setNewProj] = React.useState('');
    const [projects, setProjects] = React.useState<string[]>(() => {
        try { const raw = localStorage.getItem('boda_projects_v1'); const l = raw ? JSON.parse(raw) : []; return Array.isArray(l) ? l.filter((x: any) => typeof x === 'string') : []; } catch (e) { return []; }
    });
    const saveProjects = (l: string[]) => { setProjects(l); try { localStorage.setItem('boda_projects_v1', JSON.stringify(l)); } catch (e) { /* storage refused */ } };
    const [renamingId, setRenamingId] = React.useState('');
    const [menuFor, setMenuFor] = React.useState('');
    const [renameText, setRenameText] = React.useState('');
    const [showArchived, setShowArchived] = React.useState(false);
    const [art, setArt] = React.useState<Artifact | null>(null);
    const [artTab, setArtTab] = React.useState<'preview' | 'code'>('preview');
    const [artEdit, setArtEdit] = React.useState('');
    const [artBusy, setArtBusy] = React.useState(false);
    const [dictating, setDictating] = React.useState(false);
    const [micNote, setMicNote] = React.useState('');
    const dictateRef = React.useRef<Listener | null>(null);
    const listenerRef = React.useRef<Listener | null>(null);
    const micOkRef = React.useRef(false);
    const [micWhere, setMicWhere] = React.useState<'unknown' | 'granted' | 'denied' | 'prompt'>('unknown');
    const [modelOpen, setModelOpen] = React.useState(false);
    const [voiceOpen, setVoiceOpen] = React.useState(false);
    const [voicePhase, setVoicePhase] = React.useState<VoicePhase>('idle');
    const [voiceHeard, setVoiceHeard] = React.useState('');
    const [voiceUser, setVoiceUser] = React.useState('');
    const [voiceBot, setVoiceBot] = React.useState('');
    const [voiceErr, setVoiceErr] = React.useState('');
    const [voiceMuted, setVoiceMuted] = React.useState(false);
    const voiceOpenRef = React.useRef(false);
    const voiceMutedRef = React.useRef(false);
    const voiceHoldRef = React.useRef(false);
    const voicePhaseRef = React.useRef<VoicePhase>('idle');
    const msgsRef = React.useRef<Msg[]>(msgs);
    const settingsRef = React.useRef<Settings>(settings);
    const forceSearchRef = React.useRef<boolean>(forceSearch);
    const [showDraft, setShowDraft] = React.useState(false);
    const [draftBlock, setDraftBlock] = React.useState<string>(() => {
        try { return window.localStorage.getItem('boda_draft_v1') || ''; } catch (e) { return ''; }
    });
    const copyRef = React.useRef<HTMLTextAreaElement | null>(null);
    const boxRef = React.useRef<HTMLDivElement | null>(null);
    const fileRef = React.useRef<HTMLInputElement | null>(null);
    const camRef = React.useRef<HTMLInputElement | null>(null);
    const anyRef = React.useRef<HTMLInputElement | null>(null);
    // A picture he picked but has not sent yet: it sits above the box until he presses send.
    const [pending, setPending] = React.useState<{ dataUrl: string; name: string } | null>(null);
    const [plusOpen, setPlusOpen] = React.useState(false);

    // A link that carries a conversation opens it here: nothing is fetched, the words ride in
    // the address itself.
    React.useEffect(() => {
        const hash = String(location.hash || '');
        if (hash.indexOf('#c=') !== 0) return;
        let alive = true;
        unpackConversation(hash.slice(3)).then((list) => {
            if (!alive || !list || !list.length) return;
            setMsgs(list);
            setFlash('دي محادثة مشاركة، تقدر تكمل عليها');
            try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* keep it */ }
        });
        return () => { alive = false; };
    }, []);

    React.useEffect(() => {
        try { window.localStorage.setItem('boda_draft_v1', draftBlock); } catch (e) { /* storage refused */ }
    }, [draftBlock]);

    React.useEffect(() => { voiceOpenRef.current = voiceOpen; }, [voiceOpen]);
    React.useEffect(() => { voiceMutedRef.current = voiceMuted; }, [voiceMuted]);
    React.useEffect(() => { msgsRef.current = msgs; }, [msgs]);
    React.useEffect(() => { settingsRef.current = settings; }, [settings]);
    React.useEffect(() => { forceSearchRef.current = forceSearch; }, [forceSearch]);
    React.useEffect(() => {
        micPermission().then(setMicWhere);
    }, []);

    // Accent and text size are attributes on the document, so every surface follows them.
    React.useEffect(() => {
        document.documentElement.setAttribute('data-accent', settings.accent || 'blood');
        document.documentElement.setAttribute('data-size', settings.size || 'm');
        document.documentElement.setAttribute('dir', 'rtl');
        document.documentElement.setAttribute('lang', 'ar');
    }, [settings.accent, settings.size]);

    React.useEffect(() => {
        saveHistory(msgs);
        if (!msgs.length) return;
        const first = msgs.find((m) => m.role === 'user') || msgs[0];
        const title = (first.text || 'محادثة').slice(0, 42);
        setConvs((prev) => {
            const rest = prev.filter((c) => c.id !== currentId);
            const was = prev.find((c) => c.id === currentId);
            // A name already given to this conversation is kept: the first words are only a
            // placeholder until the conversation names itself.
            const keep = was && was.title && was.title !== 'محادثة' ? was.title : title;
            const next = [{ id: currentId, title: keep, msgs, at: Date.now(), pinned: was ? was.pinned : false, archived: was ? was.archived : false }, ...rest].slice(0, 30);
            saveConvs(next);
            return next;
        });
    }, [msgs]);
    React.useEffect(() => { saveSettings(settings); }, [settings]);

    React.useEffect(() => {
        try { window.localStorage.setItem('boda_last_conv_v1', currentId); } catch (e) { /* storage refused */ }
    }, [currentId]);

    const saveScrollNow = () => {
        const el = boxRef.current;
        if (!el) return;
        scrollMapRef.current[currentId] = el.scrollTop;
        try { window.localStorage.setItem('boda_scroll_v1', JSON.stringify(scrollMapRef.current)); } catch (e) { /* storage refused */ }
    };

    // Coming back to a long conversation puts him back exactly where he stopped, on a reload and
    // on a cold start from the home-screen icon. The position is re-applied while pictures finish
    // loading, because every one of them changes the height of what sits above it.
    React.useEffect(() => {
        const el = boxRef.current;
        if (!el) return;
        const y = scrollMapRef.current[currentId];
        const target = typeof y === 'number' ? y : null;
        const prevSmooth = el.style.scrollBehavior;
        // Smooth scrolling animates towards the number and never settles; the restore needs the
        // exact pixel, so it is switched off for the duration.
        el.style.scrollBehavior = 'auto';
        let tries = 0;
        let settledFor = 0;
        let done = false;
        const put = () => {
            const box = boxRef.current;
            if (!box || done) return;
            // An empty conversation has nothing to pin to the bottom: scrolling there would push
            // the welcome up under the header, so it opens at the top instead.
            if (box.querySelector('.welcome')) { box.scrollTop = 0; return; }
            box.scrollTop = target === null ? box.scrollHeight : target;
        };
        const apply = () => {
            if (done) return;
            put();
            tries += 1;
            const box = boxRef.current;
            const okNow = !box || target === null || Math.abs(box.scrollTop - target) <= 2;
            settledFor = okNow ? settledFor + 1 : 0;
            if (settledFor >= 3 || tries >= 20) {
                done = true;
                if (box) {
                    box.style.scrollBehavior = prevSmooth;
                    stickRef.current = nearBottomOf(box);
                }
                return;
            }
            window.setTimeout(apply, 90);
        };
        const t = window.setTimeout(apply, 60);
        Array.from(el.querySelectorAll('img')).forEach((img) => {
            if (!img.complete) img.addEventListener('load', put, { once: true });
        });
        // The phone can close the page without another scroll event; the position is written on
        // the way out as well as on scroll.
        const onHide = () => saveScrollNow();
        const onVis = () => { if (document.visibilityState === 'hidden') saveScrollNow(); };
        window.addEventListener('pagehide', onHide);
        document.addEventListener('visibilitychange', onVis);
        return () => {
            done = true;
            window.clearTimeout(t);
            window.removeEventListener('pagehide', onHide);
            document.removeEventListener('visibilitychange', onVis);
        };
    }, [currentId]);

    const onScrollBox = () => {
        const el = boxRef.current;
        if (!el) return;
        stickRef.current = nearBottomOf(el);
        const now = Date.now();
        if (now - scrollSaveRef.current < 400) return;
        scrollSaveRef.current = now;
        scrollMapRef.current[currentId] = el.scrollTop;
        try { window.localStorage.setItem('boda_scroll_v1', JSON.stringify(scrollMapRef.current)); } catch (e) { /* storage refused */ }
    };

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

    // A copy that starts in a field but lands on the document still copies exactly what is
    // selected in that field. Outside a field, the browser keeps its own behaviour.
    React.useEffect(() => {
        const onCopy = (e: ClipboardEvent) => {
            const el = document.activeElement as HTMLTextAreaElement | HTMLInputElement | null;
            if (!el || (el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT')) return;
            const start = (el as any).selectionStart;
            const end = (el as any).selectionEnd;
            if (typeof start !== 'number' || typeof end !== 'number' || end <= start) return;
            const sel = String((el as any).value || '').slice(start, end);
            if (!sel) return;
            try { e.clipboardData && e.clipboardData.setData('text/plain', sel); e.preventDefault(); } catch (err) { /* browser wins */ }
        };
        document.addEventListener('copy', onCopy, true);
        return () => document.removeEventListener('copy', onCopy, true);
    }, []);

    // Jump to the end at once: the thread is scrolled with smooth behaviour, and a smooth
    // jump started before the new bubble had its height stops at the old bottom.
    // Pinning to the last rendered line rather than to the container's scrollHeight: the
    // scrollHeight includes everything still to be laid out, which is how the view ended up
    // past the answer in empty space. The composer's own height is taken off, so the end of the
    // text sits just above the box instead of behind it.
    const pinNow = () => {
        const el = boxRef.current;
        if (!el) return;
        const rows = el.querySelectorAll('.row');
        const last = rows.length ? (rows[rows.length - 1] as HTMLElement) : null;
        const prev = el.style.scrollBehavior;
        el.style.scrollBehavior = 'auto';
        if (last) {
            const want = last.offsetTop + last.offsetHeight - el.clientHeight + 24;
            el.scrollTop = Math.max(0, Math.min(want, el.scrollHeight - el.clientHeight));
        } else {
            el.scrollTop = el.scrollHeight;
        }
        el.style.scrollBehavior = prev;
    };

    // While an answer is being written the text grows between paints, so a single pin per
    // React update still lets the newest line slide under the composer. This keeps the end in
    // view every frame, and stops the moment he scrolls up.
    React.useEffect(() => {
        if (!busy) return;
        let raf = 0;
        let n = 0;
        const tick = () => {
            n += 1;
            if (n % 2 === 0 && stickRef.current) pinNow();
            raf = window.requestAnimationFrame(tick);
        };
        raf = window.requestAnimationFrame(tick);
        return () => window.cancelAnimationFrame(raf);
    }, [busy]);

    const scrollDown = () => {
        const pin = () => {
            const el = boxRef.current;
            if (!el || !stickRef.current) return;
            pinNow();
        };
        // Twice: once as the new bubble lands, once after the pictures and the fonts have
        // taken their height, so the end of the answer is what he is looking at.
        window.setTimeout(pin, 30);
        window.setTimeout(pin, 400);
    };

    const setPhase = (p: VoicePhase) => { voicePhaseRef.current = p; setVoicePhase(p); };

    // The microphone is asked for once, up front, and a refusal is explained instead of hidden.
    const micGate = async (): Promise<string> => {
        if (micOkRef.current) return '';
        setMicNote('');
        const res = await askMic();
        setMicWhere(res.reason === 'denied' ? 'denied' : res.ok ? 'granted' : 'unknown');
        if (res.ok) { micOkRef.current = true; setMicNote(''); return ''; }
        setMicNote(res.message);
        return res.message;
    };

    // Dictate: the transcript lands in the composer and stays editable. Nothing sends itself.
    const startDictate = async () => {
        if (await micGate()) return;
        if (!speechInSupported()) {
            setMicNote('المتصفح ده مش بيدعم تحويل الكلام لكلام مكتوب. جرّب كروم على أندرويد.');
            return;
        }
        stopSpeaking();
        const base = draft.trim();
        setDictating(true);
        dictateRef.current = listen({
            onPartial: (text) => setDraft((base ? base + ' ' : '') + text),
            onFinal: (text) => setDraft((base ? base + ' ' : '') + text),
            onError: (m) => { if (m) setMicNote(m); },
            onEnd: () => { setDictating(false); dictateRef.current = null; },
        });
    };

    const toggleDictate = () => {
        if (dictating) {
            if (dictateRef.current) { dictateRef.current.stop(); dictateRef.current = null; }
            setDictating(false);
            return;
        }
        startDictate();
    };

    // Voice mode: listen, send, speak the answer, then listen again without a press between turns.
    const startVoiceListen = async () => {
        if (!voiceOpenRef.current) return;
        const why = await micGate();
        if (why) { setVoiceErr(why); setPhase('error'); return; }
        if (!speechInSupported()) {
            setVoiceErr('المتصفح ده مش بيدعم تحويل الكلام لكلام مكتوب. جرّب كروم على أندرويد.');
            setPhase('error');
            return;
        }
        if (listenerRef.current) { listenerRef.current.stop(); listenerRef.current = null; }
        setVoiceHeard('');
        setPhase('listening');
        listenerRef.current = listen({
            onPartial: (text) => setVoiceHeard(text),
            onFinal: (text) => {
                setVoiceHeard(text);
                setVoiceUser(text);
                setPhase('thinking');
                const next = msgsRef.current.concat([{ role: 'user' as const, text }]);
                setMsgs(next);
                runAsk(next, forceSearchRef.current ? 'search' : settingsRef.current.mode, true);
            },
            onError: (m, code) => {
                if (code === 'aborted') return;
                if (m) setVoiceErr(m);
                setPhase(code === 'no-speech' ? 'idle' : 'error');
            },
            onEnd: () => {
                listenerRef.current = null;
                if (voicePhaseRef.current === 'listening') setPhase('idle');
            },
        });
    };

    const openVoice = () => {
        setPanel(false);
        setVoiceErr('');
        setVoiceUser('');
        setVoiceBot('');
        setVoiceHeard('');
        setVoiceMuted(false);
        voiceMutedRef.current = false;
        voiceOpenRef.current = true;
        setVoiceOpen(true);
        setPhase('listening');
        startVoiceListen();
    };

    const closeVoice = () => {
        voiceOpenRef.current = false;
        setVoiceOpen(false);
        setPhase('idle');
        if (listenerRef.current) { listenerRef.current.stop(); listenerRef.current = null; }
        if (dictateRef.current) { dictateRef.current.stop(); dictateRef.current = null; }
        setDictating(false);
        stopSpeaking();
        setVoiceHeard('');
    };

    const toggleVoiceMute = () => {
        const next = !voiceMuted;
        setVoiceMuted(next);
        voiceMutedRef.current = next;
        if (next) {
            if (listenerRef.current) { listenerRef.current.stop(); listenerRef.current = null; }
            setPhase('idle');
        } else if (voiceOpenRef.current) {
            startVoiceListen();
        }
    };

    const speakBotAgain = () => {
        if (!voiceBot) return;
        setVoiceErr('');
        setPhase('speaking');
        speak(voiceBot, settingsRef.current.voice)
            .catch((e: Error) => { setVoiceErr(e.message || 'الصوت مش شغال'); setPhase('idle'); })
            .finally(() => {
                if (!voiceOpenRef.current) return;
                if (voiceMutedRef.current) { setPhase('idle'); return; }
                startVoiceListen();
            });
    };

    const testMic = async () => {
        setMicNote('');
        const res = await askMic();
        micOkRef.current = res.ok;
        setMicWhere(res.ok ? 'granted' : res.reason === 'denied' ? 'denied' : 'unknown');
        setMicNote(res.ok ? 'المايك شغال والصلاحية مفتوحة.' : res.message);
    };

    // Notes he pinned: they are sent with every question, and a quick command sheet puts the
    // actions he reaches for most one tap away.
    const [pins, setPins] = React.useState<string[]>(() => {
        try {
            const raw = JSON.parse(window.localStorage.getItem('boda_pins_v1') || '[]');
            return Array.isArray(raw) ? raw.filter((x: any) => typeof x === 'string') : [];
        } catch (e) { return []; }
    });
    const [palette, setPalette] = React.useState(false);
    const [musicOpen, setMusicOpen] = React.useState(false);
    const [galleryOpen, setGalleryOpen] = React.useState(false);
    // The tool sections (translate, summarise, photo to text, text to speech, calculator, QR).
    const [tool, setTool] = React.useState<ToolId | ''>('');
    const [allSections, setAllSections] = React.useState(false);
    const [vidNote, setVidNote] = React.useState('');
    // One cinematic progress row sits where the result will land, then hands over to it.
    const [gen, setGen] = React.useState<{ label: string; pct: number | null } | null>(null);
    const [keptAudio, setKeptAudio] = React.useState<string[]>([]);
    React.useEffect(() => {
        try { window.localStorage.setItem('boda_pins_v1', JSON.stringify(pins.slice(-12))); } catch (e) { /* storage refused */ }
        const bits: string[] = [];
        const nm = String(settings.name || '').trim();
        if (nm) bits.push('اسم المستخدم ' + nm + '، ونادِه بالاسم ده.');
        bits.push(settings.tone === 'formal' ? 'اكتب بعربي فصيح واضح.' : 'اكتب بعربي مصري زي ما الناس بتتكلم.');
        bits.push(settings.length === 'short' ? 'خلي الرد قصير: أهم حاجة بس.' : settings.length === 'long' ? 'اشرح بالتفصيل، ومعاك أمثلة.' : 'رد متوسط الطول.');
        if (pins.length) bits.push('ملاحظات ثابتة من المستخدم لازم تلتزم بيها في كل رد: ' + pins.join(' | '));
        setExtra(bits.join(' '));
        setVoiceEngine(String(settings.voiceEngine || 'fast'));
        setSpeechRate(settings.speed || 1);
    }, [pins, settings.name, settings.tone, settings.length, settings.speed]);

    // An installed app keeps running the code it loaded, sometimes for hours. The page
    // checks what the live site is serving and offers one tap to move to it.
    const [updateReady, setUpdateReady] = React.useState(false);
    // Tapping a picture opens it full screen, with its own save control.
    const [lightbox, setLightbox] = React.useState('');
    React.useEffect(() => {
        const tag = [...document.querySelectorAll('script[src]')]
            .map((el: any) => String(el.src || '').split('/').pop())
            .filter((n) => n && n.indexOf('index-') === 0)[0] || '';
        if (!tag) return;
        let stop = false;
        const check = () => {
            fetch('./index.html', { cache: 'no-store' })
                .then((r) => r.text())
                .then((html) => {
                    const m = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
                    if (!stop && m && m[0].split('/').pop() !== tag) setUpdateReady(true);
                })
                .catch(() => { /* offline: keep the running copy */ });
        };
        const first = window.setTimeout(check, 3500);
        const onVis = () => { if (document.visibilityState === 'visible') check(); };
        document.addEventListener('visibilitychange', onVis);
        return () => { stop = true; window.clearTimeout(first); document.removeEventListener('visibilitychange', onVis); };
    }, []);

    const hardReload = () => {
        const go = () => window.location.reload();
        try {
            const nav: any = navigator;
            const jobs: Promise<any>[] = [];
            if (nav.serviceWorker && nav.serviceWorker.getRegistrations) {
                jobs.push(nav.serviceWorker.getRegistrations().then((rs: any[]) => Promise.all(rs.map((r) => r.unregister()))));
            }
            if ((window as any).caches) jobs.push(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
            Promise.all(jobs).then(go).catch(go);
        } catch (e) { go(); }
    };

    // The clip lives in IndexedDB, not in the page text: the conversation keeps only its id.
    const idb = () => new Promise<IDBDatabase | null>((resolve) => {
        try {
            const req = window.indexedDB.open('boda_media', 1);
            req.onupgradeneeded = () => { try { req.result.createObjectStore('clips'); } catch (e) { /* exists */ } };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
    });
    const [disk, setDisk] = React.useState<{ media: number; audio: number; bytes: number } | null>(null);
    const readDisk = async () => {
        const db = await idb();
        if (!db) { setDisk(null); return; }
        await new Promise<void>((resolve) => {
            try {
                const tx = db.transaction('clips', 'readonly');
                const kr = tx.objectStore('clips').openCursor();
                let media = 0, audio = 0, bytes = 0;
                kr.onsuccess = () => {
                    const cur = kr.result;
                    if (!cur) { setDisk({ media, audio, bytes }); resolve(); return; }
                    if (String(cur.key).indexOf('a:') === 0) audio += 1; else media += 1;
                    bytes += cur.value instanceof Blob ? cur.value.size : 0;
                    cur.continue();
                };
                kr.onerror = () => { setDisk(null); resolve(); };
            } catch (e) { setDisk(null); resolve(); }
        });
    };
    const wipeDisk = async (kind: 'media' | 'audio') => {
        const db = await idb();
        if (!db) return;
        await new Promise<void>((resolve) => {
            try {
                const tx = db.transaction('clips', 'readwrite');
                const kr = tx.objectStore('clips').openCursor();
                kr.onsuccess = () => {
                    const cur = kr.result;
                    if (!cur) { resolve(); return; }
                    const isAudio = String(cur.key).indexOf('a:') === 0;
                    if ((kind === 'audio') === isAudio) cur.delete();
                    cur.continue();
                };
                kr.onerror = () => resolve();
            } catch (e) { resolve(); }
        });
        await readDisk();
        setFlash(kind === 'audio' ? 'اتمسح الصوت المحفوظ' : 'اتمسحت الصور والفيديو المحفوظين');
    };
    React.useEffect(() => { readDisk(); }, []);

    const exportJson = () => {
        const convs = loadConvs();
        const body = JSON.stringify({ savedAt: new Date().toISOString(), conversations: convs, current: msgs }, null, 2);
        const blob = new Blob([body], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'boda-' + Date.now() + '.json';
        a.click();
        window.setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (e) { /* gone */ } }, 5000);
    };

    // A reply as a picture he can send to anyone: dark, blood-red, his name on it.
    // No server, no account, works with the phone's share sheet or a plain download.
    const shareAsImage = async (text: string) => {
        const t = String(text || '').trim();
        if (!t) return;
        const W = 1080;
        const pad = 64;
        const body = '400 34px system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif';
        const cv = document.createElement('canvas');
        const measure = cv.getContext('2d');
        if (!measure) return;
        measure.font = body;
        const maxW = W - pad * 2;
        const lines: string[] = [];
        for (const para of t.split('\n')) {
            if (!para.trim()) { lines.push(''); continue; }
            let cur = '';
            for (const word of para.split(/\s+/)) {
                const test = cur ? cur + ' ' + word : word;
                if (measure.measureText(test).width > maxW && cur) { lines.push(cur); cur = word; } else { cur = test; }
            }
            if (cur) lines.push(cur);
        }
        const cap = 56;
        const shown = lines.slice(0, cap);
        const lh = 52;
        const H = 300 + shown.length * lh + 110;
        cv.width = W; cv.height = H;
        const c = cv.getContext('2d');
        if (!c) return;
        const g = c.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, '#120a0d'); g.addColorStop(0.55, '#1a0b11'); g.addColorStop(1, '#2a0710');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        const rg = c.createRadialGradient(W * 0.86, 40, 8, W * 0.86, 40, 640);
        rg.addColorStop(0, 'rgba(195,18,43,.40)'); rg.addColorStop(1, 'rgba(195,18,43,0)');
        c.fillStyle = rg; c.fillRect(0, 0, W, 640);
        c.fillStyle = '#c3122b';
        c.beginPath(); c.arc(pad + 24, 96, 24, 0, Math.PI * 2); c.fill();
        c.textAlign = 'right';
        c.direction = 'rtl';
        c.fillStyle = '#ffffff';
        c.font = '700 46px Georgia, "Times New Roman", serif';
        c.fillText('Boda', W - pad, 112);
        c.strokeStyle = 'rgba(195,18,43,.55)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(pad, 158); c.lineTo(W - pad, 158); c.stroke();
        c.fillStyle = '#f3e9ec'; c.font = body;
        shown.forEach((ln, i) => { if (ln) c.fillText(ln, W - pad, 226 + i * lh); });
        if (lines.length > cap) { c.fillStyle = '#a98d95'; c.fillText('…', W - pad, 226 + cap * lh); }
        c.fillStyle = '#8d7b82'; c.font = '400 26px system-ui, sans-serif';
        c.fillText('مساعد عربي من صنع Boda', W - pad, H - 52);
        const blob: Blob | null = await new Promise((res) => { cv.toBlob((b) => res(b), 'image/png'); });
        if (!blob) { setFlash('مقدرتش أطلع الصورة'); return; }
        const file = new File([blob], 'boda-' + Date.now() + '.png', { type: 'image/png' });
        const nav: any = navigator;
        if (nav && nav.canShare && nav.canShare({ files: [file] })) {
            try { await nav.share({ files: [file] }); setFlash('اتبعتت'); return; } catch (e) { /* he cancelled or refused: fall back to a download */ }
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        window.setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (e) { /* gone */ } }, 5000);
        setFlash('الرد اتحفظ كصورة');
    };

    const putClip = async (id: string, blob: Blob) => {
        const db = await idb();
        if (!db) return;
        await new Promise<void>((resolve) => {
            try {
                const tx = db.transaction('clips', 'readwrite');
                tx.objectStore('clips').put(blob, id);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch (e) { resolve(); }
        });
    };
    const getClip = async (id: string): Promise<Blob | null> => {
        const db = await idb();
        if (!db) return null;
        return await new Promise((resolve) => {
            try {
                const tx = db.transaction('clips', 'readonly');
                const rq = tx.objectStore('clips').get(id);
                rq.onsuccess = () => resolve((rq.result as Blob) || null);
                rq.onerror = () => resolve(null);
            } catch (e) { resolve(null); }
        });
    };

    const putAudio = async (id: string, blobs: Blob[]) => {
        const db = await idb();
        if (!db) return;
        await new Promise<void>((resolve) => {
            try {
                const tx = db.transaction('clips', 'readwrite');
                tx.objectStore('clips').put(blobs, 'a:' + id);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            } catch (e) { resolve(); }
        });
    };
    const getAudio = async (id: string): Promise<Blob[] | null> => {
        const db = await idb();
        if (!db) return null;
        return await new Promise((resolve) => {
            try {
                const tx = db.transaction('clips', 'readonly');
                const rq = tx.objectStore('clips').get('a:' + id);
                rq.onsuccess = () => {
                    const v = rq.result;
                    resolve(Array.isArray(v) && v.length ? v as Blob[] : null);
                };
                rq.onerror = () => resolve(null);
            } catch (e) { resolve(null); }
        });
    };

    // After a refresh, the ids in the conversation bring their clips back.
    const urlsRef = React.useRef<string[]>([]);
    React.useEffect(() => {
        let stop = false;
        (async () => {
            const list = msgsRef.current || [];
            for (const m of list) {
                if (m.vid && !m.video) {
                    const blob = await getClip(m.vid);
                    if (blob && !stop) {
                        const url = URL.createObjectURL(blob);
                        urlsRef.current.push(url);
                        setMsgs((cur) => cur.map((x) => (x.vid === m.vid ? { ...x, video: url } : x)));
                    }
                }
                const iid = (m as any).imgId;
                if (iid && !m.image) {
                    const blob = await getClip(iid);
                    if (blob && !stop) {
                        const url = URL.createObjectURL(blob);
                        urlsRef.current.push(url);
                        setMsgs((cur) => cur.map((x) => ((x as any).imgId === iid ? { ...x, image: url } : x)));
                    }
                }
            }
        })();
        return () => {
            stop = true;
            urlsRef.current.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* gone */ } });
            urlsRef.current = [];
        };
    }, []);

    const runVideo = (text: string) => {
        const id = 'v' + Date.now();
        const next = msgs.concat([{ role: 'user' as const, text }]);
        setMsgs(next);
        setBusy(true);
        setErr('');
        setVidNote('سيب الصفحة مفتوحة لحد ما الفيديو يخلص');
        setGen({ label: 'بجهّز الحركة…', pct: 0 });
        const who = () => modelById(settingsRef.current.model).name;
        const finish = async (blob: Blob, note: string) => {
            await putClip(id, blob);
            const url = URL.createObjectURL(blob);
            urlsRef.current.push(url);
            setMsgs(next.concat([{
                role: 'assistant' as const,
                text: note + ' دوس عليه يفتح كبير، أو نزّله من الزرار اللي تحته.',
                video: url,
                vid: id,
                model: who(),
            }]));
            if (settingsRef.current.haptics) buzz(18);
        };
        // The stills engine is only ever the fallback, and the bubble says so.
        const stills = () => generateSceneVideo(text, (st) => {
            if (st.phase === 'scene') {
                setGen({ label: 'المشهد ' + st.index + ' من ' + st.count, pct: Math.round(((st.index - 1) / st.count) * 70) });
            } else {
                setGen({ label: 'بجمّع الفيديو…', pct: null });
            }
        }).then((res) => finish(res.blob, STILLS_ENGINE_NOTE));
        generateRealVideo(text, 5, {
            onProgress: (st) => {
                if (st.phase === 'clip') {
                    setGen({ label: 'الحركة ' + st.index + ' من ' + st.count, pct: Math.round(((st.index - 1) / st.count) * 80) });
                } else {
                    setGen({ label: 'بجمّع الفيديو…', pct: null });
                }
            },
        })
            .then((res) => finish(res.blob, REAL_ENGINE_NOTE))
            .catch((e: any) => {
                if (e && e.name === 'RealVideoUnavailable') {
                    setGen({ label: 'بجرّب محرك تاني…', pct: null });
                    return stills();
                }
                throw e;
            })
            .catch((e: Error) => {
                setMsgs(next.concat([{ role: 'assistant' as const, text: (e && e.message) || 'مش قادر أعمل الفيديو دلوقتي. جرّب تاني.', model: who() }]));
            })
            .finally(() => { setVidNote(''); setGen(null); setBusy(false); scrollDown(); });
    };

    const midOf = (m: any, i: number): string => (m && m.mid) || ('m' + i + '_' + String((m && m.text) || '').length);

    // A message without an id gets one and keeps it: the audio key must not move between
    // sessions, and an index or a text length does move.
    React.useEffect(() => {
        if (!msgs.some((m: any) => !m.mid)) return;
        setMsgs((cur) => cur.map((m: any, i: number) => (m.mid ? m : { ...m, mid: 'q' + i.toString(36) + Date.now().toString(36) })));
    }, [msgs.length]);

    // Speaking a reply keeps its audio bytes, so it plays again later without the service.
    const sayReply = async (text: string, mid: string) => {
        if (!String(text || '').trim()) return;
        setGen({ label: 'بجهّز الصوت…', pct: null });
        try {
            const kept = await getAudio(mid);
            if (kept && kept.length) {
                setGen(null);
                await playBytes(kept);
                return;
            }
            const blobs = await speakStreaming(text, settingsRef.current.voice, () => setGen(null));
            setGen(null);
            if (blobs.length) {
                await putAudio(mid, blobs);
                setKeptAudio((prev) => (prev.indexOf(mid) >= 0 ? prev : prev.concat([mid])));
            }
        } catch (e) {
            setGen(null);
            setMicNote('الصوت مش شغال');
        }
    };

    // On load, every reply that already has its audio stored is marked.
    React.useEffect(() => {
        let stop = false;
        (async () => {
            const list = msgsRef.current || [];
            const found: string[] = [];
            for (let i = 0; i < list.length; i += 1) {
                const m = list[i];
                if (!m || m.role !== 'assistant') continue;
                const mid = midOf(m, i);
                const kept = await getAudio(mid);
                if (kept && !stop) found.push(mid);
            }
            if (!stop && found.length) setKeptAudio((prev) => Array.from(new Set(prev.concat(found))));
        })();
        return () => { stop = true; };
    }, []);

    const pinIt = (t: string) => {
        const v = String(t || '').trim().slice(0, 300);
        if (!v) return;
        setPins((prev) => (prev.indexOf(v) >= 0 ? prev.filter((x) => x !== v) : prev.concat([v]).slice(-12)));
        setFlash('اتحفظت في ملاحظاتك الثابتة');
    };

    const exportMd = () => {
        if (!msgs.length) return;
        const body = msgs.map((m) => (m.role === 'user' ? '### أنا' : '### 𝐵𝑜𝑑𝑎') + '\n' + (m.text || '') + (m.image ? '\n\n[صورة]' : '')).join('\n\n');
        const blob = new Blob(['# محادثة 𝐵𝑜𝑑𝑎\n\n' + body], { type: 'text/markdown;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'boda-' + Date.now() + '.md';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setFlash('المحادثة اتنزلت كملف');
    };

    // A message sent while the last answer is still coming is held, not dropped.
    const pendingRef = React.useRef('');
    const speechRef = React.useRef<any>(null);
    const sendRef = React.useRef<(t?: string, force?: boolean) => void>(() => {});
    const retriedOnceRef = React.useRef(false);

    const runAsk = (base: Msg[], mode: 'auto' | 'search' | 'direct', fromVoice?: boolean) => {
        setErr('');
        setMeta(null);
        setBusy(true);
        scrollDown();
        // Thinking is a real first pass: the model writes its reasoning, then the answer is
        // written in a second call. Nothing here is canned text.
        const thinkTurn: Msg[] = base.concat([{
            role: 'user' as const,
            text: 'فكّر بصوت مسموع في ٣ خطوات قصيرة، كل خطوة في سطر لوحدها وبتبدأ برقم: ١) إيه المطلوب بالظبط، ٢) إيه اللي هعمله، ٣) إيه اللي لازم أراعيه. عربي مصري بسيط، ومتكتبش الرد نفسه.',
        }]);
        const fast = settingsRef.current.model === 'flash';
        setThinkLive('');
        // The first pass runs on its own clock and can never hold the answer back: if it stalls,
        // it is cut off and the reply still lands.
        let why = '';
        let answerBegan = false;
        const thinkP: Promise<string> = think && !fast
            ? Promise.race([
                askStream(thinkTurn, { mode: 'direct', preferred: settings.preferred, lang: settingsRef.current.lang }, (soFar: string) => {
                    why = soFar;
                    if (!answerBegan) setThinkLive(soFar);
                }).then((a) => a.text.trim()).catch(() => ''),
                new Promise<string>((res) => window.setTimeout(() => res(''), 6000)),
            ])
            : Promise.resolve('');
        // With the voice on, the answer is written and spoken at the same time: the words appear
        // as they arrive and each finished sentence goes to the speaker while the next one is
        // still being written, so he hears the start of the reply instead of waiting for its end.
        if (speechRef.current) { try { speechRef.current.stop(); } catch (e) { /* already stopped */ } }
        const speakAlong = settingsRef.current.voiceMode && !fast;
        const liveMid = 'q' + Date.now().toString(36);
        const liveName = modelById(settingsRef.current.model).name;
        // The phone's own voice answers first because it starts instantly; the cloud voice is the
        // fallback for phones with no Arabic voice installed.
        const queue = speakAlong
            ? (deviceSpeechAvailable()
                ? createDeviceSpeech(() => setPhase('speaking'))
                : createSpeechQueue(settingsRef.current.voice, () => setPhase('speaking')))
            : null;
        speechRef.current = queue;
        let fed = 0;
        const liveFeed = (soFar: string) => {
            answerBegan = true;
            setThinkLive('');
            setMsgs(base.concat([{ role: 'assistant' as const, text: soFar, reasoning: why || undefined, model: liveName, mid: liveMid }]));
            if (!queue) return;
            const cut = Math.max(soFar.lastIndexOf('. '), soFar.lastIndexOf('؟ '), soFar.lastIndexOf('! '), soFar.lastIndexOf('\n'), soFar.lastIndexOf('، '));
            if (cut > fed) { queue.push(soFar.slice(fed, cut + 1)); fed = cut + 1; }
        };
        // The answer starts as soon as the first pass is done, and a first pass that hangs is cut
        // off by the timer above, so the reply always lands.
        // Every mode streams now: auto decides the search question first, then paints the words
        // as they are written instead of waiting for the last one.
        const answer = thinkP.then(() => routeAsk(base, { mode, preferred: settings.preferred, lang: settingsRef.current.lang }, liveFeed)
            .catch(() => ask(base, { mode, preferred: settings.preferred, lang: settingsRef.current.lang })));
        // A reasoning pass that lands after the answer is still attached to it, above it.
        thinkP.then((w) => {
            if (!w) return;
            why = w;
            setMsgs((prev: Msg[]) => {
                const last = prev[prev.length - 1];
                if (!last || last.role !== 'assistant' || last.reasoning) return prev;
                return prev.slice(0, -1).concat([{ ...last, reasoning: w }]);
            });
        });
        answer
            .then((a) => {
                const botMid = queue ? liveMid : 'q' + Date.now().toString(36);
                const withSrc: any = a.sources && a.sources.length ? { srcs: a.sources } : {};
                // A game he asked for rides along with the reply as a widget block, so the board
                // is there even if the reply itself is short or slow.
                const asked = [...base].reverse().find((m: Msg) => m.role === 'user');
                const wanted = asked ? gameFor(asked.text) : '';
                const withGame = wanted && a.text.indexOf('```' + WIDGET_LANG) === -1
                    ? a.text + '\n\n' + widgetFence({ v: 1, type: wanted, id: 'g' + botMid, state: { difficulty: 'medium' } })
                    : a.text;
                // «سمعني صوتك» أو الوضع الدايم: فويس نوت مع الرد، والنص بيفضل مكتوب تحته.
                const wantsVoice = /سمعني|صوتك|كلمني (ڤويس|فويس)|بصوتك/i.test(String((asked && asked.text) || ''));
                const alwaysVoice = !!(settingsRef.current as any).voiceNotes;
                const voiceTail = (wantsVoice || alwaysVoice) && a.text.indexOf('```voice') === -1 && a.text.trim()
                    ? '\n\n```voice\n' + plainOf(a.text).slice(0, 900) + '\n```'
                    : '';
                const finalText = withGame + voiceTail;
                setMsgs(base.concat([{ role: 'assistant' as const, ts: Date.now(), text: finalText, reasoning: why || undefined, model: modelById(settingsRef.current.model).name, mid: botMid, ...withSrc }]));
                if (queue) {
                    const tail = a.text.slice(fed);
                    if (tail.trim()) queue.push(tail);
                    queue.end().finally(() => { if (speechRef.current === queue) speechRef.current = null; });
                }
                // Name the conversation from its own content, once, and only after the answer is
                // already on screen: a name is not worth a second of his time.
                const firstAsk = base.filter((m) => m.role === 'user')[0];
                if (firstAsk && base.filter((m) => m.role === 'user').length === 1 && a.text) {
                    makeTitle(firstAsk.text || '', a.text).then((t) => {
                        if (t && t.length > 2) patchConv(currentId, { title: cleanTitle(t) });
                    }).catch(() => { /* the first words stay as the name */ });
                }
                if (settingsRef.current.sound) chime();
                if (settingsRef.current.haptics) buzz(18);
                if (voiceOpenRef.current || fromVoice) {
                    setVoiceBot(a.text);
                    setPhase('speaking');
                    sayReply(a.text, botMid)
                        .catch((e: Error) => {
                            setVoiceErr(e.message || 'الصوت مش شغال');
                            setPhase('idle');
                            voiceHoldRef.current = true;
                        })
                        .finally(() => {
                            if (voiceHoldRef.current) { voiceHoldRef.current = false; return; }
                            if (!voiceOpenRef.current) return;
                            if (voiceMutedRef.current) { setPhase('idle'); return; }
                            startVoiceListen();
                        });
                } else if (settingsRef.current.voiceMode && !queue) {
                    sayReply(a.text, botMid);
                }
                const found = findArtifact(a.text);
                if (found) { setArt(found); setArtTab('preview'); }
                setMeta({ provider: a.provider, model: a.model, ms: a.ms, cached: a.cached, notes: a.notes, sources: a.sources, route: a.route });
            })
            .catch((e: Error) => {
                // One quiet retry of the same turn. A single bad minute on a phone network
                // must not put a refusal in front of him.
                if (!retriedOnceRef.current && base.length) {
                    retriedOnceRef.current = true;
                    window.setTimeout(() => {
                        retriedOnceRef.current = false;
                        runAsk(base, mode, fromVoice);
                    }, 1500);
                    return;
                }
                retriedOnceRef.current = false;
                setErr(e.message || 'حصلت مشكلة');
                // A failed turn must not leave the voice screen stuck on "thinking".
                if (voiceOpenRef.current) {
                    setVoiceErr(e.message || 'حصلت مشكلة');
                    setPhase('idle');
                    voiceHoldRef.current = true;
                }
            })
            .finally(() => {
                setBusy(false);
                setThinkLive('');
                // The answer belongs at the end of the thread: the reflow while it lands can
                // read as a scroll-up, so the view is re-attached before it is pinned.
                stickRef.current = true;
                scrollDown();
                window.setTimeout(pinNow, 60);
                window.setTimeout(pinNow, 350);
                window.setTimeout(pinNow, 1000);
                const queued = pendingRef.current;
                if (queued) {
                    pendingRef.current = '';
                    window.setTimeout(() => sendRef.current(queued, true), 150);
                }
            });
    };

    // Go back to one of his own messages: pull it into the composer and drop it and
    // everything after it, so sending it again starts from that point.
    const editMsg = (i: number) => {
        const t = msgs[i] && msgs[i].role === 'user' ? (msgs[i].text || '') : '';
        if (!t) return;
        setDraft(t);
        setMsgs(msgs.slice(0, i));
        setErr('');
        setMeta(null);
        window.setTimeout(() => {
            const ta = document.querySelector('textarea');
            if (ta) { ta.focus(); ta.setSelectionRange(t.length, t.length); }
        }, 60);
    };

    // Share a reply with whatever the phone offers; on a desktop that has no share
    // sheet it falls back to the same copy path everything else uses.
    const shareMsg = (t: string) => {
        const txt = (t || '').trim();
        if (!txt) return;
        const nav: any = navigator;
        if (nav && typeof nav.share === 'function') {
            nav.share({ text: txt }).catch(() => { /* he closed the sheet */ });
            return;
        }
        doCopy(txt, 'الرد');
    };

    const shareThread = async () => {
        if (!msgs.length) { setFlash('مفيش محادثة تشاركها لسه'); return; }
        try {
            const code = await packConversation(msgs);
            const url = location.origin + location.pathname + '#c=' + code;
            doCopy(url, 'رابط المحادثة');
        } catch (e) {
            setErr('مقدرتش أعمل رابط للمحادثة دي.');
        }
    };

    const send = (textArg?: string, force?: boolean) => {
        // His own message re-attaches the view to the live end of the thread.
        stickRef.current = true;
        // «كلمني ڤويس دايماً» بيشغّل الوضع، و«اكتب» بيقفله — بالكلام نفسه، من غير ما يفتح إعدادات.
        const said = String(textArg !== undefined ? textArg : draft).trim();
        if (/كلمني.*(ڤويس|فويس|صوت)|خليك بتتكلم|ردودك (بصوت|صوت)|(فويس|صوت) دايماً|دايماً (بصوت|فويس)/i.test(said)) {
            if (!settingsRef.current.voiceNotes) setSettings({ ...settingsRef.current, voiceNotes: true });
        } else if (/^(اكتب|اكتب بس|اكتب من فضلك|بلاش صوت|من غير صوت|كفاية صوت|اقفل الصوت|بطل صوت)\.?$/i.test(said)) {
            if (settingsRef.current.voiceNotes) setSettings({ ...settingsRef.current, voiceNotes: false });
        }
        // A picked picture goes out with his words, on his press, never by itself.
        if (pending && !busy) {
            const q = (textArg !== undefined ? textArg : draft).trim() || 'وصّفلي الصورة دي بالعربي';
            setDraft('');
            setPending(null);
            sendPicked(pending.dataUrl, q);
            return;
        }
        const text = (textArg !== undefined ? textArg : draft).trim();
        if (!text) return;
        if (busy && !force) {
            pendingRef.current = pendingRef.current ? pendingRef.current + '\n' + text : text;
            setDraft('');
            setFlash('هيتبعت أول ما الرد اللي قبله يخلص');
            return;
        }
        const m = modelById(settings.model);
        // Identity is answered here, not by a provider, so it is the same on all five routes.
        if (isIdentityQuestion(text)) {
            setDraft('');
            setMsgs(msgs.concat([
                { role: 'user' as const, text },
                { role: 'assistant' as const, text: IDENTITY_REPLY, model: m.name },
            ]));
            return;
        }
        if (isSceneVideoRequest(text)) {
            setDraft('');
            runVideo(text);
            return;
        }
        // A message that carries a file is file work, never an image request: "add a blue
        // background" inside an html edit must not turn into a generated picture.
        const hasFile = text.indexOf('=== ') >= 0 || text.indexOf('ملف مضغوط:') >= 0;
        if (!hasFile && isImageRequest(text)) {
            setDraft('');
            if (settings.haptics) buzz(10);
            const next = msgs.concat([{ role: 'user' as const, text }]);
            setMsgs(next);
            setBusy(true);
            setErr('');
            setMeta(null);
            setGen({ label: 'بجهّز الصورة…', pct: null });
            scrollDown();
            // The picture itself is made from an English description of what he asked for: the
            // Arabic request word for word is what produced the wrong subject.
            ask([{ role: 'user' as const, text: 'حوّل الطلب ده لوصف صورة بالإنجليزي، كلمات مفتاحية بس من غير جملة ولا شرح: ' + text }],
                { mode: 'direct', lang: 'en', preferred: settingsRef.current.preferred })
                .then((a) => (a.text || '').replace(/["\n]/g, ' ').trim().slice(0, 200) || text)
                .catch(() => text)
                .then((en) => generateImage(en))
                .then(async (url) => {
                    const imgId = 'i' + Date.now();
                    try {
                        const blob = await (await fetch(url)).blob();
                        await putClip(imgId, blob);
                    } catch (e) { /* keep the picture in memory if storage refuses */ }
                    setMsgs(next.concat([{ role: 'assistant' as const, text: 'الصورة جاهزة. قوللي لو عايز أغيّر فيها حاجة.', image: url, imgId, model: m.name }]));
                    setGen(null);
                    if (settings.sound) chime();
                    if (settings.haptics) buzz(18);
                })
                .catch(() => {
                    setMsgs(next.concat([{ role: 'assistant' as const, text: 'مش قادر أطلع صورة دلوقتي. جرّب تاني بعد شوية.', model: m.name }]));
                })
                .then(() => setGen(null))
                .finally(() => { setBusy(false); scrollDown(); });
            return;
        }
        // A change to a picture already in the thread, in his own words: "خليها بقبعة صفراء",
        // "شيل الكرسي". Until this was wired the app answered with a sentence saying it had
        // changed the picture and showed nothing at all, which is worse than a refusal.
        const shown = [...msgs].reverse().find((x) => x.image && !x.video);
        if (!hasFile && shown && shown.image && isEditRequest(text)) {
            setDraft('');
            if (settings.haptics) buzz(10);
            const next = msgs.concat([{ role: 'user' as const, text }]);
            setMsgs(next);
            setBusy(true);
            setErr('');
            setMeta(null);
            setGen({ label: 'بعدّل الصورة…', pct: null });
            scrollDown();
            editImage(shown.image, text)
                .then(async (url) => {
                    const eid = 'i' + Date.now();
                    try {
                        const blob = await (await fetch(url)).blob();
                        await putClip(eid, blob);
                    } catch (e) { /* keep it in memory if storage refuses */ }
                    setMsgs(next.concat([{ role: 'assistant' as const, text: 'الصورة بعد التعديل جاهزة.', image: url, imgId: eid, model: m.name }]));
                    setGen(null);
                    if (settings.sound) chime();
                    if (settings.haptics) buzz(18);
                })
                .catch(() => {
                    setMsgs(next.concat([{ role: 'assistant' as const, text: 'مش قادر أعدّل الصورة دلوقتي. جرّب تاني بعد شوية.', model: m.name }]));
                })
                .then(() => setGen(null))
                .finally(() => { setBusy(false); scrollDown(); });
            return;
        }
        if (m.id === 'boda0') {
            setDraft('');
            setMsgs(msgs.concat([
                { role: 'user' as const, text },
                { role: 'assistant' as const, text: BODA0_LINE, model: 'Boda-0' },
            ]));
            return;
        }
        if (m.id === 'vision') {
            setErr('Vision بيشتغل على الصور: ارفع صورة من زرار +، واكتب سؤالك عليها. أو بدّل لـ Extra.');
            return;
        }
        setDraft('');
        if (settings.haptics) buzz(10);
        const next = msgs.concat([{ role: 'user' as const, text }]);
        setMsgs(next);
        const mode: 'auto' | 'search' | 'deep' | 'direct' = m.id === 'search' ? 'search' : m.id === 'flash' ? 'direct' : (forceSearch ? 'search' : settings.mode);
        runAsk(next, mode);
    };

    sendRef.current = send;

    const sendAgain = () => {
        if (busy) return;
        const base = msgs.length && msgs[msgs.length - 1].role === 'assistant' ? msgs.slice(0, -1) : msgs;
        if (!base.length) return;
        runAsk(base, 'search');
    };

    const pickImage = () => { if (fileRef.current) fileRef.current.click(); };

    // Picking a picture attaches it and stops there. He writes what he wants about it, then sends.
    const takeImage = (f: File | null | undefined) => {
        if (!f || busy) return;
        if (!/^image\//.test(f.type)) { setErr('الملف ده مش صورة.'); return; }
        if (f.size > 12 * 1024 * 1024) { setErr('الصورة كبيرة أوي، خليها أقل من ١٢ ميجا.'); return; }
        setErr('');
        fileToDataUrl(f)
            .then((dataUrl) => { setPending({ dataUrl, name: f.name || 'صورة' }); setPlusOpen(false); })
            .catch(() => setErr('مقدرتش أقرا الصورة دي.'));
    };
    const onImage = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files && e.target.files[0];
        if (e.target) e.target.value = '';
        takeImage(f);
    };
    // The same plus button carries other files: an image becomes a photo, a text file lands in
    // the box as text he can edit. Anything else says so plainly instead of pretending.
    const onAnyFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files && e.target.files[0];
        if (e.target) e.target.value = '';
        if (!f) return;
        if (/^image\//.test(f.type)) { takeImage(f); return; }
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        if (ext === 'zip') { readZip(f); return; }
        if (ext === 'pdf') {
            setFlash('بقرا الـ PDF…');
            readPdf(f).then((r) => {
                setDraft((d) => (d ? d + '\n' : '') + r.text);
                setPlusOpen(false);
                setFlash(r.note);
            }).catch(() => setErr('الـ PDF ده مش مقروء (يمكن يكون صور بس). جرّب نسخة فيها نص.'));
            return;
        }
        if (ext === 'xlsx' || ext === 'xls') {
            if (ext === 'xls') { setErr('صيغة xls القديمة مش مدعومة. احفظ الملف xlsx أو csv.'); return; }
            setFlash('بقرا الشيت…');
            readXlsx(f).then((r) => {
                setDraft((d) => (d ? d + '\n' : '') + r.text);
                setPlusOpen(false);
                setFlash(r.note);
            }).catch(() => setErr('مقدرتش أقرا الشيت ده. جرّب تصدّره CSV.'));
            return;
        }
        if (ext === 'csv') {
            const rc = new FileReader();
            rc.onload = () => {
                const r = readCsv(f, String(rc.result || ''));
                setDraft((d) => (d ? d + '\n' : '') + r.text);
                setPlusOpen(false);
                setFlash(r.note);
            };
            rc.onerror = () => setErr('مقدرتش أقرا الجدول ده.');
            rc.readAsText(f);
            return;
        }
        if (/^(text\/|application\/(json|xml|javascript|xhtml\+xml))/.test(f.type)
            || /\.(txt|md|csv|json|log|html|htm|css|js|jsx|ts|tsx|py|java|c|cpp|h|cs|php|rb|go|rs|sql|yml|yaml|sh|xml|svg|ini|env)$/i.test(f.name)) {
            const r = new FileReader();
            r.onload = () => {
                const txt = String(r.result || '').slice(0, 20000);
                // The name goes in with the contents so the app knows this turn is file work, and
                // the model knows which file it is looking at.
                setDraft((d) => (d ? d + '\n' : '') + '=== ' + f.name + ' ===\n' + txt);
                setPlusOpen(false);
                setFlash('الملف اتحط في الخانة (' + ar(Math.round(f.size / 1024)) + ' ك.ب)');
            };
            r.onerror = () => setErr('مقدرتش أقرا الملف ده.');
            r.readAsText(f);
            return;
        }
        setErr('النوع ده لسه مش مدعوم. صورة أو ملف نصي أو ملف مضغوط.');
    };
    // A zip is opened and read here, in the page: the folder listing goes into the box first so
    // he can see what is inside, then the text files themselves, each with its own name.
    const readZip = async (f: File) => {
        setFlash('بفك الملف المضغوط…');
        try {
            const buf = new Uint8Array(await f.arrayBuffer());
            const dv = new DataView(buf.buffer);
            let eocd = -1;
            for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
                if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
            }
            if (eocd < 0) throw new Error('الملف مش مضغوط صح');
            const count = dv.getUint16(eocd + 10, true);
            let off = dv.getUint32(eocd + 16, true);
            const items: { name: string; method: number; compSize: number; local: number }[] = [];
            for (let k = 0; k < count && off + 46 <= buf.length; k++) {
                if (dv.getUint32(off, true) !== 0x02014b50) break;
                const nameLen = dv.getUint16(off + 28, true);
                const extraLen = dv.getUint16(off + 30, true);
                const commentLen = dv.getUint16(off + 32, true);
                items.push({
                    method: dv.getUint16(off + 10, true),
                    compSize: dv.getUint32(off + 20, true),
                    local: dv.getUint32(off + 42, true),
                    name: new TextDecoder().decode(buf.slice(off + 46, off + 46 + nameLen)),
                });
                off += 46 + nameLen + extraLen + commentLen;
            }
            if (!items.length) throw new Error('الملف فاضي');
            const textLike = /\.(txt|md|csv|json|html|htm|css|js|jsx|ts|tsx|py|java|c|cpp|h|cs|php|rb|go|rs|sql|yml|yaml|sh|xml|svg|ini)$/i;
            // Secrets never leave his machine through this box: keys, env files and credential
            // stores are named in the message as skipped, with the reason, and their bytes are
            // never read.
            const secret = /(^|\/)(\.env(\.[^/]*)?|id_rsa|id_dsa|id_ecdsa|id_ed25519|\.npmrc|\.netrc|credentials(\.json)?|secrets?(\.json)?|serviceaccount[^/]*\.json|[^/]*\.(pem|pfx|p12|keystore|jks|ppk))$/i;
            const tokenish = /(^|\/)[^/]*(token|apikey|api_key|secret[_-]?key|access[_-]?key)[^/]*$/i;
            const files = items.filter((it) => !it.name.endsWith('/'));
            const skipped = files.filter((it) => secret.test(it.name) || tokenish.test(it.name));
            const safe = files.filter((it) => !secret.test(it.name) && !tokenish.test(it.name));
            const read = safe.filter((it) => textLike.test(it.name)).slice(0, 12);
            let out = 'ملف مضغوط: ' + f.name + ' — فيه ' + ar(files.length) + ' ملف.\n';
            out += 'المحتوى: ' + safe.slice(0, 60).map((it) => it.name).join(' · ') + '\n';
            if (skipped.length) {
                out += 'اتخطى ' + ar(skipped.length) + ' ملف فيهم أسرار أو مفاتيح (' + skipped.slice(0, 12).map((it) => it.name).join(' · ') + ') — الملفات دي مبتتقراش ولا بتتبعت، عشان مفاتيحك متطلعش من جهازك.\n';
            }
            out += '\n';
            for (const it of read) {
                try {
                    const nameLen = dv.getUint16(it.local + 26, true);
                    const extraLen = dv.getUint16(it.local + 28, true);
                    const start = it.local + 30 + nameLen + extraLen;
                    const raw = buf.slice(start, start + it.compSize);
                    let data: Uint8Array = raw;
                    if (it.method === 8) {
                        const ds = new DecompressionStream('deflate-raw');
                        const stream = new Blob([raw]).stream().pipeThrough(ds);
                        data = new Uint8Array(await new Response(stream).arrayBuffer());
                    }
                    const txt = new TextDecoder().decode(data).slice(0, 6000);
                    out += '=== ' + it.name + ' ===\n' + txt + '\n\n';
                } catch (e2) { out += '=== ' + it.name + ' === (مقدرتش أقراه)\n\n'; }
                if (out.length > 18000) break;
            }
            setDraft((d) => (d ? d + '\n' : '') + out.slice(0, 20000));
            setPlusOpen(false);
            setFlash('اتفك: ' + ar(files.length) + ' ملف، و' + ar(read.length) + ' منهم اتحطوا في الخانة');
        } catch (e) {
            setErr('مقدرتش أفتح الملف المضغوط: ' + ((e as Error).message || ''));
        }
    };

    const sendPicked = (dataUrl0: string, q: string) => {
        setErr('');
        setMeta(null);
        setBusy(true);
        Promise.resolve(dataUrl0)
            .then(async (dataUrl) => {
                const uid = 'i' + Date.now();
                try {
                    const blob = await (await fetch(dataUrl)).blob();
                    await putClip(uid, blob);
                } catch (e) { /* memory only */ }
                const next = msgs.concat([{ role: 'user' as const, text: q, image: dataUrl, imgId: uid }]);
                setMsgs(next);
                scrollDown();
                if (!isDescribeRequest(q)) {
                    // His words with his photo decide what happens to it: anything that is not
                    // a question about the picture is an instruction to change it.
                    return editImage(dataUrl, q)
                        .then(async (url) => {
                            const eid = 'i' + Date.now();
                            try {
                                const blob = await (await fetch(url)).blob();
                                await putClip(eid, blob);
                            } catch (e) { /* memory only */ }
                            setMsgs(next.concat([{ role: 'assistant' as const, text: 'الصورة بعد التعديل جاهزة.', image: url, imgId: eid, model: modelById(settingsRef.current.model).name }]));
                        })
                        .catch(() => {
                            setMsgs(next.concat([{ role: 'assistant' as const, text: 'مش قادر أعدّل الصورة دلوقتي. جرّب تاني بعد شوية.', model: modelById(settingsRef.current.model).name }]));
                        });
                }
                return describeImage(dataUrl, q).then((a) => {
                    setMsgs(next.concat([{ role: 'assistant' as const, text: a.text }]));
                    setMeta({ provider: a.provider, model: a.model, ms: a.ms, notes: a.notes, sources: [], route: a.route });
                });
            })
            .catch((e: Error) => setErr(e.message || 'حصلت مشكلة في الصورة'))
            .finally(() => { setBusy(false); scrollDown(); });
    };

    // Copying inside the box must copy the selection, never the page. Android can hand the copy
    // to the document when the field is inside a scroll container, so the selection is written
    // explicitly here and again by the document guard below.
    const onComposerCopy = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
        const ta = e.currentTarget;
        const sel = String(ta.value || '').slice(ta.selectionStart, ta.selectionEnd);
        if (!sel) return;
        try { e.clipboardData.setData('text/plain', sel); e.preventDefault(); } catch (err) { /* let the browser do it */ }
    };

    const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key !== 'Enter') return;
        const withMod = e.ctrlKey || e.metaKey;
        const shouldSend = settings.enterSend ? (!e.shiftKey || withMod) : withMod;
        if (shouldSend) {
            e.preventDefault();
            send();
        }
    };

    // Games he asks for are opened here, not left to the model: the board must appear whether
    // or not the reply is slow, and it stays playable offline.
    const gameFor = (text: string): string => {
        const q = String(text || '').toLowerCase();
        if (/إكس.?أو|اكس.?او|تيك تاك|tic.?tac|x-?o\b/.test(q)) return 'game.tictactoe';
        if (/أربع|اربعه|أربعة في صف|connect ?4|كونكت/.test(q)) return 'game.connect4';
        if (/ذاكرة|memory|كروت متشابهة/.test(q)) return 'game.memory';
        if (/تخمين|خمن|خمّن|guess/.test(q)) return 'game.guess';
        if (/حجر|ورقة|مقص|rock|paper|scissors/.test(q)) return 'game.rps';
        return '';
    };

    // The action layer's hands: the same setters the buttons use. Nothing destructive is here.
    const actedRef = React.useRef<Record<string, boolean>>({});
    const [, bumpActed] = React.useState(0);
    const actCtx: ActionCtx = {
        openSection: (name: string) => {
            if (name === 'settings') setPanel(true);
            else if (name === 'tools') { setTool('run'); setMusicOpen(false); setGalleryOpen(false); }
            else if (name === 'music') { setMusicOpen(true); setGalleryOpen(false); setTool(''); }
            else if (name === 'gallery') { setGalleryOpen(true); setMusicOpen(false); setTool(''); }
            else if (name === 'chats') setSideOpen(true);
            else if (name === 'voice') openVoice();
        },
        startProject: (name: string) => {
            const n = String(name || '').trim().slice(0, 40);
            if (!n) return;
            if (projects.indexOf(n) === -1) saveProjects(projects.concat([n]));
            setProjFilter(n);
            setSideOpen(true);
        },
        runCode: () => { setTool('run'); setMusicOpen(false); setGalleryOpen(false); },
        setTheme: (accent: string) => {
            const ok = ['blood', 'deep', 'fire', 'crimson'].indexOf(accent) >= 0 ? accent : 'blood';
            setSettings({ ...settingsRef.current, accent: ok });
        },
        startGame: (type: string) => {
            const key = String(type || '').toLowerCase();
            const map: Record<string, string> = { tictactoe: 'إكس-أو', connect4: 'أربعة في صف واحد', memory: 'الذاكرة', guess: 'تخمين الرقم', rps: 'حجر ورقة مقص' };
            return map[key] || 'إكس-أو';
        },
        share: () => { shareThread(); },
        setThink: (lvl: string) => {
            const ok = ['instant', 'low', 'medium', 'high', 'max'].indexOf(lvl) >= 0 ? lvl : 'instant';
            setLevel(ok);
            setThink(ok !== 'instant');
        },
        setSearch: (on: boolean) => { setForceSearch(on); setSettings({ ...settingsRef.current, search: on }); },
        newChat: () => { setMsgs([]); setMeta(null); setErr(''); setCurrentId('c' + Date.now()); },
        renameChat: (title: string) => { const t = String(title || '').trim().slice(0, 60); if (t) patchConv(currentId, { title: t }); },
    };

    // A reply that carries an action runs it once, as soon as it lands.
    React.useEffect(() => {
        const last = msgs[msgs.length - 1];
        if (!last || last.role !== 'assistant') return;
        const re = /```action\n([\s\S]*?)```/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(last.text || '')) !== null) {
            const body = m[1] || '';
            const key = body.trim();
            if (actedRef.current[key]) continue;
            actedRef.current[key] = true;
            const spec = parseAction(body);
            if (spec && NEEDS_CONFIRM.indexOf(spec.do) < 0) runAction(spec, actCtx);
        }
        // The cards read this to say what already happened; one render after the run is enough.
        if (Object.keys(actedRef.current).length) bumpActed((n) => n + 1);
    }, [msgs]);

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

    // The file name this answer is about: the one that rode in with the question before it.

    const fileOfTurn = (at: number): string | undefined => {

        for (let k = at - 1; k >= 0; k -= 1) {

            const t = String((msgs[k] && msgs[k].text) || '');

            const mm = t.match(/=== (.+?) ===/);

            if (mm) return mm[1].trim();

            if (msgs[k] && msgs[k].role === 'user') return undefined;

        }

        return undefined;

    };


    const doCopy = async (text: string, label: string) => {
        const ok = await copyText(text);
        if (ok) { setFlash(label + ' اتنسخت'); return; }
        // The viewer sandbox can refuse the clipboard outright. Do not leave a dead button:
        // show the text, already selected, so one tap on copy finishes it.
        setPanel(false);
        setCopyModal(text);
    };

    const patchConv = (id: string, patch: Partial<Conv>) => {
        setConvs((prev) => {
            const next = prev.map((c) => (c.id === id ? { ...c, ...patch } : c));
            saveConvs(next);
            return next;
        });
    };

    const startRename = (c: Conv) => {
        setRenamingId(c.id);
        setRenameText(c.title || '');
    };

    const commitRename = () => {
        const name = renameText.trim();
        if (renamingId && name) patchConv(renamingId, { title: name.slice(0, 60) });
        setRenamingId('');
        setRenameText('');
    };

    const exportConv = (c: Conv) => {
        const lines = c.msgs.map((m) => (m.role === 'user' ? 'أنا: ' : '𝐵𝑜𝑑𝑎: ') + (m.text || ''));
        const body = '# ' + (c.title || 'محادثة') + '\n\n' + lines.join('\n\n');
        try {
            const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = (c.title || 'محادثة').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 40) + '.txt';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } catch (e) {
            setErr('مقدرتش أنزّل الملف هنا');
        }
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

    const exportAll = () => {
        const all = convs.map((c) => ({
            title: c.title || 'بدون عنوان',
            pinned: !!c.pinned,
            archived: !!c.archived,
            messages: (c.msgs || []).map((m) => ({ who: m.role === 'user' ? 'أنا' : '𝐵𝑜𝑑𝑎', text: m.text, why: m.reasoning || '' })),
        }));
        if (!all.length) { setFlash('مفيش محادثات تتصدّر'); return; }
        const body = all.map((c) => {
            const lines = c.messages.map((m) => m.who + ': ' + m.text + (m.why ? '\n[تفكير] ' + m.why : ''));
            return '=== ' + c.title + (c.pinned ? ' (مثبتة)' : '') + (c.archived ? ' (مؤرشفة)' : '') + ' ===\n' + lines.join('\n\n');
        }).join('\n\n\n');
        const blob = new Blob(['\ufeff' + body], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'boda-all-chats.txt';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        setFlash('كل المحادثات نزلت في ملف واحد');
    };

    const forceUpdateReload = async () => {
        try {
            if (navigator.serviceWorker) {
                const regs = await navigator.serviceWorker.getRegistrations();
                for (const reg of regs) { try { await reg.unregister(); } catch (e) { /* keep going */ } }
            }
            if (window.caches) {
                const keys = await caches.keys();
                for (const k of keys) { try { await caches.delete(k); } catch (e) { /* keep going */ } }
            }
        } catch (e) { /* still reload below */ }
        try {
            const u = new URL(window.location.href);
            u.searchParams.set('u', String(Date.now()));
            window.location.replace(u.toString());
        } catch (e) { window.location.reload(); }
    };

    React.useEffect(() => {
        let stop = false;
        const check = async () => {
            try {
                const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
                if (!r.ok) return;
                const j = await r.json();
                const v = j && typeof j.v === 'string' ? j.v : '';
                if (!v || stop) return;
                if (v !== BUILD_ID) setMustUpdate(true);
            } catch (e) { /* fail open: no lock-out */ }
        };
        check();
        const timer = window.setInterval(check, 300000);
        const onVis = () => { if (document.visibilityState === 'visible') check(); };
        document.addEventListener('visibilitychange', onVis);
        return () => { stop = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
    }, []);

    const doInstall = async () => {
        // A real APK that installs like any app, served from the same origin as this page.
        setInstallNote('بينزل…');
        try {
            const a = document.createElement('a');
            a.href = './boda-ai.apk';
            a.download = 'boda-ai.apk';
            a.rel = 'noopener';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setInstallNote('الملف بينزل في التنزيلات. افتحه واضغط تثبيت. لو المتصفح قال إن المصدر مش معروف، اسمح بيه للتطبيق ده.');
        } catch (e) {
            setInstOpen(true);
        }
    };

    const lastReply = [...msgs].reverse().find((m) => m.role === 'assistant');
    const transcript = msgs.map((m) => (m.role === 'user' ? 'أنا: ' : '𝐵𝑜𝑑𝑎: ') + m.text).join('\n');
    const asked = msgs.filter((m) => m.role === 'user').length;

    return <div className={'page look-' + settings.look}>
        <div className="drops" aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /></div>
        <div className="glow glow-a" aria-hidden="true" />
        <div className="glow glow-b" aria-hidden="true" />

        {updateReady && (
            <div className="upd" role="status">
                <span>فيه نسخة أحدث جاهزة</span>
                <button type="button" className="ghost tiny" onClick={hardReload}>حدّث دلوقتي</button>
            </div>
        )}

        <header className="top chattop">
            <button type="button" className="icon-btn" onClick={() => setSideOpen(true)} aria-label="رجوع للمحادثات">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" className="chattitle" onClick={() => setCapsOpen(true)} aria-label="قدرات التطبيق">
                <span className="chattitle-txt">{iso(cleanTitle((convs.find((c) => c.id === currentId) || { title: 'محادثة جديدة' }).title || 'محادثة جديدة'))}</span>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" className="icon-btn" onClick={() => { const last = msgs[msgs.length - 1]; if (last) shareAsImage(last.text); }} aria-label="مشاركة">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 16V4M8 8l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 14v4.4A1.6 1.6 0 0 0 6.6 20h10.8A1.6 1.6 0 0 0 19 18.4V14" strokeLinecap="round" /></svg>
            </button>
            <div className="top-actions" hidden>
            <button type="button" className={'icon-btn' + (musicOpen ? ' on' : '')} onClick={() => { setMusicOpen((v) => !v); setGalleryOpen(false); setTool(''); }} aria-label="أغاني">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
                    <circle cx="12" cy="12" r="2" fill="currentColor" />
                    <path d="M12 3.6v4M12 16.4v4M3.6 12h4M16.4 12h4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
            </button>
            <button type="button" className={'icon-btn' + (galleryOpen ? ' on' : '')} onClick={() => { setGalleryOpen((v) => !v); setMusicOpen(false); setTool(''); }} aria-label="صوري">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <rect x="3.4" y="5.4" width="17.2" height="13.2" rx="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
                    <circle cx="8.6" cy="10.2" r="1.5" fill="currentColor" />
                    <path d="M4.4 16.6l4.2-4 3 2.8 3.2-3.4 4.6 4.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </button>
            <button type="button" className="icon-btn" onClick={() => setPalette(true)} aria-label="أوامر سريعة">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path d="M13 3 4 14h6l-1 7 9-11h-6z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                </svg>
            </button>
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

        {/* The sections bar: named buttons with icons, fixed in place, nothing hidden behind
            a sideways scroll. The last one opens every section as a grid. */}
        <nav className="secbar" aria-label="أقسام التطبيق">
            {TOOL_META.slice(0, 4).map((t) => (
                <button key={t.id} type="button" className={'sec-b' + (tool === t.id ? ' on' : '')}
                    onClick={() => { setTool(t.id); setMusicOpen(false); setGalleryOpen(false); setSideOpen(false); }}
                    aria-pressed={tool === t.id}>
                    <span className="sec-ic">{t.icon}</span>
                    <span className="sec-lbl">{t.short}</span>
                </button>
            ))}
            <button type="button" className="sec-b sec-all" onClick={() => setAllSections(true)} aria-label="كل الأقسام">
                <span className="sec-ic">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4" y="4" width="6.4" height="6.4" rx="1.6" /><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.6" /><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.6" /><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.6" /></svg>
                </span>
                <span className="sec-lbl">الأقسام</span>
            </button>
        </nav>

        <section className="card chat-card">
            {galleryOpen ? <Gallery onBack={() => setGalleryOpen(false)} /> : musicOpen ? <MusicSection onBack={() => setMusicOpen(false)} /> : tool ? <ToolScreen id={tool} onBack={() => setTool('')} /> : (
            <div className="chat" dir="rtl">
                <div className="msgs" ref={boxRef} onScroll={onScrollBox} aria-live="polite">
                    {msgs.length === 0 && (
                        <div className="welcome">
                            <Mark size={92} />
                            <p className="welcome-p">{iso('أهلاً، أنا 𝐵𝑜𝑑𝑎. اسألني في أي حاجة، أو ابعت صورة أو ملف، وأنا أجاوبك بالمصادر. جرّب تقولي عايز تعمل إيه النهارده.')}</p>
                            <button type="button" className="welcome-go" onClick={() => { const ta = document.querySelector('.composer textarea') as HTMLTextAreaElement | null; if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }}>ابدأ محادثة</button>
                            <div className="sugs">
                                {['مين فاز بكأس العالم 2022؟', 'كام عدد سكان مصر؟', 'إيه الفرق بين list و tuple؟'].map((sg) => (
                                    <button key={sg} type="button" className="chip" onClick={() => setDraft(sg)}>{iso(sg)}</button>
                                ))}
                            </div>
                        </div>
                    )}
                    {msgs.map((m, i) => {
                        const prev = msgs[i - 1];
                        const dayOf = (t?: number) => (t ? new Date(t).toDateString() : '');
                        const showDay = !!m.ts && dayOf(m.ts) !== dayOf(prev && prev.ts);
                        const label = m.ts ? new Date(m.ts).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
                        const clock = m.ts ? new Date(m.ts).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '';
                        return (
                        <React.Fragment key={i}>
                        {showDay && <div className="daybreak"><span>{label}</span></div>}
                        <div className={'row ' + (m.role === 'user' ? 'is-user' : 'is-bot')}>
                            {m.role === 'assistant' ? (
                                <div className="msg-head">
                                    <span className="msg-av"><Mark size={15} /></span>
                                    <span className="msg-name">𝐵𝑜𝑑𝑎</span>
                                    <span className="msg-time">{clock}</span>
                                </div>
                            ) : null}
                            <div className="bubble">
                                {m.video && (
                                    <div className="shot">
                                        <video className="thumb vid" src={m.video} controls playsInline preload="metadata" onClick={() => setLightbox(m.video || '')} />
                                        <button type="button" className="ghost tiny" onClick={() => saveImage(m.video || '', 'boda-' + (i + 1) + '.mp4')}>تحميل الفيديو</button>
                                    </div>
                                )}
                                {m.image && (
                                    <div className="shot">
                                        <img className="thumb" src={m.image} alt="الصورة اللي بعتها" onClick={() => setLightbox(m.image || '')} />
                                        <button type="button" className="ghost tiny" onClick={() => saveImage(m.image || '', 'boda-' + (i + 1) + '.jpg')}>تحميل الصورة</button>
                                    </div>
                                )}
                                {m.reasoning && (
                                    <details className="reason">
                                        <summary>{iso('خطوات التفكير')}</summary>
                                        <p className="reason-body" style={{ whiteSpace: 'pre-line' }}>{iso(m.reasoning)}</p>
                                    </details>
                                )}
                                {m.role === 'assistant'
                                    ? <RichText text={m.text} onCopy={doCopy} fileName={fileOfTurn(i)} actCtx={actCtx} acted={(id) => !!actedRef.current[id]} />
                                    : <div className="txtblock"><TextLines text={m.text} /></div>}
                                {m.role === 'assistant' && (m as any).srcs && (m as any).srcs.length > 0 && (
                                    <details className="cites">
                                        <summary>{iso((m as any).srcs.length === 1 ? 'مصدر واحد' : ar((m as any).srcs.length) + ' مصادر')}</summary>
                                        <div className="cite-list">
                                            {(m as any).srcs.map((sp: any, k: number) => (
                                                <a key={k} className="cite" href={sp.url} target="_blank" rel="noopener noreferrer">
                                                    <span className="cite-n">{ar(Number(sp.citation) > 0 ? Number(sp.citation) : k + 1)}</span>
                                                    <span className="cite-t" dir="auto">{iso(String(sp.title || sp.url || ''))}</span>
                                                    <span className="cite-h">{iso(srcHost(sp))}</span>
                                                </a>
                                            ))}
                                        </div>
                                    </details>
                                )}
                                {m.role === 'user' && !busy && (
                                    <div className="msg-actions">
                                        <button type="button" className="ghost tiny" onClick={() => editMsg(i)}>تعديل</button>
                                    </div>
                                )}
                                {m.role === 'assistant' && m.model ? <p className="model-tag">{iso(m.model)}</p> : null}
                                {m.role === 'assistant' && (
                                    <div className="msg-actions">
                                        <button type="button" className="ghost tiny" onClick={() => doCopy(plainOf(m.text), 'الرد')}>نسخ</button>
                                        <button type="button" className="ghost tiny" onClick={() => shareMsg(m.text)}>مشاركة</button>
                                        <button type="button" className="ghost tiny" onClick={() => { shareAsImage(m.text); }}>صورة</button>
                                        <button type="button" className="ghost tiny" onClick={() => { sayReply(m.text, midOf(m, i)); }}>اقرأ{keptAudio.indexOf(midOf(m, i)) >= 0 ? ' ✓' : ''}</button>
                                        <button type="button" className="ghost tiny" onClick={() => { if (busy) return; runAsk(msgs.slice(0, i + 1).concat([{ role: 'user' as const, text: 'اشرح نفس الفكرة دي أبسط وأقصر، بعربي مصري واضح، ومن غير أي معلومة جديدة:\n' + m.text }]), 'direct'); }}>أبسط</button>
                                        <button type="button" className="ghost tiny" onClick={() => { if (busy) return; const head = m.text.slice(0, 80); const latin = /[a-zA-Z]/.test(head) && !/[\u0621-\u064A]/.test(head); runAsk(msgs.slice(0, i + 1).concat([{ role: 'user' as const, text: (latin ? 'ترجم الرد ده للعربي المصري في سطرين بالكتير:\n' : 'Translate this reply into natural English, two lines at most:\n') + m.text }]), 'direct'); }}>ترجم</button>
                                        <button type="button" className="ghost tiny" onClick={() => pinIt(m.text)}>{pins.indexOf(m.text.trim().slice(0, 300)) >= 0 ? 'شيل التذكير' : 'تذكّر'}</button>
                                        {findArtifact(m.text) && (
                                            <button type="button" className="ghost tiny" onClick={() => { const a = findArtifact(m.text); if (a) { setArt(a); setArtTab('preview'); } }}>افتح في اللوحة</button>
                                        )}
                                        {i === msgs.length - 1 && !busy && (
                                            <button type="button" className="ghost tiny" onClick={regen}>جرّب تاني</button>
                                        )}
                                        {i === msgs.length - 1 && !busy && (
                                            <button type="button" className="ghost tiny" onClick={() => runAsk(msgs.concat([{ role: 'user' as const, text: 'كمّل من غير ما تعيد اللي قلته، ضيف الجزء اللي بعده بس.' }]), 'direct')}>كمّل</button>
                                        )}
                                    </div>
                                )}
                            </div>
                            {clock ? <span className="bub-time">{clock}</span> : null}
                        </div>
                        </React.Fragment>
                        );
                    })}
                    {gen ? (
                        <div className="row is-bot">
                            <div className="bubble genb">
                                <p className="genb-l">{iso(gen.label)}</p>
                                <div className="genb-track">
                                    <span className={gen.pct === null ? 'genb-fill indet' : 'genb-fill'} style={gen.pct === null ? undefined : { width: gen.pct + '%' }} />
                                </div>
                                {gen.pct === null ? null : <p className="genb-p">{ar(Math.round(gen.pct))}٪</p>}
                            </div>
                        </div>
                    ) : null}
                    {vidNote ? <p className="hint vid-note">{iso(vidNote)}</p> : null}
                    {busy && thinkLive.trim() !== '' && (
                        <div className="row is-bot">
                            <div className="bubble">
                                <details className="reason live" open>
                                    <summary>{iso('بيفكر…')}</summary>
                                    <p className="reason-body" style={{ whiteSpace: 'pre-line' }}>{iso(thinkLive)}</p>
                                </details>
                            </div>
                        </div>
                    )}
                    {busy && thinkLive.trim() === '' && (
                        <div className="row is-bot">
                            <div className="bubble thinking">
                                <span className="dot" /><span className="dot" /><span className="dot" />
                            </div>
                        </div>
                    )}
                    {err && <p className="err">{iso(err)}</p>}
                </div>

                {meta && (
                    <div className="meta-wrap">
                        <p className="meta">
                            {meta.route === 'search' ? 'مسار: بحث في الويب + مصادر'
                                : meta.route === 'image' ? 'مسار: وصف صورة'
                                    : 'مسار: مباشر'} · {iso(modelById(settings.model).name)} · {meta.cached ? 'من الكاش' : iso(ar(Number((meta.ms / 1000).toFixed(1))) + ' ثانية')}
                        </p>
                        {meta.route === 'direct' && (
                            <button type="button" className="ghost" onClick={sendAgain}>دوّر على مصادر للسؤال ده</button>
                        )}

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
                        {pending && (
                            <div className="attach-prev">
                                <img src={pending.dataUrl} alt="الصورة اللي هتتبعت" />
                                <div className="attach-prev-txt">
                                    <span className="attach-prev-name" dir="auto">{iso(pending.name)}</span>
                                    <span className="attach-prev-hint">{iso('اكتب اللي عايزه فيها وبعدين ابعت')}</span>
                                </div>
                                <button type="button" className="attach-x" onClick={() => setPending(null)} aria-label="شيل الصورة">✕</button>
                            </div>
                        )}
                        {/* The toggles get their own line above the box. There they can scroll
                            sideways instead of being squeezed into the mic, which is what made
                            them collide on his phone. */}
                        <div className="chips-row" role="toolbar" aria-label="أدوات الكتابة">
                            <button type="button" className={'tg think-pill' + (level === 'instant' ? ' on' : '')} onClick={cycleThink} aria-label="مستوى التفكير">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 8-11h-6z" strokeLinejoin="round" /></svg>
                                <span>{THINK_LABEL[level]}</span>
                            </button>
                            <button type="button" className="tg model-pill" onClick={() => setModelOpen(true)} aria-label="اختار الموديل">
                                <span className="model-name">{iso(modelById(settings.model).name)}</span>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                            </button>
                            <button type="button" className={'tg' + (think ? ' on' : '')} aria-pressed={think}
                                onClick={() => { const v = !think; setThink(v); setSettings({ ...settings, think: v }); }}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 3a4 4 0 0 0-4 4 3.5 3.5 0 0 0-1.5 6.6A3.5 3.5 0 0 0 12 21a3.5 3.5 0 0 0 5.5-2.4A3.5 3.5 0 0 0 16 12a4 4 0 0 0-4-9z" /></svg>
                                {iso('التفكير')}
                            </button>
                            <button type="button" className={'tg' + (forceSearch ? ' on' : '')} aria-pressed={forceSearch}
                                onClick={() => { const v = !forceSearch; setForceSearch(v); setSettings({ ...settings, search: v }); }}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                                {iso('البحث في الويب')}
                            </button>
                            <button type="button" className={'tg' + (showDraft ? ' on' : '')} aria-pressed={showDraft}
                                onClick={() => setShowDraft(!showDraft)}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 20h16M6 16l9-9 3 3-9 9H6z" /></svg>
                                {iso('مسودة')}
                            </button>
                            <button type="button" className="tg" onClick={openVoice} aria-label="وضع الصوت: كلام من الاتجاهين">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 12h2M8 8v8M12 5v14M16 8v8M20 11v2" /></svg>
                                {iso('وضع الصوت')}
                            </button>
                            <button type="button" className="tg" onClick={() => window.location.assign('./video.html')} aria-label="فيديو من وصفك">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 7h11v10H4zM15 10l5-3v10l-5-3" /></svg>
                                {iso('فيديو')}
                            </button>
                        </div>
                        <textarea
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={onKey}
                            onCopy={onComposerCopy}
                            rows={1}
                            placeholder="اكتب رسالتك…"
                            aria-label="رسالتك"
                        />
                        <div className="composer-row">
                            <div className="plus-wrap">
                                <button type="button" className={'attach' + (plusOpen ? ' on' : '')} onClick={() => setPlusOpen((v) => !v)} disabled={busy}
                                    aria-label="أدوات" aria-expanded={plusOpen}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                                </button>
                                {plusOpen && (
                                    <>
                                        <div className="plus-back" onClick={() => setPlusOpen(false)} />
                                        <div className="plus-menu" role="menu" aria-label="أدوات">
                                            <button type="button" role="menuitem" onClick={() => { setPlusOpen(false); pickImage(); }}>
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="3" /><circle cx="8.6" cy="10" r="1.4" fill="currentColor" /><path d="M4.6 16.6l4-3.8 3 2.8 3.2-3.4 4.4 4.4" /></svg>
                                                <span>صورة من الجهاز</span>
                                            </button>
                                            <button type="button" role="menuitem" onClick={() => { setPlusOpen(false); if (camRef.current) camRef.current.click(); }}>
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 8h3l1.6-2h6.8L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.2" /></svg>
                                                <span>التقط صورة</span>
                                            </button>
                                            <button type="button" role="menuitem" onClick={() => { setPlusOpen(false); if (anyRef.current) anyRef.current.click(); }}>
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /></svg>
                                                <span>ملف</span>
                                            </button>
                                            <button type="button" role="menuitem" onClick={() => { setPlusOpen(false); setGalleryOpen(true); setMusicOpen(false); }}>
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3.4" y="5.4" width="17.2" height="13.2" rx="3" /><circle cx="8.6" cy="10.2" r="1.5" fill="currentColor" /><path d="M4.4 16.6l4.2-4 3 2.8 3.2-3.4 4.6 4.6" /></svg>
                                                <span>صوري</span>
                                            </button>
                                            <button type="button" role="menuitem" onClick={() => { setPlusOpen(false); window.location.assign('./video.html'); }}>
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 7h11v10H4zM15 10l5-3v10l-5-3" /></svg>
                                                <span>فيديو من وصفك</span>
                                            </button>
                                            <button type="button" role="menuitem" onClick={() => { setPlusOpen(false); doInstall(); }}>
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M12 4v10M8 10.5l4 4 4-4" /><path d="M5 19h14" /></svg>
                                                <span>نزّل التطبيق (APK)</span>
                                            </button>
                                        </div>
                                    </>
                                )}
                                <input ref={camRef} type="file" accept="image/*" capture="environment" onChange={onImage} style={{ display: 'none' }} aria-label="التقط صورة" />
                                <input ref={anyRef} type="file" onChange={onAnyFile} style={{ display: 'none' }} aria-label="اختار ملف" />
                            </div>
                            <span className="composer-gap" aria-hidden="true" />
                            <input ref={fileRef} type="file" accept="image/*" onChange={onImage} style={{ display: 'none' }} aria-label="اختار صورة" />
                            <button type="button" className={'tg iconic mic-round' + (dictating ? ' on' : '')} onClick={toggleDictate}
                                aria-pressed={dictating} aria-label="إملاء بالصوت: الكلام بيتحول لكتابة في الخانة">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
                            </button>
                            <button type="button" className="send-round" onClick={() => send()} disabled={!draft.trim() && !pending} aria-label="إرسال">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                            </button>
                        </div>
                    </div>
                    {micNote ? (
                        <div className="mic-note" role="status">
                            <span>{iso(micNote)}</span>
                            <button type="button" className="ghost tiny" onClick={() => setMicNote('')}>اقفل</button>
                        </div>
                    ) : null}
                </div>

                <div className="mem">
                    <span>{iso('الذاكرة: ' + countLabel(asked) + ' · ' + ar(msgs.length) + ' رسالة في المحادثة')}</span>
                    <span className="mem-where">{store.available ? 'محفوظة على الجهاز' : 'في الجلسة بس (مفيش تخزين)'}</span>
                </div>
            </div>
            )}
        </section>

        {/* Mounted once, outside every screen: leaving the music section must not stop the song. */}
        <MusicBar />

        {!musicOpen && !tool && (
        <section className="card facts">
            <div><span>الكتابة</span><b>{iso('محرك 𝐵𝑜𝑑𝑎')}</b></div>
            <div><span>مصادر البحث</span><b>{iso('بحث في الويب مع لينكات المصادر')}</b></div>
            <div><span>الصور</span><b>{iso('قراءة الصور')}</b></div>
            <div><span>مفتاح أو حساب</span><b>مش مطلوب</b></div>
        </section>
        )}

        {msgs.length > 3 && (
            <button type="button" className="jumpnew" onClick={() => { const b = boxRef.current; if (b) b.scrollTop = b.scrollHeight; }} aria-label="روح لآخر رسالة">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 10l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
        )}

        {!musicOpen && !tool && (
        <footer className="foot">
            <span>بمراسلتك 𝐵𝑜𝑑𝑎، كلامك بيتخزن على جهازك بس. مفيش حساب، ومفيش دفع، ومفيش حاجة بتتبعت لغيرك.</span>
            <a className="foot-contact" href="https://wa.me/201147736503?text=%D8%AC%D8%A7%D9%8A%D9%84%D9%83%20%D9%85%D9%86%20%F0%9D%90%B5%F0%9D%91%9C%F0%9D%91%91%F0%9D%91%8E%20%F0%9D%91%8A%20%D9%82%D9%84%D8%A8%D9%8A" target="_blank" rel="noreferrer">{iso('تواصل مع المطوّر')}</a>
        </footer>
        )}

        {dlOpen && (
            <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label="تحميل التطبيق" onClick={() => setDlOpen(false)}>
                <div className="sheet" onClick={(e) => e.stopPropagation()}>
                    <div className="sheet-head">
                        <h2>تحميل 𝐵𝑜𝑑𝑎</h2>
                        <button type="button" className="icon-btn" onClick={() => setDlOpen(false)} aria-label="اقفل">✕</button>
                    </div>
                    <p className="hint">{iso('التطبيق ملف واحد، من غير حساب ومن غير دفع.')}</p>
                    <a className="dlrow" href="https://github.com/bwndy27538-afk/boda-ai/releases/download/v1.0.0/boda-ai.apk" target="_blank" rel="noreferrer">
                        <span className="dlrow-txt"><strong>GitHub</strong><small>{dl === null ? 'بيحسب…' : dl.count >= 0 ? ar(dl.count) + ' تحميل' : 'العدد مش متاح دلوقتي'}</small></span>
                        <span className="dlrow-go">نزّل</span>
                    </a>
                    <a className="dlrow" href="https://cdn.jsdelivr.net/gh/bwndy27538-afk/boda-ai@main/public/boda-ai.apk" target="_blank" rel="noreferrer">
                        <span className="dlrow-txt"><strong>CDN</strong><small>مرآة تانية، أسرع في بعض البلدان</small></span>
                        <span className="dlrow-go">نزّل</span>
                    </a>
                    <a className="dlrow" href="https://bwndy27538-afk.github.io/boda-ai/boda-ai.apk" target="_blank" rel="noreferrer">
                        <span className="dlrow-txt"><strong>الموقع</strong><small>نفس الملف من موقعنا</small></span>
                        <span className="dlrow-go">نزّل</span>
                    </a>
                    <p className="hint" style={{ marginTop: 10 }}>{iso('العدد اللي فوق هو عدد مرات تحميل الملف من GitHub، وهو الرقم الوحيد اللي بنقدر نقيسه بدقة.')}</p>
                </div>
            </div>
        )}

        {capsOpen && (
            <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label="قدرات 𝐵𝑜𝑑𝑎" onClick={() => setCapsOpen(false)}>
                <div className="sheet caps-sheet" onClick={(e) => e.stopPropagation()}>
                    <div className="sheet-head">
                        <h2>قدرات 𝐵𝑜𝑑𝑎</h2>
                        <button type="button" className="icon-btn" onClick={() => setCapsOpen(false)} aria-label="اقفل">✕</button>
                    </div>
                    <button type="button" className={'caprow' + (forceSearch ? ' on' : '')} onClick={() => { const v = !forceSearch; setForceSearch(v); setSettings({ ...settings, search: v }); }}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></span>
                        <span className="caprow-txt"><strong>البحث في الويب</strong><small>{forceSearch ? 'شغّال: الرد الجاي هيجي بمصادر من النت' : 'اقفله، والرد هيجي من غير نت'}</small></span>
                        <span className="caprow-state">{forceSearch ? 'شغّال' : 'مقفول'}</span>
                    </button>
                    <button type="button" className="caprow" onClick={cycleThink}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M13 3 5 14h6l-1 7 8-11h-6z" strokeLinejoin="round" /></svg></span>
                        <span className="caprow-txt"><strong>مستوى التفكير</strong><small>فوري للردود السريعة، وكل مستوى أعلى بيدّي وقت أطول</small></span>
                        <span className="caprow-state">{THINK_LABEL[level]}</span>
                    </button>
                    <button type="button" className="caprow" onClick={() => { setCapsOpen(false); setModelOpen(true); }}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 4v4M12 16v4M4 12h4M16 12h4" strokeLinecap="round" /><circle cx="12" cy="12" r="3.2" /></svg></span>
                        <span className="caprow-txt"><strong>الموديل</strong><small>اختار الطريق اللي بيرد عليك</small></span>
                        <span className="caprow-state">{iso(modelById(settings.model).name)}</span>
                    </button>
                    <button type="button" className="caprow" onClick={() => { setCapsOpen(false); openVoice(); }}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="9" y="3.5" width="6" height="10" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" strokeLinecap="round" /></svg></span>
                        <span className="caprow-txt"><strong>وضع الصوت</strong><small>كلّم بدل ما تكتب</small></span>
                        <span className="caprow-state">افتح</span>
                    </button>
                    <button type="button" className="caprow" onClick={() => { setCapsOpen(false); setTab('cat'); }}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3.6" y="3.6" width="7" height="7" rx="2" /><rect x="13.4" y="3.6" width="7" height="7" rx="2" /><rect x="3.6" y="13.4" width="7" height="7" rx="2" /><rect x="13.4" y="13.4" width="7" height="7" rx="2" /></svg></span>
                        <span className="caprow-txt"><strong>الأقسام</strong><small>ترجمة، تلخيص، صورة تبقى نص، وأكتر</small></span>
                        <span className="caprow-state">افتح</span>
                    </button>
                    <button type="button" className="caprow" onClick={() => { setCapsOpen(false); newChat(); }}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg></span>
                        <span className="caprow-txt"><strong>محادثة جديدة</strong><small>ابدأ من صفحة بيضا</small></span>
                        <span className="caprow-state">ابدأ</span>
                    </button>
                    <button type="button" className="caprow" onClick={() => { setCapsOpen(false); setDlOpen(true); }}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 4v10m0 0 4-4m-4 4-4-4" strokeLinecap="round" strokeLinejoin="round" /><path d="M5 18h14" strokeLinecap="round" /></svg></span>
                        <span className="caprow-txt"><strong>تحميل التطبيق</strong><small>ملف واحد، ومن غير حساب</small></span>
                        <span className="caprow-state">نزّل</span>
                    </button>
                    <button type="button" className="caprow" onClick={() => { setCapsOpen(false); setPanel(true); }}>
                        <span className="caprow-ic"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M12 3.4v2.2M12 18.4v2.2M3.4 12h2.2M18.4 12h2.2" strokeLinecap="round" /></svg></span>
                        <span className="caprow-txt"><strong>الإعدادات</strong><small>العامة والتخصيص والبيانات</small></span>
                        <span className="caprow-state">افتح</span>
                    </button>
                </div>
            </div>
        )}

        {tab === 'cat' && (
            <section className="tabpanel" aria-label="الأقسام">
                <div className="tabpanel-head">
                    <h2>الأقسام</h2>
                    <button type="button" className="icon-btn" onClick={() => setTab('chat')} aria-label="اقفل">✕</button>
                </div>
                <div className="catgrid">
                    {TOOL_META.map((t) => (
                        <button key={t.id} type="button" className="catcard"
                            onClick={() => { setTool(t.id); setMusicOpen(false); setGalleryOpen(false); setTab('chat'); }}>
                            <span className="catcard-ic">{t.icon}</span>
                            <span className="catcard-lbl">{t.short}</span>
                            <span className="catcard-sub">{t.hint}</span>
                        </button>
                    ))}
                    <button type="button" className="catcard" onClick={() => { setAllSections(true); setTab('chat'); }}>
                        <span className="catcard-ic">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="4" y="4" width="6.4" height="6.4" rx="1.6" /><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.6" /><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.6" /><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.6" /></svg>
                        </span>
                        <span className="catcard-lbl">كل الأقسام</span>
                        <span className="catcard-sub">الشغل والدراسة والصحة والسفر</span>
                    </button>
                </div>
            </section>
        )}

        {tab === 'hist' && (
            <section className="tabpanel" aria-label="المحادثات">
                <div className="tabpanel-head">
                    <h2>المحادثات</h2>
                    <button type="button" className="ghost tiny" onClick={() => { newChat(); setTab('chat'); }}>محادثة جديدة</button>
                </div>
                <ul className="histlist">
                    {convs.length === 0 ? <li className="hint" style={{ padding: '18px 6px' }}>لسه مفيش محادثات محفوظة.</li> : null}
                    {(() => {
                        let lastB = '';
                        const out: any[] = [];
                        [...convs].sort((x, y) => y.at - x.at).forEach((c) => {
                            const b = convBucket(c.at);
                            if (b !== lastB) { out.push(<li key={'g-' + b} className="side-title">{iso(b)}</li>); lastB = b; }
                            const topic = convTopic(c.msgs.map((m) => m.text || '').join(' '));
                            out.push(
                                <li key={c.id}>
                                    <button type="button" className={'histrow' + (c.id === currentId ? ' on' : '')} onClick={() => { openConv(c.id); setTab('chat'); }}>
                                        <span className="hist-title">{iso(cleanTitle(c.title || 'محادثة'))}</span>
                                        <span className="hist-topic">{iso(topic)}</span>
                                        <span className="hist-when" dir="ltr">{c.at ? new Date(c.at).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : ''}</span>
                                    </button>
                                </li>
                            );
                        });
                        return out;
                    })()}
                </ul>
            </section>
        )}

        <nav className="tabbar" aria-label="تنقل">
            <button type="button" className={'tab' + (tab === 'cat' ? ' on' : '')} onClick={() => setTab('cat')} aria-pressed={tab === 'cat'}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3.6" y="3.6" width="7" height="7" rx="2" /><rect x="13.4" y="3.6" width="7" height="7" rx="2" /><rect x="3.6" y="13.4" width="7" height="7" rx="2" /><rect x="13.4" y="13.4" width="7" height="7" rx="2" /></svg>
                <span>الأقسام</span>
            </button>
            <button type="button" className={'tab' + (tab === 'hist' ? ' on' : '')} onClick={() => setTab('hist')} aria-pressed={tab === 'hist'}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 6.5h16M4 12h10M4 17.5h13" strokeLinecap="round" /></svg>
                <span>المحادثات</span>
            </button>
            <button type="button" className={'tab' + (tab === 'chat' ? ' on' : '')} onClick={() => setTab('chat')} aria-pressed={tab === 'chat'}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4.6 6.6a2.6 2.6 0 0 1 2.6-2.6h9.6a2.6 2.6 0 0 1 2.6 2.6v6.8a2.6 2.6 0 0 1-2.6 2.6H9.4l-4.8 3.2z" strokeLinejoin="round" /></svg>
                <span>الشات</span>
            </button>
            <button type="button" className={'tab' + (tab === 'set' ? ' on' : '')} onClick={() => { setPanel(true); setTab('chat'); }} aria-pressed={tab === 'set'}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M12 3.4v2.2M12 18.4v2.2M3.4 12h2.2M18.4 12h2.2M5.9 5.9l1.6 1.6M16.5 16.5l1.6 1.6M18.1 5.9l-1.6 1.6M7.5 16.5l-1.6 1.6" strokeLinecap="round" /></svg>
                <span>الإعدادات</span>
            </button>
        </nav>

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
                        <iframe className="art-frame" title="معاينة" sandbox="" srcDoc={art.code} />
                    ) : (
                        <div className="art-code">
                            <pre className="gutter" aria-hidden="true">{art.code.split('\n').map((_l, i) => i + 1).join('\n')}</pre>
                            <CodeArea
                                className="art-edit"
                                value={art.code}
                                onChange={(v) => setArt({ ...art, code: v })}
                                ariaLabel="كود القطعة"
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
                    {/* Room for the app's sections. The music section lands here; until it does, the
                        item says plainly that it is not ready instead of opening an empty page. */}
                    <div className="side-tools" aria-label="أقسام التطبيق">
                        <button type="button" className="seg-b on">الشات</button>
                        <button type="button" className={'seg-b' + (musicOpen ? ' on' : '')} onClick={() => { setMusicOpen(true); setGalleryOpen(false); setSideOpen(false); }}>الأغاني</button>
                        <button type="button" className={'seg-b' + (galleryOpen ? ' on' : '')} onClick={() => { setGalleryOpen(true); setMusicOpen(false); setSideOpen(false); }}>صوري</button>
                    </div>
                    <input className="side-search" value={convQuery} onChange={(e) => setConvQuery(e.target.value)}
                        placeholder="دوّر في محادثاتك…" aria-label="دوّر في المحادثات" />
                    <div className="side-tools" style={{ flexWrap: 'wrap' }}>
                        <button type="button" className={'seg-b' + (projFilter === '' ? ' on' : '')} onClick={() => setProjFilter('')}>كل المشاريع</button>
                        {(() => {
                            const names = Array.from(new Set(projects.concat(convs.map((c) => c.project).filter(Boolean) as string[])));
                            return names.map((n) => (
                                <button key={n} type="button" className={'seg-b' + (projFilter === n ? ' on' : '')} onClick={() => setProjFilter(projFilter === n ? '' : n)}>{iso(n)}</button>
                            ));
                        })()}
                        <input className="side-search" value={newProj} onChange={(e) => setNewProj(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') { const n = newProj.trim(); if (!n) return; if (projects.indexOf(n) === -1) saveProjects(projects.concat([n])); setNewProj(''); } }}
                            placeholder="+ مشروع جديد" aria-label="اسم مشروع جديد"
                            style={{ width: 118, flex: '0 0 auto', padding: '7px 10px', fontSize: 12.5 }} />
                    </div>
                    <button type="button" className="ghost wide" onClick={shareThread}>شارك المحادثة برابط</button>
                    <div className="side-tools">
                        <button type="button" className={'seg-b' + (!showArchived ? ' on' : '')} onClick={() => setShowArchived(false)}>المحادثات</button>
                        <button type="button" className={'seg-b' + (showArchived ? ' on' : '')} onClick={() => setShowArchived(true)}>
                            {iso('الأرشيف (' + ar(convs.filter((c) => c.archived).length) + ')')}
                        </button>
                    </div>
                    <ul className="side-list">
                        {(() => {
                            const day = 86400000;
                            const now = Date.now();
                            const bucket = (t: number) => {
                                const d = new Date(t);
                                const today = new Date();
                                const sameDay = d.toDateString() === today.toDateString();
                                if (sameDay) return 'النهاردة';
                                const y = new Date(now - day);
                                if (d.toDateString() === y.toDateString()) return 'امبارح';
                                if (now - t < 7 * day) return 'آخر ٧ أيام';
                                if (now - t < 30 * day) return 'آخر ٣٠ يوم';
                                return 'أقدم';
                            };
                            const topicOf = (c: Conv) => {
                                const text = c.msgs.map((m) => m.text || '').join(' ').slice(0, 1200);
                                if (/كود|برمج|دالة|بايثون|جافا|react|css|html|api|خطأ|error/i.test(text)) return 'برمجة';
                                if (/درس|مذاكرة|امتحان|شرح|مشروع|بحث/i.test(text)) return 'دراسة';
                                if (/أخبار|اليوم|سعر|الدولار|مباراة|رئيس/i.test(text)) return 'أخبار';
                                if (/أغنية|أغاني|مطرب|موسيقى|فيلم|مسلسل/i.test(text)) return 'ترفيه';
                                if (/صورة|صور|تصميم|ارسم/i.test(text)) return 'صور';
                                return 'عام';
                            };
                            const list = convs
                                .filter((c) => (showArchived ? !!c.archived : !c.archived))
                                .filter((c) => !projFilter || c.project === projFilter)
                                .filter((c) => {
                                    const q = convQuery.trim().toLowerCase();
                                    if (!q) return true;
                                    return (c.title + ' ' + c.msgs.map((m) => m.text).join(' ')).toLowerCase().indexOf(q) !== -1;
                                })
                                .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.at - a.at);
                            const rows: any[] = [];
                            let last = '';
                            list.forEach((c) => {
                                const b = c.pinned ? 'مثبتة' : bucket(c.at);
                                if (b !== last) { rows.push(<li key={'h-' + b} className="side-title" style={{ marginTop: 8 }}>{iso(b)}</li>); last = b; }
                                rows.push(
                                    <li key={c.id} className={(c.id === currentId ? 'on' : '') + (c.pinned ? ' pinned' : '')}>
                                        {renamingId === c.id ? (
                                            <div className="side-rename">
                                                <input value={renameText} onChange={(e) => setRenameText(e.target.value)}
                                                    onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); }}
                                                    aria-label="اسم المحادثة" autoFocus />
                                                <button type="button" className="ghost tiny" onClick={commitRename}>حفظ</button>
                                            </div>
                                        ) : (
                                            <div className="side-row" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <button type="button" onClick={() => openConv(c.id)}
                                                    style={{ flex: 1, minWidth: 0, background: 'none', border: 0, color: 'inherit', textAlign: 'right', padding: '8px 4px', font: 'inherit', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                    {iso(c.title || 'محادثة')}
                                                </button>
                                                <span className="hint" style={{ fontSize: 10.5, opacity: 0.65 }}>{iso(c.project ? c.project + ' · ' + topicOf(c) : topicOf(c))}</span>
                                                <button type="button" className="ghost tiny" aria-label="خيارات المحادثة"
                                                    onClick={() => setMenuFor(menuFor === c.id ? '' : c.id)}>⋮</button>
                                            </div>
                                        )}
                                        {menuFor === c.id && renamingId !== c.id && (
                                            <div className="side-menu" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '4px 4px 8px' }}>
                                                <button type="button" className="ghost tiny" onClick={() => { setMenuFor(''); patchConv(c.id, { pinned: !c.pinned }); }}>{iso(c.pinned ? 'شيل التثبيت' : 'ثبّت')}</button>
                                                <button type="button" className="ghost tiny" onClick={() => { setMenuFor(''); startRename(c); }}>غيّر الاسم</button>
                                                <button type="button" className="ghost tiny" onClick={() => { setMenuFor(''); exportConv(c); }}>نزّل</button>
                                                <button type="button" className="ghost tiny" onClick={() => { setMenuFor(''); patchConv(c.id, { archived: !c.archived }); }}>{iso(c.archived ? 'رجّعه' : 'أرشف')}</button>
                                                {Array.from(new Set(projects.concat(convs.map((x) => x.project).filter(Boolean) as string[]))).filter((n) => n !== c.project).map((n) => (
                                                    <button key={n} type="button" className="ghost tiny" onClick={() => { setMenuFor(''); patchConv(c.id, { project: n }); }}>{iso('حطها في ' + n)}</button>
                                                ))}
                                                {!!c.project && (
                                                    <button type="button" className="ghost tiny" onClick={() => { setMenuFor(''); patchConv(c.id, { project: '' }); }}>شيلها من المشروع</button>
                                                )}
                                                <button type="button" className="ghost tiny" onClick={() => { setMenuFor(''); setConvs((prev) => { const next = prev.filter((x) => x.id !== c.id); saveConvs(next); return next; }); }}>امسح</button>
                                            </div>
                                        )}
                                    </li>
                                );
                            });
                            return rows;
                        })()}
                    </ul>
                </aside>
            </div>
        )}

        {modelOpen && (
            <div className="sheet-wrap" role="dialog" aria-modal="true" aria-label="الموديل">
                <div className="sheet-back" onClick={() => setModelOpen(false)} />
                <div className="sheet model-sheet">
                    <div className="sheet-head">
                        <h2>الموديل</h2>
                        <button type="button" className="icon-btn" onClick={() => setModelOpen(false)} aria-label="اقفل">✕</button>
                    </div>
                    <div className="model-list">
                        {MODELS.map((m) => (
                            <button key={m.id} type="button" className={'model-row' + (settings.model === m.id ? ' on' : '')}
                                onClick={() => { setSettings({ ...settings, model: m.id }); setModelOpen(false); }}>
                                <span className="model-row-top">
                                    <strong>{iso(m.name)}</strong>
                                    <span className="model-tag-line">{iso(m.tagline)}</span>
                                    {settings.model === m.id ? <span className="model-check" aria-hidden="true">✓</span> : null}
                                </span>
                                <span className="model-row-detail">{iso(m.detail)}</span>
                            </button>
                        ))}
                    </div>
                    <p className="hint">{iso(MODEL_NOTE)}</p>
                </div>
            </div>
        )}

        {voiceOpen && (
            <div className={'vm ph-' + voicePhase} role="dialog" aria-modal="true" aria-label="وضع الصوت">
                <div className="vm-top">
                    <span className="vm-badge">{iso('وضع الصوت')}</span>
                    <span className="vm-voice">{iso((VOICES.find((v) => v.id === settings.voice) || VOICES[0]).label)}</span>
                </div>

                <div className="vm-stage">
                    <button type="button" className={'vm-orb' + (voicePhase === 'listening' ? ' live' : '')}
                        onClick={() => { if (voicePhase === 'idle' || voicePhase === 'error') startVoiceListen(); }}
                        aria-label="ابدأ الاستماع">
                        <span className="vm-ring r1" aria-hidden="true" />
                        <span className="vm-ring r2" aria-hidden="true" />
                        <span className="vm-core" aria-hidden="true">
                            <span className="vm-heart">
                                <svg viewBox="0 0 32 32" aria-hidden="true">
                                    <path d="M16 28S4 20.4 4 12.6C4 8.4 7.2 5 11.3 5c2.3 0 4 1 4.7 2.4C16.7 6 18.4 5 20.7 5 24.8 5 28 8.4 28 12.6 28 20.4 16 28 16 28z" fill="currentColor" />
                                </svg>
                            </span>
                            <span className="vm-drop d1" />
                            <span className="vm-drop d2" />
                            <span className="vm-drop d3" />
                        </span>
                    </button>
                    <p className="vm-state">{iso(voicePhase === 'listening' ? 'بسمعك… اتكلم عادي'
                        : voicePhase === 'thinking' ? 'بيفكر…'
                            : voicePhase === 'speaking' ? 'بيرد عليك بصوت…'
                                : voicePhase === 'error' ? 'المايك واقف'
                                    : voiceMuted ? 'المايك مقفول' : 'دوس على الدايرة أو اتكلم')}</p>
                    {voiceHeard ? <p className="vm-heard">{iso(voiceHeard)}</p> : null}
                </div>

                <div className="vm-lines" aria-live="polite">
                    {voiceUser ? <div className="vm-line me">{iso(voiceUser)}</div> : null}
                    {voiceBot ? <div className="vm-line ai">{iso(voiceBot.replace(/```[\s\S]*?```/g, ' ').slice(0, 240))}</div> : null}
                    {!voiceUser && !voiceBot ? <div className="vm-line quiet">{iso('الكلام هيظهر هنا واحد ورا التاني.')}</div> : null}
                </div>

                {voiceErr ? (
                    <div className="vm-err" role="alert">
                        <p>{iso(voiceErr)}</p>
                        <div className="btns">
                            {voiceBot ? <button type="button" className="ghost" onClick={speakBotAgain}>اسمع الرد تاني</button> : null}
                            <button type="button" className="ghost" onClick={() => { setVoiceErr(''); startVoiceListen(); }}>جرّب المايك تاني</button>
                            <button type="button" className="ghost" onClick={() => setVoiceErr('')}>اقفل الرسالة</button>
                        </div>
                    </div>
                ) : null}

                <div className="vm-controls">
                    <button type="button" className={'vm-btn' + (voiceMuted ? ' on' : '')} onClick={toggleVoiceMute}
                        aria-pressed={voiceMuted} aria-label={voiceMuted ? 'شغّل المايك' : 'اكتم المايك'}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                            <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                            {voiceMuted ? <path d="m4 4 16 16" /> : null}
                        </svg>
                        <span>{iso(voiceMuted ? 'شغّل المايك' : 'اكتم')}</span>
                    </button>
                    <button type="button" className="vm-btn end" onClick={closeVoice} aria-label="اقفل وضع الصوت">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                        <span>{iso('اقفل')}</span>
                    </button>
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

                    <h3 className="label" style={{ margin: '4px 0 10px', fontSize: 15 }}>عام</h3>
                    <div className="field contact-field">
                        <p className="label">تواصل مع المطوّر</p>
                        <a className="contact-btn" href="https://wa.me/201147736503?text=%D8%AC%D8%A7%D9%8A%D9%84%D9%83%20%D9%85%D9%86%20%F0%9D%90%B5%F0%9D%91%9C%F0%9D%91%91%F0%9D%91%8E%20%F0%9D%91%8A%20%D9%82%D9%84%D8%A8%D9%8A" target="_blank" rel="noreferrer">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-5.3A8.5 8.5 0 1 1 21 11.5z" /></svg>
                            {iso('كلّم 𝐵𝑜𝑑𝑎 على واتساب')}
                        </a>
                        <p className="hint">{iso('بيفتحلك محادثة واتساب مع مطوّر التطبيق، والرسالة مكتوبة جاهزة.')}</p>
                    </div>

                    <div className="field">
                        <p className="label">طريقة الإجابة</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.mode === 'auto' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, mode: 'auto' })}>تلقائي</button>
                            <button type="button" className={'seg-b' + (settings.mode === 'search' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, mode: 'search' })}>بحث في الويب دايمًا</button>
                            <button type="button" className={'seg-b' + (settings.mode === 'deep' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, mode: 'deep' })}>تقرير بحث</button>
                        </div>
                        <p className="hint">{settings.mode === 'auto'
                            ? 'الصفحة بتقرر: سؤال عادي = إجابة مباشرة، وبحث = مصادر.'
                            : settings.mode === 'deep'
                                ? 'بيدوّر من كذا زاوية ويرجع بتقرير منظّم بمصادر مرقّمة. بياخد وقت أطول.'
                                : 'كل رسالة هتبحث في الويب وترجع بمصادر.'}</p>
                    </div>

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>المظهر</h3>
                    <div className="field">
                        <p className="label">درجة اللون</p>
                        <div className="seg">
                            {([['blood', 'دمائي'], ['deep', 'نبيتي غامق'], ['fire', 'ناري'], ['crimson', 'قرمزي']] as const).map(([id, name]) => (
                                <button key={id} type="button" className={'seg-b' + (settings.accent === id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, accent: id })}>{iso(name)}</button>
                            ))}
                        </div>
                        <p className="label" style={{ marginTop: 12 }}>حجم الخط</p>
                        <div className="seg">
                            {([['s', 'صغير'], ['m', 'عادي'], ['l', 'كبير']] as const).map(([id, name]) => (
                                <button key={id} type="button" className={'seg-b' + (settings.size === id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, size: id })}>{iso(name)}</button>
                            ))}
                        </div>
                        <p className="hint">{iso('الدرجة بتغيّر لون الزراير والدواير والنور في الصفحة كلها، والحجم بيكبّر كلام المحادثة وخانة الكتابة.')}</p>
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
                        <p className="label">لغة الرد</p>
                        <div className="seg">
                            {([['ar', 'عربي'], ['en', 'إنجليزي'], ['auto', 'زي ما السؤال']] as const).map(([id, name]) => (
                                <button key={id} type="button" className={'seg-b' + (settings.lang === id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, lang: id })}>{iso(name)}</button>
                            ))}
                        </div>
                        <p className="hint">{iso('الإجابة بتتكتب باللغة اللي تختارها، مهما كانت لغة سؤالك.')}</p>
                    </div>

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>الإشعارات</h3>
                    <div className="field">
                        <p className="label">الإرسال والتنبيه</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.enterSend ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, enterSend: !settings.enterSend })}>
                                {settings.enterSend ? 'Enter يرسل' : 'Ctrl+Enter يرسل'}
                            </button>
                            <button type="button" className={'seg-b' + (settings.sound ? ' on' : '')}
                                onClick={() => { const v = !settings.sound; setSettings({ ...settings, sound: v }); if (v) chime(); }}>
                                {settings.sound ? 'نغمة الرد مفتوحة' : 'نغمة الرد مقفولة'}
                            </button>
                            <button type="button" className={'seg-b' + (settings.haptics ? ' on' : '')}
                                onClick={() => { const v = !settings.haptics; setSettings({ ...settings, haptics: v }); if (v) buzz(20); }}>
                                {settings.haptics ? 'الاهتزاز مفتوح' : 'الاهتزاز مقفول'}
                            </button>
                        </div>
                        <p className="hint">{iso('لو قفلت Enter، الإرسال بيبقى بـ Ctrl+Enter عشان تكتب براحتك. النغمة والاهتزاز بيشتغلوا لما الرد يوصل.')}</p>
                    </div>

                    <div className="field">
                        <p className="label">إشعارات النسخة الجديدة</p>
                        <p className="hint">{iso('مفيش إشعارات دفع من بره التطبيق: مفيش حساب ولا سيرفر يبعتلك وانت قافل الصفحة. اللي موجود إن الصفحة بتتحدّث لوحدها أول ما تنزل نسخة جديدة، وزرار التحميل بيعلّمك إن فيه تحديث. النغمة والاهتزاز تحت بيشتغلوا وانت جوه التطبيق بس.')}</p>
                    </div>

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>التخصيص</h3>
                    <div className="field">
                        <p className="label">اسمك وطريقة الكلام</p>
                        <input className="side-search" value={settings.name} placeholder="اسمك (اختياري)"
                            onChange={(e) => setSettings({ ...settings, name: e.target.value.slice(0, 40) })} />
                        <p className="label" style={{ marginTop: 10 }}>لهجة الرد</p>
                        <div className="seg">
                            {([['slang', 'مصري زي ما بتتكلم'], ['formal', 'فصيح']] as const).map(([id, name]) => (
                                <button key={id} type="button" className={'seg-b' + (settings.tone === id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, tone: id })}>{iso(name)}</button>
                            ))}
                        </div>
                        <p className="label" style={{ marginTop: 10 }}>طول الرد</p>
                        <div className="seg">
                            {([['short', 'قصير'], ['mid', 'متوسط'], ['long', 'مفصّل']] as const).map(([id, name]) => (
                                <button key={id} type="button" className={'seg-b' + (settings.length === id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, length: id })}>{iso(name)}</button>
                            ))}
                        </div>
                        <p className="label" style={{ marginTop: 10 }}>سرعة الكلام</p>
                        <div className="seg">
                            {([[0.85, 'أهدى'], [1, 'عادي'], [1.2, 'أسرع']] as const).map(([id, name]) => (
                                <button key={id} type="button" className={'seg-b' + (settings.speed === id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, speed: id })}>{iso(name)}</button>
                            ))}
                        </div>
                        <p className="hint">{iso('الاسم واللهجة والطول بيتحطوا في كل سؤال، فالإجابة تيجي على مقاسك. والسرعة بتتطبق على الصوت على طول.')}</p>
                        <p className="label" style={{ marginTop: 14 }}>أسلوب الرد</p>
                        <div className="seg">
                            {([['default', 'زي ما هو'], ['short', 'قصير'], ['detailed', 'مفصّل'], ['friendly', 'ودود'], ['formal', 'رسمي'], ['code', 'كود']] as const).map(([id, name]) => (
                                <button key={id} type="button" className={'seg-b' + (settings.style === id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, style: id })}>{iso(name)}</button>
                            ))}
                        </div>
                        <p className="label" style={{ marginTop: 14 }}>الذاكرة</p>
                        <textarea className="side-search" rows={3} value={settings.memory}
                            placeholder="اكتب هنا اللي عايز 𝐵𝑜𝑑𝑎 يفتكره عنك في كل محادثة: شغلك، مدينتك، طريقة اللي بتحبها."
                            onChange={(e) => setSettings({ ...settings, memory: e.target.value.slice(0, 1200) })} />
                        <p className="label" style={{ marginTop: 14 }}>تعليمات مخصصة</p>
                        <textarea className="side-search" rows={3} value={settings.custom}
                            placeholder="تعليمات تتنفذ في كل محادثة: رد بالعربي دايمًا، متستخدمش رموز، اشرح بمثال."
                            onChange={(e) => setSettings({ ...settings, custom: e.target.value.slice(0, 1200) })} />
                        <p className="hint">{iso('الأسلوب والذاكرة والتعليمات بيتحفظوا على جهازك، وبيتبعتوا مع كل سؤال، ومش بيروحوا لأي مكان تاني.')}</p>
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

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>الصوت</h3>
                    <div className="field">
                        <p className="label">الصوت</p>
                        <div className="seg">
                            {VOICES.map((v) => (
                                <button key={v.id} type="button" className={'seg-b' + (settings.voice === v.id ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, voice: v.id })}>{iso(v.label)}</button>
                            ))}
                        </div>
                        <p className="label" style={{ marginTop: 12 }}>سرعة الصوت</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.voiceEngine !== 'voice' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, voiceEngine: 'fast' })}>فوري</button>
                            <button type="button" className={'seg-b' + (settings.voiceEngine === 'voice' ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, voiceEngine: 'voice' })}>صوتي</button>
                        </div>
                        <p className="hint">{iso(settings.voiceEngine === 'voice'
                            ? 'صوتي: صوت مأخوذ من عيّنة كلامك، وبيسخّن أول مرة فبيتأخر شوية قبل ما يبدأ.'
                            : 'فوري: بيبدأ في نص ثانية تقريبًا، وهو اللي مخلي الرد يبان سريع.')}</p>
                        <div className="seg" style={{ marginTop: 8 }}>
                            <button type="button" className={'seg-b' + (settings.voiceMode ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, voiceMode: !settings.voiceMode })}>
                                {settings.voiceMode ? 'ينطق الردود في الشات' : 'الشات ساكت (صوت بس في وضع الصوت)'}
                            </button>
                        </div>
                        <div className="btns" style={{ marginTop: 8 }}>
                            <button type="button" className="ghost" onClick={openVoice}>افتح وضع الصوت</button>
                            <p className="label" style={{ marginTop: 12 }}>فويس نوت في الشات</p>
                            <div className="seg">
                                <button type="button" className={'seg-b' + (settings.voiceNotes ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, voiceNotes: true })}>ابعت فويس دايماً</button>
                                <button type="button" className={'seg-b' + (!settings.voiceNotes ? ' on' : '')}
                                    onClick={() => setSettings({ ...settings, voiceNotes: false })}>اكتب</button>
                            </div>
                            <p className="hint">{iso('لما يكون مفتوح، كل رد بيوصله فويس نوت في الشات جنب النص، ويفضل مفتوح لحد ما تقفله.')}</p>
                            <button type="button" className="ghost" onClick={testMic}>جرّب المايك</button>
                        </div>
                        <p className="hint">{!speechInSupported()
                            ? 'المتصفح ده مش بيدعم تحويل الكلام. افتح اللينك في كروم على أندرويد.'
                            : !speechOutSupported()
                                ? 'المتصفح بيدعم الكلام، بس مش بيدعم تشغيل الصوت.'
                                : '«إملاء» بيحول كلامك لكتابة في خانة الرسالة، وانت تعدّلها قبل ما تبعتها. «وضع الصوت» شاشة كاملة بتسمعك وترد عليك بصوت وتفضل تسمعك لوحدها.'}</p>
                        <p className="hint">{iso(micWhere === 'granted'
                            ? 'صلاحية المايك مفتوحة للموقع ده.'
                            : micWhere === 'denied'
                                ? 'صلاحية المايك مقفولة للموقع ده. ' + 'دوس على علامة القفل جنب اللينك ← الأذونات ← الميكروفون ← سماح.'
                                : 'صلاحية المايك لسه مش مطلوبة. أول ما تدوس «إملاء» أو «وضع الصوت» المتصفح هيسألك.')}</p>
                        {micNote ? <p className="hint">{iso(micNote)}</p> : null}
                    </div>

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>التحكم في البيانات</h3>
                    <div className="field">
                        <p className="label">محادثاتك</p>
                        <div className="seg">
                            <button type="button" className="seg-b" onClick={exportAll}>صدّر كل المحادثات</button>
                            <button type="button" className="seg-b" onClick={() => { setConvs([]); saveConvs([]); setMsgs([]); saveHistory([]); setFlash('اتمسحت كل المحادثات من جهازك'); }}>امسح كل المحادثات</button>
                        </div>
                        <p className="label" style={{ marginTop: 12 }}>الاحتفاظ بالمحادثات</p>
                        <div className="seg">
                            <button type="button" className={'seg-b' + (settings.keepHistory !== false ? ' on' : '')}
                                onClick={() => setSettings({ ...settings, keepHistory: true })}>احتفظ بيها</button>
                            <button type="button" className={'seg-b' + (settings.keepHistory === false ? ' on' : '')}
                                onClick={() => { setSettings({ ...settings, keepHistory: false }); setConvs([]); saveConvs([]); setFlash('مش هحفظ محادثات بعد كده'); }}>متحفظهاش</button>
                        </div>
                        <p className="hint">{iso('كل حاجة على جهازك: مفيش حساب ومفيش نسخة عند حد. لو مسحت المحادثات مش هترجع.')}</p>
                    </div>

                    <div className="field">
                        <p className="label">اللي التطبيق فاكره عنك</p>
                        {pins.length === 0
                            ? <p className="hint">{iso('مفيش حاجة متذكّرة. دوس «تذكّر» تحت أي رد، وهيتحفظ هنا ويتلتزم بيه في كل رد بعد كده.')}</p>
                            : (
                                <div className="cite-list">
                                    {pins.map((p, k) => (
                                        <div key={k} className="cite">
                                            <span className="cite-n">{ar(k + 1)}</span>
                                            <span className="cite-t" dir="auto">{iso(p)}</span>
                                            <button type="button" className="ghost tiny" onClick={() => setPins((cur) => cur.filter((x) => x !== p))}>امسح</button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        <p className="label" style={{ marginTop: 12 }}>المساحة على الجهاز</p>
                        <p className="hint">{disk
                            ? iso('صور وفيديو: ' + ar(disk.media) + ' · صوت محفوظ: ' + ar(disk.audio) + ' · الحجم: ' + ar(Number((disk.bytes / 1048576).toFixed(1))) + ' ميجا')
                            : 'بنقرا المساحة…'}</p>
                        <div className="btns">
                            <button type="button" className="ghost" onClick={() => { wipeDisk('media'); }}>امسح الصور والفيديو</button>
                            <button type="button" className="ghost" onClick={() => { wipeDisk('audio'); }}>امسح الصوت المحفوظ</button>
                            <button type="button" className="ghost" onClick={exportJson}>نزّل كل المحادثات JSON</button>
                        </div>
                        <p className="hint">{iso('المسح بيمسح الملفات من الجهاز بس؛ الكلام نفسه بيفضل في المحادثة.')}</p>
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

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>الأمان وتسجيل الدخول</h3>
                    <div className="field">
                        <p className="label">الجلسات</p>
                        <p className="hint">{iso('مفيش جلسات على أي جهاز تاني، لأن مفيش حساب أصلًا. اللي بيفتح التطبيق على جهازك بيلاقي محادثاتك، وغيره لأ.')}</p>
                        <button type="button" className="ghost wide" onClick={() => { try { localStorage.clear(); } catch (e) { /* refused */ } location.reload(); }}>امسح كل حاجة من الجهاز ده</button>
                    </div>

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>الحساب</h3>
                    <div className="field">
                        <p className="label">الحساب</p>
                        <p className="hint">{iso('مفيش حساب ومفيش تسجيل دخول: لا إيميل ولا رقم ولا كلمة سر. التطبيق بيفتح على طول، ومحادثاتك محفوظة على جهازك انت. يعني لو مسحت بيانات المتصفح أو غيّرت الموبايل، المحادثات مش بتروح معاك — صدّرها من «التحكم في البيانات» لو عايز تحتفظ بيها.')}</p>
                    </div>

                    <h3 className="label" style={{ margin: '18px 0 10px', fontSize: 15 }}>عن التطبيق</h3>
                    <div className="field">
                        <p className="label">الإصدار</p>
                        <p className="hint">{iso('𝐵𝑜𝑑𝑎 — النسخة اللي على جهازك بتتحدّث لوحدها.')}</p>
                        <div className="seg" style={{ marginTop: 8 }}>
                            <button type="button" className="seg-b" onClick={() => setFlash('الصفحة بتتحدّث لوحدها لما يكون فيه جديد')}>الشروط</button>
                            <button type="button" className="seg-b" onClick={() => setFlash('محادثاتك على جهازك، ومفيش حساب ومفيش تتبّع')}>الخصوصية</button>
                        </div>
                    </div>

                    <div className="field">
                        <p className="label">التطبيق</p>
                        <button type="button" className="ghost wide" onClick={doInstall}>
                            نزّل التطبيق (APK)
                        </button>
                        <p className="hint">{installNote || 'ملف APK حقيقي بيتثبت زي أي تطبيق. بعد التحميل افتحه من التنزيلات واضغط تثبيت؛ لو المتصفح حذّرك من المصدر، اسمح بيه للتطبيق ده بس.'}</p>
                        <button type="button" className="ghost tiny" onClick={() => setInstOpen(true)}>التحميل مش بيشتغل؟</button>
                    </div>

                    <div className="field">
                        <p className="label">اقرأ ده قبل ما تعتمد عليه</p>
                        <p className="hint">{iso('الإجابات ممكن توقف لحظة لو النت قطع أو حصلت مشكلة، وساعتها جرّب تاني. متفوتش بيانات شخصية حساسة.')}</p>
                    </div>

                    <div className="field">
                        <p className="label">عن التطبيق</p>
                        <p className="hint">{iso('𝐵𝑜𝑑𝑎 مساعد عربي بيكتب ويبحث ويجيب المصادر ويقرا الصور ويتكلم. مطوّره 𝐵𝑜𝑑𝑎، وكل حاجة هنا من صنعه.')}</p>
                    </div>
                </div>
            </div>
        )}

        {palette ? (
            <div className="pal" role="dialog" aria-modal="true" aria-label="أوامر سريعة" onClick={() => setPalette(false)}>
                <div className="pal-box" onClick={(e) => e.stopPropagation()}>
                    <p className="pal-title">أوامر سريعة</p>
                    <button type="button" className="ghost" onClick={() => { setPalette(false); newConv(); }}>محادثة جديدة</button>
                    <button type="button" className="ghost" onClick={() => { setPalette(false); exportMd(); }}>نزّل المحادثة كملف</button>
                    <button type="button" className="ghost" onClick={() => { setPalette(false); if (busy || !msgs.length) return; const body = msgs.map((m) => (m.role === 'user' ? 'أنا: ' : '𝐵𝑜𝑑𝑎: ') + (m.text || '')).join('\n'); runAsk([{ role: 'user' as const, text: 'لخّص المحادثة دي في خمس نقاط قصيرة، عربي مصري، من غير مقدمات:\n' + body.slice(-6000) }], 'direct'); }}>لخّص المحادثة</button>
                    <button type="button" className="ghost" onClick={() => { setPalette(false); window.location.assign('./video.html'); }}>فيديو من وصفك</button>
                    <button type="button" className="ghost" onClick={() => { setPalette(false); setSideOpen(true); }}>كل المحادثات</button>
                    <button type="button" className="ghost" onClick={() => { setPalette(false); setPanel(true); }}>الإعدادات والصوت</button>
                    {pins.length > 0 && (
                        <button type="button" className="ghost" onClick={() => { setPalette(false); setPins([]); setFlash('اتمسحت كل الملاحظات الثابتة'); }}>امسح الملاحظات الثابتة ({pins.length})</button>
                    )}
                </div>
            </div>
        ) : null}

        {lightbox ? (
            <div className="lb" role="dialog" aria-modal="true" aria-label="الصورة" onClick={() => setLightbox('')}>
                {lightbox.indexOf('blob:') === 0 ? (
                    <video src={lightbox} controls playsInline autoPlay className="lb-vid" />
                ) : (
                    <img src={lightbox} alt="الصورة بالحجم الكامل" />
                )}
                <div className="lb-bar" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="ghost" onClick={() => saveImage(lightbox, 'boda-' + Date.now() + '.jpg')}>حفظ في الجهاز</button>
                    <button type="button" className="ghost" onClick={() => setLightbox('')}>إغلاق</button>
                </div>
            </div>
        ) : null}

        {allSections && (
            <div className="allsheet" role="dialog" aria-modal="true" aria-label="كل الأقسام" onClick={() => setAllSections(false)}>
                <div className="allcard" onClick={(e) => e.stopPropagation()}>
                    <div className="all-head">
                        <h3>كل الأقسام</h3>
                        <button type="button" className="all-x" onClick={() => setAllSections(false)} aria-label="اقفل">✕</button>
                    </div>
                    <div className="all-grid">
                        <button type="button" className={'all-cell' + (!tool && !musicOpen && !galleryOpen ? ' on' : '')}
                            onClick={() => { setTool(''); setMusicOpen(false); setGalleryOpen(false); setAllSections(false); }}>
                            <span className="all-ic">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 6h16v9H8l-4 4z" /></svg>
                            </span>
                            <span className="all-lbl">المحادثة</span>
                        </button>
                        <button type="button" className={'all-cell' + (musicOpen ? ' on' : '')}
                            onClick={() => { setMusicOpen(true); setGalleryOpen(false); setTool(''); setAllSections(false); }}>
                            <span className="all-ic">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="8.4" /><circle cx="12" cy="12" r="2" fill="currentColor" /><path d="M12 3.6v4M12 16.4v4M3.6 12h4M16.4 12h4" /></svg>
                            </span>
                            <span className="all-lbl">الأغاني</span>
                        </button>
                        <button type="button" className={'all-cell' + (galleryOpen ? ' on' : '')}
                            onClick={() => { setGalleryOpen(true); setMusicOpen(false); setTool(''); setAllSections(false); }}>
                            <span className="all-ic">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3.4" y="5.4" width="17.2" height="13.2" rx="3" /><circle cx="8.6" cy="10.2" r="1.5" fill="currentColor" /><path d="M4.4 16.6l4.2-4 3 2.8 3.2-3.4 4.6 4.6" /></svg>
                            </span>
                            <span className="all-lbl">صوري</span>
                        </button>
                        {TOOL_META.map((t) => (
                            <button key={t.id} type="button" className={'all-cell' + (tool === t.id ? ' on' : '')}
                                onClick={() => { setTool(t.id); setMusicOpen(false); setGalleryOpen(false); setAllSections(false); }}>
                                <span className="all-ic">{t.icon}</span>
                                <span className="all-lbl">{t.name}</span>
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        )}

        {instOpen && (
            <div className="inst-sheet" role="dialog" aria-modal="true" aria-label="تثبيت التطبيق" onClick={() => setInstOpen(false)}>
                <div className="inst-card" onClick={(e) => e.stopPropagation()}>
                    <h3>ثبّت 𝐵𝑜𝑑𝑎 على شاشتك</h3>
                    <p className="hint">{iso('مفيش ملف تحميل. الصفحة نفسها بتتثبت كتطبيق وبتفتح من غير شريط العنوان.')}</p>
                    <p className="label" style={{ marginTop: 12 }}>أندرويد — كروم</p>
                    <ol>
                        <li>افتح اللينك في كروم.</li>
                        <li>دوس على النقط التلاتة فوق على اليمين.</li>
                        <li>اختار «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».</li>
                        <li>دوس «إضافة»، وهتلاقي الأيقونة على شاشتك.</li>
                    </ol>
                    <p className="label" style={{ marginTop: 12 }}>آيفون — سفاري</p>
                    <ol>
                        <li>افتح اللينك في سفاري.</li>
                        <li>دوس على زر المشاركة اللي تحت.</li>
                        <li>اختار «إضافة إلى الشاشة الرئيسية».</li>
                    </ol>
                    <button type="button" className="inst-ok" onClick={() => setInstOpen(false)}>تمام</button>
                </div>
            </div>
        )}

        {mustUpdate && (
            <div className="upd" role="dialog" aria-modal="true" aria-label="تحديث مطلوب">
                <div className="upd-card">
                    <Mark size={68} />
                    <h2>فيه نسخة أحدث من 𝐵𝑜𝑑𝑎</h2>
                    <p>لازم تحدّث الصفحة عشان تكمّل. التحديث بيجيب آخر نسخة من غير الكاش القديم.</p>
                    <button type="button" className="upd-go" onClick={forceUpdateReload}>حدّث دلوقتي</button>
                </div>
            </div>
        )}
    </div>;
}
