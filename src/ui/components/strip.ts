/**
 * The output strip: a tray of letter tiles. Each tile takes the colour of its
 * branch, so the strip quietly repeats the tree's colour code. A dashed slot
 * at the end shows the signals keyed so far for the letter in progress.
 */

import { MORSE, branchOf, isLetter, type Letter } from '../../core/morse';
import { S } from '../../strings';
import { h } from '../dom';
import { motionOK } from '../motion';

/** The strip keeps this many characters; older ones fall off the left end. */
export const TAPE_MAX = 160;

export interface Strip {
  el: HTMLElement;
  /**
   * Append a letter. Given a starting rectangle, it flies in from there.
   * A `reply` tile is the card talking back, drawn hollow.
   */
  addLetter(letter: Letter, from: DOMRect | null, reply?: boolean): void;
  /** Replace everything with this text, without animation. */
  set(text: string): void;
  addSpace(): void;
  /** Signals keyed so far for the unfinished letter, e.g. ".-". */
  setPending(code: string): void;
  clear(): void;
  destroy(): void;
}

function tile(letter: Letter): HTMLSpanElement {
  return h('span', { class: 'tile', 'data-branch': branchOf(MORSE[letter]) }, letter);
}

function gap(): HTMLSpanElement {
  return h('span', { class: 'tile-gap' }, ' ');
}

export function createStrip(initial: string): Strip {
  const empty = h('span', { class: 'strip__empty' }, S.play.stripEmpty);
  const tape = h('span', {
    class: 'strip__tape',
    role: 'log',
    'aria-live': 'polite',
    'aria-label': S.play.stripLabel,
  });
  const pending = h('span', { class: 'strip__pending', 'aria-hidden': 'true', hidden: true });
  const scroll = h('div', { class: 'strip__scroll' }, empty, tape, pending);
  const el = h('div', { class: 'strip' }, scroll);

  const flyers = new Set<HTMLElement>();
  let pendingCode = '';

  for (const ch of initial) tape.append(isLetter(ch) ? tile(ch) : gap());

  const refresh = () => {
    empty.hidden = tape.childElementCount > 0 || pendingCode !== '';
    while (tape.childElementCount > TAPE_MAX) tape.firstElementChild?.remove();
    scroll.scrollLeft = scroll.scrollWidth;
  };
  refresh();

  function fly(target: HTMLElement, letter: Letter, from: DOMRect): void {
    const to = target.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);

    const flyer = tile(letter);
    flyer.className = target.className;
    flyer.classList.add('tile--flying');
    flyer.setAttribute('aria-hidden', 'true');
    flyer.style.left = `${to.left}px`;
    flyer.style.top = `${to.top}px`;
    document.body.append(flyer);
    flyers.add(flyer);
    target.classList.add('is-arriving');

    const flight = flyer.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(0.7)`, opacity: 0.4 },
        { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 28}px) scale(1.3)`, opacity: 1, offset: 0.55 },
        { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
      ],
      { duration: 460, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' },
    );
    const land = () => {
      flyer.remove();
      flyers.delete(flyer);
      target.classList.remove('is-arriving');
      target.classList.add('is-landed');
    };
    flight.onfinish = land;
    flight.oncancel = land;
  }

  return {
    el,
    addLetter(letter, from, reply = false) {
      const target = tile(letter);
      if (reply) target.classList.add('tile--reply');
      tape.append(target);
      refresh();
      if (from && motionOK() && typeof target.animate === 'function') fly(target, letter, from);
    },
    set(text) {
      tape.replaceChildren(...Array.from(text, (ch) => (isLetter(ch) ? tile(ch) : gap())));
      refresh();
    },
    addSpace() {
      tape.append(gap());
      refresh();
    },
    setPending(code) {
      if (code === pendingCode) return;
      pendingCode = code;
      pending.replaceChildren(
        ...Array.from(code, (s) => h('span', { class: s === '.' ? 'sig sig--dit' : 'sig sig--dah' })),
      );
      pending.hidden = code === '';
      refresh();
    },
    clear() {
      tape.replaceChildren();
      refresh();
    },
    destroy() {
      for (const flyer of flyers) flyer.remove();
      flyers.clear();
    },
  };
}
