// One brain mark, used three ways: inline in the header, as the favicon, and in the manifest.
// Two red hemispheres split by a dark fissure, a white spark in the middle, inside a ring.
// Only large solid shapes, so it still reads at 32 pixels.
export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <defs>
    <radialGradient id="bd" cx="50%" cy="34%" r="72%">
      <stop offset="0" stop-color="#241216"/>
      <stop offset="1" stop-color="#08080a"/>
    </radialGradient>
    <linearGradient id="br" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0" stop-color="#ff705c"/>
      <stop offset="0.45" stop-color="#e01b28"/>
      <stop offset="1" stop-color="#8e0011"/>
    </linearGradient>
  </defs>
  <circle cx="32" cy="32" r="31" fill="url(#bd)"/>
  <circle cx="32" cy="32" r="29.4" fill="none" stroke="url(#br)" stroke-width="2.4"/>
  <path d="M29.6 17.6C23.4 15.2 17.6 19.4 16.8 25.6 12.6 27 10.6 31.4 12.2 35.6 13.4 38.8 16.4 40.6 20 40.6 21.2 44.8 25.2 47.6 29.6 46.4Z" fill="url(#br)"/>
  <path d="M34.4 17.6C40.6 15.2 46.4 19.4 47.2 25.6 51.4 27 53.4 31.4 51.8 35.6 50.6 38.8 47.6 40.6 44 40.6 42.8 44.8 38.8 47.6 34.4 46.4Z" fill="url(#br)"/>
  <path d="M23 26.5c3.4 1.2 4.6 4.4 3.4 7.4M21.5 35.5c3 .6 4.6 2.6 4.8 5.4" fill="none" stroke="#0a0a0c" stroke-width="2.2" stroke-linecap="round" opacity="0.62"/>
  <path d="M41 26.5c-3.4 1.2-4.6 4.4-3.4 7.4M42.5 35.5c-3 .6-4.6 2.6-4.8 5.4" fill="none" stroke="#0a0a0c" stroke-width="2.2" stroke-linecap="round" opacity="0.62"/>
  <circle cx="32" cy="30.5" r="2.7" fill="#fff6f4"/>
</svg>`;

export const MARK_INNER = MARK_SVG.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
