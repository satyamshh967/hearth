import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TAUGHT } from '../src/examples.ts';

test('the home page quotes the recorded results word for word', () => {
  const results = JSON.parse(readFileSync(new URL('../../../eval/results.json', import.meta.url), 'utf8'));
  const runs = results.asr_metrics.find((m: any) => m.model_size === 'base').last_run_transcripts;
  for (const sentence of TAUGHT) {
    const [without, withWords] = [0, 1].map((i) => sentence.map((part) => (typeof part === 'string' ? part : part[i])).join(''));
    assert.ok(runs.some((r: any) => r.no_prompt === without && r.personal_prompt === withWords), without);
  }
});

test('a new recording still contains the moments the home page shows', () => {
  const { events, replies } = JSON.parse(readFileSync(new URL('../src/replay.json', import.meta.url), 'utf8'));
  const between = (from: number, to: number) => events.filter(([t]: any) => t > from && t < to).map(([, , open]: any) => open);
  assert.ok(between(11.3, 25.6).includes('on Thursday?'), 'the still picture for reduced motion');
  assert.ok(between(12, 15).some((open: string) => open.includes('clip')), 'the mistake that corrects itself, named in Home.tsx');
  assert.ok(events.some(([, text, , done]: any) => done && text.startsWith('Grandpa')), 'the sentence said to you');
  assert.equal(replies.length, 3);
});
