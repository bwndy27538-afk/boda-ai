// The action layer: a reply can carry a small instruction block that opens a section, starts a
// project, runs code, changes the theme, starts a game or shares the conversation. Every action
// here is safe and reversible, and every one of them also exists as a button he can press
// himself — nothing that deletes, overwrites or publishes is reachable this way.
import React from 'react';

export type ActionId = 'open_section' | 'start_project' | 'run_code' | 'set_theme' | 'start_game' | 'share' | 'set_think' | 'set_search' | 'new_chat' | 'rename_chat';

// Anything that changes something he already has waits for his tap on the card; the rest runs.
export const NEEDS_CONFIRM: ActionId[] = ['rename_chat'];

export type ActionSpec = { v: number; do: ActionId; arg?: string };

export const ACTION_LANG = 'action';

export type ActionCtx = {
    openSection: (name: string) => void;
    startProject: (name: string) => void;
    runCode: () => void;
    setTheme: (accent: string) => void;
    startGame: (type: string) => string;
    share: () => void;
    setThink: (level: string) => void;
    setSearch: (on: boolean) => void;
    newChat: () => void;
    renameChat: (title: string) => void;
};

export function parseAction(body: string): ActionSpec | null {
    try {
        const raw = JSON.parse(String(body || '').trim());
        if (!raw || typeof raw.do !== 'string') return null;
        return { v: Number(raw.v) || 1, do: raw.do as ActionId, arg: typeof raw.arg === 'string' ? raw.arg : '' };
    } catch (e) {
        return null;
    }
}

export const ACTION_LABEL: Record<string, string> = {
    open_section: 'افتح قسم',
    start_project: 'ابدأ مشروع',
    run_code: 'شغّل كود',
    set_theme: 'غيّر اللون',
    start_game: 'ابدأ لعبة',
    share: 'شارك المحادثة',
    set_think: 'مستوى التفكير',
    set_search: 'البحث في الويب',
    new_chat: 'محادثة جديدة',
    rename_chat: 'غيّر اسم المحادثة',
};

const THEMES: Record<string, string> = { blood: 'الأحمر الأساسي', deep: 'أحمر غامق', fire: 'برتقالي ناري', crimson: 'قرمزي' };
const THINK_LEVELS: Record<string, string> = { instant: 'فوري', low: 'منخفض', medium: 'متوسط', high: 'عالي', max: 'أقصى' };
const GAMES: Record<string, string> = { tictactoe: 'إكس-أو', connect4: 'أربعة في صف واحد', memory: 'الذاكرة', guess: 'تخمين الرقم', rps: 'حجر ورقة مقص' };

const SECTIONS: Record<string, string> = {
    settings: 'الإعدادات', tools: 'الأقسام', music: 'أغاني', gallery: 'صوري', chats: 'المحادثات', voice: 'وضع الصوت',
};

export function describeAction(spec: ActionSpec): string {
    const arg = String(spec.arg || '');
    switch (spec.do) {
        case 'open_section': return 'فتح: ' + (SECTIONS[arg] || arg || 'قسم');
        case 'start_project': return 'مشروع جديد: ' + (arg || 'بدون اسم');
        case 'run_code': return 'فتح لوحة تشغيل الكود';
        case 'set_theme': return 'اللون: ' + (THEMES[arg] || 'الأحمر الأساسي');
        case 'start_game': return 'لعبة: ' + (GAMES[arg] || 'إكس-أو');
        case 'share': return 'رابط المحادثة';
        case 'set_think': return 'التفكير: ' + (THINK_LEVELS[arg] || arg || 'فوري');
        case 'set_search': return 'البحث في الويب: ' + (arg === 'off' ? 'مقفول' : 'شغّال');
        case 'new_chat': return 'محادثة جديدة';
        case 'rename_chat': return 'اسم المحادثة: ' + (arg || 'بدون اسم');
        default: return 'أمر غير معروف';
    }
}

export function runAction(spec: ActionSpec, ctx: ActionCtx): string {
    const arg = String(spec.arg || '').trim();
    switch (spec.do) {
        case 'open_section': ctx.openSection(arg || 'settings'); return describeAction(spec);
        case 'start_project': if (arg) ctx.startProject(arg); return describeAction(spec);
        case 'run_code': ctx.runCode(); return describeAction(spec);
        case 'set_theme': ctx.setTheme(arg || 'blood'); return describeAction(spec);
        case 'start_game': return 'لعبة: ' + (ctx.startGame(arg || 'tictactoe') || arg || 'إكس-أو');
        case 'share': ctx.share(); return describeAction(spec);
        case 'set_think': ctx.setThink(arg || 'instant'); return describeAction(spec);
        case 'set_search': ctx.setSearch(arg !== 'off'); return describeAction(spec);
        case 'new_chat': ctx.newChat(); return describeAction(spec);
        case 'rename_chat': if (arg) ctx.renameChat(arg); return describeAction(spec);
        default: return 'أمر غير معروف';
    }
}

// The card in the message: it says what happened, and its button does the same thing again by
// hand, so the same affordance exists whether the model asked for it or he did.
export function ActionCard({ spec, raw, ctx, done }: { spec: ActionSpec | null; raw: string; ctx: ActionCtx; done: boolean }) {
    if (!spec) {
        return (
            <div className="actcard actcard-raw">
                <span className="actcard-label">أمر غير مفهوم</span>
                <pre className="actcard-json" dir="ltr">{raw}</pre>
            </div>
        );
    }
    return (
        <div className="actcard">
            <span className="actcard-label">{done ? 'اتنفّذ' : 'جاهز'}</span>
            <span className="actcard-what">{describeAction(spec)}</span>
            <button type="button" className="ghost tiny" onClick={() => runAction(spec, ctx)}>{ACTION_LABEL[spec.do] || 'نفّذ'}</button>
        </div>
    );
}
