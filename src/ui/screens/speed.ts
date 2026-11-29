/**
 * Keying speed test: five words, keyed on the card as fast and as cleanly as
 * possible. Timed from the first press to the last release and scored in WPM
 * (gross, accuracy, and net = gross x accuracy, which goes on the record).
 */

import { sfx } from '../../audio/sfx';
import { CHALLENGE_WORDS } from '../../core/challenge';
import { localDay, wordForDay } from '../../core/daily';
import { charBranch } from '../../core/morse';
import { SPEED_WORDS, roundTenth, scoreRun } from '../../core/speedtest';
import type { Screen } from '../../router';
import { getProgress, getSettings, onSettings, updateProgress } from '../../storage/store';
import { S } from '../../strings';
import { createCard } from '../components/card';
import { icon } from '../components/icons';
import { h } from '../dom';
import { createKeying } from '../keying';
import { createTree } from '../tree/tree';

const T = S.speed;

/** Five different words, never today's daily. */
function pickWords(): string[] {
  const daily = wordForDay(localDay(new Date()));
  const pool = CHALLENGE_WORDS.filter((w) => w !== daily);
  const out: string[] = [];
  while (out.length < SPEED_WORDS) {
    const w = pool[Math.floor(Math.random() * pool.length)]!;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

const tenths = (wpm: number) => roundTenth(wpm).toFixed(1);

export const speedScreen: Screen = (root) => {
  const tree = createTree({ labels: getSettings().showLabels });
  const card = createCard(tree);

  let state: 'ready' | 'running' | 'over' = 'ready';
  let targets: string[] = [];
  let keyed: string[] = [];
  let index = 0;
  let firstPress: number | null = null;
  let lastRelease = 0;

  // ---- Pieces ------------------------------------------------------------------

  const bestLine = h('p', { class: 'readout' });
  const paintBest = () => {
    const best = getProgress().speedBest10;
    bestLine.textContent = best > 0 ? T.best((best / 10).toFixed(1)) : '';
  };
  paintBest();

  const startBtn = h('button', { class: 'btn btn--go', type: 'button' }, icon('play'), T.start);
  const ready = h('div', { class: 'stack' }, h('p', {}, T.lead), bestLine, h('div', { class: 'row' }, startBtn));

  const counter = h('p', { class: 'readout' });
  const slots = h('div', { class: 'board__row speed__word', 'aria-hidden': 'true' });
  const say = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
  const status = h('p', { class: 'field__hint' });
  const running = h(
    'div',
    { class: 'stack', hidden: true },
    counter,
    h('p', { class: 'field__label' }, T.target),
    slots,
    say,
    status,
    h('p', { class: 'field__hint' }, T.hint),
  );

  const netLine = h('p', { class: 'speed__net' });
  const detail = h('p', {});
  const verdict = h('p', { class: 'reveal__verdict' });
  const beat = h('p', { class: 'readout' });
  const againBtn = h('button', { class: 'btn btn--go', type: 'button' }, T.again);
  const over = h(
    'div',
    { class: 'stack reveal', hidden: true, tabindex: -1 },
    verdict,
    h('p', { class: 'field__label' }, T.net),
    netLine,
    detail,
    beat,
    h('div', { class: 'row' }, againBtn, h('a', { class: 'btn', href: '#/learn' }, T.back)),
  );

  // ---- Round -------------------------------------------------------------------

  function paintWord(): void {
    const target = targets[index] ?? '';
    const got = keyed[index] ?? '';
    counter.textContent = T.word(index + 1, targets.length);
    slots.replaceChildren(
      ...Array.from(target, (ch, i) => {
        const typed = got[i];
        const cls = typed === undefined ? 'slot slot--typed' : typed === ch ? 'slot slot--hit' : 'slot slot--miss';
        // The target letter shows until it is keyed; then what was keyed shows.
        return h('span', { class: cls, 'data-branch': charBranch(ch) }, typed ?? ch);
      }),
    );
    say.textContent = `${target}. ${T.lettersLeft(target.length - got.length)}`;
  }

  function begin(): void {
    state = 'running';
    targets = pickWords();
    keyed = targets.map(() => '');
    index = 0;
    firstPress = null;
    keying.reset();
    ready.hidden = true;
    over.hidden = true;
    running.hidden = false;
    status.textContent = T.waiting;
    paintWord();
  }

  function nextWord(): void {
    index++;
    if (index >= targets.length) {
      finish();
      return;
    }
    paintWord();
  }

  function finish(): void {
    state = 'over';
    keying.reset();
    const ms = lastRelease - (firstPress ?? lastRelease);
    const result = scoreRun(targets, keyed, ms);
    const before = getProgress().speedBest10;
    const net10 = Math.round(result.net * 10);
    const best = net10 > before && result.accuracy >= 0.5;
    if (best) updateProgress((p) => ({ ...p, speedBest10: net10 }));

    verdict.textContent = best ? T.newBest : T.done;
    over.classList.toggle('reveal--solved', best);
    netLine.textContent = T.wpm(tenths(result.net));
    detail.textContent = T.detail(tenths(result.gross), Math.round(result.accuracy * 100), (ms / 1000).toFixed(1));
    beat.textContent = best || before === 0 ? '' : T.toBeat((before / 10).toFixed(1));
    running.hidden = true;
    over.hidden = false;
    over.focus({ preventScroll: true });
    if (best) sfx.chime();
    paintBest();
  }

  startBtn.addEventListener('click', begin);
  againBtn.addEventListener('click', begin);

  // ---- The card as a key -----------------------------------------------------------

  const keying = createKeying(tree, {
    onPress(t) {
      if (state !== 'running') return;
      if (firstPress === null) {
        firstPress = t;
        status.textContent = '';
      }
    },
    onDown: (down) => card.el.classList.toggle('is-down', down),
    onLetter(letter, _code, releasedAt) {
      if (state !== 'running') return;
      lastRelease = releasedAt;
      const target = targets[index]!;
      keyed[index] = (keyed[index] ?? '') + letter;
      paintWord();
      // A word moves on the moment it has all its letters: no waiting.
      if (keyed[index]!.length >= target.length) nextWord();
    },
    // A pause (or a send) mid-word ends it early; the missing letters count as misses.
    onSpace() {
      if (state !== 'running' || (keyed[index] ?? '') === '') return;
      nextWord();
    },
    onInvalid() {
      card.wrong();
    },
  });
  keying.addArea(card.el);

  const offSettings = onSettings((s) => tree.setLabels(s.showLabels));

  root.append(
    h(
      'div',
      { class: 'duo' },
      h(
        'div',
        { class: 'duo__head' },
        h('header', { class: 'page__head' }, h('h1', {}, T.title)),
        h('a', { class: 'back-link', href: '#/learn' }, S.learn.back),
      ),
      card.el,
      h('section', { class: 'panel duo__side' }, ready, running, over),
    ),
  );

  return () => {
    state = 'over';
    keying.destroy();
    offSettings();
  };
};
