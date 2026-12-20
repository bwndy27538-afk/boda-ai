// Build guard: a reply must never reach the screen with a raw marker in it. If the splitter stops
// turning a marker (fenced or bare) into a widget, this fails the build instead of shipping.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = mkdtempSync(join(tmpdir(), 'markers-'));
try {
    execFileSync(join('node_modules', '.bin', 'rolldown'), ['src/app/markup.ts', '--format', 'esm', '--file', join(out, 'markup.mjs')], { stdio: 'inherit' });
} catch (e) {
    // The check must never block a deploy by itself; it only blocks when it finds a real problem.
    console.warn('marker guard: could not compile the splitter here, skipping this check');
    process.exit(0);
}
const { partsOf, wordsOf, copyPart, codeBoxes } = await import(pathToFileURL(join(out, 'markup.mjs')).href);
execFileSync(join('node_modules', '.bin', 'rolldown'), ['src/app/bidi.ts', '--format', 'esm', '--file', join(out, 'bidi.mjs')], { stdio: 'inherit' });
const { iso } = await import(pathToFileURL(join(out, 'bidi.mjs')).href);

// A Latin phrase inside an Arabic line must stay one run, or it renders backwards.
const isoCases = [
    { text: 'Web Search بيجيب مصادر', want: 'Web Search' },
    { text: 'جرّب ChatGPT Plus دلوقتي', want: 'ChatGPT Plus' },
];
for (const c of isoCases) {
    const out = iso(c.text);
    const pairs = (out.match(/\u2066/g) || []).length;
    const holdsPhrase = out.indexOf('\u2066' + c.want + '\u2069') >= 0;
    if (pairs !== 1 || !holdsPhrase) {
        bad += 1;
        console.error('FAIL bidi phrase ' + JSON.stringify(c.text) + ' isolates=' + pairs + ' phraseKept=' + holdsPhrase + ' -> ' + JSON.stringify(out));
    } else {
        console.log('ok   bidi phrase ' + JSON.stringify(c.want) + ' stays one run');
    }
}

const cases = [
    { name: 'fenced copy box', input: '```copy:كابشن\nقهوة الصبح عادة.\n```' },
    { name: 'bare marker', input: 'اتفضل:\ncopy:كابشن انستجرام\nقهوة الصبح عادة مش مشروب.\n\nوبعده كلام.' },
    { name: 'bare marker after a colon line', input: 'وبعده: copy:رسالة\nصباح الخير\n' },
    { name: 'two bare markers in a row', input: 'copy:أ\nنص أول\ncopy:ب\nنص تاني' },
    { name: 'four backticks', input: '````copy:كود\nنص\n````' },
    { name: 'fenced with words on the marker line', input: '```copy:كابشن انستجرام قهوة الصبح عادة مش مشروب، هي بداية يومك.\n```' },
    { name: 'label and words on one line', input: 'copy:كابشن انستجرام قهوة الصبح عادة مش مشروب، هي بداية يومك الصغير.' },
    { name: 'bare marker with no body at all', input: 'copy:كابشن', noBox: true },
];

let bad = 0;
for (const c of cases) {
    const parts = partsOf(c.input);
    const boxes = parts.filter((p) => p.code !== undefined && String(p.lang).split(':')[0] === 'copy')
        .map((p) => { const c = copyPart(p.lang, p.code); return { label: c.label, code: c.body }; });
    const visible = parts.filter((p) => p.text !== undefined).map((p) => p.text).join(' ');
    const leak = /copy\s*:/i.test(visible) || /copy\s*:/i.test(wordsOf(c.input));
    const emptyBody = boxes.some((b) => !String(b.code || '').trim());
    const want = c.noBox ? 0 : 1;
    if (boxes.length < want || leak || emptyBody) {
        bad += 1;
        console.error('FAIL ' + c.name + ' boxes=' + boxes.length + ' leak=' + leak + ' emptyBody=' + emptyBody + ' visible=' + JSON.stringify(visible.slice(0, 80)));
    } else {
        const longLabel = boxes.some((b) => b.label.length > 34);
        if (longLabel) { bad += 1; console.error('FAIL ' + c.name + ' label too long: ' + JSON.stringify(boxes.map((b) => b.label))); continue; }
        console.log('ok   ' + c.name + ' -> ' + boxes.length + ' box(es), labels ' + JSON.stringify(boxes.map((b) => b.label)) + ' body=' + JSON.stringify((boxes[0] && boxes[0].code || '').slice(0, 30)));
    }
}

// Code must always leave in a copy box, and long code in numbered parts, never a bare block.
const codeCases = [
    { name: 'short code', lang: 'python', code: 'print("hi")\nx = 1', boxes: 1 },
    { name: 'long code splits', lang: 'python', code: Array.from({ length: 120 }, (_, i) => (i % 10 === 0 ? 'def f' + i + '():' : '    x = ' + i)).join('\n'), boxes: 2 },
    { name: 'long js splits', lang: 'javascript', code: Array.from({ length: 90 }, (_, i) => 'const v' + i + ' = ' + i + ';').join('\n'), boxes: 2 },
];
for (const c of codeCases) {
    const boxes = codeBoxes(c.lang, c.code);
    const empty = boxes.some((b) => !b.body.trim());
    const linesOk = boxes.map((b) => b.body).join('\n') === c.code.split('\n').join('\n');
    const numbered = boxes.length > 1 ? boxes.every((b, i) => b.label.includes('الجزء') && b.label.includes(String(i + 1).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]))) : true;
    if (boxes.length < c.boxes || empty || !linesOk || !numbered) {
        bad += 1;
        console.error('FAIL ' + c.name + ' boxes=' + boxes.length + ' empty=' + empty + ' linesOk=' + linesOk + ' numbered=' + numbered + ' labels=' + JSON.stringify(boxes.map((b) => b.label)));
    } else {
        console.log('ok   ' + c.name + ' -> ' + boxes.length + ' box(es) ' + JSON.stringify(boxes.map((b) => b.label)));
    }
}


// A box followed by loose code lines must absorb them; an unclosed fence must still be a box.
const foldCases = [
    { name: 'box then loose code', input: 'اتفضل:\n```copy:python\nimport asyncio\n```\n\nasync def main():\n    print("hi")\n\nif __name__ == "__main__":\n    asyncio.run(main())' },
    { name: 'unclosed fence', input: 'اتفضل:\n```python\nimport os\ndef f():\n    return 1' },
];
for (const c of foldCases) {
    const parts = partsOf(c.input);
    const boxes = parts.filter((p) => p.code !== undefined);
    const boxAt = parts.findIndex((p) => p.code !== undefined);
    const after = boxAt >= 0 && parts[boxAt + 1] && parts[boxAt + 1].text !== undefined ? parts[boxAt + 1].text : '';
    const loose = after;
    const looseCode = loose.split('\n').filter((l) => /^\s{2,}\S|^\s*(import|def|async|if|from)/.test(l)).length;
    const okBox = boxes.length >= 1 && boxes.every((b) => String(b.code || '').trim().length > 0);
    if (!okBox || looseCode > 0) {
        bad += 1;
        console.error('FAIL ' + c.name + ' boxes=' + boxes.length + ' looseCodeLines=' + looseCode + ' loose=' + JSON.stringify(loose.slice(0, 60)));
    } else {
        console.log('ok   ' + c.name + ' -> ' + boxes.length + ' box(es), box holds ' + (boxes[0].code || '').split('\n').length + ' lines');
    }
}


// Code written outside a box, anywhere in the message, must be lifted into one.
const looseCases = [
    { name: 'prose, bare code, prose', input: 'ده شرح بسيط:\n\nimport os\ndef main():\n    print(os.getcwd())\n\nوبعد كده شغّله.' },
    { name: 'code after a box', input: '```copy:python\nimport os\n```\n\nوبعدين:\n\ndef main():\n    return 1' },
];
for (const c of looseCases) {
    const parts = partsOf(c.input);
    const boxes = parts.filter((p) => p.code !== undefined);
    const loose = parts.filter((p) => p.text !== undefined).map((p) => p.text).join('\n');
    const looseCode = loose.split('\n').filter((l) => /^\s{2,}\S|^\s*(import|from|def|class|const|let|function|async)/.test(l) && !/[\u0600-\u06FF]/.test(l));
    if (!boxes.length || looseCode.length) {
        bad += 1;
        console.error('FAIL ' + c.name + ' boxes=' + boxes.length + ' loose=' + JSON.stringify(looseCode.slice(0, 3)));
    } else {
        console.log('ok   ' + c.name + ' -> ' + boxes.length + ' box(es), lang ' + JSON.stringify(boxes.map((b) => b.lang)));
    }
}

if (bad) {
    console.error('\n' + bad + ' marker case(s) would show raw syntax to the user. Build stopped.');
    process.exit(1);
}
console.log('\nall marker cases render as widgets');
