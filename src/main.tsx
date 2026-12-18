import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './app/style.css';
import './app/side.css';

createRoot(document.getElementById('root')!).render(<App />);

// Installs to the home screen and opens fullscreen. Skipped inside an iframe (the hosted File
// viewer), where service workers are not allowed anyway.
if ('serviceWorker' in navigator && window.self === window.top) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => { /* not fatal */ });
    });
}
