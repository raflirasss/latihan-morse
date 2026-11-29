/** Settings: everything adjustable about the key, the sound and the look. */

import { unlockAudio } from '../../audio/context';
import { playTimeline, type Playback } from '../../audio/scheduler';
import { beep } from '../../audio/tone';
import { LIMITS, type NumericSetting, type Settings } from '../../core/settings';
import { buildTimeline } from '../../core/timeline';
import { playbackFromWpm } from '../../core/timing';
import type { Screen } from '../../router';
import { getSettings, onSettings, resetSettings, setSettings } from '../../storage/store';
import { S } from '../../strings';
import { createCalibration } from '../components/calibration';
import { confirmButton } from '../components/confirmButton';
import { choice, slider, toggle } from '../components/controls';
import { h } from '../dom';
import { isTouchFirst, onDeviceChange } from '../device';
import { canVibrate } from '../haptics';
import { onSystemMotion, systemReducesMotion } from '../motion';

type BooleanSetting = 'farnsworth' | 'showLabels' | 'reduceMotion' | 'uiSounds' | 'vibrate';

export const settingsScreen: Screen = (root) => {
  const T = S.settings;
  const initial = getSettings();
  /** Everything that has to be repainted when a setting changes. */
  const syncs: Array<(s: Settings) => void> = [];
  let alive = true;

  const range = (
    key: NumericSetting,
    label: string,
    format: (n: number) => string,
    hint?: string,
    onCommit?: () => void,
  ) => {
    const control = slider({
      id: `set-${key}`,
      label,
      hint,
      ...LIMITS[key],
      value: initial[key],
      format,
      onInput: (value) => setSettings({ [key]: value } as Partial<Settings>),
      onCommit,
    });
    syncs.push((s) => control.set(s[key]));
    return control;
  };

  const flipControl = (key: BooleanSetting, label: string, hint?: string) => {
    const control = toggle({
      id: `set-${key}`,
      label,
      hint,
      value: initial[key],
      onChange: (on) => setSettings({ [key]: on } as Partial<Settings>),
    });
    syncs.push((s) => control.set(s[key]));
    return control;
  };
  const flip = (key: BooleanSetting, label: string, hint?: string) => flipControl(key, label, hint).el;

  // When the system asks for less motion, the switch shows that and cannot override it.
  const motion = flipControl('reduceMotion', T.look.reduceMotion, T.look.reduceMotionHint);
  const paintMotion = () => {
    const system = systemReducesMotion();
    motion.setLocked(system ? T.look.reduceMotionSystem : null);
    motion.set(system || getSettings().reduceMotion);
  };
  syncs.push(paintMotion);
  const offSystemMotion = onSystemMotion(paintMotion);

  const panel = (title: string, ...children: Node[]) =>
    h('section', { class: 'panel' }, h('h2', { class: 'panel__title' }, title), ...children);

  // Playback speed, with a preview so the numbers can be heard.
  const timingOf = (s: Settings) => playbackFromWpm(s.wpm, s.farnsworth ? s.overallWpm : s.wpm);
  const overall = range('overallWpm', T.speed.overall, T.wpm);
  const readout = h('p', { class: 'readout' });
  const hear = h('button', { class: 'btn', type: 'button' }, T.speed.hear);
  let playback: Playback | null = null;

  const stopHear = () => {
    playback?.stop();
    playback = null;
    hear.textContent = T.speed.hear;
  };
  hear.addEventListener('click', () => {
    if (playback) {
      stopHear();
      return;
    }
    void unlockAudio().then((ok) => {
      if (!ok || !alive || playback) return;
      hear.textContent = T.speed.stop;
      playback = playTimeline(buildTimeline('PARIS', timingOf(getSettings())), { done: stopHear });
    });
  });
  syncs.push((s) => {
    const p = timingOf(s);
    const text = T.speed.readout(Math.round(p.dot), Math.round(p.dash), Math.round(p.letterGap));
    overall.setDisabled(!s.farnsworth);
    // The overall speed can never be faster than the letters themselves.
    overall.setMax(s.wpm);
    if (text === readout.textContent) return;
    stopHear(); // the speed changed under a preview that was still playing
    readout.textContent = text;
  });

  // What keys Morse on a computer.
  const keyWithHint = h('p', { class: 'field__hint' });
  const keyWith = choice({
    id: 'set-keyWith',
    label: T.hand.keyWith,
    options: [
      { value: 'mouse', label: T.hand.keyWithMouse },
      { value: 'keyboard', label: T.hand.keyWithKeyboard },
    ],
    value: initial.keyWith,
    onChange: (value) => setSettings({ keyWith: value }),
  });
  keyWith.el.append(keyWithHint, h('p', { class: 'field__hint' }, T.hand.keyWithTouch));
  // On a phone there is nothing to choose: the card is always the key. Say that instead.
  const touchNote = h('p', { class: 'field__hint' }, T.hand.keyWithOnTouch);
  const paintDevice = () => {
    const touch = isTouchFirst();
    keyWith.el.hidden = touch;
    touchNote.hidden = !touch;
  };
  paintDevice();
  const offDevice = onDeviceChange(paintDevice);
  syncs.push((s) => {
    keyWith.set(s.keyWith);
    keyWithHint.textContent = s.keyWith === 'mouse' ? T.hand.keyWithMouseHint : T.hand.keyWithKeyboardHint;
  });

  // Vibration: only switchable where the device can actually do it.
  const vibrateControl = flipControl('vibrate', T.sound.vibrate, T.sound.vibrateHint);
  if (!canVibrate()) vibrateControl.setLocked(T.sound.vibrateNone);

  // Straight key or iambic paddle, and the paddle's speed.
  const styleHint = h('p', { class: 'field__hint' });
  const keyStyle = choice({
    id: 'set-keyStyle',
    label: T.hand.keyStyle,
    options: [
      { value: 'straight', label: T.hand.keyStyleStraight },
      { value: 'paddle', label: T.hand.keyStylePaddle },
    ],
    value: initial.keyStyle,
    onChange: (value) => setSettings({ keyStyle: value }),
  });
  keyStyle.el.append(styleHint);
  const paddleSpeed = range('paddleWpm', T.hand.paddleWpm, T.wpm, T.hand.paddleWpmHint);
  syncs.push((s) => {
    keyStyle.set(s.keyStyle);
    styleHint.textContent = s.keyStyle === 'paddle' ? T.hand.keyStylePaddleHint : T.hand.keyStyleStraightHint;
    paddleSpeed.el.hidden = s.keyStyle !== 'paddle';
    // The paddle times its own dits and dahs: the press-length split does not apply.
    threshold.el.hidden = s.keyStyle === 'paddle';
    calibration.el.hidden = s.keyStyle === 'paddle';
  });

  const threshold = range('dotDashThreshold', T.hand.threshold, T.ms, T.hand.thresholdHint);

  const calibration = createCalibration((ms) => setSettings({ dotDashThreshold: ms }));
  const preview = () => void beep();

  // Language: applied by reloading, so every screen comes back in it.
  const language = choice({
    id: 'set-language',
    label: T.language.label,
    options: [
      { value: 'auto', label: T.language.auto },
      { value: 'en', label: T.language.en },
      { value: 'id', label: T.language.id },
    ],
    value: initial.language,
    onChange(value) {
      if (value === getSettings().language) return;
      setSettings({ language: value });
      location.reload();
    },
  });
  language.el.append(h('p', { class: 'field__hint' }, T.language.hint));

  const resetNote = h('p', { class: 'status', role: 'status' });
  const reset = confirmButton(T.reset, T.resetArmed, () => {
    resetSettings();
    resetNote.textContent = T.resetDone;
  });

  root.append(
    h(
      'div',
      { class: 'settings' },
      h('header', { class: 'settings__head' }, h('h1', {}, T.title), h('p', {}, T.lead)),
      panel(
        T.hand.title,
        keyWith.el,
        touchNote,
        keyStyle.el,
        paddleSpeed.el,
        threshold.el,
        calibration.el,
        range('letterCommit', T.hand.letterCommit, T.ms, T.hand.letterCommitHint).el,
        range('wordCommit', T.hand.wordCommit, T.ms, T.hand.wordCommitHint).el,
        range('pathHold', T.hand.pathHold, T.ms, T.hand.pathHoldHint).el,
      ),
      panel(
        T.sound.title,
        range('volume', T.sound.volume, T.percent, undefined, preview).el,
        range('toneHz', T.sound.tone, T.hz, undefined, preview).el,
        flip('uiSounds', T.sound.uiSounds, T.sound.uiSoundsHint),
        vibrateControl.el,
      ),
      panel(
        T.speed.title,
        h('p', { class: 'panel__lead' }, T.speed.lead),
        range('wpm', T.speed.wpm, T.wpm).el,
        flip('farnsworth', T.speed.farnsworth, T.speed.farnsworthHint),
        overall.el,
        range('learnWpm', T.speed.learnWpm, T.wpm, T.speed.learnWpmHint).el,
        readout,
        hear,
      ),
      panel(T.language.title, language.el),
      panel(
        T.look.title,
        flip('showLabels', T.look.labels, T.look.labelsHint),
        motion.el,
      ),
      h('div', { class: 'stack stack--tight' }, reset.el, resetNote),
    ),
  );

  const sync = (s: Settings) => {
    for (const fn of syncs) fn(s);
  };
  sync(initial);
  const offSettings = onSettings(sync);

  return () => {
    alive = false;
    offSettings();
    offSystemMotion();
    offDevice();
    stopHear();
    calibration.destroy();
    reset.destroy();
  };
};
