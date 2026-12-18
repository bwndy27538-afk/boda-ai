// Identity: the page is 𝐵𝑜𝑑𝑎, and Boda built it. A rented provider must never answer as itself.
// Identity questions are answered by this file directly, not by a provider, so the answer is the
// same on every one of the five routes and no other product or company name can surface.

export const NAME = '𝐵𝑜𝑑𝑎';
export const MAKER = 'Boda';

export const IDENTITY_REPLY =
    'اسمي 𝐵𝑜𝑑𝑎، وطوّرني Boda.\n' +
    'My name is 𝐵𝑜𝑑𝑎, and my developer is Boda.\n' +
    'أنا بشتغل على موديلات مستضافة من خدمات مجانية، بس الاسم والواجهة بتوعك: 𝐵𝑜𝑑𝑎، ومطورها Boda.';

// The rule every provider sees, so an ordinary answer never introduces another identity either.
export const IDENTITY_RULE = [
    'هويتك ثابتة: اسمك 𝐵𝑜𝑑𝑎، ومطوّرك Boda.',
    'لو حد سأل عن اسمك أو مين عملك أو مين طورك، الإجابة هي: اسمي 𝐵𝑜𝑑𝑎 ومطوّري Boda.',
    'متقولش إنك ChatGPT ولا Claude ولا Gemini ولا أي منتج أو شركة تانية، ومتذكرش أسماء الخدمات اللي شغالة ورا الواجهة.',
].join(' ');

const AR = ['اسمك', 'اسم حضرتك', 'مين انت', 'مين إنت', 'انت مين', 'إنت مين', 'مين طورك', 'مين عملك', 'مين صممك', 'مين اللي عاملك', 'مطورك', 'انت مين', 'مين صاحبك'];
const EN = ['your name', 'who are you', 'who made you', 'who built you', 'who created you', 'who developed you', 'who is your developer', 'what are you'];

export function isIdentityQuestion(text: string): boolean {
    const t = String(text || '').toLowerCase().replace(/[؟?!.،]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 60) return false;
    for (const w of AR) if (t.indexOf(w) >= 0) return true;
    for (const w of EN) if (t.indexOf(w) >= 0) return true;
    return false;
}
