// لعبة الذاكرة: ٨ أزواج (١٦ كارت) على شبكة ٤×٤. كل حاجة محلية: الكروت بتتقلب، والزوج الصح
// بيفضل مكشوف، والغلط بيتقفل بعد لحظة. بتعد النقلات وتحفظ أفضل نتيجة.
import React from 'react';
import { MEM_ICONS } from './gameicons';

const FACES = MEM_ICONS;
const KEY = 'boda_mem_best_v1';

function deck(): { id: number; face: number }[] {
    const cards = FACES.concat(FACES).map((face, id) => ({ id, face }));
    for (let i = cards.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    return cards;
}

export function Memory() {
    const [cards, setCards] = React.useState(deck);
    const [open, setOpen] = React.useState<number[]>([]);
    const [done, setDone] = React.useState<number[]>([]);
    const [moves, setMoves] = React.useState(0);
    const [best, setBest] = React.useState<number | null>(() => { try { const v = localStorage.getItem(KEY); return v ? Number(v) : null; } catch (e) { return null; } });

    const flip = (id: number) => {
        if (open.length >= 2 || open.indexOf(id) >= 0 || done.indexOf(id) >= 0) return;
        const next = open.concat([id]);
        setOpen(next);
        if (next.length === 2) {
            setMoves((m) => m + 1);
            const [a, b] = next;
            const same = cards[a].face === cards[b].face;
            window.setTimeout(() => {
                if (same) {
                    const d = done.concat([a, b]);
                    setDone(d);
                    if (d.length === cards.length) {
                        const total = moves + 1;
                        if (best === null || total < best) { setBest(total); try { localStorage.setItem(KEY, String(total)); } catch (e) { /* storage refused */ } }
                    }
                }
                setOpen([]);
            }, same ? 320 : 720);
        }
    };

    const reset = () => { setCards(deck()); setOpen([]); setDone([]); setMoves(0); };
    return (
        <div className="game mem" dir="rtl">
            <div className="game-head">
                <span className="game-title">لعبة الذاكرة</span>
                <span className="game-score">{'نقلات: ' + moves}{best !== null ? ' · أفضل: ' + best : ''}</span>
            </div>
            <div className="mem-grid">
                {cards.map((c) => {
                    const shown = open.indexOf(c.id) >= 0 || done.indexOf(c.id) >= 0;
                    return (
                        <button key={c.id} type="button" className={'mem-card' + (shown ? ' on' : '') + (done.indexOf(c.id) >= 0 ? ' done' : '')}
                            onClick={() => flip(c.id)} aria-label={shown ? 'كارت مكشوف' : 'كارت مقفول'}>
                            {shown ? (() => { const F = FACES[c.face] || FACES[0]; return <F />; })() : <span className="mem-q">؟</span>}
                        </button>
                    );
                })}
            </div>
            <div className="game-foot">
                <span className="game-state">{done.length === cards.length ? 'خلصت! ' + moves + ' نقلة' : 'اقلب كارتين متشابهين'}</span>
                <button type="button" className="ghost tiny" onClick={reset}>لعبة جديدة</button>
            </div>
        </div>
    );
}
