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
import { slider, toggle } from '../components/controls';
import { h } from '../dom';

type BooleanSetting = 'farnsworth' | 'showLabels' | 'reduceMotion' | 'uiSounds';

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

  const flip = (key: BooleanSetting, label: string, hint?: string) => {
    const control = toggle({
      id: `set-${key}`,
      label,
      hint,
      value: initial[key],
      onChange: (on) => setSettings({ [key]: on } as Partial<Settings>),
    });
    syncs.push((s) => control.set(s[key]));
    return control.el;
  };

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
    if (text === readout.textContent) return;
    stopHear(); // the speed changed under a preview that was still playing
    readout.textContent = text;
  });

  const calibration = createCalibration((ms) => setSettings({ dotDashThreshold: ms }));
  const preview = () => void beep();

  const reset = h('button', { class: 'btn btn--quiet', type: 'button' }, T.reset);
  reset.addEventListener('click', () => resetSettings());

  root.append(
    h(
      'div',
      { class: 'settings' },
      h('header', { class: 'settings__head' }, h('h1', {}, T.title), h('p', {}, T.lead)),
      panel(
        T.hand.title,
        range('dotDashThreshold', T.hand.threshold, T.ms, T.hand.thresholdHint).el,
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
      ),
      panel(
        T.speed.title,
        h('p', { class: 'panel__lead' }, T.speed.lead),
        range('wpm', T.speed.wpm, T.wpm).el,
        flip('farnsworth', T.speed.farnsworth, T.speed.farnsworthHint),
        overall.el,
        readout,
        hear,
      ),
      panel(
        T.look.title,
        flip('showLabels', T.look.labels, T.look.labelsHint),
        flip('reduceMotion', T.look.reduceMotion, T.look.reduceMotionHint),
      ),
      reset,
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
    stopHear();
    calibration.destroy();
  };
};
