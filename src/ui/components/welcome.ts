/**
 * The welcome gate: shown when someone opens the app (once per visit), before
 * anything else. It says who made it, asks for a language, and a Start button
 * lets them in. Start is also a user gesture, so it wakes the audio: the very
 * first press on the key sounds.
 *
 * Picking a language reloads the page (that is how the whole app switches),
 * and the gate comes back in the new language until Start is pressed.
 */

import { unlockAudio } from '../../audio/context';
import { setSettings } from '../../storage/store';
import { LANG, S, type Lang } from '../../strings';
import { h, svg } from '../dom';

const SEEN_KEY = 'morse-code-trainer:welcomed';

/** Already let in during this visit (this tab)? */
function seenThisVisit(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markSeen(): void {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Blocked storage: the gate simply shows again next load.
  }
}

/** A deep link (a secret message, the daily) keeps its place; otherwise Start goes to Play. */
function destination(): string {
  const hash = location.hash.replace(/^#\/?/, '');
  return hash === '' ? '#/play' : location.hash;
}

export function showWelcome(app: HTMLElement): void {
  if (seenThisVisit()) return;
  const T = S.welcome;

  const mark = svg(
    'svg',
    { class: 'welcome__mark', viewBox: '0 0 64 64', 'aria-hidden': 'true', focusable: 'false' },
    svg('rect', { class: 'brand__card', x: 3, y: 3, width: 58, height: 58, rx: 16 }),
    svg('circle', { class: 'brand__dit', cx: 19, cy: 32, r: 8 }),
    svg('rect', { class: 'brand__dah', x: 32, y: 24, width: 23, height: 16, rx: 8 }),
  );

  const langButton = (lang: Lang, label: string) => {
    const b = h(
      'button',
      { class: 'tabs__tab', type: 'button', role: 'radio', 'aria-checked': String(LANG === lang) },
      label,
    );
    b.setAttribute('aria-selected', String(LANG === lang)); // reuses the tab look
    b.addEventListener('click', () => {
      if (lang === LANG) return;
      // The whole app switches language by reloading; the gate shows again, in that language.
      setSettings({ language: lang });
      location.reload();
    });
    return b;
  };

  const start = h('button', { class: 'btn btn--go welcome__start', type: 'button' }, T.start);
  const dialog = h(
    'div',
    { class: 'welcome__card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'welcome-title' },
    mark,
    h('h1', { class: 'welcome__title', id: 'welcome-title' }, T.title),
    h(
      'p',
      { class: 'welcome__by' },
      T.by,
      ' ',
      h('a', { href: S.credits.siteUrl, target: '_blank', rel: 'noopener' }, S.credits.site),
    ),
    h(
      'div',
      { class: 'welcome__lang' },
      h('p', { class: 'field__label', id: 'welcome-lang' }, T.language),
      h(
        'div',
        { class: 'tabs', role: 'radiogroup', 'aria-labelledby': 'welcome-lang' },
        langButton('en', S.settings.language.en),
        langButton('id', S.settings.language.id),
      ),
    ),
    start,
  );
  const overlay = h('div', { class: 'welcome', 'data-no-key': '' }, dialog);

  // Nothing behind the gate can be reached until Start.
  app.inert = true;
  document.body.append(overlay);
  start.focus();

  const enter = () => {
    markSeen();
    void unlockAudio();
    overlay.remove();
    app.inert = false;
    const to = destination();
    if (location.hash !== to) location.hash = to;
    document.querySelector<HTMLElement>('.screen')?.focus({ preventScroll: true });
    // Screens waiting for the gate to close (the first-visit guide on Play).
    window.dispatchEvent(new Event('welcome-done'));
  };
  start.addEventListener('click', enter);
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') enter();
  });
}
