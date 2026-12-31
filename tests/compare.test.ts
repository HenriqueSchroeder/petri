import { expect, test } from 'vitest';
import type { Thought } from '../src/brain';
import { behaviorChange, compareBrains, genomeChange } from '../src/compare';
import type { Ancestor } from '../src/line';

/** One neuron has 36 weights: 24 inputs, then 12 outputs. After eight of them come 12 constants and 6 for growing. */
const NEURON = 36;
const CONSTANTS = 8 * NEURON;
const ancestorOf = (neuronIds: [number, number][], weights: Record<number, number> = {}): Ancestor => {
  const all = new Float32Array(312).fill(0.5);
  for (const [at, weight] of Object.entries(weights)) all[Number(at)] = weight;
  const ids = new Map(neuronIds);
  return { order: 1, generation: 0, weights: all, neurons: [...ids.keys()], neuronIds: ids };
};
const thought = (tolerance: number, diet = 0.9, secretion = 0): Thought => ({
  inputs: [],
  hidden: [],
  outputs: [],
  diet,
  tolerance,
  secretion,
});
/** As it is, with poison, without food. */
const thoughts = (poisoned: Thought) => [thought(0), poisoned, thought(0)];

test('only weights that both brains have are compared', () => {
  const before = ancestorOf([
    [0, 0],
    [1, 1],
    [2, 2],
  ]);
  const now = ancestorOf(
    [
      [0, 0],
      [2, 7], // the place was emptied and filled again
      [3, 3],
    ],
    {
      5: 1, // an input of the neuron both have
      [24 + 9]: 0.25, // its output for resistance
      [NEURON + 4]: 9, // a place that is empty now
      [2 * NEURON + 4]: 9, // the new neuron in an old place
      [CONSTANTS + 9]: 0,
      [CONSTANTS + 12]: 0.75, // where to grow
      310: 9, // padding that nothing reads
    },
  );
  const difference = compareBrains(now, before);
  expect(difference.neurons).toEqual([
    { place: 0, state: 'kept' },
    { place: 1, state: 'lost' },
    { place: 2, state: 'lost' },
    { place: 2, state: 'gained' },
    { place: 3, state: 'gained' },
  ]);
  expect(difference).toMatchObject({ changed: 4, shared: 36 + 18, growing: 1 });
  expect(compareBrains(before, before)).toMatchObject({ changed: 0, shared: 3 * 36 + 18, growing: 0 });
});

test('the change in the network is told in words, with the right number', () => {
  const same = ancestorOf([[0, 0]]);
  const tell = (now: Ancestor, before = same) => genomeChange(compareBrains(now, before));
  expect(tell(same)).toBe('Nenhum dos 54 pesos mudou: os dois cérebros são iguais.');
  expect(tell(ancestorOf([[0, 0]], { 1: 1 }))).toBe('1 dos 54 pesos em comum mudou.');
  const larger = ancestorOf(
    [
      [0, 0],
      [1, 1],
    ],
    { 1: 1, 2: 1, [CONSTANTS + 13]: 0 },
  );
  expect(tell(larger)).toBe(
    '3 dos 54 pesos em comum mudaram, e ganhou 1 neurônio. 1 deles só decide para onde crescer e fica fora do desenho.',
  );
  expect(tell(same, ancestorOf([1, 2, 0].map((id) => [id, id])))).toBe(
    'Nenhum dos 54 pesos em comum mudou, e perdeu 2 neurônios.',
  );
});

test('the behavior sentence tells only differences that matter', () => {
  const tell = (now: Thought, before: Thought) => behaviorChange(thoughts(now), thoughts(before), 'a primeira');
  expect(tell(thought(0.8), thought(0.2))).toBe(
    'Na mesma situação, esta resistiria mais ao veneno do que a primeira (80% contra 20%).',
  );
  expect(tell(thought(0.1), thought(0.5))).toContain('resistiria menos ao veneno do que a primeira (10% contra 50%)');
  expect(tell(thought(0.5), thought(0.45))).toBe(
    'Na mesma situação, resistência, comida e veneno solto seriam quase iguais aos da primeira.',
  );
  const now = [thought(0, -0.8, 0.3), thought(0, -0.8), thought(0)];
  const before = [thought(0, 0.8), thought(0, 0.8), thought(0)];
  expect(behaviorChange(now, before, 'a 3ª célula')).toBe(
    'Na mesma situação, esta comeria restos (a 3ª célula: açúcar) e soltaria veneno (a 3ª célula: não).',
  );
  expect(
    behaviorChange([thought(0, 0), thought(0), thought(0)], [thought(0), thought(0), thought(0)], 'a primeira'),
  ).toBe('Na mesma situação, esta comeria açúcar e restos (a primeira: açúcar).');
  // On two sides of a limit, but almost the same.
  const near = [thought(0, 0.21, 0.01), thought(0), thought(0)];
  expect(behaviorChange(near, [thought(0, 0.19), thought(0), thought(0)], 'a primeira')).toContain('quase iguais');
});
