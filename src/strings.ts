/**
 * Every piece of copy in the app, in the user's language. Screens never
 * hardcode text: they read `S`. The language is chosen once, when the app
 * starts (Settings > Language; "auto" follows the device), and changing it
 * reloads the page, so every screen can simply read `S` at load time.
 */

import { EN, type Strings } from './i18n/en';
import { ID } from './i18n/id';
import { getSettings } from './storage/store';

export type Lang = 'en' | 'id';

const LANGS: Readonly<Record<Lang, Strings>> = { en: EN, id: ID };

/** The language to use: the user's pick, or the device's when it is "auto". */
export function pickLang(choice: 'auto' | Lang, deviceLanguages: readonly string[]): Lang {
  if (choice !== 'auto') return choice;
  return deviceLanguages.some((l) => l.toLowerCase().startsWith('id')) ? 'id' : 'en';
}

const device = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);

export const LANG: Lang = pickLang(getSettings().language, device);

export const S: Strings = LANGS[LANG];
