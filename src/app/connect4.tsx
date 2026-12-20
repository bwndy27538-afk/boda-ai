// أربعة في صف واحد: ٧ أعمدة × ٦ صفوف. اللاعب بينقر على العمود والقرص بينزل، ورد المساعد
// محسوب هنا في الصفحة (بيدوّر على فوز أو صدّ فوري، وبعدين تقييم بسيط).
import React from 'react';

const COLS = 7, ROWS = 6;
type Grid = string[][];
const empty = (): Grid => Array.from({ length: ROWS }, () => Array(COLS).fill(''));
const drop = (g: Grid, col: number, who: string): Grid | null => {
    for (let r = ROWS - 1; r >= 0; r -= 1) {
        if (!g[r][col]) { const n = g.map((row) => row.slice()); n[r][col] = who; return n; }
    }
    return null;
};
const winsAt = (g: Grid, who: string): number[][] | null => {
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
            const cells: number[][] = [];
            for (let k = 0; k < 4; k += 1) {
                const rr = r + dr * k, cc = c + dc * k;
                if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || g[rr][cc] !== who) { cells.length = 0; break; }
                cells.push([rr, cc]);
            }
            if (cells.length === 4) return cells;
        }
    }
    return null;
};
const full = (g: Grid) => g[0].every((v) => !!v);
const legal = (g: Grid) => Array.from({ length: COLS }, (_v, i) => i).filter((c) => !g[0][c]);

function pick(g: Grid, difficulty: 'easy' | 'medium' | 'hard'): number {
    const options = legal(g);
    if (!options.length) return -1;
    if (difficulty === 'easy') return options[Math.floor(Math.random() * options.length)];
    for (const c of options) { const n = drop(g, c, 'O'); if (n && winsAt(n, 'O')) return c; }
    for (const c of options) { const n = drop(g, c, 'X'); if (n && winsAt(n, 'X')) return c; }
    if (difficulty === 'medium') return options[Math.floor(Math.random() * options.length)];
    // hard: prefer centre, then the column that keeps the most threats open
    const order = [3, 2, 4, 1, 5, 0, 6];
    let best = options[0], bestScore = -1;
    for (const c of options) {
        const n = drop(g, c, 'O');
        if (!n) continue;
        let score = order.indexOf(c) >= 0 ? (6 - order.indexOf(c)) : 0;
        for (const c2 of legal(n)) { const m = drop(n, c2, 'O'); if (m && winsAt(m, 'O')) score += 4; }
        if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
}

export function Connect4({ difficulty: initial = 'medium' }: { difficulty?: 'easy' | 'medium' | 'hard' }) {
    const [grid, setGrid] = React.useState<Grid>(empty);
    const [difficulty, setDifficulty] = React.useState<'easy' | 'medium' | 'hard'>(initial);
    const [score, setScore] = React.useState({ you: 0, boda: 0 });
    const [busy, setBusy] = React.useState(false);
    const winX = winsAt(grid, 'X');
    const winO = winsAt(grid, 'O');
    const over = !!winX || !!winO || full(grid);
    const isWin = (r: number, c: number) => !!((winX && winX.some(([rr, cc]) => rr === r && cc === c)) || (winO && winO.some(([rr, cc]) => rr === r && cc === c)));

    const play = (col: number) => {
        if (busy || over) return;
        const n = drop(grid, col, 'X');
        if (!n) return;
        setGrid(n);
        if (winsAt(n, 'X')) { setScore({ ...score, you: score.you + 1 }); return; }
        if (full(n)) return;
        setBusy(true);
        window.setTimeout(() => {
            const c = pick(n, difficulty);
            const after = c >= 0 ? drop(n, c, 'O') : null;
            if (after) { setGrid(after); if (winsAt(after, 'O')) setScore((s) => ({ ...s, boda: s.boda + 1 })); }
            setBusy(false);
        }, 280);
    };

    return (
        <div className="game c4" dir="rtl">
            <div className="game-head">
                <span className="game-title">أربعة في صف واحد</span>
                <div className="game-seg">
                    {([['easy', 'سهل'], ['medium', 'متوسط'], ['hard', 'صعب']] as const).map(([k, l]) => (
                        <button key={k} type="button" className={'seg-b' + (difficulty === k ? ' on' : '')} onClick={() => { setDifficulty(k); setGrid(empty()); }}>{l}</button>
                    ))}
                </div>
            </div>
            <div className="c4-cols">
                {Array.from({ length: COLS }, (_v, c) => (
                    <button key={c} type="button" className="c4-drop" onClick={() => play(c)} disabled={busy || over} aria-label={'عمود ' + (c + 1)}>▾</button>
                ))}
            </div>
            <div className="c4-board">
                {grid.map((row, r) => row.map((v, c) => (
                    <div key={r + '-' + c} className={'c4-cell' + (v === 'X' ? ' x' : v === 'O' ? ' o' : '') + (isWin(r, c) ? ' win' : '')} />
                )))}
            </div>
            <div className="game-foot">
                <span className="game-state">{winX ? 'كسبت!' : winO ? 'أنا كسبت' : full(grid) ? 'تعادل' : busy ? 'بدور…' : 'دورك — اختار عمود'}</span>
                <span className="game-score">أنت {score.you} — 𝐵𝑜𝑑𝑎 {score.boda}</span>
                <button type="button" className="ghost tiny" onClick={() => setGrid(empty())}>لعبة جديدة</button>
            </div>
        </div>
    );
}
