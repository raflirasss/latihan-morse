# Morse Code Trainer

A toy you key Morse code on. Tap for a dit, hold for a dah, and watch the
letter light up on the tree.

The tree is the one printed on Morse keychain cards: start at the antenna,
and every step along a branch adds one signal. A circle means the last signal
was a dit, a bar means it was a dah.

## Run it

Needs Node 22.12 or newer (the test runner sets that floor). Built and tested on Node 24.

```
npm install
npm run dev        # dev server, prints the URL
npm test           # unit tests
npm run build      # type-check, then build to dist/
npm run preview    # serve the build (with the service worker: works offline)
node scripts/make-icons.mjs   # redraw the PNG app icons in public/
```

To try it on a phone, run `npm run dev -- --host` and open the network URL it
prints. Sound needs one tap first; browsers do not start audio before that.

## Where things are

```
src/
  core/      alphabet and tree, timing, classifier, playback timeline, settings,
             calibration, message codec, daily challenge, stats, easter eggs,
             learning levels (progression) and challenge scoring.
             No DOM, no audio, fully unit-tested.
  audio/     context (one AudioContext), tone (the beep), scheduler (playback on
             the audio clock), sfx (interface sounds), wav (offline render + WAV encoder)
  input/     keyer: pointer + Space + Enter merged into one press/release stream
  storage/   versioned localStorage (v3: settings, stats, daily, learning progress)
  ui/        tree/ (layout data + SVG renderer), components/, screens/ (one per route)
  styles/    plain CSS, custom properties
  i18n/      en.ts (reference) and id.ts (Bahasa Indonesia), same shape, compiler-checked
  strings.ts picks the language at startup (Settings > Language, "auto" follows the device)
  router.ts  hash router
```

The classifier never reads the clock. It is handed timestamps, so its tests run
on made-up timelines.

## Keying speed test

The other way round from Challenge: five words to *key*, as fast and as
cleanly as you can (Learn > Keying speed test). The clock runs from your first
press to your last release, and speed is counted the standard way (PARIS, 50
units a word). You get raw WPM, accuracy, and net WPM (raw x accuracy), which
is what goes on the record. A word moves on the moment it has all its
letters, so right-click / two-finger send makes it as fast as your hand.

## Numbers and punctuation

Digits (five signals) and 13 common punctuation marks (five or six) are keyed
straight on: keying simply continues past the fourth signal, off the edge of
the card. On Play, the **Numbers & signs** panel lists them with their codes,
picks out what the signals so far could still become, and opens by itself
once the path leaves the card. Stopping part-way on something that is not a
character (`..--`, say) counts as a miss. The Translator and WAV export
handle them both ways. Secret message links stay letters-only so existing
links keep working; the daily and the challenge use words.

## Keying

Settings → Your hand → **Key with** picks what keys Morse on a computer:

- **Mouse / touch** (the default): click the card or the KEY button; short is
  a dit, long is a dah. **Right-click** sends the letter at once, and again
  with nothing pending ends the word. Space and Enter keep their usual jobs.
- **Keyboard**: Space or Enter is the key and **→** sends at once. Clicks no
  longer key, so the mouse is free for clicking around.

Touch screens always key, whichever is picked, so a phone can never be left
without a key. On a phone, **tap with two fingers** to send at once: the
fingers must land within 120 ms of each other, and a second finger touching
down while the first already holds a dah is ignored.

**Key style** (same place) switches between a straight key and an **iambic
paddle**. A paddle has two sides: one sends dits, the other dahs, each timed
exactly by the keyer at the Paddle speed, with one unit between elements.
Hold a side to repeat it, squeeze both to alternate, and a side tapped while
another element sounds is remembered. Mouse: left / right button. Keyboard:
`[` or ← for dits, `]` or → for dahs. Touch: the left / right half of the
card. With a paddle, a character ends after two units of silence and a word
after five. The keyer is `core/iambic.ts` (pure, tested); element lengths are
scheduled on the audio clock.

Without any of these, the letter commits by itself after the letter pause
(600 ms by default), and a space follows after the word pause.

## Status

Built:

- Phase 1: the key, the tree, HELP playback, settings and calibration.
- Phase 2: secret message links, the translator, WAV export, sharing.
- Phase 3: the daily challenge, stats on the tree, offline PWA, easter eggs.
- Phase 4: Learn levels, combo counter, challenge mode, adaptive practice.

## Learn

Seven levels open the tree one branch at a time, and a letter only ever
appears after its parent. Four more teach numbers and punctuation, which run
past the edge of the card:

| Level | New letters | Ends with a secret |
| ----- | ----------- | ------------------ |
| 1 | E T | |
| 2 | I A N M | TIME |
| 3 | S U R W | |
| 4 | D K G O | GOOD WORDS |
| 5 | H V F L | |
| 6 | P J B X | JUMP HIGHER |
| 7 | C Y Z Q | YOU CRACKED THE WHOLE TREE |
| 8 | 1 2 3 4 5 | |
| 9 | 6 7 8 9 0 | |
| 10 | . , ? / = | |
| 11 | ' ( ) : + - " @ | |

Each level is Listen (a letter plays on the tree with names hidden; name it by
tapping, typing, or keying it back), then Send (key the letter shown), then the
secret message where there is one. A step passes when its bar is full: a right
answer adds a point, a miss takes one back.

Learn and Mixed practice play letters at the **Learn letters at** speed
(18 WPM by default, Settings > Playback speed) with the gaps stretched to your
normal speed: Farnsworth timing, so letters are learned as whole sounds.

Questions are picked by weight. A letter's weight comes from your stats
(`weakness` in `core/stats.ts`: missed often, or keyed slower than your other
letters, means heavier) and is boosted while the letter is new. The same
weights drive Mixed practice and the word choice in Challenge mode.

## Challenge

Sixty seconds, the whole alphabet. Each right word scores its length times a
multiplier that goes up one step for every three right in a row (up to x5); a
miss or a skip resets it. Today's daily word is never used, so the challenge
cannot spoil it.

## Daily challenge

One word a day from `src/core/words.ts` (916 words, about two and a half
years before it wraps round). The list is stored in play order: day N since
launch plays word N, so everyone gets the same word on the same date with no
server. Daily #1 was 29 November 2026.

The list is **append-only**. Editing, removing or reordering a word would
change the word for every day after it, for everyone, so a test pins the
words already scheduled. To add words, put them at the end, mixed up rather
than alphabetical.

**New word** (on the Daily screen, after the first guess, two taps to
confirm) swaps in an extra word for the day: "Daily #1 · Extra 1", then
Extra 2, and so on. Extra words are fixed per day and round, never repeat the
daily or each other, and are just for fun: only the real daily counts towards
the streak and the played / solved record. Shared results say "extra N".

**Show letters** (next to Play the word) puts the letters back on the tree for
beginners. Using it at any point makes the round practice: a right answer
then says it does not count yet and offers **Try again without letters**,
which starts the word over with the letters hidden. Practice rounds never
touch the streak, the played / solved record or the hearing stats, and the
flag is saved, so a reload does not clear it.

The shared result uses ● for a right letter and ▬ for a wrong one, one row per
try, so it looks like Morse and spoils nothing.

## Stats

Two numbers per letter, both over recent results only (last 40 hearings, last
20 keyings), so they follow you as you improve:

- Hearing: how often you named the letter right when it was played to you.
  Fed by the daily challenge, letter by letter.
- Keying: how fast you key it, in WPM, from your first press to your last
  release (median, so one fumble does not count much). Fed by everything you
  key on the Play, Translate and Daily screens.

## Easter eggs

Key one of these as a word on the Play screen, then pause.

<details>
<summary>Spoilers</summary>

- **SOS**: the card flashes SOS back at you, full screen, in red. It is
  slowed to 6 WPM so it stays under three flashes a second, and with reduced
  motion it plays on the tree and in sound only, without the flashing screen.
- **CQ** ("calling any station"): the card answers with HI.
- **HH** (the error sign; on air it is eight dits, which the tree cannot do):
  wipes out the word before it, and itself.
- **SK** ("end of contact"): the tree lights up branch by branch from the
  antenna, then goes dark. Goodnight.

</details>

## Secret message links

A message lives entirely in its link: `#/m/<payload>`. The payload is lightly
scrambled so the answer cannot be read off the address bar, and carries a
checksum so a cut-off link is reported as broken. It is not encryption; anyone
who reads the source can decode it.

## Welcome

Every visit opens with a welcome card: who made the project, a language
choice (picking one reloads the app in it, card included), and Start. Start
goes to Play, or to the page the link pointed at (a secret message, the
daily), and doubles as the gesture that wakes the audio, so the first press on
the key already sounds. It shows once per visit (per tab), not on reloads.

On a first visit, **How to play** follows: five short cards (dit and dah, your
key, following the tree, how a letter gets typed, where to start), worded for
the device in hand (tap, click, Space, or the paddle's two sides) and ending
with a choice between Learn and just playing. The **?** button on Play opens
it again any time.

## Languages

English and Bahasa Indonesia. Settings > Language picks one, or Automatic,
which follows the device. All copy lives in `src/i18n/`: `id.ts` is typed
against `en.ts`, and a test checks both have the same keys, so a missing
translation fails the build. To add a language, copy `id.ts`, translate it
and list it in `src/strings.ts`. The daily words stay English: they are the
same for everyone.

## Credits

Created by Rafli Rashadifa: [rafliras.site](https://rafliras.site)
