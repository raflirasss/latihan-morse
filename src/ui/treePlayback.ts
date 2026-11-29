/**
 * Plays a timeline on a tree: every tone lights its node, a finished letter
 * keeps its path lit for a moment, then the tree goes dark again. Screens add
 * their own handlers on top (collect letters, flash the screen, vibrate).
 */

import { playTimeline, type Playback, type PlaybackHandlers } from '../audio/scheduler';
import { pathTo } from '../core/morse';
import type { Timeline } from '../core/timeline';
import type { TreeView } from './tree/tree';

export function playOnTree(tree: TreeView, timeline: Timeline, extra: PlaybackHandlers = {}): Playback {
  const playback = playTimeline(timeline, {
    signalStart(s) {
      if (s.signal === '-') tree.setFillTime(s.code, s.end - s.start);
      tree.setLit(pathTo(s.code), s.code);
      tree.setLive(true);
      extra.signalStart?.(s);
    },
    signalEnd(s) {
      tree.setFillTime(s.code, null);
      tree.setLit(pathTo(s.code));
      tree.setLive(false);
      tree.burst(s.code);
      extra.signalEnd?.(s);
    },
    letterEnd: (l) => extra.letterEnd?.(l),
    letterClear(l) {
      tree.clear();
      extra.letterClear?.(l);
    },
    done: () => extra.done?.(),
  });

  return {
    stop() {
      playback.stop();
      tree.clear();
      tree.setLive(false);
    },
  };
}
