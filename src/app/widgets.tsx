// Widget blocks: the assistant can put a live component inside the chat instead of a wall of
// text. The block is a fenced ```widget fence carrying JSON with a version and a type; anything
// unknown falls back to the JSON itself, so a bad or future widget never loses content.
import React from 'react';
import { copyPart, isolateArabicInCode } from './markup';
import { Highlighted } from './highlight';
import { GAMES } from './registry';

export type WidgetSpec = { v: number; type: string; id?: string; state?: any };

export const WIDGET_LANG = 'widget';
export const SCHEMA_VERSION = 1;

export function parseWidget(body: string): WidgetSpec | null {
    try {
        const raw = JSON.parse(String(body || '').trim());
        if (!raw || typeof raw.type !== 'string') return null;
        return { v: Number(raw.v) || SCHEMA_VERSION, type: raw.type, id: typeof raw.id === 'string' ? raw.id : '', state: raw.state || {} };
    } catch (e) {
        return null;
    }
}

export function WidgetBlock({ spec, fallback }: { spec: WidgetSpec | null; fallback: string }) {
    if (!spec) {
        return (
            <div className="widget widget-raw">
                <div className="widget-head">ودجت غير مفهوم — دي بياناته زي ما هي</div>
                <pre className="widget-json" dir="ltr">{fallback}</pre>
            </div>
        );
    }
    const Game = GAMES[spec.type];
    if (!Game) {
        return (
            <div className="widget widget-raw">
                <div className="widget-head">{'نوع مش معروف: ' + spec.type}</div>
                <pre className="widget-json" dir="ltr">{fallback}</pre>
            </div>
        );
    }
    return (
        <div className="widget" data-widget={spec.type} data-widget-id={spec.id || ''}>
            <Game state={spec.state} />
        </div>
    );
}

// A short block the assistant can emit to start a game, kept here so the prompt and the renderer
// agree on one shape.
export function widgetFence(spec: WidgetSpec): string {
    return '```' + WIDGET_LANG + '\n' + JSON.stringify(spec) + '\n```';
}

// ---------- copy boxes: authored text he will carry somewhere else ----------
// A box is its own part, not a code block: no syntax colouring, a label saying what it is, and a
// button that copies exactly its own text. One reply can carry several.
export type CopyPart = { label: string; body: string };

export function parseCopyBlock(lang: string, body: string): CopyPart {
    return copyPart(lang, body);
}

// What the whole-message copy button should produce: the words, without the fence markers or the
// widget payloads.
export function plainOf(text: string): string {
    return String(text || '')
        .replace(/```widget\n[\s\S]*?```/g, '')
        .replace(/```copy[^\n]*\n([\s\S]*?)```/g, '$1')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

// A copy box that behaves like a real tool: what it is, how long it is, and a button that says
// it copied.
export function CopyBox({ label, body, onCopy, code }: { label: string; body: string; onCopy: (t: string, l: string) => void; code?: boolean }) {
    const [done, setDone] = React.useState(false);
    React.useEffect(() => {
        if (!done) return;
        const t = window.setTimeout(() => setDone(false), 1800);
        return () => window.clearTimeout(t);
    }, [done]);
    const chars = String(body || '').length;
    return (
        <div className="copybox">
            <div className="copybox-head">
                <span className="copybox-label">{label}</span>
                <span className="copybox-count">{chars.toLocaleString('en-US') + ' حرف'}</span>
                <button type="button" className={'ghost tiny' + (done ? ' on' : '')}
                    onClick={() => { onCopy(body, label); setDone(true); }}>
                    {done ? 'اتنسخ ✓' : 'نسخ'}
                </button>
            </div>
            {code ? (
                <div className="copybox-body copybox-code" dir="ltr"><pre><code><Highlighted code={isolateArabicInCode(body)} /></code></pre></div>
            ) : (
                <div className="copybox-body" dir="auto">{body}</div>
            )}
        </div>
    );
}
