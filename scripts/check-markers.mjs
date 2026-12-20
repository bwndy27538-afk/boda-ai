// Build guard: a reply must never reach the screen with a raw marker in it. If the splitter stops
// turning a marker (fenced or bare) into a widget, this fails the build instead of shipping.
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = mkdtempSync(join(tmpdir(), 'markers-'));
execFileSync('npx', ['tsc', 'src/app/markup.ts', '--module', 'esnext', '--target', 'es2020', '--moduleResolution', 'bundler', '--outDir', out], { stdio: 'inherit' });
const { partsOf, wordsOf } = await import(pathToFileURL(join(out, 'markup.js')).href);

const cases = [
    { name: 'fenced copy box', input: '```copy:كابشن\nقهوة الصبح عادة.\n```' },
    { name: 'bare marker', input: 'اتفضل:\ncopy:كابشن انستجرام\nقهوة الصبح عادة مش مشروب.\n\nوبعده كلام.' },
    { name: 'bare marker after a colon line', input: 'وبعده: copy:رسالة\nصباح الخير\n' },
    { name: 'two bare markers in a row', input: 'copy:أ\nنص أول\ncopy:ب\nنص تاني' },
    { name: 'four backticks', input: '````copy:كود\nنص\n````' },
    { name: 'label and words on one line', input: 'copy:كابشن انستجرام قهوة الصبح عادة مش مشروب، هي بداية يومك الصغير.' },
    { name: 'bare marker with no body at all', input: 'copy:كابشن', noBox: true },
];

let bad = 0;
for (const c of cases) {
    const parts = partsOf(c.input);
    const boxes = parts.filter((p) => p.code !== undefined && String(p.lang).split(':')[0] === 'copy');
    const visible = parts.filter((p) => p.text !== undefined).map((p) => p.text).join(' ');
    const leak = /copy\s*:/i.test(visible) || /copy\s*:/i.test(wordsOf(c.input));
    const emptyBody = boxes.some((b) => !String(b.code || '').trim());
    const want = c.noBox ? 0 : 1;
    if (boxes.length < want || leak || emptyBody) {
        bad += 1;
        console.error('FAIL ' + c.name + ' boxes=' + boxes.length + ' leak=' + leak + ' emptyBody=' + emptyBody + ' visible=' + JSON.stringify(visible.slice(0, 80)));
    } else {
        console.log('ok   ' + c.name + ' -> ' + boxes.length + ' box(es), labels ' + JSON.stringify(boxes.map((b) => b.label)));
    }
}
if (bad) {
    console.error('\n' + bad + ' marker case(s) would show raw syntax to the user. Build stopped.');
    process.exit(1);
}
console.log('\nall marker cases render as widgets');
