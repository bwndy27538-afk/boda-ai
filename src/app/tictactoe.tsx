// إكس-أو: اللاعب والمساعد على نفس اللوحة. منطق اللعبة كله هنا في الصفحة، فالنقلة بتحصل فورًا
// ورد المساعد محسوب محليًا (minimax على المستوى الصعب) من غير أي انتظار للشبكة.
import React from 'react';
import { IconX, IconO } from './gameicons';

export type TttState = { board: string[]; difficulty: 'easy' | 'medium' | 'hard'; score: { you: number; boda: number }; over: boolean; winner: string };

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

export function winnerOf(board: string[]): { who: string; line: number[] } | null {
    for (const l of LINES) {
        const [a, b, c] = l;
        if (board[a] && board[a] === board[b] && board[a] === board[c]) return { who: board[a], line: l };
    }
    return null;
}
const full = (b: string[]) => b.every((x) => !!x);
const free = (b: string[]) => b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);

function minimax(b: string[], me: string, turn: string, depth = 0): { score: number; move: number } {
    const w = winnerOf(b);
    if (w) return { score: w.who === me ? 10 - depth : depth - 10, move: -1 };
    if (full(b)) return { score: 0, move: -1 };
    const moves = free(b);
    let best = { score: turn === me ? -99 : 99, move: moves[0] };
    for (const m of moves) {
        const next = b.slice();
        next[m] = turn;
        const r = minimax(next, me, turn === 'X' ? 'O' : 'X', depth + 1);
        if (turn === me ? r.score > best.score : r.score < best.score) best = { score: r.score, move: m };
    }
    return best;
}

export function bodaMove(board: string[], difficulty: TttState['difficulty']): number {
    const moves = free(board);
    if (!moves.length) return -1;
    if (difficulty === 'easy') return moves[Math.floor(Math.random() * moves.length)];
    if (difficulty === 'medium' && Math.random() < 0.45) return moves[Math.floor(Math.random() * moves.length)];
    return minimax(board, 'O', 'O').move;
}

const KEY = 'boda_ttt_score_v1';
function loadScore(): { you: number; boda: number } {
    try { const raw = localStorage.getItem(KEY); const v = raw ? JSON.parse(raw) : null; if (v && typeof v.you === 'number') return { you: v.you, boda: v.boda }; } catch (e) { /* storage refused */ }
    return { you: 0, boda: 0 };
}

export function TicTacToe({ difficulty: initial = 'medium' }: { difficulty?: TttState['difficulty'] }) {
    const [board, setBoard] = React.useState<string[]>(Array(9).fill(''));
    const [difficulty, setDifficulty] = React.useState<TttState['difficulty']>(initial);
    const [score, setScore] = React.useState(loadScore);
    const [busy, setBusy] = React.useState(false);
    const win = winnerOf(board);
    const draw = !win && full(board);
    const over = !!win || draw;

    const saveScore = (next: { you: number; boda: number }) => {
        setScore(next);
        try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) { /* storage refused */ }
    };

    const finish = (b: string[]) => {
        const w = winnerOf(b);
        if (w && w.who === 'X') saveScore({ ...score, you: score.you + 1 });
        else if (w && w.who === 'O') saveScore({ ...score, boda: score.boda + 1 });
    };

    const play = (i: number) => {
        if (busy || over || board[i]) return;
        const next = board.slice();
        next[i] = 'X';
        setBoard(next);
        if (winnerOf(next) || full(next)) { finish(next); return; }
        setBusy(true);
        window.setTimeout(() => {
            const m = bodaMove(next, difficulty);
            const after = next.slice();
            if (m >= 0) after[m] = 'O';
            setBoard(after);
            finish(after);
            setBusy(false);
        }, 260);
    };

    const reset = () => { setBoard(Array(9).fill('')); setBusy(false); };
    const cell = (i: number) => {
        const mark = board[i];
        const inLine = !!win && win.line.indexOf(i) >= 0;
        return (
            <button
                key={i}
                type="button"
                className={'ttt-cell' + (inLine ? ' win' : '') + (mark === 'X' ? ' x' : mark === 'O' ? ' o' : '')}
                onClick={() => play(i)}
                disabled={busy || over || !!mark}
                aria-label={'مربع ' + (i + 1) + (mark ? (mark === 'X' ? ' إكس' : ' أو') : ' فاضي')}
            >
                {mark === 'X' ? <span className="ttt-mark"><IconX /></span> : mark === 'O' ? <span className="ttt-mark"><IconO /></span> : ''}
            </button>
        );
    };

    return (
        <div className="game ttt" dir="rtl">
            <div className="game-head">
                <span className="game-title">إكس-أو</span>
                <div className="game-seg">
                    {([['easy', 'سهل'], ['medium', 'متوسط'], ['hard', 'مستحيل']] as const).map(([k, label]) => (
                        <button key={k} type="button" className={'seg-b' + (difficulty === k ? ' on' : '')}
                            onClick={() => { setDifficulty(k); reset(); }}>{label}</button>
                    ))}
                </div>
            </div>
            <div className="ttt-board">{board.map((_v, i) => cell(i))}</div>
            <div className="game-foot">
                <span className="game-state">
                    {win ? (win.who === 'X' ? 'كسبت!' : 'أنا كسبت') : draw ? 'تعادل' : busy ? 'بدور…' : 'دورك'}
                </span>
                <span className="game-score">أنت {score.you} — 𝐵𝑜𝑑𝑎 {score.boda}</span>
                <button type="button" className="ghost tiny" onClick={reset}>لعبة جديدة</button>
            </div>
        </div>
    );
}
