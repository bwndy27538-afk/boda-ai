// The one place a new game gets registered. A game is a component plus an entry in this map;
// nothing else in the app changes, and the renderer never hardcodes a game's name.
import React from 'react';
import { TicTacToe } from './tictactoe';

export type GameProps = { state?: any; onMove?: (move: any) => void };

export const GAMES: Record<string, React.FC<GameProps>> = {
    'game.tictactoe': (props) => <TicTacToe difficulty={(props.state && props.state.difficulty) || 'medium'} />,
};

export function registerGame(type: string, component: React.FC<GameProps>) {
    GAMES[type] = component;
}

export function hasGame(type: string): boolean {
    return !!GAMES[type];
}
