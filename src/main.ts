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

import { audioRunning, setVolume, unlockAudio, warmAudio } from './audio/context';
import { setSfxEnabled } from './audio/sfx';
import { setToneHz } from './audio/tone';
import type { Settings } from './core/settings';
import { startRouter, type Screen } from './router';
import { getSettings, onSettings } from './storage/store';
import { S } from './strings';
import { h, svg } from './ui/dom';
import { setReduceMotion } from './ui/motion';
import { messageScreen } from './ui/screens/message';
import { playScreen } from './ui/screens/play';
import { settingsScreen } from './ui/screens/settings';
import { translateScreen } from './ui/screens/translate';

interface Route {
  screen: Screen;
  title: string;
  nav: string;
}

const ROUTES: Readonly<Record<string, Route>> = {
  play: { screen: playScreen, title: S.play.title, nav: S.nav.play },
  m: { screen: messageScreen, title: S.secret.title, nav: S.nav.secret },
  translate: { screen: translateScreen, title: S.translate.title, nav: S.nav.translate },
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

  applySettings(getSettings());
  onSettings(applySettings);
  keepAudioAwake();
  warmAudio();

  const links = new Map(
    Object.entries(ROUTES).map(([name, route]) => [
      name,
      h('a', { class: 'nav__link', href: `#/${name}` }, route.nav),
    ]),
  );
  const screen = h('main', { class: 'screen', tabindex: -1 });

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
      h('nav', { class: 'nav', 'aria-label': S.nav.label }, ...links.values()),
    ),
    screen,
  );

  const screens = Object.fromEntries(Object.entries(ROUTES).map(([name, route]) => [name, route.screen]));
  startRouter(screen, screens, 'play', (name) => {
    for (const [route, link] of links) {
      if (route === name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    const title = ROUTES[name]?.title;
    document.title = title ? `${title} · ${S.app.name}` : S.app.name;
  });
}

start();
