// تخمين الرقم: المساعد بيختار رقم من ١ لـ١٠٠، وانت بتخمن. كل تخمين بيرد عليه هنا فورًا
// (أكبر/أصغر)، من غير أي انتظار للشبكة، وبيعد المحاولات.
import React from 'react';

const KEY = 'boda_guess_best_v1';
const newNumber = () => Math.floor(Math.random() * 100) + 1;

export function GuessNumber() {
    const [target, setTarget] = React.useState(newNumber);
    const [value, setValue] = React.useState('');
    const [tries, setTries] = React.useState(0);
    const [hint, setHint] = React.useState('خمّن رقم من ١ لـ ١٠٠');
    const [won, setWon] = React.useState(false);
    const [best, setBest] = React.useState<number | null>(() => { try { const v = localStorage.getItem(KEY); return v ? Number(v) : null; } catch (e) { return null; } });

    const submit = () => {
        const n = Number(value.trim());
        if (!n || n < 1 || n > 100 || won) { setHint('اكتب رقم بين ١ و١٠٠'); return; }
        const t = tries + 1;
        setTries(t);
        setValue('');
        if (n === target) {
            setWon(true);
            setHint('صح! الرقم كان ' + target + ' في ' + t + ' محاولة');
            if (best === null || t < best) { setBest(t); try { localStorage.setItem(KEY, String(t)); } catch (e) { /* refused */ } }
        } else {
            setHint(n > target ? 'أقل من ' + n : 'أكبر من ' + n);
        }
    };
    const reset = () => { setTarget(newNumber()); setTries(0); setValue(''); setHint('خمّن رقم من ١ لـ ١٠٠'); setWon(false); };

    return (
        <div className="game guess" dir="rtl">
            <div className="game-head">
                <span className="game-title">تخمين الرقم</span>
                <span className="game-score">{'محاولات: ' + tries}{best !== null ? ' · أفضل: ' + best : ''}</span>
            </div>
            <div className="guess-row">
                <input className="guess-in" value={value} onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} inputMode="numeric" placeholder="١ - ١٠٠" aria-label="تخمينك" />
                <button type="button" className="t-btn" onClick={submit} disabled={won}>خمّن</button>
            </div>
            <p className="guess-hint">{hint}</p>
            <div className="game-foot">
                <span className="game-state">{won ? 'خلصت' : 'لسه بتخمن'}</span>
                <button type="button" className="ghost tiny" onClick={reset}>لعبة جديدة</button>
            </div>
        </div>
    );
}
