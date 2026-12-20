// Any symbol on a game tile is drawn here as an inline SVG. Emoji need a font that ships the
// glyph, and a phone without it shows an empty box, so nothing on a board depends on one.
import React from 'react';

const box = (children: React.ReactNode, view = '0 0 24 24') => (
    <svg viewBox={view} width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const IconX = () => box(<><path d="M6 6l12 12" /><path d="M18 6L6 18" /></>);
export const IconO = () => box(<circle cx="12" cy="12" r="7.5" />);

export const IconMoon = () => box(<path d="M15.5 4.5a7.5 7.5 0 1 0 4 12.6A8.5 8.5 0 0 1 15.5 4.5z" />);
export const IconStar = () => box(<path d="M12 4l2.3 5 5.2.6-3.9 3.5 1.1 5.1L12 15.9 7.3 18.2l1.1-5.1L4.5 9.6 9.7 9z" />);
export const IconFlame = () => box(<><path d="M12 4c3 3.4 4.8 5.7 4.8 8.4A4.8 4.8 0 0 1 12 17.2a4.8 4.8 0 0 1-4.8-4.8C7.2 9.7 9 7.4 12 4z" /><path d="M12 13.5c1 1.1 1.5 1.9 1.5 2.8a1.5 1.5 0 0 1-3 0c0-.9.5-1.7 1.5-2.8z" /></>);
export const IconWave = () => box(<><path d="M3 14c2 0 2-4 4-4s2 6 4 6 2-8 4-8 2 6 4 6 2-2 2-2" /></>);
export const IconClover = () => box(<><circle cx="9" cy="9" r="3.2" /><circle cx="15" cy="9" r="3.2" /><circle cx="9" cy="15" r="3.2" /><circle cx="15" cy="15" r="3.2" /></>);
export const IconNote = () => box(<><circle cx="8.5" cy="17" r="2.5" /><circle cx="17" cy="15" r="2.5" /><path d="M11 17V7l8.5-2v10" /></>);
export const IconBolt = () => box(<path d="M13.5 3.5L6 13.5h4.5L10 20.5l7.5-10H13z" />);
export const IconFlower = () => box(<><circle cx="12" cy="12" r="2.4" /><path d="M12 9.6c0-2.6.9-4.1 2.4-4.1s2 2.2-.5 4.1" /><path d="M12 14.4c0 2.6-.9 4.1-2.4 4.1s-2-2.2.5-4.1" /><path d="M9.6 12c-2.6 0-4.1-.9-4.1-2.4s2.2-2 4.1.5" /><path d="M14.4 12c2.6 0 4.1.9 4.1 2.4s-2.2 2-4.1-.5" /></>);

export const MEM_ICONS = [IconMoon, IconStar, IconFlame, IconWave, IconClover, IconNote, IconBolt, IconFlower];

export const IconRock = () => box(<><path d="M7.5 10.5l1.8-4.2 3.4-.9 3.6 1.5 1.9 4.2-1.2 6.4-3.9 1.9-4.3-1.4-1.6-4.6z" /><path d="M9.3 6.3l2.2 3.1 4.2-1.2" /></>);
export const IconPaper = () => box(<><path d="M6.5 4.5h11v15h-11z" /><path d="M9 9h6M9 12.5h6M9 16h4" /></>);
export const IconScissors = () => box(<><circle cx="7" cy="17.5" r="2.5" /><circle cx="7" cy="6.5" r="2.5" /><path d="M9.2 8.4L19 17M9.2 15.6L19 7" /></>);
