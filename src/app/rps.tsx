// حجر ورقة مقص: أنت والمساعد. اختيار المساعد عشوائي حقيقي، والنتيجة بتتحفظ في الجلسة.
import React from 'react';
import { IconRock, IconPaper, IconScissors } from './gameicons';

type Move = 'rock' | 'paper' | 'scissors';
const BEATS: Record<Move, Move> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
const AR: Record<Move, string> = { rock: 'حجر', paper: 'ورقة', scissors: 'مقص' };
const ICON: Record<Move, () => React.ReactElement> = { rock: IconRock, paper: IconPaper, scissors: IconScissors };
const ALL: Move[] = ['rock', 'paper', 'scissors'];

function IconFor({ move }: { move: Move }) {
    const I = ICON[move];
    return <span className="gi"><I /></span>;
}

export function Rps() {
    const [score, setScore] = React.useState({ you: 0, boda: 0, draw: 0 });
    const [last, setLast] = React.useState<{ you: Move; boda: Move } | null>(null);
    const play = (mine: Move) => {
        const theirs = ALL[Math.floor(Math.random() * 3)];
        setLast({ you: mine, boda: theirs });
        if (mine === theirs) setScore((s) => ({ ...s, draw: s.draw + 1 }));
        else if (BEATS[mine] === theirs) setScore((s) => ({ ...s, you: s.you + 1 }));
        else setScore((s) => ({ ...s, boda: s.boda + 1 }));
    };
    const verdict = !last ? 'اختار حركتك' : last.you === last.boda ? 'تعادل' : BEATS[last.you] === last.boda ? 'كسبت الجولة' : 'أنا كسبت الجولة';
    return (
        <div className="game rps" dir="rtl">
            <div className="game-head">
                <span className="game-title">حجر ورقة مقص</span>
                <span className="game-score"><bdi>{'أنت ' + score.you}</bdi>{' · '}<bdi>{'𝐵𝑜𝑑𝑎 ' + score.boda}</bdi>{' · '}<bdi>{'تعادل ' + score.draw}</bdi></span>
            </div>
            <div className="rps-row">
                {ALL.map((m) => (
                    <button key={m} type="button" className="rps-btn" onClick={() => play(m)} aria-label={AR[m]}>
                        <span className="rps-icon"><IconFor move={m} /></span>
                        <span>{AR[m]}</span>
                    </button>
                ))}
            </div>
            <div className="rps-last">
                {last ? (
                    <>
                        <span className="rps-move"><IconFor move={last.you} />{' انت: ' + AR[last.you]}</span>
                        <span className="rps-move"><IconFor move={last.boda} />{' أنا: ' + AR[last.boda]}</span>
                    </>
                ) : <span className="hint">الجولة الأولى لسه</span>}
            </div>
            <div className="game-foot">
                <span className="game-state">{verdict}</span>
                <button type="button" className="ghost tiny" onClick={() => { setScore({ you: 0, boda: 0, draw: 0 }); setLast(null); }}>لعبة جديدة</button>
            </div>
        </div>
    );
}
