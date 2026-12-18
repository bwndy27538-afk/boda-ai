// Browser-only renderer. Uses the existing picture route 3 times; no video service or account.
export type SceneVideo = { blob: Blob; filename: string; encodeMs: number; scenesMs: number };
export type SceneVideoProgress = { phase: 'scene'; index: number; count: number } | { phase: 'encoding' };
const endpoint = 'https://boda-ai-api.pages.dev/';
const shots = [
  'Wide establishing shot with the main subject clearly visible.',
  'Medium shot from a different angle, same scene and subject.',
  'Close framing of the subject in the same setting, cinematic composition.',
];
const fps = 24, shotSeconds = 2, total = shots.length * shotSeconds;

export function isSceneVideoRequest(text: string): boolean {
  const s = String(text || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[\u064b-\u065f\u0670\u0640]/g, '');
  if (/^(معنى|يعني ايه|ايه|ما هو|اشرح|ليه|ازاي|كيف|فين|حلل|وصف|هات رابط)\s/.test(s)) return false;
  const video = /(?:فيديو|ڤيديو|(?:^|[\s،])مقطع(?:\s|$)|\b(?:video|clip)\b)/;
  const action = /(?:^|[\s،])(اعمل(?:ه|لي)?|اعملي|انشئ|انشي|اصنع|صمم(?:لي)?|ولد(?:لي)?|عايز(?:ة)?|عاوز(?:ة)?|محتاج(?:ة)?|ممكن|حول|حرك|make|generate|create)(?:\s|$)/;
  return video.test(s) && (action.test(s) || /^(?:فيديو|ڤيديو|video)\s/.test(s));
}

async function image(prompt: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = window.setTimeout(abort, 45000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt, width: 768, height: 432 }), signal: controller.signal,
    });
    if (!response.ok) throw Error('مش قادر أعمل مشهد دلوقتي. جرّب تاني بعد شوية.');
    const d = await response.json();
    if (!d.ok || !/^data:image\/(jpeg|png|webp);base64,/.test(d.image || '')) throw Error('الصورة بتاعة المشهد مارجعتش.');
    const img = new Image(); img.src = d.image; await img.decode(); return img;
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
  }
}

export async function generateSceneVideo(
  prompt: string, progress?: (state: SceneVideoProgress) => void, signal?: AbortSignal,
): Promise<SceneVideo> {
  const input = prompt.trim().slice(0, 250);
  if (input.length < 4) throw Error('اكتب وصف للمشاهد اللي عايزها.');
  const canvas = document.createElement('canvas');
  canvas.width = 1280; canvas.height = 720; canvas.setAttribute('aria-hidden', 'true');
  // A display:none canvas produced a one-frame clip in testing. Keep it painted without showing it to users.
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
  const formats = ['video/mp4;codecs=avc1.42001f', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mime = typeof MediaRecorder !== 'undefined' && typeof canvas.captureStream === 'function'
    ? formats.find(x => MediaRecorder.isTypeSupported(x)) : undefined;
  if (!mime) throw Error('المتصفح ده مش بيدعم حفظ الفيديو. جرّب نسخة أحدث من كروم أو سفاري.');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw Error('الفيديو مش شغال على المتصفح ده.');
  const started = performance.now(), frames: HTMLImageElement[] = [];
  for (let i = 0; i < shots.length; i++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    progress?.({ phase: 'scene', index: i + 1, count: shots.length });
    frames.push(await image(`${input}\n${shots[i]} No text or logos.`, signal));
  }
  const scenesMs = performance.now() - started;
  progress?.({ phase: 'encoding' });
  const paint = (elapsed: number) => {
    const i = Math.min(frames.length - 1, Math.floor(elapsed / shotSeconds));
    const p = Math.min(1, (elapsed - i * shotSeconds) / shotSeconds), im = frames[i];
    const w = canvas.width, h = canvas.height, base = Math.max(w / im.width, h / im.height);
    const z = base * (1.10 + 0.09 * (i === 1 ? 1 - p : p)), dw = im.width * z, dh = im.height * z;
    const move = (p - .5) * (i % 2 ? -1 : 1);
    ctx.drawImage(im, (w - dw) * (.5 + .50 * move), (h - dh) * (.5 - .20 * move), dw, dh);
  };
  document.body.appendChild(canvas);
  let stream: MediaStream | undefined, interval = 0, timer = 0, framesRequested = 0;
  try {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    stream = canvas.captureStream(0);
    let track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    if (typeof track.requestFrame !== 'function') {
      track.stop(); stream = canvas.captureStream(fps);
      track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_600_000 });
    const chunks: Blob[] = [], begin = performance.now();
    const stop = () => { if (rec.state === 'recording') rec.stop(); };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        rec.onerror = () => reject(Error('مقدرناش نحفظ الفيديو.'));
        rec.onstop = () => {
          if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
          const out = new Blob(chunks, { type: rec.mimeType || mime });
          return out.size && framesRequested >= 50 ? resolve(out) : reject(Error('خلي الشات مفتوح لحد ما الفيديو يخلص.'));
        };
        const draw = (elapsed: number) => { paint(elapsed); track.requestFrame?.(); framesRequested++; };
        paint(0); rec.start(); draw(0);
        interval = window.setInterval(() => draw(Math.min(total - .001, (performance.now() - begin) / 1000)), 1000 / fps);
        timer = window.setTimeout(stop, total * 1000);
      });
      return { blob, filename: `boda-video-${Date.now()}.${blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'}`, scenesMs, encodeMs: performance.now() - begin };
    } finally { signal?.removeEventListener('abort', stop); }
  } finally {
    clearTimeout(timer); clearInterval(interval); stream?.getTracks().forEach(t => t.stop()); canvas.remove();
  }
}
