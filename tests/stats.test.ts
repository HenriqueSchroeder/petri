import { expect, test } from 'vitest';
import { onScale } from '../src/format';
import { History } from '../src/history';
import { parseStats, STATS_WORDS } from '../src/stats';

test('an empty dish reports zeros instead of NaN', () => {
  expect(Object.values(parseStats(new Uint32Array(STATS_WORDS))).flat()).toEqual(Array(17).fill(0));
});

test('brain sizes are shares of the living cells', () => {
  const words = new Uint32Array(STATS_WORDS);
  words[0] = 100;
  words.set([25, 0, 0, 0, 0, 0, 0, 75], STATS_WORDS - 8);
  const { brainSizes, neurons } = parseStats(words);
  expect(brainSizes).toEqual([0.25, 0, 0, 0, 0, 0, 0, 0.75]);
  expect(neurons).toBe(6.25);
});

test('species ignores groups below 0.2% of the population', () => {
  const words = new Uint32Array(STATS_WORDS);
  words[0] = 10_000;
  words.set([9_000, 981, 19], 8);
  expect(parseStats(words)).toMatchObject({ species: 2, dominance: 0.9 });
});

test('a long run keeps the same detail at the beginning and at the end', () => {
  const history = new History();
  const blank = parseStats(new Uint32Array(STATS_WORDS));
  const last = 800_000;
  for (let step = 0; step <= last; step += 100) history.add({ ...blank, step });
  const steps = history.samples.map((sample) => sample.step);
  expect(steps.length).toBeLessThan(600);
  expect(steps[0]).toBe(0);
  expect(last - (steps.at(-1) ?? 0)).toBeLessThan(last / 100);
  const firstHalf = steps.filter((step) => step < last / 2).length;
  expect(firstHalf / steps.length).toBeGreaterThan(0.4);
  expect(firstHalf / steps.length).toBeLessThan(0.6);
});

test('small scales show decimals and large ones do not', () => {
  expect([onScale(8)(3.44), onScale(5)(2.5), onScale(10)(5)]).toEqual(['3,4', '2,5', '5']);
  expect(onScale(200)(104.4)).toBe('104');
});
