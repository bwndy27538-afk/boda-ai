// Conversation memory on the device. Nothing leaves the page except the messages sent to the
// model itself. The File viewer sandbox may refuse web storage (it throws SecurityError), so
// every call here degrades instead of crashing, and the page says which mode is active.
import type { Msg } from './providers';

const KEY = 'boda_chat_v1';
const MAX_TURNS = 40;

export type Store = { available: boolean; where: string };

export function probeStorage(): Store {
    try {
        const w = window as any;
        if (w.localStorage) {
            w.localStorage.setItem('boda_probe', '1');
            const ok = w.localStorage.getItem('boda_probe') === '1';
            w.localStorage.removeItem('boda_probe');
            if (ok) return { available: true, where: 'محفوظة على جهازك، وبتفضل بعد ما تقفل الصفحة' };
        }
    } catch (e) { /* sandbox refused storage */ }
    try {
        const w = window as any;
        if (w.sessionStorage) {
            w.sessionStorage.setItem('boda_probe', '1');
            const ok = w.sessionStorage.getItem('boda_probe') === '1';
            w.sessionStorage.removeItem('boda_probe');
            if (ok) return { available: true, where: 'محفوظة على جهازك لحد ما تقفل التاب' };
        }
    } catch (e) { /* sandbox refused storage */ }
    return { available: false, where: 'في الجلسة بس: الصندوق اللي اللينك بيفتح فيه بيمنع التخزين، فالرسايل بتروح مع ريفريش' };
}

function store(): any {
    try {
        const w = window as any;
        if (w.localStorage) {
            w.localStorage.setItem('boda_probe', '1');
            w.localStorage.removeItem('boda_probe');
            return w.localStorage;
        }
    } catch (e) { /* fall through */ }
    try {
        const w = window as any;
        if (w.sessionStorage) {
            w.sessionStorage.setItem('boda_probe', '1');
            w.sessionStorage.removeItem('boda_probe');
            return w.sessionStorage;
        }
    } catch (e) { /* fall through */ }
    return null;
}

export function loadHistory(): Msg[] {
    const s = store();
    if (!s) return [];
    try {
        const raw = s.getItem(KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
            .slice(-MAX_TURNS);
    } catch (e) {
        return [];
    }
}

export function saveHistory(msgs: Msg[]): void {
    const s = store();
    if (!s) return;
    try {
        // Images are never written to disk: only the text of the turn is kept.
        // A reopened conversation already carries its own marker; strip it before adding one.
        const body = (m: any) => String(m.text || '').replace(/^\[(صورة|فيديو)\]\s*/, '');
        const plain = msgs.slice(-MAX_TURNS).map((m) => ({ role: m.role, text: (m.image ? '[صورة] ' : '') + (m.video ? '[فيديو] ' : '') + body(m), vid: m.vid, imgId: m.imgId, mid: m.mid }));
        s.setItem(KEY, JSON.stringify(plain));
    } catch (e) { /* quota or refused: memory stays in the page */ }
}

export function clearHistory(): void {
    const s = store();
    if (!s) return;
    try { s.removeItem(KEY); } catch (e) { /* nothing to clear */ }
}

// ---- settings (answer mode, preferred provider) ----
const SKEY = 'boda_settings_v1';

export type Settings = {
    mode: 'auto' | 'search' | 'deep';
    preferred: string;
    think: boolean;
    search: boolean;
    look: 'blood' | 'calm';
    voice: string;
    voiceMode: boolean;
    model: string;
    accent: 'blood' | 'deep' | 'fire' | 'crimson';
    size: 's' | 'm' | 'l';
    lang: 'ar' | 'en' | 'auto';
    enterSend: boolean;
    sound: boolean;
    haptics: boolean;
    name: string;
    tone: 'slang' | 'formal';
    length: 'short' | 'mid' | 'long';
    speed: number;
    style: 'default' | 'short' | 'detailed' | 'friendly' | 'formal' | 'code';
    keepHistory: boolean;
    voiceNotes: boolean;
    voiceEngine?: 'fast' | 'voice';
    memory: string;
    custom: string;
};
export const DEFAULT_SETTINGS: Settings = {
    mode: 'auto', preferred: 'auto', think: false, search: false, look: 'blood',
    voice: 'ar-EG-SalmaNeural - ar-EG (Female)', voiceMode: false, model: 'extra',
    accent: 'blood', size: 'm', lang: 'ar', enterSend: true, sound: false, haptics: true,
    name: '', tone: 'slang', length: 'mid', speed: 1,
    style: 'default', memory: '', custom: '', keepHistory: true, voiceNotes: false, voiceEngine: 'fast',
};

export function loadSettings(): Settings {
    const s = store();
    if (!s) return { ...DEFAULT_SETTINGS };
    try {
        const raw = s.getItem(SKEY);
        if (!raw) return { ...DEFAULT_SETTINGS };
        const v = JSON.parse(raw);
        return {
            mode: v && v.mode === 'search' ? 'search' : v && v.mode === 'deep' ? 'deep' : 'auto',
            preferred: v && typeof v.preferred === 'string' ? v.preferred : 'auto',
            think: !!(v && v.think),
            search: !!(v && v.search),
            look: v && v.look === 'calm' ? 'calm' : 'blood',
            // The voice that used to be the default was the Libyan one, labelled "closest to
            // Egyptian". Salma is the real Egyptian voice, so a stored default moves to her once;
            // anyone who wants the old one can still pick it in Settings.
            voice: v && typeof v.voice === 'string' && v.voice
                ? (v.voice === 'ar-LY-ImanNeural - ar-LY (Female)' ? 'ar-EG-SalmaNeural - ar-EG (Female)' : v.voice)
                : DEFAULT_SETTINGS.voice,
            voiceMode: !!(v && v.voiceMode),
            model: v && typeof v.model === 'string' && v.model ? v.model : 'extra',
            accent: v && ['blood', 'deep', 'fire', 'crimson'].indexOf(v.accent) >= 0 ? v.accent : 'blood',
            size: v && ['s', 'm', 'l'].indexOf(v.size) >= 0 ? v.size : 'm',
            lang: v && ['ar', 'en', 'auto'].indexOf(v.lang) >= 0 ? v.lang : 'ar',
            voiceNotes: !!(v && v.voiceNotes),
            voiceEngine: v && v.voiceEngine === 'voice' ? 'voice' : 'fast',
            enterSend: v && typeof v.enterSend === 'boolean' ? v.enterSend : true,
            sound: !!(v && v.sound),
            haptics: v && typeof v.haptics === 'boolean' ? v.haptics : true,
            name: v && typeof v.name === 'string' ? v.name.slice(0, 40) : '',
            tone: v && v.tone === 'formal' ? 'formal' : 'slang',
            length: v && ['short', 'mid', 'long'].indexOf(v.length) >= 0 ? v.length : 'mid',
            speed: v && typeof v.speed === 'number' && v.speed >= 0.6 && v.speed <= 1.6 ? v.speed : 1,
        };
    } catch (e) {
        return { ...DEFAULT_SETTINGS };
    }
}

export function saveSettings(v: Settings): void {
    const s = store();
    if (!s) return;
    try { s.setItem(SKEY, JSON.stringify(v)); } catch (e) { /* not available */ }
}

// ---- saved conversations (the sidebar) ----
const CKEY = 'boda_convs_v1';
const MAX_CONVS = 30;

export type Conv = { id: string; title: string; msgs: Msg[]; at: number; pinned?: boolean; archived?: boolean; project?: string };

export function loadConvs(): Conv[] {
    const s = store();
    if (!s) return [];
    try {
        const raw = s.getItem(CKEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((c: any) => c && typeof c.id === 'string' && Array.isArray(c.msgs))
            .map((c: any) => ({ id: c.id, title: String(c.title || 'محادثة'), at: Number(c.at) || 0, msgs: c.msgs, pinned: !!c.pinned, archived: !!c.archived, project: typeof c.project === 'string' ? c.project : '' }))
            .slice(0, MAX_CONVS);
    } catch (e) {
        return [];
    }
}

export function saveConvs(list: Conv[]): void {
    const s = store();
    if (!s) return;
    try {
        const plain = list.slice(0, MAX_CONVS).map((c) => ({
            id: c.id,
            title: c.title,
            at: c.at,
            pinned: !!c.pinned,
            archived: !!c.archived,
            project: c.project || '',
            msgs: c.msgs.slice(-MAX_TURNS).map((m) => ({ role: m.role, text: (m.image ? '[صورة] ' : '') + (m.video ? '[فيديو] ' : '') + String(m.text || '').replace(/^\[(صورة|فيديو)\]\s*/, ''), vid: m.vid, imgId: m.imgId, mid: m.mid })),
        }));
        s.setItem(CKEY, JSON.stringify(plain));
    } catch (e) { /* quota or refused */ }
}
