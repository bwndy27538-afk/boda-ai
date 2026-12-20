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
  var printed = 0;
  var log = function () { printed += 1; post('log', Array.prototype.map.call(arguments, fmt).join(' ')); };
  var warn = function () { printed += 1; post('warn', Array.prototype.map.call(arguments, fmt).join(' ')); };
  var err = function () { printed += 1; post('err', Array.prototype.map.call(arguments, fmt).join(' ')); };
  var c = { log: log, info: log, debug: log, warn: warn, error: err, table: log };
  var none = undefined;
  var P = ['console','fetch','XMLHttpRequest','importScripts','WebSocket','indexedDB','caches','self','globalThis',
    'window','document','localStorage','sessionStorage','navigator','postMessage','open'];
  var A = [c, none, none, none, none, none, none, none, none, none, none, none, none, none, none, none];
  var mk = function (body) { return Function.apply(null, P.concat(['"use strict";' + body])); };
  var NL = String.fromCharCode(10);
  var code = String(e.data.code || '');
  var isExpr = false;
  var expr = null;
  try { expr = mk('return (' + code + ');'); isExpr = true; } catch (_) { expr = null; isExpr = false; }
  // A value worth showing: an expression's result, or the value the code returns. A snippet that
  // ends in a statement has no result, and an empty 'undefined' row reads as a bug, so the console
  // lines stand alone and no value row is posted.
  var BANNED = ['const ','let ','var ','if ','for ','while ','do ','switch ','try ','catch ','finally ',
    'function ','class ','return ','throw ','import ','export ','{','}'];
  var TAIL = '{},=&|?:+-*/';
  var lastExpr = function () {
    var lines = code.trimEnd().split(NL);
    var last = String(lines[lines.length - 1] || '').trim().replace(/;+$/, '');
    if (!last) return undefined;
    for (var i = 0; i < BANNED.length; i += 1) { if (last.indexOf(BANNED[i]) === 0) return undefined; }
    if (TAIL.indexOf(last.charAt(last.length - 1)) >= 0) return undefined;
    try { return mk(lines.slice(0, -1).join(NL) + NL + 'return (' + last + ');').apply(null, A); } catch (_) { return undefined; }
  };
  try {
    var out = isExpr ? expr.apply(null, A) : mk(code).apply(null, A);
    // Only when the snippet printed nothing: re-evaluating a last line that logs would run it twice.
    if (out === undefined && !isExpr && printed === 0) out = lastExpr();
    if (out === undefined) { post('done', ''); }
    else if (out && typeof out.then === 'function') {
      out.then(function (v) { if (v === undefined) post('done', ''); else post('ret', fmt(v)); },
               function (x) { post('err', String((x && x.message) || x)); });
    } else { post('ret', fmt(out)); }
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
            if (d.t === 'done') { finish('', ''); return; }
            const kind = (d.t === 'ret' || d.t === 'err' || d.t === 'warn' ? d.t : 'log') as RunEvent['kind'];
            onEvent({ kind, text: String(d.a == null ? '' : d.a) });
            if (kind === 'ret' || kind === 'err') finish('', '');
        };
        worker.onerror = (ev: ErrorEvent) => { finish('err', String((ev && ev.message) || 'خطأ في الكود')); };
        worker.postMessage({ code });
    });
}
