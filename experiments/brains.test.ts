import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Simulation } from '../src/simulation';
import { testDevice } from '../tests/gpu';
import { fairDuel, type Genome, SIZE, sampleGenomes } from './assay';

const SEED = Number(process.env.SEED ?? 1);
const CLEAN_STEPS = 2000;
const TREATMENT_STEPS = 6000;
const DOSE = 0.6;
const DOSE_EVERY = 1000;
const SAMPLE = 200;
const SIZES = [2, 4, 8] as const;

test(`do larger brains win, seed ${SEED}`, async () => {
  const device = await testDevice();
  const treat = async (sim: Simulation, doses: boolean, steps: number) => {
    for (let step = 0; step < steps; step += DOSE_EVERY) {
      if (doses) sim.flood(DOSE);
      await sim.advanceAndWait(DOSE_EVERY);
    }
  };

  // Free size: the same dish, with and without poison.
  const origin = new Simulation(device, SIZE, SEED);
  await origin.advanceAndWait(CLEAN_STEPS);
  const start = await origin.measure();
  const evolve = async (doses: boolean) => {
    const sim = new Simulation(device, SIZE, SEED);
    sim.copyFrom(origin);
    await treat(sim, doses, TREATMENT_STEPS);
    const { neurons, brainSizes } = await sim.measure();
    return { neurons, brainSizes };
  };
  const free = {
    start: { neurons: start.neurons, brainSizes: start.brainSizes },
    clean: await evolve(false),
    poisoned: await evolve(true),
  };

  // Fixed size: dishes that evolved apart, then met.
  const grown = new Map<number, Genome[]>();
  for (const neurons of SIZES) {
    const sim = new Simulation(device, SIZE, SEED);
    Object.assign(sim.settings, { firstNeurons: neurons, resizeRate: 0 });
    sim.reset(SEED);
    await sim.advanceAndWait(CLEAN_STEPS);
    await treat(sim, true, CLEAN_STEPS);
    const { population } = await sim.measure();
    grown.set(neurons, population > 0 ? await sampleGenomes(sim, SAMPLE, SEED + 100) : []);
  }
  const arena = new Simulation(device, SIZE, SEED);
  const shareOfLarger = async (larger: number, smaller: number, neuronCost: number, dose: number) => {
    const [a = [], b = []] = [grown.get(larger), grown.get(smaller)];
    if (a.length === 0 || b.length === 0) return null; // the poison had already killed one side
    arena.settings.neuronCost = neuronCost;
    return fairDuel(arena, {
      a,
      b,
      seed: SEED + 1000,
      steps: 600,
      doseAt: (step) => (step === 0 ? dose : 0),
    });
  };
  const duels = [];
  for (const [larger, smaller] of [
    [4, 2],
    [8, 4],
  ] as const) {
    for (const neuronCost of [0, origin.settings.neuronCost]) {
      for (const dose of [0, DOSE]) {
        duels.push({
          larger,
          smaller,
          neuronCost,
          dose,
          share: await shareOfLarger(larger, smaller, neuronCost, dose),
        });
      }
    }
  }

  const extinct = SIZES.filter((neurons) => grown.get(neurons)?.length === 0);

  mkdirSync('experiments/results/brains', { recursive: true });
  writeFileSync(
    `experiments/results/brains/seed-${SEED}.json`,
    `${JSON.stringify({ seed: SEED, free, extinct, duels }, null, 2)}\n`,
  );
  expect(free.clean.neurons).toBeGreaterThan(0);
});
