/**
 * Secret messages. `#/m` is where you write one; `#/m/<payload>` is what the
 * friend opens: the message plays on the tree and stays hidden until they
 * type it correctly or give up.
 */

import { unlockAudio } from '../../audio/context';
import type { Playback } from '../../audio/scheduler';
import { sfx } from '../../audio/sfx';
import { MESSAGE_MAX, decodeMessage, encodeMessage, guessMatches, prepareMessage } from '../../core/messageCodec';
import { MORSE, branchOf, type Letter } from '../../core/morse';
import { LIMITS, playbackTiming } from '../../core/settings';
import { buildTimeline } from '../../core/timeline';
import type { Screen } from '../../router';
import { getSettings, onSettings } from '../../storage/store';
import { S } from '../../strings';
import { createCard } from '../components/card';
import { slider } from '../components/controls';
import { icon } from '../components/icons';
import { h } from '../dom';
import { canShare, copyText, shareOrCopy } from '../share';
import { createTree } from '../tree/tree';
import { playOnTree } from '../treePlayback';

const T = S.secret;

function messageUrl(payload: string): string {
  return `${location.href.split('#')[0]}#/m/${payload}`;
}

const head = (title: string, lead: string) =>
  h('header', { class: 'page__head' }, h('h1', {}, title), h('p', {}, lead));

/** Writing a message and getting its link. */
function compose(root: HTMLElement): () => void {
  // One salt per visit, so the link does not change under you with every keystroke.
  const salt = Math.floor(Math.random() * 256);

  const input = h('input', {
    class: 'input',
    id: 'secret-text',
    type: 'text',
    maxlength: 120,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    placeholder: T.placeholder,
    'aria-describedby': 'secret-rules',
  });
  const count = h('span', { class: 'field__value' });
  const link = h('input', {
    class: 'input input--mono',
    id: 'secret-link',
    type: 'text',
    readonly: true,
  });
  const status = h('p', { class: 'status', role: 'status' });
  const shareBtn = h('button', { class: 'btn btn--go', type: 'button' }, canShare() ? T.share : T.copy);
  const copyBtn = canShare() ? h('button', { class: 'btn', type: 'button' }, T.copy) : null;
  const tryLink = h('a', { class: 'btn btn--quiet' }, T.tryIt);
  const result = h(
    'div',
    { class: 'stack', hidden: true },
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'secret-link' }, T.link),
      link,
    ),
    h('div', { class: 'row' }, shareBtn, copyBtn, tryLink),
    status,
  );

  let url = '';
  const refresh = () => {
    const text = prepareMessage(input.value);
    count.textContent = T.count(text.length, MESSAGE_MAX);
    status.textContent = '';
    result.hidden = text === '';
    if (text === '') return;
    url = messageUrl(encodeMessage(text, salt));
    link.value = url;
    tryLink.href = url;
  };
  input.addEventListener('input', refresh);
  link.addEventListener('focus', () => link.select());

  const say = (text: string) => {
    status.textContent = text;
  };
  shareBtn.addEventListener('click', () => {
    void shareOrCopy({ title: T.shareTitle, text: T.shareText, url }, url).then((outcome) => {
      if (outcome === 'shared') say(T.shared);
      else if (outcome === 'copied') say(T.copied);
      else if (outcome === 'failed') say(T.failed);
    });
  });
  copyBtn?.addEventListener('click', () => {
    void copyText(url).then((ok) => say(ok ? T.copied : T.failed));
  });

  root.append(
    h(
      'div',
      { class: 'page' },
      head(T.title, T.lead),
      h(
        'section',
        { class: 'panel' },
        h(
          'div',
          { class: 'field' },
          h(
            'div',
            { class: 'field__head' },
            h('label', { class: 'field__label', for: 'secret-text' }, T.field),
            count,
          ),
          input,
          h('p', { class: 'field__hint', id: 'secret-rules' }, T.rules),
        ),
        result,
      ),
    ),
  );
  refresh();
  return () => {};
}

/** A link that could not be decoded. */
function broken(root: HTMLElement): () => void {
  root.append(
    h(
      'div',
      { class: 'page' },
      head(T.brokenTitle, T.brokenLead),
      h('div', { class: 'row' }, h('a', { class: 'btn btn--go', href: '#/m' }, T.writeOne)),
    ),
  );
  return () => {};
}

/** Receiving a message: play it, guess it. */
function receive(root: HTMLElement, answer: string): () => void {
  // The names stay off until the message is read: otherwise the lit path spells out the answer.
  const tree = createTree({ labels: false });
  let revealed = false;
  const card = createCard(tree, { still: true });
  const words = answer.split(' ');

  let wpm = getSettings().wpm;
  let playback: Playback | null = null;
  let played = false;
  let tries = 0;
  let alive = true;

  const playBtn = h('button', { class: 'btn btn--go', type: 'button' });
  const showPlaying = (on: boolean) => {
    playBtn.replaceChildren(icon(on ? 'stop' : 'play'), on ? T.stop : played ? T.again : T.play);
  };
  showPlaying(false);

  const stop = () => {
    if (!playback) return;
    playback.stop();
    playback = null;
    showPlaying(false);
  };
  playBtn.addEventListener('click', () => {
    if (playback) {
      stop();
      return;
    }
    void unlockAudio().then(() => {
      if (!alive || playback) return;
      played = true;
      showPlaying(true);
      playback = playOnTree(tree, buildTimeline(answer, playbackTiming(getSettings(), wpm)), {
        done() {
          playback = null;
          showPlaying(false);
        },
      });
    });
  });

  const speed = slider({
    id: 'secret-speed',
    label: T.speed,
    ...LIMITS.wpm,
    value: wpm,
    format: S.settings.wpm,
    onInput(value) {
      wpm = value;
      stop(); // the rhythm changed under a message that was still playing
    },
  });

  const guess = h('input', {
    class: 'input',
    id: 'secret-guess',
    type: 'text',
    maxlength: 120,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
  });
  const feedback = h('p', { class: 'status', role: 'status' });
  const giveUp = h('button', { class: 'btn btn--quiet', type: 'button' }, T.giveUp);
  const form = h(
    'form',
    { class: 'stack', novalidate: true },
    h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'secret-guess' }, T.guess),
      guess,
    ),
    h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, T.check), giveUp),
    feedback,
  );

  const verdict = h('p', { class: 'reveal__verdict' });
  const tiles = h('div', { class: 'reveal__tiles' });
  const reveal = h(
    'div',
    { class: 'stack reveal', hidden: true, tabindex: -1 },
    verdict,
    tiles,
    h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/m' }, T.reply)),
  );

  function open(solved: boolean): void {
    verdict.textContent = solved ? T.solved : T.gaveUp;
    reveal.classList.toggle('reveal--solved', solved);
    tiles.replaceChildren(
      ...words.map((word) =>
        h(
          'span',
          { class: 'reveal__word' },
          ...Array.from(word, (ch) =>
            h('span', { class: 'tile', 'data-branch': branchOf(MORSE[ch as Letter]) }, ch),
          ),
        ),
      ),
    );
    form.hidden = true;
    reveal.hidden = false;
    revealed = true;
    tree.setLabels(getSettings().showLabels);
    reveal.focus({ preventScroll: true });
    if (solved) sfx.chime();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (guess.value.trim() === '') {
      feedback.textContent = T.emptyGuess;
      return;
    }
    if (guessMatches(guess.value, answer)) {
      open(true);
      return;
    }
    tries++;
    feedback.textContent = T.wrong(tries);
    card.wrong();
    guess.select();
  });
  giveUp.addEventListener('click', () => open(false));

  const offSettings = onSettings((s) => {
    if (revealed) tree.setLabels(s.showLabels);
  });

  root.append(
    h(
      'div',
      { class: 'duo' },
      h('div', { class: 'duo__head' }, head(T.gotTitle, T.gotLead)),
      card.el,
      h(
        'section',
        { class: 'panel duo__side' },
        h('p', { class: 'readout' }, T.length(answer.replace(/ /g, '').length, words.length)),
        playBtn,
        speed.el,
        form,
        reveal,
      ),
    ),
  );

  return () => {
    alive = false;
    stop();
    offSettings();
  };
}

export const messageScreen: Screen = (root, params) => {
  const payload = params[0];
  if (payload === undefined) return compose(root);
  const decoded = decodeMessage(payload);
  return decoded.ok ? receive(root, decoded.text) : broken(root);
};
