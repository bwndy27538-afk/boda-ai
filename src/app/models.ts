// Five entries in the picker, each one a real route rather than a costume.
// Honest framing, also shown on the page: these are not five different brains behind the
// glass. They are different routes and models behind one interface, and the trained one
// (Boda-0) is small and still learning, so it does not answer yet.

export type ModelId = 'pro' | 'extra' | 'gpt' | 'flash' | 'search' | 'vision' | 'boda0';

export type ModelEntry = {
    id: ModelId;
    name: string;
    tagline: string;
    detail: string;
};

export const MODELS: ModelEntry[] = [
    {
        id: 'pro',
        name: 'Boda Pro',
        tagline: 'أقوى رد عندنا',
        detail: 'بيبدأ بأقوى طريق عندنا، فبيفهم الأسئلة الطويلة واللي فيها أكتر من خطوة أحسن من Boda Extra، وبيرد في وقت أطول شوية. لو الطريق ده مش متاح بيرجع لوحده لـ Boda Extra.',
    },
    {
        id: 'extra',
        name: 'Boda Extra',
        tagline: 'بيدوّر في ٣٠ مصدر',
        detail: 'بيدوّر من كذا زاوية، ويجمع لحد ٣٠ مصدر حقيقي، ويرتّبهم ويرقّمهم في الإجابة. بياخد وقت أطول من العادي، وممكن ياخد نص دقيقة في الأسئلة الكبيرة.',
    },
    {
        id: 'gpt',
        name: 'Boda Gpt',
        tagline: 'أسلوب حر',
        detail: 'نفس الطرق اللي تحت، بس بيكتب بأسلوب حر قريب من الكلام العادي من غير قيود الشكل. حدوده: بيشتغل على نفس الطرق المجانية، فممكن يبطأ أو يستسلم في وقت الزحمة، ومش بيقرا الصور — للصور استخدم Vision.',
    },
    {
        id: 'flash',
        name: 'سريع',
        tagline: 'أسرع واحد',
        detail: 'بيسيب مرحلة التفكير ويجاوب على طول في نداء واحد، فالرد بييجي أسرع للأسئلة القصيرة.',
    },
    {
        id: 'search',
        name: 'Search',
        tagline: 'من المصادر دايمًا',
        detail: 'بيدوّر في الويب الأول ويرجّع الإجابة بمصادرها. لو مفيش إجابة واضحة يقولك.',
    },
    {
        id: 'vision',
        name: 'Vision',
        tagline: 'للصور',
        detail: 'بيشتغل على الصور: ترفع صورة من زرار + وتكتب سؤالك عليها.',
    },
    {
        id: 'boda0',
        name: 'Boda-0',
        tagline: 'موديلك — بيتدرب',
        detail: 'لسه صغير وبيتدرب. بيكتب عربي سليم، بس لسه مش بيرد على أسئلة.',
    },
];

export const MODEL_NOTE = 'سبع طرق للرد في مكان واحد: Boda Pro وBoda Extra أقواهم، Boda Gpt بيكتب بأسلوب حر، وBoda-0 لسه بيتدرب ومش بيرد.';

export const BODA0_LINE = 'Boda-0 لسه بيتدرب. بيكتب عربي سليم، بس لسه معندوش معلومات يرد بيها على سؤال. لما يبقى جاهز هيتحط هنا بدل باقي الطرق.';

export function modelById(id: string): ModelEntry {
    return MODELS.find((m) => m.id === id) || MODELS[0];
}
