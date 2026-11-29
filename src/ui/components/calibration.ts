/**
 * The calibration flow: five taps, then five holds. The maths lives in
 * core/calibration; this is the little machine around it.
 */

import { keyDown, keyUp } from '../../audio/tone';
import { CALIBRATION_SAMPLES, calibrateThreshold } from '../../core/calibration';
import { LIMITS } from '../../core/settings';
import { getSettings } from '../../storage/store';
import { createKeyer, type Keyer } from '../../input/keyer';
import { S } from '../../strings';
import { h } from '../dom';

export interface Calibration {
  el: HTMLElement;
  /** Abandon a run in progress (the screen is going away). */
  destroy(): void;
}

export function createCalibration(onThreshold: (ms: number) => void): Calibration {
  const T = S.settings.calibrate;
  const N = CALIBRATION_SAMPLES;

  const message = h('p', { class: 'calib__msg', 'aria-live': 'polite' }, T.intro);
  const pips = [
    ...Array.from({ length: N }, () => h('span', { class: 'pip pip--dit' })),
    ...Array.from({ length: N }, () => h('span', { class: 'pip pip--dah' })),
  ];
  const pipRow = h('div', { class: 'calib__pips', 'aria-hidden': 'true', hidden: true }, ...pips);
  const pad = h('button', { class: 'pad', type: 'button', hidden: true }, T.pad);
  const start = h('button', { class: 'btn', type: 'button' }, T.start);
  const stopBtn = h('button', { class: 'btn btn--quiet', type: 'button', hidden: true }, T.cancel);

  let keyer: Keyer | null = null;
  let phase: 'tap' | 'hold' = 'tap';
  let taps: number[] = [];
  let holds: number[] = [];
  let downAt: number | null = null;

  function end(text: string): void {
    keyer?.destroy();
    keyer = null;
    downAt = null;
    keyUp();
    const hadFocus = document.activeElement === pad;
    pad.hidden = true;
    pad.classList.remove('is-down');
    stopBtn.hidden = true;
    start.hidden = false;
    start.textContent = T.again;
    message.textContent = text;
    if (hadFocus) start.focus();
  }

  function record(ms: number): void {
    if (phase === 'tap') {
      taps.push(ms);
      pips[taps.length - 1]?.classList.add('is-on');
      if (taps.length === N) {
        phase = 'hold';
        message.textContent = T.holdStep;
      }
      return;
    }
    holds.push(ms);
    pips[N + holds.length - 1]?.classList.add('is-on');
    if (holds.length < N) return;

    const result = calibrateThreshold(taps, holds, LIMITS.dotDashThreshold);
    if (result.ok) {
      onThreshold(result.threshold);
      end(T.result(result.tapMs, result.holdMs, result.threshold));
    } else {
      end(T.tooClose);
    }
  }

  start.addEventListener('click', () => {
    phase = 'tap';
    taps = [];
    holds = [];
    for (const pip of pips) pip.classList.remove('is-on');
    message.textContent = T.tapStep;
    pipRow.hidden = false;
    pad.hidden = false;
    stopBtn.hidden = false;
    start.hidden = true;

    keyer = createKeyer({
      allows: (source) => getSettings().keyWith === source,
      onPress(t) {
        downAt = t;
        pad.classList.add('is-down');
        keyDown();
      },
      onRelease(t) {
        pad.classList.remove('is-down');
        keyUp();
        if (downAt === null) return;
        const ms = t - downAt;
        downAt = null;
        record(ms);
      },
      onCancel() {
        // An interrupted press is not a sample.
        downAt = null;
        pad.classList.remove('is-down');
        keyUp();
      },
    });
    keyer.addArea(pad);
    pad.focus();
  });

  stopBtn.addEventListener('click', () => end(T.cancelled));

  return {
    el: h(
      'div',
      { class: 'calib' },
      h('h3', { class: 'calib__title' }, T.title),
      message,
      pipRow,
      pad,
      h('div', { class: 'calib__actions' }, start, stopBtn),
    ),
    destroy() {
      keyer?.destroy();
      keyer = null;
      keyUp();
    },
  };
}
