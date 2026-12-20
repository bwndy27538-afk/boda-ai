// The renderer's splitter. Models do not always wrap a marker in a fence: sometimes the marker
// arrives as a bare line of text. Either way the reply must become the widget, never visible
// syntax, so the bare form is rewritten into the fenced form before anything is parsed.
export type Part = { code?: string; lang?: string; label?: string; text?: string };

const MARKER = /^\s*copy\s*:\s*(.*?)\s*$/i;
const FENCE = /^```+/;


// A marker line can carry the label and the words together. The label is the short name in
// front; everything after it belongs to the box's content, never to its title.
export function splitLabel(raw: string): { label: string; inline: string } {
    let label = String(raw || '').trim();
    let inline = '';
    if (label.length > 28) {
        const cut = label.search(/[،,.:؛]/);
        if (cut > 0 && cut <= 28) { inline = label.slice(cut + 1).trim(); label = label.slice(0, cut).trim(); }
        else {
            const sp = label.lastIndexOf(' ', 28);
            if (sp > 0) { inline = label.slice(sp + 1).trim(); label = label.slice(0, sp).trim(); }
        }
    }
    return { label: label || 'نص جاهز', inline };
}

// A bare marker opens a box; it closes at a blank line, the next marker, a fence, or the end.
export function normalizeMarkers(input: string): string {
    const lines = String(input || '').split('\n');
    const out: string[] = [];
    let inFence = false;
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (FENCE.test(line.trim())) { inFence = !inFence; out.push(line); continue; }
        let src = line;
        let m = !inFence ? MARKER.exec(src) : null;
        if (!inFence && !m) {
            // A marker can also arrive mid-line, right after a lead-in: keep the lead-in, open the box.
            const mid = /(^|[\s:،])(copy\s*:\s*\S.*)$/i.exec(src);
            if (mid) {
                const before = src.slice(0, mid.index + (mid[1] ? mid[1].length : 0)).trim();
                if (before) out.push(before);
                m = MARKER.exec(mid[2]);
            }
        }
        if (!m) { out.push(line); continue; }
        const split = splitLabel(m[1] || 'نص جاهز');
        const label = split.label;
        const body: string[] = split.inline ? [split.inline] : [];
        let j = i + 1;
        for (; j < lines.length; j += 1) {
            const next = lines[j];
            if (next.trim() === '') break;
            if (MARKER.test(next) || FENCE.test(next.trim())) break;
            body.push(next);
        }
        if (!body.length) continue;
        out.push('```copy:' + label);
        out.push(...body);
        out.push('```');
        i = j - 1;
    }
    return out.join('\n');
}

export function partsOf(text: string): Part[] {
    const src = normalizeMarkers(text);
    const parts: Part[] = [];
    const re = /```+([^\n`]*)\n?([\s\S]*?)```+/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
        if (m.index > last) parts.push({ text: src.slice(last, m.index) });
        const rawLang = String(m[1] || '').trim();
        parts.push({ code: m[2].replace(/\n$/, ''), lang: rawLang || 'code', label: rawLang.split(':').slice(1).join(':').trim() });
        last = m.index + m[0].length;
    }
    if (last < src.length) parts.push({ text: src.slice(last) });
    return parts;
}

// The words without any marker or payload: what the whole-message copy button produces.
export function wordsOf(text: string): string {
    return String(text || '')
        .replace(/```widget\n[\s\S]*?```/g, '')
        .replace(/```copy[^\n]*\n([\s\S]*?)```/g, '$1')
        .replace(/(^|[\s:،])copy\s*:[^\n]*/gi, '$1')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

// The copy box's label and content, from either the fenced form or the bare one.
export function copyPart(lang: string, body: string): { label: string; body: string } {
    const raw = String(lang || '').split(':').slice(1).join(':').trim();
    const { label, inline } = splitLabel(raw);
    const rest = String(body || '').replace(/^\n+/, '').replace(/\s+$/, '');
    return { label, body: inline ? (rest ? inline + '\n' + rest : inline) : rest };
}

// Code is something he carries somewhere else, so it always leaves in a copy box, never as a bare
// block. Long code is split into numbered parts at a line boundary, so no part is a wall of text
// and nothing is ever cut mid-line.
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export function arNum(n: number): string {
    return String(n).split('').map((d) => AR_DIGITS[Number(d)] || d).join('');
}

const BOUNDARY = /^\s*(def |class |async def |function |export |import |from |const |let |var |@|#\s?---|'''|"""|\/\/\s?---)/;

export function splitCode(code: string, maxLines = 34, maxChars = 1600): string[] {
    const lines = String(code || '').replace(/\s+$/, '').split('\n');
    if (lines.length <= maxLines && code.length <= maxChars) return [lines.join('\n')];
    const chunks: string[][] = [];
    let cur: string[] = [];
    const size = () => cur.join('\n').length;
    const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        const over = cur.length >= maxLines || size() + line.length > maxChars;
        if (over && cur.length) {
            // Prefer a blank line or a definition as the cut, looking back a few lines.
            let cut = cur.length;
            for (let back = 1; back <= Math.min(6, cur.length - 1); back += 1) {
                const cand = cur[cur.length - back];
                if (cand.trim() === '' || BOUNDARY.test(cand)) { cut = cur.length - back + 1; break; }
            }
            const keep = cur.slice(cut);
            cur = cur.slice(0, cut);
            flush();
            cur = keep;
        }
        cur.push(line);
    }
    flush();
    // Trim blank edges so no part starts or ends with an empty line.
    return chunks.map((c) => c.join('\n').replace(/^\n+/, '').replace(/\s+$/, '')).filter((c) => c.trim() !== '');
}

export type CodeBox = { label: string; body: string };

export function codeBoxes(lang: string, code: string): CodeBox[] {
    const name = String(lang || '').trim() || 'كود';
    const chunks = splitCode(code);
    if (chunks.length <= 1) return [{ label: name, body: chunks[0] || '' }];
    return chunks.map((body, i) => ({ label: name + ' · الجزء ' + arNum(i + 1) + ' من ' + arNum(chunks.length), body }));
}

// A copy box whose label is a language is code, even when the model wrote it as copy:python
// instead of a plain fence. Several of them in one reply are one script in parts, so they get
// numbered the same way our own split does.
const CODE_LABELS = /^(python|py|js|javascript|ts|typescript|node|bash|shell|sh|zsh|terminal|cmd|powershell|html|css|scss|json|yaml|yml|sql|java|c|cpp|c\+\+|csharp|cs|go|golang|rust|php|ruby|kotlin|swift|dart|xml|regex|lua|r|matlab|perl|dockerfile|makefile|env)$/i;

export function isCodeLabel(label: string): boolean {
    return CODE_LABELS.test(String(label || '').trim());
}

export function numberCodeBoxes<T extends { label: string; body: string }>(boxes: T[]): (T & { partLabel: string; isCode: boolean })[] {
    const codeOnes = boxes.filter((b) => isCodeLabel(b.label));
    const many = codeOnes.length > 1;
    let seen = 0;
    return boxes.map((b) => {
        if (!isCodeLabel(b.label)) return { ...b, partLabel: b.label, isCode: false };
        seen += 1;
        const label = many ? b.label + ' · الجزء ' + arNum(seen) + ' من ' + arNum(codeOnes.length) : b.label;
        return { ...b, partLabel: label, isCode: true };
    });
}
