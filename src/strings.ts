/**
 * Every piece of copy in the app. Screens never hardcode text, so translating
 * the toy means translating this one file.
 */

export const S = {
  app: {
    name: 'Morse Code Trainer',
    home: 'Morse Code Trainer, back to the key',
  },
  nav: {
    label: 'Sections',
    play: 'Play',
    settings: 'Settings',
  },
  tree: {
    label:
      'The Morse tree. Start at the antenna; every step along a branch adds one signal. Circles are dits, bars are dahs.',
  },
  play: {
    title: 'Play',
    stripLabel: 'Letters you have keyed',
    stripEmpty: 'Tap for a dit. Hold for a dah.',
    clear: 'Clear the strip',
    key: 'KEY',
    keyHint: 'tap = dit · hold = dah',
    help: 'HELP',
    stop: 'Stop',
    helpLabel: 'Play HELP, the way the card keys it',
    stopLabel: 'Stop playing HELP',
    labels: 'Letters',
    hint: 'The whole card is a key. So are Space and Enter.',
  },
  settings: {
    title: 'Settings',
    lead: 'Make the key fit your hand.',
    ms: (n: number) => `${n} ms`,
    wpm: (n: number) => `${n} WPM`,
    hz: (n: number) => `${n} Hz`,
    percent: (n: number) => `${n}%`,
    hand: {
      title: 'Your hand',
      threshold: 'Dit or dah',
      thresholdHint: 'Presses shorter than this are dits. Anything longer is a dah.',
      letterCommit: 'Letter pause',
      letterCommitHint: 'Stay off the key this long and the letter drops into the strip.',
      wordCommit: 'Word pause',
      wordCommitHint: 'Stay off a little longer and you get a space.',
      pathHold: 'Glow time',
      pathHoldHint: 'How long a finished letter stays lit on the tree.',
    },
    calibrate: {
      title: 'Calibrate',
      intro: 'Not sure where your tap ends and your hold begins? Give us five of each.',
      start: 'Calibrate',
      again: 'Go again',
      cancel: 'Cancel',
      cancelled: 'Stopped. Nothing was changed.',
      pad: 'Press here',
      tapStep: 'Tap 5 times. Quick, like knocking.',
      holdStep: 'Now hold 5 times. Lean on it, like a doorbell.',
      result: (tap: number, hold: number, threshold: number) =>
        `Taps around ${tap} ms, holds around ${hold} ms. The split is now ${threshold} ms.`,
      tooClose: 'Your taps and holds felt almost the same. Try again with a longer hold.',
    },
    sound: {
      title: 'Sound',
      volume: 'Volume',
      tone: 'Beep pitch',
      uiSounds: 'Interface sounds',
      uiSoundsHint: 'The little pops and thuds. The Morse beep always stays.',
    },
    speed: {
      title: 'Playback speed',
      lead: 'How fast practice words are keyed back to you. The HELP demo ignores this and keeps the card’s own lazy rhythm.',
      wpm: 'Speed',
      farnsworth: 'Farnsworth spacing',
      farnsworthHint: 'Letters keep their speed. Only the gaps between them stretch.',
      overall: 'Overall speed',
      readout: (dot: number, dash: number, gap: number) =>
        `dit ${dot} ms · dah ${dash} ms · between letters ${gap} ms`,
      hear: 'Hear PARIS',
      stop: 'Stop',
    },
    look: {
      title: 'Look and feel',
      labels: 'Letters on the tree',
      labelsHint: 'Turn them off to test your memory.',
      reduceMotion: 'Reduce motion',
      reduceMotionHint: 'No bouncing, flying or shaking. Lights only.',
    },
    reset: 'Back to factory settings',
  },
} as const;
