/**
 * Plays a timeline. Every tone is scheduled up front on the audio clock, so
 * the rhythm is sample-accurate no matter what the main thread is doing. The
 * visual callbacks are then fired from requestAnimationFrame by reading that
 * same clock: light follows sound, and neither depends on setTimeout.
 */

import type { Timeline, TimelineLetter, TimelineSignal } from '../core/timeline';
import { audioRunning } from './context';
import { RAMP, toneRig } from './tone';

export interface PlaybackHandlers {
  signalStart?(signal: TimelineSignal): void;
  signalEnd?(signal: TimelineSignal): void;
  /** The letter's last tone has ended. */
  letterEnd?(letter: TimelineLetter): void;
  /** The letter's lit path should go dark. */
  letterClear?(letter: TimelineLetter): void;
  /** Everything has played. Not called when playback is stopped. */
  done?(): void;
}

export interface Playback {
  /** Silence the audio and stop firing callbacks. */
  stop(): void;
}

/** Head start so the first tone is never scheduled in the past. */
const LEAD_S = 0.08;

export function playTimeline(timeline: Timeline, on: PlaybackHandlers = {}): Playback {
  interface Cue {
    at: number;
    run(): void;
  }
  const cues: Cue[] = [];
  for (const signal of timeline.signals) {
    cues.push({ at: signal.start, run: () => on.signalStart?.(signal) });
    cues.push({ at: signal.end, run: () => on.signalEnd?.(signal) });
  }
  for (const letter of timeline.letters) {
    cues.push({ at: letter.end, run: () => on.letterEnd?.(letter) });
    cues.push({ at: letter.clearAt, run: () => on.letterClear?.(letter) });
  }
  // Stable sort: at equal times a tone ends before its letter does.
  cues.sort((a, b) => a.at - b.at);

  const rig = audioRunning() ? toneRig() : null;
  let elapsedMs: () => number;

  if (rig) {
    const { ctx, play } = rig;
    const t0 = ctx.currentTime + LEAD_S;
    play.gain.cancelScheduledValues(ctx.currentTime);
    for (const signal of timeline.signals) {
      play.gain.setTargetAtTime(1, t0 + signal.start / 1000, RAMP);
      play.gain.setTargetAtTime(0, t0 + signal.end / 1000, RAMP);
    }
    // What is scheduled "now" is heard a little later; delay the light to match.
    // Read on every frame, not once. Playback is usually scheduled right after
    // a resume, and Chrome reports an output latency of 0 while suspended and
    // only settles a few frames into running (measured: 0, then 32 ms, then
    // 40 ms). A value read once here made the light lead the sound by ~30 ms.
    const latency = () => Math.min(0.5, Math.max(0, ctx.outputLatency || ctx.baseLatency || 0));
    elapsedMs = () => (ctx.currentTime - t0 - latency()) * 1000;
  } else {
    // No audio available: still play the light show, on the system clock.
    const t0 = performance.now() + LEAD_S * 1000;
    elapsedMs = () => performance.now() - t0;
  }

  let next = 0;
  let frame = 0;
  let stopped = false;

  const step = () => {
    frame = 0;
    if (stopped) return;
    const now = elapsedMs();
    while (next < cues.length && cues[next]!.at <= now) {
      cues[next++]!.run();
      if (stopped) return;
    }
    if (next >= cues.length) {
      stopped = true;
      on.done?.();
      return;
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      if (frame) cancelAnimationFrame(frame);
      if (rig) {
        const now = rig.ctx.currentTime;
        rig.play.gain.cancelScheduledValues(now);
        rig.play.gain.setTargetAtTime(0, now, RAMP);
      }
    },
  };
}
