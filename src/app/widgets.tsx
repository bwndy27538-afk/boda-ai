// Widget blocks: the assistant can put a live component inside the chat instead of a wall of
// text. The block is a fenced ```widget fence carrying JSON with a version and a type; anything
// unknown falls back to the JSON itself, so a bad or future widget never loses content.
import React from 'react';
import { GAMES } from './games/registry';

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
