/**
 * "How to play": a short, step-by-step guide for someone who has never seen
 * Morse or the tree. Five cards, each with one idea and a small picture, in
 * the words of the device in hand (tap on a phone, click with a mouse, Space
 * on a keyboard, the two sides of a paddle). Opens by itself after the welcome
 * card on a first visit, and from the "?" button on Play any time.
 */

import { pathTo } from '../../core/morse';
import { getSettings } from '../../storage/store';
import { S } from '../../strings';
import { isTouchFirst } from '../device';
import { h } from '../dom';
import { createTree } from '../tree/tree';

export interface GuideOptions {
  /** Called when the guide closes, with where the reader chose to go. */
  onClose?(choice: 'learn' | 'play'): void;
}

/** The key, described for this device and key style. */
function howToKey(): string {
  const G = S.guide;
  const s = getSettings();
  const touch = isTouchFirst();
  if (s.keyStyle === 'paddle') return touch ? G.keyPaddleTouch : s.keyWith === 'keyboard' ? G.keyPaddleKeyboard : G.keyPaddleMouse;
  if (touch) return G.keyTouch;
  return s.keyWith === 'keyboard' ? G.keyKeyboard : G.keyMouse;
}

const sig = (kind: 'dit' | 'dah') => h('span', { class: `guide__sig guide__sig--${kind}`, 'aria-hidden': 'true' });

/** "E = ●" as chips: a letter tile and its signals. */
function example(letter: string, code: string): HTMLElement {
  return h(
    'span',
    { class: 'guide__ex' },
    h('span', { class: 'guide__letter' }, letter),
    h('span', { class: 'guide__eq', 'aria-hidden': 'true' }, '='),
    ...Array.from(code, (c) => sig(c === '.' ? 'dit' : 'dah')),
    h('span', { class: 'visually-hidden' }, code.replace(/\./g, ' dit').replace(/-/g, ' dah')),
  );
}

export function showGuide(options: GuideOptions = {}): void {
  const G = S.guide;

  // A small, real tree for the "follow the tree" step, showing E then A.
  const tree = createTree({ labels: true });
  tree.setLit(pathTo('.-'), '.-');

  const steps: Array<{ title: string; body: Node[] }> = [
    {
      title: G.s1Title,
      body: [
        h('p', {}, G.s1Text),
        h(
          'div',
          { class: 'guide__pair' },
          h('span', { class: 'guide__named' }, sig('dit'), h('b', {}, 'dit'), h('small', {}, G.short)),
          h('span', { class: 'guide__named' }, sig('dah'), h('b', {}, 'dah'), h('small', {}, G.long)),
        ),
        h('div', { class: 'guide__examples' }, example('E', '.'), example('T', '-'), example('A', '.-')),
      ],
    },
    { title: G.s2Title, body: [h('p', { class: 'guide__big' }, howToKey()), h('p', {}, G.s2Text)] },
    { title: G.s3Title, body: [h('div', { class: 'guide__tree' }, tree.el), h('p', {}, G.s3Text)] },
    {
      title: G.s4Title,
      body: [
        h('p', {}, G.s4Text),
        h(
          'div',
          { class: 'guide__strip', 'aria-hidden': 'true' },
          h('span', { class: 'tile', 'data-branch': 'a' }, 'A'),
          h('span', { class: 'guide__cursor' }),
        ),
        h('p', { class: 'guide__try' }, G.s4Try),
      ],
    },
    { title: G.s5Title, body: [h('p', {}, G.s5Text)] },
  ];

  const title = h('h2', { class: 'guide__title', id: 'guide-title' });
  const body = h('div', { class: 'guide__body' });
  const dots = h('div', { class: 'guide__dots', 'aria-hidden': 'true' }, ...steps.map(() => h('span', { class: 'guide__dot' })));
  const count = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
  const back = h('button', { class: 'btn btn--quiet', type: 'button' }, G.back);
  const next = h('button', { class: 'btn btn--go', type: 'button' }, G.next);
  const toLearn = h('button', { class: 'btn btn--go', type: 'button' }, G.goLearn);
  const toPlay = h('button', { class: 'btn', type: 'button' }, G.goPlay);
  const skip = h('button', { class: 'btn btn--quiet guide__skip', type: 'button' }, G.skip);
  const nav = h('div', { class: 'guide__nav' }, back, next, toPlay, toLearn);

  const card = h(
    'div',
    { class: 'welcome__card guide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'guide-title' },
    h('div', { class: 'guide__top' }, h('p', { class: 'guide__label' }, G.label), skip),
    title,
    body,
    dots,
    count,
    nav,
  );
  const overlay = h('div', { class: 'welcome', 'data-no-key': '' }, card);
  const app = document.querySelector<HTMLElement>('#app');
  if (app) app.inert = true;
  document.body.append(overlay);

  let at = 0;
  function paint(): void {
    const step = steps[at]!;
    title.textContent = step.title;
    body.replaceChildren(...step.body);
    [...dots.children].forEach((d, i) => d.classList.toggle('is-on', i === at));
    count.textContent = G.stepOf(at + 1, steps.length);
    const last = at === steps.length - 1;
    back.hidden = at === 0;
    next.hidden = last;
    toLearn.hidden = !last;
    toPlay.hidden = !last;
    (last ? toLearn : next).focus({ preventScroll: true });
  }

  function close(choice: 'learn' | 'play'): void {
    window.removeEventListener('hashchange', onLeave);
    overlay.remove();
    if (app) app.inert = false;
    options.onClose?.(choice);
  }

  back.addEventListener('click', () => {
    at = Math.max(0, at - 1);
    paint();
  });
  next.addEventListener('click', () => {
    at = Math.min(steps.length - 1, at + 1);
    paint();
  });
  toLearn.addEventListener('click', () => close('learn'));
  toPlay.addEventListener('click', () => close('play'));
  skip.addEventListener('click', () => close('play'));
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close('play');
    if (e.key === 'ArrowRight' && at < steps.length - 1) next.click();
    if (e.key === 'ArrowLeft' && at > 0) back.click();
  });

  // Leaving the page (the phone's back button, say) closes the guide too;
  // it must never stay stuck over another screen.
  const onLeave = () => {
    window.removeEventListener('hashchange', onLeave);
    overlay.remove();
    if (app) app.inert = false;
  };
  window.addEventListener('hashchange', onLeave);

  paint();
}
