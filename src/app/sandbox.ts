// Running his code without letting it touch the page. The code goes into a worker: a separate
// thread with no DOM, no page state and no storage handle, and the globals that could reach the
// network or the origin are shadowed before it runs. A loop that never ends is cut off by a
// timer on the page side, which kills the worker instead of freezing the tab.

export type RunEvent = { kind: 'log' | 'warn' | 'err' | 'ret' | 'timeout'; text: string };

const SRC = `
self.onmessage = function (e) {
  var post = function (t, a) { self.postMessage({ t: t, a: a }); };
  var fmt = function (v) {
    if (typeof v === 'string') return v;
    if (v === undefined) return 'undefined';
    try { return JSON.stringify(v); } catch (_) { return String(v); }
  };
  var log = function () { post('log', Array.prototype.map.call(arguments, fmt).join(' ')); };
  var warn = function () { post('warn', Array.prototype.map.call(arguments, fmt).join(' ')); };
  var err = function () { post('err', Array.prototype.map.call(arguments, fmt).join(' ')); };
  var c = { log: log, info: log, debug: log, warn: warn, error: err, table: log };
  var none = undefined;
  try {
    var fn = new Function(
      'console','fetch','XMLHttpRequest','importScripts','WebSocket','indexedDB','caches','self','globalThis',
      'window','document','localStorage','sessionStorage','navigator','postMessage','open','eval',
      '"use strict";' + e.data.code
    );
    var r = fn(c, none, none, none, none, none, none, none, none, none, none, none, none, none, none, none, none);
    if (r && typeof r.then === 'function') {
      r.then(function (v) { post('ret', fmt(v)); }, function (x) { post('err', String((x && x.message) || x)); });
    } else {
      post('ret', r === undefined ? 'undefined' : fmt(r));
    }
  } catch (x) {
    post('err', String((x && x.name ? x.name + ': ' : '') + ((x && x.message) || x)));
  }
};
`;

export function runCode(code: string, timeoutMs: number, onEvent: (e: RunEvent) => void): Promise<void> {
    return new Promise((resolve) => {
        let url = '';
        let worker: Worker | null = null;
        let done = false;
        let timer = 0;
        const finish = (kind: RunEvent['kind'] | '', text: string) => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            if (kind) onEvent({ kind, text });
            if (worker) { try { worker.terminate(); } catch (e) { /* already gone */ } }
            if (url) { try { URL.revokeObjectURL(url); } catch (e) { /* fine */ } }
            resolve();
        };
        try {
            url = URL.createObjectURL(new Blob([SRC], { type: 'text/javascript' }));
            worker = new Worker(url);
        } catch (e) {
            finish('err', 'الصندوق المعزول مش متاح في المتصفح ده.');
            return;
        }
        timer = window.setTimeout(() => {
            finish('timeout', 'الكود عدّى ' + (timeoutMs / 1000) + ' ثانية، فوقفته. يمكن فيه لوب مش بيقف.');
        }, timeoutMs);
        worker.onmessage = (ev: MessageEvent) => {
            const d = (ev.data || {}) as { t?: string; a?: string };
            const kind = (d.t === 'ret' || d.t === 'err' || d.t === 'warn' ? d.t : 'log') as RunEvent['kind'];
            onEvent({ kind, text: String(d.a == null ? '' : d.a) });
            if (kind === 'ret' || kind === 'err') finish('', '');
        };
        worker.onerror = (ev: ErrorEvent) => { finish('err', String((ev && ev.message) || 'خطأ في الكود')); };
        worker.postMessage({ code });
    });
}
