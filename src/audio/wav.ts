/**
 * WAV export. The timeline is rendered offline (faster than real time, no
 * speakers involved) with the same keying ramps as live playback, then packed
 * into a 16-bit mono PCM file by hand.
 */

import type { Timeline } from '../core/timeline';

/** Plenty for a tone of at most 1200 Hz, and half the file size of 44.1 kHz. */
export const WAV_SAMPLE_RATE = 22_050;

const HEADER_BYTES = 44;
const LEAD_S = 0.1;
const TAIL_S = 0.3;
const RAMP = 0.005 / 3;
const PEAK = 0.8;

/** Pack mono float samples (-1..1) into a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const channels = 1;
  const bytesPerSample = 2;
  const dataBytes = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true); // file size minus the first 8 bytes
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * bytesPerSample, true); // byte rate
  view.setUint16(32, channels * bytesPerSample, true); // block align
  view.setUint16(34, bytesPerSample * 8, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(HEADER_BYTES + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return buffer;
}

/** Render a timeline to audio and return it as a WAV blob. */
export async function renderWav(timeline: Timeline, toneHz: number): Promise<Blob> {
  const lastTone = timeline.signals[timeline.signals.length - 1];
  const seconds = LEAD_S + (lastTone ? lastTone.end / 1000 : 0) + TAIL_S;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * WAV_SAMPLE_RATE), WAV_SAMPLE_RATE);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = toneHz;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  for (const signal of timeline.signals) {
    gain.gain.setTargetAtTime(PEAK, LEAD_S + signal.start / 1000, RAMP);
    gain.gain.setTargetAtTime(0, LEAD_S + signal.end / 1000, RAMP);
  }
  osc.connect(gain).connect(ctx.destination);
  osc.start();

  const rendered = await ctx.startRendering();
  return new Blob([encodeWav(rendered.getChannelData(0), WAV_SAMPLE_RATE)], { type: 'audio/wav' });
}
