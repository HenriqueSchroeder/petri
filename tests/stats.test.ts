import { expect, test } from 'vitest';
import { record, type Sample } from '../src/chart';
import { parseStats, STATS_WORDS } from '../src/stats';

test('an empty dish reports zeros instead of NaN', () => {
  expect(Object.values(parseStats(new Uint32Array(STATS_WORDS)))).toEqual(Array(8).fill(0));
});

test('species ignores groups below 0.2% of the population', () => {
  const words = new Uint32Array(STATS_WORDS);
  words[0] = 10_000;
  words.set([9_000, 981, 19], 8);
  expect(parseStats(words)).toMatchObject({ species: 2, dominance: 0.9 });
});

test('history stays bounded and keeps the first and last samples', () => {
  let history: Sample[] = [];
  for (let step = 0; step < 5_000; step++) {
    history = record(history, { ...parseStats(new Uint32Array(STATS_WORDS)), step });
  }
  expect(history.length).toBeLessThanOrEqual(600);
  expect(history[0]?.step).toBe(0);
  expect(history.at(-1)?.step).toBeGreaterThan(4_950);
});
