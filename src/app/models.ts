// Five entries in the picker, each one a real route rather than a costume.
// Honest framing, also shown on the page: these are not five different brains behind the
// glass. They are different routes and models behind one interface, and the trained one
// (Boda-0) is small and still learning, so it does not answer yet.

export type ModelId = 'extra' | 'flash' | 'search' | 'vision' | 'boda0';

export type ModelEntry = {
    id: ModelId;
    name: string;
    tagline: string;
    detail: string;
};

export const MODELS: ModelEntry[] = [
    {
        id: 'extra',
        name: 'Extra',
        tagline: 'أقوى طريق عندنا',
        detail: 'كل خدمات الكتابة ورا بعضها بالترتيب، ولو واحدة وقعت اللي بعدها بتكمّل. ده الافتراضي.',
    },
    {
        id: 'flash',
        name: 'Flash',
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
        detail: 'موديلك انت، مش مستعار من حد. لسه صغير وبيتدرب، وبيكتب عربي سليم بس لسه مش بيرد على أسئلة.',
    },
];

export const MODEL_NOTE = 'دي مش خمسة عقول مختلفة، دي خمس طرق ورا واجهة واحدة: Extra هو أقوى طريق عندنا، وBoda-0 لسه بيتدرب ومش بيرد.';

export const BODA0_LINE = 'Boda-0 لسه بيتدرب. بيكتب عربي سليم، بس لسه معندوش معلومات يرد بيها على سؤال. لما يبقى جاهز هيتحط هنا بدل الموديلات المجانية.';

export function modelById(id: string): ModelEntry {
    return MODELS.find((m) => m.id === id) || MODELS[0];
}
