/**
 * Numbers and punctuation: the characters that run past the edge of the
 * card. A fold-out list of them with their codes. While keying, the ones the
 * signals so far could still become are picked out, and the list opens by
 * itself the moment the path leaves the card.
 */

import { CODES, DIGITS, PUNCTUATION, onCard, type Char } from '../../core/morse';
import { S } from '../../strings';
import { h } from '../dom';
import { motionOK } from '../motion';

const pretty = (code: string) => code.replace(/\./g, '·').replace(/-/g, '–');

export interface Symbols {
  el: HTMLDetailsElement;
  /** Signals keyed so far for the character in progress ("" when none). */
  setPending(code: string): void;
  /** A digit or punctuation mark was just keyed. */
  flash(ch: Char): void;
}

export function createSymbols(): Symbols {
  const chips = new Map<Char, HTMLElement>();
  const group = (chars: readonly Char[]) =>
    h(
      'div',
      { class: 'syms__grid' },
      ...chars.map((ch) => {
        const chip = h(
          'span',
          { class: 'sym', title: pretty(CODES[ch]) },
          h('span', { class: 'sym__char' }, ch),
          h('span', { class: 'sym__code' }, pretty(CODES[ch])),
        );
        chips.set(ch, chip);
        return chip;
      }),
    );

  const el = h(
    'details',
    { class: 'syms', 'data-no-key': '' },
    h('summary', { class: 'syms__title' }, S.play.symbols),
    h('p', { class: 'field__hint' }, S.play.symbolsHint),
    group(DIGITS),
    group(PUNCTUATION),
  );

  return {
    el,
    setPending(code) {
      for (const [ch, chip] of chips) {
        const c = CODES[ch];
        chip.classList.toggle('is-candidate', code !== '' && c.startsWith(code) && c !== code);
        chip.classList.toggle('is-exact', code !== '' && c === code);
      }
      // Off the card, this list is the only map left: open it.
      if (code !== '' && !onCard(code)) el.open = true;
    },
    flash(ch) {
      const chip = chips.get(ch);
      if (!chip) return;
      el.open = true;
      if (!motionOK() || typeof chip.animate !== 'function') return;
      chip.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.25)', offset: 0.4 }, { transform: 'scale(1)' }],
        { duration: 260, easing: 'ease-out' },
      );
    },
  };
}
