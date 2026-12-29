import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Simulation } from '../src/simulation';
import { testDevice } from '../tests/gpu';
import { duel, type Genome, plantAlone, SIZE, sampleGenomes } from './assay';
import { constantDose, exposure } from './exposure';

const SEED = Number(process.env.SEED ?? 1);
const CLEAN_STEPS = 2000;
const TREATMENT_STEPS = 2000;
const DOSE_EVERY = 50;
const TOXIN_DECAY = 0.995;
const PULSES = [0.6, 1.5, 3];
const SAMPLE = 200;

type Arm = { finalPopulation: number; lowestPopulation: number; species: number; inheritedResistance: number | null };

test(`one large dose or many small ones, seed ${SEED}`, async () => {
  const device = await testDevice();
  const dish = () => {
    const sim = new Simulation(device, SIZE, SEED);
    sim.settings.toxinDecay = TOXIN_DECAY;
    return sim;
  };
  const origin = dish();
  const treated = dish();
  const arena = dish();
  origin.advance(CLEAN_STEPS);

  const grow = async (doseAt: (step: number) => number): Promise<{ arm: Arm; genomes: Genome[] }> => {
    treated.copyFrom(origin);
    let lowestPopulation = Infinity;
    for (let step = 0; step < TREATMENT_STEPS; step += DOSE_EVERY) {
      const dose = doseAt(step);
      if (dose > 0) treated.flood(dose);
      treated.advance(DOSE_EVERY);
      lowestPopulation = Math.min(lowestPopulation, (await treated.measure()).population);
    }
    const { population, species } = await treated.measure();
    const genomes = population > 0 ? await sampleGenomes(treated, SAMPLE, SEED + 100) : [];
    const inheritedResistance = population > 0 ? await plantAlone(arena, genomes, SEED + 500) : null;
    return { arm: { finalPopulation: population, lowestPopulation, species, inheritedResistance }, genomes };
  };

  const control = (await grow(() => 0)).arm;
  const doses = [];
  for (const pulse of PULSES) {
    const small = constantDose(pulse, TOXIN_DECAY, TREATMENT_STEPS, DOSE_EVERY);
    const once = await grow((step) => (step === 0 ? pulse : 0));
    const spread = await grow(() => small);
    let spreadShare: number | null = null;
    if (once.genomes.length > 0 && spread.genomes.length > 0) {
      // Each side plays both sets of positions, which cancels the luck of the layout.
      const match = { seed: SEED + 1000, steps: 600, dose: 0.12 };
      const first = await duel(arena, { ...match, a: spread.genomes, b: once.genomes });
      const second = await duel(arena, { ...match, a: once.genomes, b: spread.genomes });
      spreadShare = (first + 1 - second) / 2;
    }
    doses.push({
      pulse,
      small,
      exposure: exposure(pulse, TOXIN_DECAY, TREATMENT_STEPS),
      once: once.arm,
      spread: spread.arm,
      spreadShare,
    });
  }

  mkdirSync('experiments/results/dose', { recursive: true });
  writeFileSync(
    `experiments/results/dose/seed-${SEED}.json`,
    `${JSON.stringify({ seed: SEED, control, doses }, null, 2)}\n`,
  );
  expect(control.finalPopulation).toBeGreaterThan(0);
});
