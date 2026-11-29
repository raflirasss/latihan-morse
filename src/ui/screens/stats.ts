/**
 * Stats: how well each letter is heard and how fast it is keyed, shown as a
 * heatmap on the tree itself, so the weak spots sit where the letters live.
 */

import { CODES, DIGITS, LETTERS, PUNCTUATION, type Char } from '../../core/morse';
import {
  accuracy,
  hardestToHear,
  hasAnyStats,
  slowestToKey,
  speedWpm,
  type StatsData,
} from '../../core/stats';
import type { Screen } from '../../router';
import { getSettings, getStats, onSettings, resetStats } from '../../storage/store';
import { S } from '../../strings';
import { createCard } from '../components/card';
import { confirmButton } from '../components/confirmButton';
import { h } from '../dom';
import { createTree } from '../tree/tree';

const T = S.stats;

type View = 'hearing' | 'keying';

/** Keying speeds are drawn on a fixed scale, so the map means the same thing next week. */
const WPM_LOW = 5;
const WPM_HIGH = 25;

let lastView: View = 'hearing';

function heatFor(data: StatsData, view: View): Map<string, number> {
  const levels = new Map<string, number>();
  for (const letter of LETTERS) {
    const rec = data[letter];
    if (view === 'hearing') {
      const acc = accuracy(rec);
      if (acc) levels.set(CODES[letter], acc.rate);
    } else {
      const wpm = speedWpm(rec);
      if (wpm !== null) levels.set(CODES[letter], (wpm - WPM_LOW) / (WPM_HIGH - WPM_LOW));
    }
  }
  return levels;
}

function valueText(data: StatsData, letter: Char, view: View): string {
  if (view === 'hearing') {
    const acc = accuracy(data[letter]);
    return acc ? T.percent(Math.round(acc.rate * 100)) : T.none;
  }
  const wpm = speedWpm(data[letter]);
  return wpm === null ? T.none : T.wpm(Math.round(wpm));
}

function describe(data: StatsData, letter: Char): string {
  const rec = data[letter];
  const acc = accuracy(rec);
  const wpm = speedWpm(rec);
  return [
    acc ? T.heard(acc.right, acc.total) : T.notHeard,
    wpm !== null ? T.keyed(Math.round(wpm), rec!.keyed.length) : T.notKeyed,
  ].join('. ');
}

export const statsScreen: Screen = (root) => {
  const data = getStats();
  const tree = createTree({ labels: true });
  const card = createCard(tree, { still: true });
  let view = lastView;
  let picked: Char | null = null;

  // Tabs
  const tabButton = (name: View, label: string) =>
    h('button', { class: 'tabs__tab', type: 'button', role: 'tab', id: `stats-tab-${name}` }, label);
  const tabs: Record<View, HTMLButtonElement> = {
    hearing: tabButton('hearing', T.hearing),
    keying: tabButton('keying', T.keying),
  };

  const lead = h('p', { class: 'panel__lead' });
  const legendLow = h('span', {});
  const legendHigh = h('span', {});
  const legend = h(
    'div',
    { class: 'legend', 'aria-hidden': 'true' },
    h('div', { class: 'legend__scale' }, legendLow, h('span', { class: 'legend__bar' }), legendHigh),
    h('p', { class: 'legend__empty' }, T.legendEmpty),
  );

  const weakTitle = h('h2', { class: 'panel__subtitle' });
  const weakList = h('div', { class: 'letter-row' });
  const detail = h('p', { class: 'detail', role: 'status' }, T.pick);
  const grid = h('div', { class: 'letter-grid', role: 'group', 'aria-label': T.all });
  const extraGrid = h('div', { class: 'letter-grid', role: 'group', 'aria-label': T.extra });
  const buttons = new Map<Char, HTMLButtonElement>();

  function pick(letter: Char | null): void {
    picked = letter;
    tree.setMarked(letter === null ? null : CODES[letter]);
    for (const [l, b] of buttons) b.setAttribute('aria-pressed', String(l === letter));
    detail.textContent = letter === null ? T.pick : `${letter}  ${CODES[letter].replace(/\./g, '·').replace(/-/g, '–')}. ${describe(data, letter)}.`;
  }

  function letterButton(letter: Char, value: string): HTMLButtonElement {
    const b = h(
      'button',
      {
        class: 'letter-btn',
        type: 'button',
        'aria-pressed': String(letter === picked),
        'aria-label': `${letter}. ${describe(data, letter)}`,
      },
      h('span', { class: 'letter-btn__letter' }, letter),
      h('span', { class: 'letter-btn__value' }, value),
    );
    b.addEventListener('click', () => pick(picked === letter ? null : letter));
    return b;
  }

  function paint(): void {
    lastView = view;
    for (const name of ['hearing', 'keying'] as const) {
      tabs[name].setAttribute('aria-selected', String(name === view));
      tabs[name].tabIndex = name === view ? 0 : -1;
    }
    lead.textContent = view === 'hearing' ? T.hearingLead : T.keyingLead;
    const [low, high] = view === 'hearing' ? T.legendHearing : T.legendKeying;
    legendLow.textContent = low;
    legendHigh.textContent = high;
    tree.setHeat(heatFor(data, view));

    weakTitle.textContent = view === 'hearing' ? T.hardest : T.slowest;
    const weak = view === 'hearing' ? hardestToHear(data) : slowestToKey(data);
    weakList.replaceChildren(
      ...(weak.length === 0
        ? [h('p', { class: 'field__hint' }, T.notEnough)]
        : weak.map((letter) => letterButton(letter, valueText(data, letter, view)))),
    );

    buttons.clear();
    const fill = (target: HTMLElement, chars: readonly Char[]) =>
      target.replaceChildren(
        ...chars.map((letter) => {
          const b = letterButton(letter, valueText(data, letter, view));
          buttons.set(letter, b);
          return b;
        }),
      );
    fill(grid, LETTERS);
    // Numbers and signs are off the card, so they have no place on the heat map: a list only.
    fill(extraGrid, [...DIGITS, ...PUNCTUATION]);
    pick(picked);
  }

  for (const name of ['hearing', 'keying'] as const) {
    tabs[name].addEventListener('click', () => {
      view = name;
      paint();
    });
    tabs[name].addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      view = name === 'hearing' ? 'keying' : 'hearing';
      paint();
      tabs[view].focus();
    });
  }

  const offSettings = onSettings((s) => tree.setLabels(s.showLabels));
  tree.setLabels(getSettings().showLabels);

  const empty = !hasAnyStats(data);
  /** What the router calls on leaving. Replaced when the screen redraws itself. */
  let cleanup = () => {
    offSettings();
    forget.destroy();
  };
  const forget = confirmButton(T.forget, T.forgetArmed, () => {
    resetStats();
    // Draw the screen again from the now-empty stats.
    cleanup();
    root.replaceChildren();
    cleanup = statsScreen(root, []);
  });
  root.append(
    h(
      'div',
      { class: 'duo' },
      h(
        'div',
        { class: 'duo__head' },
        h('header', { class: 'page__head' }, h('h1', {}, T.title), h('p', {}, T.lead)),
      ),
      card.el,
      h(
        'section',
        { class: 'panel duo__side' },
        h('div', { class: 'tabs', role: 'tablist', 'aria-label': T.tabs }, tabs.hearing, tabs.keying),
        lead,
        legend,
        empty ? h('p', { class: 'empty' }, T.empty) : null,
        weakTitle,
        weakList,
        h('h2', { class: 'panel__subtitle' }, T.all),
        grid,
        h('h2', { class: 'panel__subtitle' }, T.extra),
        extraGrid,
        detail,
        empty ? null : h('div', { class: 'stack stack--tight' }, forget.el, h('p', { class: 'field__hint' }, T.forgetNote)),
      ),
    ),
  );
  paint();

  return () => cleanup();
};
