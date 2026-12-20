// Neural speech straight from the page: the same read-aloud socket the Edge browser uses.
// A WebSocket is not subject to CORS, so his phone can open it directly — no key, no server in
// the middle, and the words never leave the device. If the handshake is refused, the caller
// falls back to the server voice instead of silence.

const TRUSTED = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const HOSTS = [
    'wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1',
    'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1',
];
const VERSION = '1-130.0.2849.68';

function esc(s: string): string {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function gec(): Promise<string> {
    const ticks = Math.floor(Date.now() / 1000) + 11644473600;
    const rounded = Math.floor(ticks / 300) * 300;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(rounded) + TRUSTED));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function speak(host: string, token: string, text: string, voice: string, rate: string, pitch: string): Promise<Blob> {
    return new Promise((resolve, reject) => {
        let ws: WebSocket;
        try { ws = new WebSocket(host + '?TrustedClientToken=' + TRUSTED + '&Sec-MS-GEC=' + token + '&Sec-MS-GEC-Version=' + VERSION + '&ConnectionId=' + crypto.randomUUID().replace(/-/g, '')); }
        catch (e) { reject(new Error('socket')); return; }
        ws.binaryType = 'arraybuffer';
        const parts: ArrayBuffer[] = [];
        let settled = false;
        const done = (err?: Error) => {
            if (settled) return;
            settled = true;
            try { ws.close(); } catch (e) { /* already closed */ }
            if (err) { reject(err); return; }
            let total = 0;
            parts.forEach((p) => { total += p.byteLength; });
            if (total < 800) { reject(new Error('empty')); return; }
            const all = new Uint8Array(total);
            let at = 0;
            parts.forEach((p) => { all.set(new Uint8Array(p), at); at += p.byteLength; });
            resolve(new Blob([all], { type: 'audio/mpeg' }));
        };
        ws.onopen = () => {
            const stamp = new Date().toISOString();
            ws.send('X-Timestamp:' + stamp + '\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n' +
                JSON.stringify({ context: { synthesis: { audio: { metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' }, outputFormat: 'audio-24khz-48kbitrate-mono-mp3' } } } }));
            const ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-EG'><voice name='" + voice + "'><prosody pitch='" + pitch + "' rate='" + rate + "' volume='+0%'>" + esc(text) + '</prosody></voice></speak>';
            ws.send('X-RequestId:' + crypto.randomUUID().replace(/-/g, '') + '\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:' + stamp + '\r\nPath:ssml\r\n\r\n' + ssml);
        };
        ws.onmessage = (ev) => {
            if (typeof ev.data === 'string') { if (ev.data.indexOf('Path:turn.end') >= 0) done(); return; }
            const b = new Uint8Array(ev.data as ArrayBuffer);
            const headerLen = (b[0] << 8) | b[1];
            parts.push((ev.data as ArrayBuffer).slice(2 + headerLen));
        };
        ws.onerror = () => done(new Error('refused'));
        ws.onclose = () => done(new Error('closed'));
        window.setTimeout(() => done(new Error('timeout')), 12000);
    });
}

// Tries each host once. The first that answers wins; if none do, it throws and the caller
// uses the server voice.
export async function neuralSpeech(text: string, voice = 'ar-EG-SalmaNeural', rate = '-8%', pitch = '+12Hz'): Promise<Blob> {
    const token = await gec();
    let lastErr: Error = new Error('refused');
    for (const host of HOSTS) {
        try {
            return await speak(host, token, String(text || '').slice(0, 600), voice, rate, pitch);
        } catch (e) {
            lastErr = e as Error;
        }
    }
    throw lastErr;
}
