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
npm run preview    # serve the build
```

To try it on a phone, run `npm run dev -- --host` and open the network URL it
prints. Sound needs one tap first; browsers do not start audio before that.

## Where things are

```
src/
  core/      alphabet and tree, timing, classifier, playback timeline, settings,
             calibration, message codec. No DOM, no audio, fully unit-tested.
  audio/     context (one AudioContext), tone (the beep), scheduler (playback on
             the audio clock), sfx (interface sounds), wav (offline render + WAV encoder)
  input/     keyer: pointer + Space + Enter merged into one press/release stream
  storage/   versioned localStorage
  ui/        tree/ (layout data + SVG renderer), components/, screens/ (one per route)
  styles/    plain CSS, custom properties
  strings.ts every piece of copy
  router.ts  hash router
```

The classifier never reads the clock. It is handed timestamps, so its tests run
on made-up timelines.

## Status

Phase 1 (the key, the tree, HELP playback, settings and calibration) and
Phase 2 (secret message links, the translator, WAV export, sharing) are built.
The daily challenge, stats, PWA and lessons are not built yet.

## Secret message links

A message lives entirely in its link: `#/m/<payload>`. The payload is lightly
scrambled so the answer cannot be read off the address bar, and carries a
checksum so a cut-off link is reported as broken. It is not encryption; anyone
who reads the source can decode it.
