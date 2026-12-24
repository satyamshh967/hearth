import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { AudioCaptureService, loudness } from '../src/services/audio.ts';

function browser(t: any, AudioContextClass: any) {
  const tracks: any[] = [];
  const asked = { count: 0 };
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async () => {
        asked.count++;
        const track = { stopped: false, stop() { this.stopped = true; }, onended: null as null | (() => void) };
        tracks.push(track);
        return { getTracks: () => [track] };
      },
    },
  });
  (globalThis as any).window = { AudioContext: AudioContextClass };
  t.mock.method(console, 'error', () => {});
  return { tracks, asked };
}

const node = () => ({ connect() {}, disconnect() {}, port: {}, gain: {} });
class WorkingContext {
  static closed = 0;
  state = 'running';
  audioWorklet = { addModule: async () => {} };
  createMediaStreamSource() { return node(); }
  createGain() { return node(); }
  async close() { WorkingContext.closed++; }
}
(globalThis as any).AudioWorkletNode = class { connect() {} disconnect() {} port = {}; };

test('if audio setup fails after permission is given, the microphone is released', async (t) => {
  const { tracks } = browser(t, class { constructor() { throw new Error('no audio device'); } });
  const capture = new AudioCaptureService();
  await assert.rejects(capture.start(() => {}), /no audio device/);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].stopped, true);
  assert.equal(capture.isActive(), false);
});

test('a double click opens the microphone once', async (t) => {
  const { asked, tracks } = browser(t, WorkingContext);
  const capture = new AudioCaptureService();
  await Promise.all([capture.start(() => {}), capture.start(() => {})]);
  assert.equal(asked.count, 1);
  capture.stop();
  assert.equal(tracks[0].stopped, true);
});

test('unplugging the microphone is reported', async (t) => {
  const { tracks } = browser(t, WorkingContext);
  const capture = new AudioCaptureService();
  let ended = 0;
  await capture.start(() => {}, () => ended++);
  tracks[0].onended!();
  assert.equal(ended, 1);
  assert.equal(capture.isActive(), false);
});

function runWorklet(sampleRate: number, seconds: number, hz: number) {
  let Processor: any;
  const out: number[] = [];
  const context = vm.createContext({
    sampleRate, Float32Array, Float64Array, Int16Array, ArrayBuffer, Math, Date,
    AudioWorkletProcessor: class { port = { postMessage: (b: ArrayBuffer) => out.push(...new Int16Array(b, 8)) }; },
    registerProcessor: (_: string, p: any) => { Processor = p; },
  });
  vm.runInContext(readFileSync(new URL('../public/pcm-recorder-processor.js', import.meta.url), 'utf8'), context);
  const processor = new Processor();
  const total = Math.round(sampleRate * seconds);
  for (let i = 0; i + 128 <= total; i += 128) {
    const block = Float32Array.from({ length: 128 }, (_, k) => 0.5 * Math.sin((2 * Math.PI * hz * (i + k)) / sampleRate));
    processor.process([[block]], [], {});
  }
  return out;
}

for (const rate of [16000, 44100, 48000]) {
  test(`microphone audio at ${rate} Hz keeps its length and pitch`, () => {
    const seconds = 10;
    const pcm = runWorklet(rate, seconds, 440);
    assert.ok(Math.abs(pcm.length - 16000 * seconds) <= 640 + 16, `${pcm.length} samples for ${seconds} s`);
    let worst = 0;
    for (let i = 0; i < pcm.length; i++) {
      worst = Math.max(worst, Math.abs(pcm[i] / 32767 - 0.5 * Math.sin((2 * Math.PI * 440 * i) / 16000)));
    }
    assert.ok(worst < 0.01, `largest error ${worst}`);
  });
}

test('the level bars rest in silence and rise with speech', () => {
  const chunk = (amplitude: number) => {
    const buffer = new ArrayBuffer(8 + 640 * 2);
    new Float64Array(buffer, 0, 1)[0] = 1_798_102_800; // the capture time must not count as sound
    new Int16Array(buffer, 8).forEach((_, i, pcm) => (pcm[i] = amplitude * Math.sin(i / 5)));
    return loudness(buffer);
  };
  assert.equal(chunk(0), 0);
  assert.ok(chunk(3000) > 0.5 && chunk(3000) < 1);
  assert.equal(chunk(32000), 1);
  assert.equal(loudness(new ArrayBuffer(8)), 0);
});
