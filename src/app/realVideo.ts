// Real motion video: a video model drawing the motion itself, not stills with camera moves.
//
// The engine is Wan 2.2 T2V 14B (Lightning, 4 steps) on a public Hugging Face ZeroGPU Space.
// It is free: no key, no account, no server of ours. The browser calls the Space directly —
// its API answers CORS for our origin, and so does the mp4 it returns, so the bytes can be
// stored in IndexedDB like the images already are.
//
// What the model gives: one clip of at most 5 seconds, silent, 832x480 (or 480x832 upright).
// What this module adds: as many clips as the requested length needs, joined with a
// cross-fade so the joins are not hard cuts, and the app's own voice mixed over the result.
//
// The free quota is GPU-seconds per device per day (about 2 minutes signed out, about 5 with
// a free Hugging Face account), which is why the stills engine stays as the fallback and the
// chat has to say which engine it used.

const SPACE = 'https://upsampler-wan-2-2-14b-text-to-video.hf.space';
// Our own Worker, when it carries the Hugging Face token. It is tried first because a token
// moves the free budget from the visitor's IP (2 minutes, shared with a whole mobile network)
// to the account (5 minutes a day, on any network). Without the route the call goes to the
// Space directly, which is what works today wherever the IP still has budget.
const WORKER_VIDEO = 'https://boda-ai-api.pages.dev/video';
let workerChecked: boolean | null = null;
export const MAX_CLIP_SECONDS = 5; // the Space clamps to 80 frames at 16 fps
const CROSSFADE_SECONDS = 0.7;
const CLIP_TIMEOUT_MS = 210_000;
const NEGATIVE = 'blurry, static image, still picture, watermark, text, subtitles, overexposed, deformed';
const BLOCK_KEY = 'boda.realvideo.blockedUntil';
const BLOCK_HOURS = 3;

export type Engine = 'real' | 'stills';

export type RealVideoProgress =
    | { phase: 'clip'; index: number; count: number }
    | { phase: 'stitch' };

export type RealVideo = {
    blob: Blob;
    filename: string;
    engine: 'real';
    clips: number;
    genMs: number;
    stitchMs: number;
};

export class RealVideoUnavailable extends Error {
    reason: 'quota' | 'space' | 'aborted' | 'unsupported';
    constructor(reason: RealVideoUnavailable['reason'], message: string) {
        super(message);
        this.name = 'RealVideoUnavailable';
        this.reason = reason;
    }
}

// Sentences the chat shows. The engine is never switched quietly.
export const REAL_ENGINE_NOTE =
    'الفيديو ده حركة حقيقية — الموديل بيرسم الحركة بنفسه، مش صور بتتحرك.';
export const STILLS_ENGINE_NOTE =
    'محرك الحركة الحقيقية مش متاح دلوقتي (ثواني الفيديو المجانية خلصت أو السيرفر واقف)، فده فيديو من مشاهد متولّدة.';

export function realVideoBlocked(): boolean {
    try {
        const until = Number(window.localStorage.getItem(BLOCK_KEY) || 0);
        return until > Date.now();
    } catch (e) {
        return false;
    }
}

function blockForAWhile() {
    try {
        window.localStorage.setItem(BLOCK_KEY, String(Date.now() + BLOCK_HOURS * 3600_000));
    } catch (e) {
        /* private mode */
    }
}

function aspectFor(portrait: boolean) {
    return portrait ? '9:16 (480x832)' : '16:9 (832x480)';
}

// One clip: POST creates the job, the GET streams progress until the mp4 link arrives.
async function generateClip(
    prompt: string,
    seconds: number,
    portrait: boolean,
    signal?: AbortSignal,
): Promise<Blob> {
    const abort = new AbortController();
    const onAbort = () => abort.abort();
    if (signal?.aborted) onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = window.setTimeout(() => abort.abort(), CLIP_TIMEOUT_MS);
    try {
        // 404/405 means the route is not deployed yet: ask once per session, then stop asking.
        if (workerChecked !== false) {
            const viaWorker = await fetch(WORKER_VIDEO, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ prompt, seconds: Math.min(MAX_CLIP_SECONDS, seconds), portrait }),
                signal: abort.signal,
            });
            if (viaWorker.ok) {
                workerChecked = true;
                return await viaWorker.blob();
            }
            if (viaWorker.status === 503) {
                blockForAWhile();
                throw new RealVideoUnavailable('quota', 'ثواني الفيديو المجانية خلصت.');
            }
            if (viaWorker.status === 404 || viaWorker.status === 405) workerChecked = false;
            // Any other answer means the route is misconfigured, not that the budget is gone:
            // fall through to the direct call rather than blocking real motion.
        }
        const created = await fetch(SPACE + '/gradio_api/call/generate_video', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                data: [prompt, aspectFor(portrait), 4, NEGATIVE, Math.min(MAX_CLIP_SECONDS, seconds), 3, 3, 42, true],
            }),
            signal: abort.signal,
        });
        if (!created.ok) throw new RealVideoUnavailable('space', 'سيرفر الفيديو مش بيرد.');
        const job = await created.json();
        const eventId = job && job.event_id;
        if (!eventId) throw new RealVideoUnavailable('space', 'سيرفر الفيديو مردّش.');

        const stream = await fetch(SPACE + '/gradio_api/call/generate_video/' + eventId, { signal: abort.signal });
        if (!stream.ok || !stream.body) throw new RealVideoUnavailable('space', 'سيرفر الفيديو مش بيرد.');

        const reader = stream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let payload: any = null;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() || '';
            for (const block of blocks) {
                const name = (block.match(/^event:\s*(.+)$/m) || [])[1];
                const data = (block.match(/^data:\s*(.+)$/m) || [])[1];
                if (name === 'error') {
                    // The Space answers a spent quota exactly like a crash: event error, data null.
                    blockForAWhile();
                    throw new RealVideoUnavailable('quota', 'ثواني الفيديو المجانية خلصت.');
                }
                if (name === 'complete' && data) {
                    try {
                        payload = JSON.parse(data);
                    } catch (e) {
                        payload = null;
                    }
                }
            }
            if (payload) break;
        }
        const file = Array.isArray(payload) ? payload[0] : payload;
        const url = file && (file.url || file.path);
        if (!url) throw new RealVideoUnavailable('space', 'الفيديو مارجعش من السيرفر.');
        const clip = await fetch(url, { signal: abort.signal });
        if (!clip.ok) throw new RealVideoUnavailable('space', 'مش قادر أنزّل الفيديو.');
        return await clip.blob();
    } catch (e: any) {
        if (e && e.name === 'AbortError') {
            if (signal?.aborted) throw new RealVideoUnavailable('aborted', 'اتلغى.');
            blockForAWhile();
            throw new RealVideoUnavailable('quota', 'الفيديو خد وقت أطول من المسموح.');
        }
        if (e instanceof RealVideoUnavailable) throw e;
        // A network failure here is usually the Space sleeping or the quota being spent.
        throw new RealVideoUnavailable('space', 'سيرفر الفيديو مش متاح دلوقتي.');
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
    }
}

// How many clips a requested length needs once the cross-fades are subtracted.
export function clipsFor(seconds: number): number {
    let count = 1;
    while (count * MAX_CLIP_SECONDS - (count - 1) * CROSSFADE_SECONDS < seconds && count < 12) count += 1;
    return count;
}

function loadVideo(blob: Blob): Promise<HTMLVideoElement> {
    return new Promise((resolve, reject) => {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        v.preload = 'auto';
        v.src = URL.createObjectURL(blob);
        v.onloadeddata = () => resolve(v);
        v.onerror = () => reject(new RealVideoUnavailable('unsupported', 'المتصفح مش قادر يشغّل المقطع.'));
    });
}

// Joins the clips with a cross-fade and mixes the voice over them.
// The recording runs in real time, so a 20 second video takes 20 seconds to build.
export async function stitchClips(
    clips: Blob[],
    opts: {
        seconds: number;
        audio?: Blob | null;
        fps?: number;
        onProgress?: (state: RealVideoProgress) => void;
        signal?: AbortSignal;
    },
): Promise<Blob> {
    if (!clips.length) throw new RealVideoUnavailable('space', 'مفيش مقاطع.');
    const fps = opts.fps || 30;
    const videos = await Promise.all(clips.map(loadVideo));
    const width = (videos[0] as any).videoWidth || 832;
    const height = (videos[0] as any).videoHeight || 480;
    const durations = videos.map((v) => (isFinite(v.duration) && v.duration > 0 ? v.duration : MAX_CLIP_SECONDS));
    const starts: number[] = [];
    let cursor = 0;
    for (let i = 0; i < videos.length; i += 1) {
        starts.push(cursor);
        cursor += durations[i] - (i < videos.length - 1 ? CROSSFADE_SECONDS : 0);
    }
    const total = Math.max(1, Math.min(opts.seconds, cursor));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.setAttribute('aria-hidden', 'true');
    // A display:none canvas recorded a single frame in testing; keep it painted off-screen.
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new RealVideoUnavailable('unsupported', 'المتصفح مش بيدعم تركيب الفيديو.');

    const formats = ['video/mp4;codecs=avc1.42001f', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = typeof MediaRecorder !== 'undefined' ? formats.find((f) => MediaRecorder.isTypeSupported(f)) : undefined;
    if (!mime) throw new RealVideoUnavailable('unsupported', 'المتصفح ده مش بيدعم حفظ الفيديو. جرّب كروم أحدث.');

    let audioCtx: AudioContext | null = null;
    const stream = canvas.captureStream(fps);
    try {
        // The voice is decoded and scheduled, not played through an <audio> element: an element
        // needs a user gesture to start, and a blocked one would hang the whole recording.
        if (opts.audio) {
            try {
                const Ctor: any = (window as any).AudioContext || (window as any).webkitAudioContext;
                if (Ctor) {
                    audioCtx = new Ctor();
                    const bytes = await opts.audio.arrayBuffer();
                    const buffer = await (audioCtx as AudioContext).decodeAudioData(bytes);
                    const dest = (audioCtx as AudioContext).createMediaStreamDestination();
                    const source = (audioCtx as AudioContext).createBufferSource();
                    source.buffer = buffer;
                    source.connect(dest);
                    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
                    // Never awaited: a context that needs a gesture must not stall the video.
                    (audioCtx as any).resume?.();
                    source.start();
                }
            } catch (e) {
                /* a silent video beats a broken one */
            }
        }

        document.body.appendChild(canvas);
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
        const chunks: Blob[] = [];
        const recorded = new Promise<Blob>((resolve, reject) => {
            recorder.ondataavailable = (e) => {
                if (e.data.size) chunks.push(e.data);
            };
            recorder.onerror = () => reject(new RealVideoUnavailable('unsupported', 'مقدرناش نحفظ الفيديو.'));
            recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mime }));
        });

        const draw = (elapsed: number) => {
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, width, height);
            for (let i = 0; i < videos.length; i += 1) {
                const start = starts[i];
                const end = start + durations[i];
                if (elapsed < start || elapsed > end) continue;
                let alpha = 1;
                if (i > 0 && elapsed < start + CROSSFADE_SECONDS) alpha = (elapsed - start) / CROSSFADE_SECONDS;
                const nextStart = i < videos.length - 1 ? starts[i + 1] : Infinity;
                if (elapsed > nextStart) alpha = Math.max(0, 1 - (elapsed - nextStart) / CROSSFADE_SECONDS);
                if (alpha <= 0) continue;
                const v = videos[i];
                const scale = Math.max(width / v.videoWidth, height / v.videoHeight);
                const dw = v.videoWidth * scale;
                const dh = v.videoHeight * scale;
                ctx.globalAlpha = Math.min(1, alpha);
                ctx.drawImage(v, (width - dw) / 2, (height - dh) / 2, dw, dh);
                ctx.globalAlpha = 1;
            }
        };

        opts.onProgress?.({ phase: 'stitch' });
        const begin = performance.now();
        videos.forEach((v, i) => {
            v.currentTime = 0;
        });
        recorder.start();
        videos[0].play().catch(() => {});
        for (let i = 1; i < videos.length; i += 1) {
            window.setTimeout(() => {
                videos[i].play().catch(() => {});
            }, Math.max(0, starts[i] * 1000 - 40));
        }

        // setInterval, not requestAnimationFrame: the stills engine already taught us that a
        // backgrounded tab throttles rAF to a standstill and the clip comes out one frame long.
        await new Promise<void>((resolve, reject) => {
            const timer = window.setInterval(() => {
                const elapsed = (performance.now() - begin) / 1000;
                if (opts.signal?.aborted) {
                    window.clearInterval(timer);
                    return reject(new RealVideoUnavailable('aborted', 'اتلغى.'));
                }
                draw(Math.min(elapsed, total));
                if (elapsed >= total) {
                    window.clearInterval(timer);
                    return resolve();
                }
            }, 1000 / fps);
        });
        recorder.stop();
        return await recorded;
    } finally {
        stream.getTracks().forEach((t) => t.stop());
        videos.forEach((v) => {
            try {
                v.pause();
                URL.revokeObjectURL(v.src);
            } catch (e) {
                /* gone */
            }
        });
        if (audioCtx) {
            try {
                await (audioCtx as any).close?.();
            } catch (e) {
                /* gone */
            }
        }
        canvas.remove();
    }
}

// The whole path: clips from the free engine, cross-faded to the length asked for, voice on top.
export async function generateRealVideo(
    prompt: string,
    seconds: number,
    opts: {
        voice?: Blob | null;
        portrait?: boolean;
        onProgress?: (state: RealVideoProgress) => void;
        signal?: AbortSignal;
    } = {},
): Promise<RealVideo> {
    const input = String(prompt || '').trim().slice(0, 600);
    if (input.length < 4) throw new RealVideoUnavailable('space', 'اكتب وصف الفيديو اللي عايزه.');
    if (realVideoBlocked()) throw new RealVideoUnavailable('quota', 'ثواني الفيديو المجانية خلصت.');

    const wanted = Math.max(3, Math.min(30, Math.round(seconds || MAX_CLIP_SECONDS)));
    const count = clipsFor(wanted);
    const started = performance.now();
    const clips: Blob[] = [];
    for (let i = 0; i < count; i += 1) {
        if (opts.signal?.aborted) throw new RealVideoUnavailable('aborted', 'اتلغى.');
        opts.onProgress?.({ phase: 'clip', index: i + 1, count });
        const shot =
            count === 1
                ? input
                : `${input}. Continuous shot ${i + 1} of ${count} of the same scene and subject, same light and colour, natural continuous motion.`;
        clips.push(await generateClip(shot, Math.min(MAX_CLIP_SECONDS, wanted), !!opts.portrait, opts.signal));
    }
    const genMs = performance.now() - started;
    const stitchStarted = performance.now();
    const blob = await stitchClips(clips, {
        seconds: wanted,
        audio: opts.voice || null,
        onProgress: opts.onProgress,
        signal: opts.signal,
    });
    const stitchMs = performance.now() - stitchStarted;
    return {
        blob,
        filename: `boda-real-${Date.now()}.${blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'}`,
        engine: 'real',
        clips: count,
        genMs,
        stitchMs,
    };
}
