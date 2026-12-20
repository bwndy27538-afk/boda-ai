// Reading the files he actually sends: a PDF becomes text with its page numbers kept, a
// spreadsheet becomes a table summary the model can reason over, and a CSV becomes real columns
// and figures instead of a wall of commas. Everything happens in the page; nothing is uploaded.

function loadScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('مقدرتش أحمّل قارئ الملفات'));
        document.head.appendChild(s);
    });
}

export type Read = { text: string; note: string };

// ---------- PDF: every page, numbered, so an answer can point at صفحة ٤ ----------
export async function readPdf(f: File): Promise<Read> {
    await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
    const pdfjs = (window as any).pdfjsLib;
    if (!pdfjs) throw new Error('قارئ الـ PDF مش شغال');
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    const data = new Uint8Array(await f.arrayBuffer());
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    const pages: string[] = [];
    const total = Math.min(doc.numPages, 60);
    for (let n = 1; n <= total; n += 1) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        const line = content.items.map((it: any) => (it && typeof it.str === 'string' ? it.str : '')).join(' ').replace(/\s+/g, ' ').trim();
        pages.push('[صفحة ' + n + '] ' + line);
    }
    const body = pages.join('\n');
    const cut = body.slice(0, 60000);
    return {
        text: '=== ' + f.name + ' (PDF، ' + doc.numPages + ' صفحة) ===\n' + cut,
        note: 'الـ PDF اتقرا: ' + doc.numPages + ' صفحة' + (doc.numPages > total ? ' (أول ' + total + ' صفحة)' : ''),
    };
}

// ---------- CSV: columns, row count, and the numbers that matter ----------
function csvRows(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
        const c = text[i];
        if (quoted) {
            if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
            else if (c === '"') quoted = false;
            else cell += c;
            continue;
        }
        if (c === '"') { quoted = true; continue; }
        if (c === ',') { row.push(cell); cell = ''; continue; }
        if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
        if (c === '\r') continue;
        cell += c;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

export function readCsv(f: File, text: string): Read {
    const rows = csvRows(text);
    if (!rows.length) return { text: '=== ' + f.name + ' ===\n(فاضي)', note: 'الملف فاضي' };
    const head = rows[0].map((h) => h.trim());
    const body = rows.slice(1);
    const stats: string[] = [];
    head.forEach((name, i) => {
        const vals = body
            .map((r) => String(r[i] || '').trim())
            .filter((v) => /^-?[\d.,\s]+$/.test(v) && /\d/.test(v))
            .map((v) => Number(v.replace(/[^\d.\-]/g, '')))
            .filter((n) => Number.isFinite(n));
        if (vals.length >= Math.max(3, body.length * 0.5)) {
            const sum = vals.reduce((a, b) => a + b, 0);
            stats.push(name + ': عدد ' + vals.length + '، أقل ' + Math.min(...vals).toLocaleString('en-US') + '، أعلى ' + Math.max(...vals).toLocaleString('en-US') + '، متوسط ' + (sum / vals.length).toFixed(2));
        }
    });
    const preview = [head.join(' | ')].concat(body.slice(0, 40).map((r) => r.join(' | '))).join('\n');
    const text2 = [
        '=== ' + f.name + ' (جدول) ===',
        'الصفوف: ' + body.length + '، الأعمدة: ' + head.length,
        'الأعمدة: ' + head.join('، '),
        stats.length ? 'أرقام الأعمدة:\n' + stats.join('\n') : '',
        'أول صفوف:\n' + preview,
    ].filter(Boolean).join('\n');
    return { text: text2.slice(0, 40000), note: 'الجدول اتقرا: ' + body.length + ' صف و' + head.length + ' عمود' };
}

// ---------- XLSX: a zip of XML. Read the first sheet, keep the shared strings ----------
async function inflate(raw: Uint8Array): Promise<string> {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([raw]).stream().pipeThrough(ds);
    return await new Response(stream).text();
}

function unzipEntries(buf: Uint8Array): { name: string; data: Uint8Array }[] {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i -= 1) {
        if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('الملف مش مقروء');
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const out: { name: string; data: Uint8Array }[] = [];
    for (let k = 0; k < count; k += 1) {
        if (off + 46 > buf.length || dv.getUint32(off, true) !== 0x02014b50) break;
        const method = dv.getUint16(off + 10, true);
        const compSize = dv.getUint32(off + 20, true);
        const nameLen = dv.getUint16(off + 28, true);
        const extraLen = dv.getUint16(off + 30, true);
        const commentLen = dv.getUint16(off + 32, true);
        const local = dv.getUint32(off + 42, true);
        const name = new TextDecoder().decode(buf.subarray(off + 46, off + 46 + nameLen));
        const lNameLen = dv.getUint16(local + 26, true);
        const lExtraLen = dv.getUint16(local + 28, true);
        const start = local + 30 + lNameLen + lExtraLen;
        const data = buf.subarray(start, start + compSize);
        out.push({ name, data });
        off += 46 + nameLen + extraLen + commentLen;
        void method;
    }
    return out;
}

export async function readXlsx(f: File): Promise<Read> {
    const buf = new Uint8Array(await f.arrayBuffer());
    const entries = unzipEntries(buf);
    const find = (re: RegExp) => entries.find((e) => re.test(e.name));
    const sharedEntry = find(/^xl\/sharedStrings\.xml$/);
    const shared: string[] = [];
    if (sharedEntry) {
        const xml = await inflate(sharedEntry.data);
        for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
            const t = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('');
            shared.push(t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'));
        }
    }
    const sheet = find(/^xl\/worksheets\/sheet1\.xml$/);
    if (!sheet) throw new Error('الشيت الأول مش موجود');
    const xml = await inflate(sheet.data);
    const rows: string[][] = [];
    for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells: string[] = [];
        for (const cm of rm[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
            const attrs = cm[1];
            const body = cm[2];
            const isShared = /t="s"/.test(attrs);
            const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
            const inline = (body.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/) || [])[1];
            if (isShared && v !== undefined) cells.push(shared[Number(v)] || '');
            else if (inline !== undefined) cells.push(inline);
            else if (v !== undefined) cells.push(v);
            else cells.push('');
        }
        rows.push(cells);
        if (rows.length >= 400) break;
    }
    const clean = rows.filter((r) => r.some((x) => String(x).trim() !== ''));
    if (!clean.length) return { text: '=== ' + f.name + ' ===\n(الشيت فاضي)', note: 'الشيت فاضي' };
    const head = clean[0];
    const body = clean.slice(1);
    const out = ['=== ' + f.name + ' (شيت) ===', 'الصفوف: ' + body.length + '، الأعمدة: ' + head.length, 'الأعمدة: ' + head.join('، '), 'أول صفوف:'];
    body.slice(0, 40).forEach((r) => out.push(r.join(' | ')));
    return { text: out.join('\n').slice(0, 40000), note: 'الشيت اتقرا: ' + body.length + ' صف' };
}
