/**
 * Translator. One tab turns text into Morse and plays it (sound, tree, and
 * optionally a flashing screen and vibration) or saves it as a WAV file. The
 * other turns Morse back into text, typed or keyed on the card.
 */

import { unlockAudio } from '../../audio/context';
import type { Playback } from '../../audio/scheduler';
import { renderWav } from '../../audio/wav';
import { cleanText as cleanAll, decodeMorse, encodeText } from '../../core/morse';
import { playbackTiming } from '../../core/settings';
import { buildTimeline } from '../../core/timeline';
import type { Screen } from '../../router';
import { getSettings, onSettings } from '../../storage/store';
import { S } from '../../strings';
import { createCard } from '../components/card';
import { toggle } from '../components/controls';
import { createLamp } from '../components/lamp';
import { icon } from '../components/icons';
import { h } from '../dom';
import { buzz } from '../haptics';
import { createKeying } from '../keying';
import { copyText, download } from '../share';
import { createTree } from '../tree/tree';
import { playOnTree } from '../treePlayback';

const T = S.translate;
const TEXT_MAX = 120;
const MORSE_MAX = 600;

type Tab = 'toMorse' | 'toText';

/** What the user was doing here. Survives a trip to another screen, not a reload. */
const memory = { tab: 'toMorse' as Tab, text: '', morse: '', flash: false, vibrate: false };

export const translateScreen: Screen = (root) => {
  const tree = createTree({ labels: getSettings().showLabels });
  const card = createCard(tree);
  let alive = true;
  let playback: Playback | null = null;

  // ---- Text to Morse -------------------------------------------------------

  const textIn = h('textarea', {
    class: 'input',
    id: 'tr-text',
    rows: 2,
    maxlength: TEXT_MAX,
    autocapitalize: 'characters',
    spellcheck: 'false',
    placeholder: T.textPlaceholder,
  });
  textIn.value = memory.text;
  const morseOut = h('output', { class: 'result result--mono', for: 'tr-text' });
  const playBtn = h('button', { class: 'btn btn--go', type: 'button' });
  const wavBtn = h('button', { class: 'btn', type: 'button' }, T.wav);
  const copyBtn = h('button', { class: 'btn', type: 'button' }, T.copyMorse);
  const status = h('p', { class: 'status', role: 'status' });
  const speedNote = h('p', { class: 'readout' });

  const lamp = createLamp(T.flashStop, () => stop());

  const flash = toggle({
    id: 'tr-flash',
    label: T.flash,
    hint: T.flashHint,
    value: memory.flash,
    onChange(on) {
      memory.flash = on;
      flash.set(on);
    },
  });
  const canVibrate = typeof navigator.vibrate === 'function';
  const vibrate = toggle({
    id: 'tr-vibrate',
    label: T.vibrate,
    hint: T.vibrateHint,
    value: memory.vibrate,
    onChange(on) {
      memory.vibrate = on;
      vibrate.set(on);
    },
  });

  // Letters, digits and punctuation all play.
  const cleanText = () => cleanAll(textIn.value);
  const say = (text: string) => {
    status.textContent = text;
  };

  const showPlaying = (on: boolean) => {
    playBtn.replaceChildren(icon(on ? 'stop' : 'play'), on ? T.stop : T.play);
  };
  showPlaying(false);

  function stop(): void {
    if (!playback) return;
    playback.stop();
    playback = null;
    lamp.hide();
    if (canVibrate && memory.vibrate) buzz(0);
    showPlaying(false);
  }

  function play(): void {
    if (playback) {
      stop();
      return;
    }
    const text = cleanText();
    if (text === '') return;
    void unlockAudio().then(() => {
      if (!alive || playback) return;
      keying.reset();
      showPlaying(true);
      if (memory.flash) lamp.show();
      playback = playOnTree(tree, buildTimeline(text, playbackTiming(getSettings())), {
        signalStart(s) {
          lamp.set(true);
          if (canVibrate && memory.vibrate) buzz(Math.round(s.end - s.start));
        },
        signalEnd: () => lamp.set(false),
        done: stop,
      });
    });
  }

  const refreshText = () => {
    memory.text = textIn.value;
    const morse = encodeText(textIn.value);
    morseOut.textContent = morse === '' ? T.morseOutEmpty : morse;
    morseOut.classList.toggle('is-empty', morse === '');
    for (const button of [playBtn, wavBtn, copyBtn]) button.disabled = morse === '';
    say('');
  };
  textIn.addEventListener('input', () => {
    stop();
    refreshText();
  });
  playBtn.addEventListener('click', play);
  copyBtn.addEventListener('click', () => {
    void copyText(encodeText(textIn.value)).then((ok) => say(ok ? T.copied : T.copyFailed));
  });
  wavBtn.addEventListener('click', () => {
    const text = cleanText();
    if (text === '') return;
    const s = getSettings();
    wavBtn.disabled = true;
    wavBtn.textContent = T.wavBusy;
    renderWav(buildTimeline(text, playbackTiming(s)), s.toneHz)
      .then((blob) => {
        // Safe on every file system: letters and digits, dashes between.
        const name = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'message';
        download(blob, `morse-${name}.wav`);
      })
      .catch(() => {
        if (alive) say(T.wavFailed);
      })
      .finally(() => {
        wavBtn.textContent = T.wav;
        wavBtn.disabled = cleanText() === '';
      });
  });

  const toMorsePanel = h(
    'div',
    { class: 'stack', role: 'tabpanel', id: 'tr-panel-toMorse', 'aria-labelledby': 'tr-tab-toMorse' },
    h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'tr-text' }, T.textField), textIn),
    h('div', { class: 'field' }, h('span', { class: 'field__label' }, T.morseOut), morseOut),
    h('div', { class: 'row' }, playBtn, wavBtn, copyBtn),
    status,
    flash.el,
    canVibrate ? vibrate.el : null,
    speedNote,
  );

  // ---- Morse to text -------------------------------------------------------

  const morseIn = h('textarea', {
    class: 'input input--mono',
    id: 'tr-morse',
    rows: 3,
    maxlength: MORSE_MAX,
    autocapitalize: 'off',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: T.morsePlaceholder,
    'aria-describedby': 'tr-morse-hint',
  });
  morseIn.value = memory.morse;
  const textOut = h('output', { class: 'result result--big', for: 'tr-morse' });
  const unknown = h('p', { class: 'field__hint', hidden: true }, T.unknown);
  const clearBtn = h('button', { class: 'btn', type: 'button' }, T.clear);

  const refreshMorse = () => {
    memory.morse = morseIn.value;
    const text = decodeMorse(morseIn.value);
    textOut.textContent = text === '' ? T.textOutEmpty : text;
    textOut.classList.toggle('is-empty', text === '');
    unknown.hidden = !text.includes('?');
    clearBtn.disabled = morseIn.value === '';
  };
  morseIn.addEventListener('input', refreshMorse);
  clearBtn.addEventListener('click', () => {
    morseIn.value = '';
    keying.reset();
    refreshMorse();
  });

  /** Add a keyed letter (or a word break) to the end of the Morse field. */
  const append = (piece: string) => {
    const now = morseIn.value.trimEnd();
    const next = piece === '/' ? (now === '' || now.endsWith('/') ? now : `${now} /`) : now === '' ? piece : `${now} ${piece}`;
    if (next.length > MORSE_MAX) return;
    morseIn.value = next;
    morseIn.scrollTop = morseIn.scrollHeight;
    refreshMorse();
  };

  const toTextPanel = h(
    'div',
    { class: 'stack', role: 'tabpanel', id: 'tr-panel-toText', 'aria-labelledby': 'tr-tab-toText' },
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'tr-morse' }, T.morseField),
      morseIn,
      h('p', { class: 'field__hint', id: 'tr-morse-hint' }, T.morseHint),
    ),
    h('div', { class: 'field' }, h('span', { class: 'field__label' }, T.textOut), textOut, unknown),
    h('div', { class: 'row' }, clearBtn),
  );

  // ---- Tabs ----------------------------------------------------------------

  const panels: Record<Tab, HTMLElement> = { toMorse: toMorsePanel, toText: toTextPanel };
  const tabButton = (tab: Tab, label: string) =>
    h(
      'button',
      { class: 'tabs__tab', type: 'button', role: 'tab', id: `tr-tab-${tab}`, 'aria-controls': `tr-panel-${tab}` },
      label,
    );
  const tabs: Record<Tab, HTMLButtonElement> = {
    toMorse: tabButton('toMorse', T.toMorse),
    toText: tabButton('toText', T.toText),
  };

  function show(tab: Tab, focus = false): void {
    memory.tab = tab;
    if (tab === 'toText') stop();
    for (const name of ['toMorse', 'toText'] as const) {
      const on = name === tab;
      tabs[name].setAttribute('aria-selected', String(on));
      tabs[name].tabIndex = on ? 0 : -1;
      panels[name].hidden = !on;
    }
    if (focus) tabs[tab].focus();
  }
  for (const name of ['toMorse', 'toText'] as const) {
    tabs[name].addEventListener('click', () => show(name));
    tabs[name].addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      show(name === 'toMorse' ? 'toText' : 'toMorse', true);
    });
  }

  // ---- The card as a key ---------------------------------------------------

  const keying = createKeying(tree, {
    onPress: stop,
    onDown: (down) => card.el.classList.toggle('is-down', down),
    // Keying always writes Morse, so it brings its tab forward.
    onLetter(_letter, code) {
      if (memory.tab !== 'toText') show('toText');
      append(code);
    },
    onSpace: () => append('/'),
    onInvalid: () => card.wrong(),
  });
  keying.addArea(card.el);

  const applySettings = () => {
    const s = getSettings();
    tree.setLabels(s.showLabels);
    speedNote.textContent = T.speedNote(s.wpm);
  };
  applySettings();
  const offSettings = onSettings(applySettings);

  root.append(
    h(
      'div',
      { class: 'duo duo--form-first' },
      h(
        'div',
        { class: 'duo__head' },
        h('header', { class: 'page__head' }, h('h1', {}, T.title), h('p', {}, T.lead)),
      ),
      card.el,
      h(
        'section',
        { class: 'panel duo__side' },
        h('div', { class: 'tabs', role: 'tablist', 'aria-label': T.tabs }, tabs.toMorse, tabs.toText),
        toMorsePanel,
        toTextPanel,
      ),
    ),
  );
  refreshText();
  refreshMorse();
  show(memory.tab);

  return () => {
    alive = false;
    stop();
    keying.destroy();
    offSettings();
    lamp.destroy();
  };
};
