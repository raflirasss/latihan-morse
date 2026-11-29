import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/space-mono/latin-400.css';
import '@fontsource/space-mono/latin-700.css';
import './styles/base.css';
import './styles/tree.css';
import './styles/play.css';
import './styles/settings.css';
import './styles/share.css';
import './styles/progress.css';
import './styles/learn.css';

import { registerSW } from 'virtual:pwa-register';
import { audioRunning, setVolume, unlockAudio, warmAudio } from './audio/context';
import { setSfxEnabled } from './audio/sfx';
import { setToneHz } from './audio/tone';
import type { Settings } from './core/settings';
import { startRouter, type Screen } from './router';
import { getSettings, onSettings } from './storage/store';
import { LANG, S } from './strings';
import { h, svg } from './ui/dom';
import { showWelcome } from './ui/components/welcome';
import { setReduceMotion } from './ui/motion';
import { challengeScreen } from './ui/screens/challenge';
import { dailyScreen } from './ui/screens/daily';
import { learnScreen } from './ui/screens/learn';
import { messageScreen } from './ui/screens/message';
import { playScreen } from './ui/screens/play';
import { settingsScreen } from './ui/screens/settings';
import { speedScreen } from './ui/screens/speed';
import { statsScreen } from './ui/screens/stats';
import { translateScreen } from './ui/screens/translate';

interface Route {
  screen: Screen;
  title: string;
  nav: string;
  /** Not in the menu itself; the menu shows this section as current instead. */
  under?: string;
}

const ROUTES: Readonly<Record<string, Route>> = {
  play: { screen: playScreen, title: S.play.title, nav: S.nav.play },
  learn: { screen: learnScreen, title: S.learn.title, nav: S.nav.learn },
  daily: { screen: dailyScreen, title: S.nav.daily, nav: S.nav.daily },
  m: { screen: messageScreen, title: S.secret.title, nav: S.nav.secret },
  translate: { screen: translateScreen, title: S.translate.title, nav: S.nav.translate },
  stats: { screen: statsScreen, title: S.stats.title, nav: S.nav.stats },
  challenge: { screen: challengeScreen, title: S.challenge.title, nav: S.nav.learn, under: 'learn' },
  speed: { screen: speedScreen, title: S.speed.title, nav: S.nav.learn, under: 'learn' },
  settings: { screen: settingsScreen, title: S.settings.title, nav: S.nav.settings },
};

function applySettings(s: Settings): void {
  setVolume(s.volume);
  setToneHz(s.toneHz);
  setSfxEnabled(s.uiSounds);
  setReduceMotion(s.reduceMotion);
}

/**
 * Browsers only start audio from a "user activation", and on touch screens a
 * finger going down is not one (it might be the start of a scroll); the finger
 * coming up is. So besides the attempt made when the key is pressed, every
 * release, click and key press wakes the audio if it is asleep. This also
 * brings it back after the phone has interrupted it.
 */
function keepAudioAwake(): void {
  const wake = () => {
    if (!audioRunning()) void unlockAudio();
  };
  for (const type of ['pointerup', 'touchend', 'click', 'keydown'] as const) {
    window.addEventListener(type, wake, { capture: true, passive: true });
  }
}

function brandMark(): SVGSVGElement {
  return svg(
    'svg',
    { class: 'brand__mark', viewBox: '0 0 64 64', 'aria-hidden': 'true', focusable: 'false' },
    svg('rect', { class: 'brand__card', x: 3, y: 3, width: 58, height: 58, rx: 16 }),
    svg('circle', { class: 'brand__dit', cx: 19, cy: 32, r: 8 }),
    svg('rect', { class: 'brand__dah', x: 32, y: 24, width: 23, height: 16, rx: 8 }),
  );
}

function start(): void {
  const app = document.querySelector<HTMLElement>('#app');
  if (!app) throw new Error('Missing #app element');
  document.documentElement.lang = LANG;

  applySettings(getSettings());
  onSettings(applySettings);
  keepAudioAwake();
  warmAudio();

  const links = new Map(
    Object.entries(ROUTES)
      .filter(([, route]) => route.under === undefined)
      .map(([name, route]) => [
      name,
      h('a', { class: 'nav__link', href: `#/${name}` }, route.nav),
    ]),
  );
  const screen = h('main', { class: 'screen', tabindex: -1 });

  // On phones the six sections fold into a menu; on wider screens they sit in a row.
  const menuLabel = h('span', {});
  const menuBtn = h(
    'button',
    { class: 'nav__toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'nav-links' },
    menuLabel,
    h('span', { class: 'nav__chevron', 'aria-hidden': 'true' }),
  );
  const linkList = h('div', { class: 'nav__links', id: 'nav-links' }, ...links.values());
  const nav = h('nav', { class: 'nav', 'aria-label': S.nav.label }, menuBtn, linkList);
  const setMenu = (open: boolean) => {
    nav.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  };
  menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  linkList.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('a')) setMenu(false);
  });
  document.addEventListener('pointerdown', (e) => {
    if (e.target instanceof Node && !nav.contains(e.target)) setMenu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) {
      setMenu(false);
      menuBtn.focus();
    }
  });

  app.append(
    h(
      'header',
      { class: 'top' },
      h(
        'a',
        { class: 'brand', href: '#/play', 'aria-label': S.app.home },
        brandMark(),
        h('span', { class: 'brand__name' }, S.app.name),
      ),
      nav,
    ),
    screen,
    h(
      'footer',
      { class: 'credits' },
      h('span', {}, S.credits.by),
      h('span', { class: 'credits__dot', 'aria-hidden': 'true' }),
      h(
        'a',
        {
          class: 'credits__link',
          href: S.credits.siteUrl,
          target: '_blank',
          rel: 'noopener',
          'aria-label': S.credits.siteLabel,
        },
        S.credits.site,
      ),
    ),
  );

  const screens = Object.fromEntries(Object.entries(ROUTES).map(([name, route]) => [name, route.screen]));
  startRouter(screen, screens, 'play', (name) => {
    const section = ROUTES[name]?.under ?? name;
    for (const [route, link] of links) {
      if (route === section) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    menuLabel.textContent = ROUTES[name]?.nav ?? S.nav.menu;
    setMenu(false);
    const title = ROUTES[name]?.title;
    document.title = title ? `${title} · ${S.app.name}` : S.app.name;
  });
}

start();
showWelcome(document.querySelector<HTMLElement>('#app')!);

// Offline support. Only in the built app: a service worker in dev would serve stale code.
if (import.meta.env.PROD) registerSW({ immediate: true });
