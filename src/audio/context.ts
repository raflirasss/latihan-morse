/**
 * The one AudioContext and its master volume. Browsers only let audio start
 * after a user gesture, so a context built earlier simply waits, suspended,
 * until `unlockAudio()` resumes it from inside an input handler.
 *
 * Building it is the expensive part: the constructor blocks the main thread
 * (56-115 ms measured in Chrome). Done inside the first press, that delays the
 * first light-up until after a quick tap has already been released. So
 * `warmAudio()` builds it when the page is idle, and the first press only has
 * to resume it. `audio()` still builds on demand if a press gets there first.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 60;

/** Perceived loudness is roughly quadratic, so the slider is squared. */
function gainFor(v: number): number {
  const x = Math.min(100, Math.max(0, v)) / 100;
  return x * x * 0.9;
}

export interface AudioRig {
  ctx: AudioContext;
  master: GainNode;
}

export function audio(): AudioRig | null {
  if (!ctx) {
    if (typeof AudioContext === 'undefined') return null;
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = gainFor(volume);
    master.connect(ctx.destination);
  }
  return { ctx, master: master! };
}

/** Build the (suspended) context ahead of the first press, when the page has a quiet moment. */
export function warmAudio(): void {
  const build = () => void audio();
  if (typeof requestIdleCallback === 'function') requestIdleCallback(build, { timeout: 1500 });
  else setTimeout(build, 300);
}

/**
 * Has the browser seen a gesture it accepts for starting audio and vibration?
 * A mouse press or a key press counts at once. On a touch screen the finger
 * going down does not (it might be the start of a scroll); the finger coming
 * up does. Asking before that only earns a console warning, so callers check
 * here first. Browsers without the API are assumed ready.
 */
export function gestureSeen(): boolean {
  if (typeof navigator === 'undefined') return false;
  const activation = navigator.userActivation;
  return activation ? activation.hasBeenActive : true;
}

export function audioRunning(): boolean {
  return ctx !== null && ctx.state === 'running';
}

/** Create and resume the context. Resolves to whether sound can play now. */
export async function unlockAudio(): Promise<boolean> {
  if (!gestureSeen()) return false;
  const rig = audio();
  if (!rig) return false;
  if (rig.ctx.state !== 'running') {
    try {
      await rig.ctx.resume();
    } catch {
      return false;
    }
  }
  return rig.ctx.state === 'running';
}

/** 0-100. */
export function setVolume(v: number): void {
  volume = v;
  if (ctx && master) master.gain.setTargetAtTime(gainFor(v), ctx.currentTime, 0.02);
}
