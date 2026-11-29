/**
 * The Morse tone. One sine oscillator runs for the whole session and is never
 * restarted; keying only opens and closes a gain. Each gain change is a short
 * exponential ramp (~5 ms), which is what keeps the beep free of clicks.
 *
 * Two gains hang off the oscillator: `key` for the live sidetone under the
 * user's finger, and `play` for scheduled playback (see scheduler.ts).
 */

import { audio, audioRunning, gestureSeen, unlockAudio } from './context';

/** Time constant of the keying ramp. ~95% of the way there after 5 ms. */
export const RAMP = 0.005 / 3;

export interface ToneRig {
  ctx: AudioContext;
  osc: OscillatorNode;
  key: GainNode;
  play: GainNode;
}

let rig: ToneRig | null = null;
let hz = 1000;
let held = false;

export function toneRig(): ToneRig | null {
  if (rig) return rig;
  const a = audio();
  if (!a) return null;

  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = hz;

  const key = a.ctx.createGain();
  const play = a.ctx.createGain();
  key.gain.value = 0;
  play.gain.value = 0;
  osc.connect(key).connect(a.master);
  osc.connect(play).connect(a.master);
  osc.start();

  rig = { ctx: a.ctx, osc, key, play };
  return rig;
}

export function setToneHz(value: number): void {
  hz = value;
  if (rig) rig.osc.frequency.setTargetAtTime(value, rig.ctx.currentTime, 0.01);
}

function open(r: ToneRig): void {
  r.key.gain.setTargetAtTime(1, r.ctx.currentTime, RAMP);
}

/** Sidetone on. Safe to call before audio is unlocked; it catches up if the key is still down. */
export function keyDown(): void {
  held = true;
  // The very first finger-down on a touch screen: the browser will not start
  // audio yet (see gestureSeen). That one press is silent; its release wakes
  // the audio, and every press after it sounds.
  if (!gestureSeen()) return;
  const r = toneRig();
  if (!r) return;
  if (audioRunning()) {
    open(r);
    return;
  }
  // First gesture of the session: the context is still waking up.
  void unlockAudio().then((ok) => {
    if (ok && held) open(r);
  });
}

/**
 * Sound the sidetone from `startMs` to `endMs` (performance.now() times),
 * scheduled on the audio clock so the element is exactly as long as it should
 * be, even if this call comes a frame late. Used by the paddle keyer.
 */
export function scheduleTone(startMs: number, endMs: number): void {
  if (!gestureSeen()) return;
  const r = toneRig();
  if (!r) return;
  if (!audioRunning()) {
    void unlockAudio();
    return;
  }
  const now = performance.now();
  const at = r.ctx.currentTime;
  const on = at + Math.max(0, (startMs - now) / 1000);
  const off = Math.max(on + 0.005, at + (endMs - now) / 1000);
  r.key.gain.setTargetAtTime(1, on, RAMP);
  r.key.gain.setTargetAtTime(0, off, RAMP);
}

/** Silence the sidetone now and drop anything scheduled on it. */
export function hushKey(): void {
  held = false;
  if (!rig) return;
  const now = rig.ctx.currentTime;
  rig.key.gain.cancelScheduledValues(now);
  rig.key.gain.setTargetAtTime(0, now, RAMP);
}

export function keyUp(): void {
  held = false;
  if (rig) rig.key.gain.setTargetAtTime(0, rig.ctx.currentTime, RAMP);
}

/** A single short beep, used to preview pitch and volume in Settings. */
export async function beep(ms = 120): Promise<void> {
  if (!(await unlockAudio())) return;
  const r = toneRig();
  if (!r) return;
  const t = r.ctx.currentTime + 0.01;
  r.play.gain.cancelScheduledValues(t);
  r.play.gain.setTargetAtTime(1, t, RAMP);
  r.play.gain.setTargetAtTime(0, t + ms / 1000, RAMP);
}
