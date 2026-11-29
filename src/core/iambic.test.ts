import { describe, expect, it } from 'vitest';
import { iambicInitial, iambicNextAt, iambicPaddle, iambicTick, type IambicEvent, type IambicState } from './iambic';

const U = 100; // 12 WPM

type Act = ['down' | 'up', '.' | '-', number] | ['tick', number];

/** Drive the keyer and return the elements it sent, as "signal@start-end". */
function run(acts: Act[]): { sent: string[]; state: IambicState } {
  let state = iambicInitial();
  const events: IambicEvent[] = [];
  for (const act of acts) {
    const step =
      act[0] === 'tick' ? iambicTick(state, act[1], U) : iambicPaddle(state, act[1], act[0] === 'down', act[2], U);
    state = step.state;
    events.push(...step.events);
  }
  const sent = events.flatMap((e) => (e.type === 'start' ? [`${e.signal}@${e.at}-${e.end}`] : []));
  return { sent, state };
}

describe('iambic keyer', () => {
  it('sends one dit for a quick tap, starting the moment the paddle goes down', () => {
    expect(run([['down', '.', 0], ['up', '.', 30], ['tick', 1000]]).sent).toEqual(['.@0-100']);
  });

  it('sends a full-length dah however short the tap', () => {
    expect(run([['down', '-', 0], ['up', '-', 20], ['tick', 1000]]).sent).toEqual(['-@0-300']);
  });

  it('repeats a held paddle with exactly one unit between elements', () => {
    const { sent } = run([['down', '.', 0], ['tick', 205], ['tick', 410], ['up', '.', 450], ['tick', 1000]]);
    expect(sent).toEqual(['.@0-100', '.@200-300', '.@400-500']);
  });

  it('keeps the rhythm exact even when ticks come late', () => {
    // One late tick covers several elements: none of them drifts.
    const { sent } = run([['down', '-', 0], ['tick', 1700], ['up', '-', 1710], ['tick', 3000]]);
    expect(sent).toEqual(['-@0-300', '-@400-700', '-@800-1100', '-@1200-1500', '-@1600-1900']);
  });

  it('alternates while both paddles are squeezed', () => {
    const { sent } = run([
      ['down', '.', 0],
      ['down', '-', 10],
      ['tick', 250],
      ['tick', 650],
      ['up', '.', 660],
      ['up', '-', 660],
      ['tick', 2000],
    ]);
    expect(sent).toEqual(['.@0-100', '-@200-500', '.@600-700']);
  });

  it('remembers a tap made while another element sounds', () => {
    // The dah paddle is tapped and released during the dit: the dah still follows.
    const { sent } = run([['down', '.', 0], ['up', '.', 40], ['down', '-', 50], ['up', '-', 70], ['tick', 1000]]);
    expect(sent).toEqual(['.@0-100', '-@200-500']);
  });

  it('stops after the current element once the paddles are let go', () => {
    const { sent, state } = run([['down', '-', 0], ['up', '-', 150], ['tick', 5000]]);
    expect(sent).toEqual(['-@0-300']);
    expect(iambicNextAt(state)).toBeNull();
  });

  it('reports a stop for every start', () => {
    let state = iambicInitial();
    const events: IambicEvent[] = [];
    for (const [down, t] of [[true, 0], [false, 50]] as const) {
      const step = iambicPaddle(state, '.', down, t, U);
      state = step.state;
      events.push(...step.events);
    }
    events.push(...iambicTick(state, 500, U).events);
    expect(events).toEqual([
      { type: 'start', signal: '.', at: 0, end: 100 },
      { type: 'stop', signal: '.', at: 100 },
    ]);
  });
});
