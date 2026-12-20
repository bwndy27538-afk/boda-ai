// Bidi isolation for Arabic pages with Latin words inside a sentence.
// Latin runs get wrapped in Unicode isolates (LRI ... PDI) so the browser lays them out
// left-to-right inside the Arabic line instead of reordering the surrounding words.
// A phrase, not a word: "Web Search" has to stay one run, otherwise each word becomes its own
// isolate and an Arabic line lays them out backwards ("Search Web").
const WORD = "[-/]*[A-Za-z0-9][A-Za-z0-9._:@/+#%&\\-]*(?:'[A-Za-z]+)?";
const LTR_RUN = new RegExp('(' + WORD + '(?:[ ]+' + WORD + ')*)', 'g');
const ARABIC = /[\u0600-\u06FF]/;

export function iso(s: unknown): string {
    const t = String(s == null ? '' : s);
    const wrapped = t.replace(LTR_RUN, '\u2066$1\u2069');
    // A string that mixes Arabic with Latin has to start as a right-to-left run, otherwise a
    // cell that begins with a Latin word lays the whole line out left-to-right and the Arabic
    // words come out in the wrong order.
    return ARABIC.test(t) ? '\u200F' + wrapped : wrapped;
}

// A whole Latin sentence inside an Arabic paragraph is laid out right-to-left and its words
// come out reversed. Each line is therefore given its own direction.
export function dirOf(text: string): 'ltr' | 'rtl' {
    const t = String(text == null ? '' : text);
    const latin = (t.match(/[A-Za-z]/g) || []).length;
    const arabic = (t.match(/[\u0600-\u06FF]/g) || []).length;
    return latin > arabic ? 'ltr' : 'rtl';
}

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function ar(n: number): string {
    return String(n).split('').map((d) => (/[0-9]/.test(d) ? AR_DIGITS[Number(d)] : d)).join('');
}

export function countLabel(n: number): string {
    if (n <= 0) return 'مفيش حاجة محفوظة لسه';
    if (n === 1) return 'سؤال واحد';
    if (n === 2) return 'سؤالين';
    if (n <= 10) return ar(n) + ' أسئلة';
    return ar(n) + ' سؤال';
}
