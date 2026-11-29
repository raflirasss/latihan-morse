/**
 * Interface sounds: small, soft, and deliberately nothing like the Morse beep.
 * They have their own on/off switch; the 1000 Hz keying tone is not affected.
 */

import { audio, audioRunning } from './context';

let enabled = true;

export function setSfxEnabled(on: boolean): void {
  enabled = on;
}

function blip(type: OscillatorType, fromHz: number, toHz: number, ms: number, peak: number): void {
  if (!enabled || !audioRunning()) return;
  const a = audio();
  if (!a) return;

  const t = a.ctx.currentTime;
  const end = t + ms / 1000;
  const osc = a.ctx.createOscillator();
  const gain = a.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(fromHz, t);
  osc.frequency.exponentialRampToValueAtTime(toHz, end);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(peak, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(gain).connect(a.master);
  osc.start(t);
  osc.stop(end + 0.02);
}

export const sfx = {
  /** A letter drops into the output strip. */
  land(): void {
    blip('sine', 380, 620, 90, 0.22);
  },
  /** A path that does not exist, or a wrong answer. */
  oops(): void {
    blip('triangle', 190, 105, 200, 0.4);
  },
  /** A right answer: three rising bell notes (a major arpeggio). */
  chime(): void {
    blip('sine', 784, 784, 260, 0.24);
    if (!enabled || !audioRunning()) return;
    const a = audio();
    if (!a) return;
    // The later notes are scheduled on the audio clock, not with timers.
    const notes: Array<[number, number]> = [
      [988, 0.09],
      [1319, 0.18],
    ];
    for (const [hz, delay] of notes) {
      const t = a.ctx.currentTime + delay;
      const osc = a.ctx.createOscillator();
      const gain = a.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      osc.connect(gain).connect(a.master);
      osc.start(t);
      osc.stop(t + 0.36);
    }
  },
};
