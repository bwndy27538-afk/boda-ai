// Colouring code without a library or a CDN: a small tokenizer that runs in the page, so the
// highlighting works offline and inside the installed app. It colours keywords, strings,
// numbers, comments and function calls, and leaves everything else exactly as it was written.
import React from 'react';

export type Tok = { t: 'kw' | 'str' | 'num' | 'com' | 'fn' | 'punc' | 'plain'; v: string };

const KEYWORDS = new Set([
    'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break',
    'continue', 'new', 'class', 'extends', 'super', 'this', 'try', 'catch', 'finally', 'throw', 'typeof',
    'instanceof', 'in', 'of', 'delete', 'void', 'yield', 'async', 'await', 'import', 'export', 'from', 'default',
    'null', 'undefined', 'true', 'false', 'interface', 'type', 'enum', 'implements', 'public', 'private',
    'protected', 'readonly', 'as', 'def', 'elif', 'None', 'True', 'False', 'lambda', 'pass', 'raise', 'with',
    'print', 'self', 'and', 'or', 'not', 'is', 'fi', 'then', 'end', 'select', 'insert', 'update', 'delete',
    'where', 'group', 'order', 'by', 'join', 'on', 'values', 'into', 'create', 'table', 'set', 'and',
    'fn', 'pub', 'use', 'struct', 'impl', 'match', 'mut', 'package', 'func', 'range', 'defer', 'go', 'map',
    'string', 'int', 'float', 'bool', 'number', 'boolean', 'any', 'unknown', 'never', 'object',
]);

const isIdStart = (c: string) => /[A-Za-z_$\u0600-\u06FF]/.test(c);
const isId = (c: string) => /[A-Za-z0-9_$\u0600-\u06FF]/.test(c);

export function tokenize(code: string): Tok[] {
    const out: Tok[] = [];
    const push = (t: Tok['t'], v: string) => { if (!v) return; const last = out[out.length - 1]; if (last && last.t === t && t !== 'punc') last.v += v; else out.push({ t, v }); };
    let i = 0;
    const n = code.length;
    while (i < n) {
        const c = code[i];
        const two = code.slice(i, i + 2);
        if (two === '//') { const j = code.indexOf('\n', i); const end = j < 0 ? n : j; push('com', code.slice(i, end)); i = end; continue; }
        if (two === '/*') { const j = code.indexOf('*/', i + 2); const end = j < 0 ? n : j + 2; push('com', code.slice(i, end)); i = end; continue; }
        if (code.startsWith('<!--', i)) { const j = code.indexOf('-->', i + 4); const end = j < 0 ? n : j + 3; push('com', code.slice(i, end)); i = end; continue; }
        if (c === '#' && /(^|\n)\s*$/.test(code.slice(0, i))) { const j = code.indexOf('\n', i); const end = j < 0 ? n : j; push('com', code.slice(i, end)); i = end; continue; }
        if (c === '"' || c === "'" || c === '`') {
            let j = i + 1;
            while (j < n) {
                if (code[j] === '\\') { j += 2; continue; }
                if (code[j] === c) { j += 1; break; }
                if (c !== '`' && code[j] === '\n') break;
                j += 1;
            }
            push('str', code.slice(i, j));
            i = j;
            continue;
        }
        if (/[0-9]/.test(c) && !isId(code[i - 1] || '')) {
            let j = i;
            while (j < n && /[0-9a-fA-FxX._]/.test(code[j])) j += 1;
            push('num', code.slice(i, j));
            i = j;
            continue;
        }
        if (isIdStart(c)) {
            let j = i;
            while (j < n && isId(code[j])) j += 1;
            const word = code.slice(i, j);
            let k = j;
            while (k < n && (code[k] === ' ' || code[k] === '\t')) k += 1;
            if (KEYWORDS.has(word)) push('kw', word);
            else if (code[k] === '(') push('fn', word);
            else push('plain', word);
            i = j;
            continue;
        }
        if (/[\s]/.test(c)) { push('plain', c); i += 1; continue; }
        push('punc', c);
        i += 1;
    }
    return out;
}

export function Highlighted({ code }: { code: string }) {
    const toks = React.useMemo(() => tokenize(code), [code]);
    return <>{toks.map((tk, i) => (tk.t === 'plain' ? <React.Fragment key={i}>{tk.v}</React.Fragment> : <span key={i} className={'tk-' + tk.t}>{tk.v}</span>))}</>;
}

// An editor that shows colour: the coloured copy sits under a transparent textarea, so typing,
// selection and the caret all behave exactly like a plain field while the text reads in colour.
export function CodeArea({ value, onChange, ariaLabel, className, minHeight }: {
    value: string; onChange: (v: string) => void; ariaLabel: string; className?: string; minHeight?: number;
}) {
    const ref = React.useRef<HTMLTextAreaElement | null>(null);
    return (
        <div className={'code-edit' + (className ? ' ' + className : '')} style={minHeight ? { minHeight } : undefined}>
            <pre className="code-hl" dir="ltr" aria-hidden="true"><Highlighted code={value + '\n'} /></pre>
            <textarea
                ref={ref}
                className="code-input"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                spellCheck={false}
                dir="ltr"
                aria-label={ariaLabel}
                onScroll={(e) => {
                    const pre = e.currentTarget.parentElement?.querySelector('.code-hl');
                    if (pre) pre.scrollTop = e.currentTarget.scrollTop;
                }}
            />
        </div>
    );
}
