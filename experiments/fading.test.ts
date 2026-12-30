import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Simulation } from '../src/simulation';
import { testDevice } from '../tests/gpu';
import { SIZE } from './assay';

const SEED = Number(process.env.SEED ?? 1);
const CLEAN_STEPS = 3000;
const DOSE = 0.6; // one press of the button that poisons the whole dish
const DOSES = 4;
const DOSE_EVERY = 2000;
const REST = 6000;
const CHECK_EVERY = 100;

test(`does resistance fade between doses, seed ${SEED}`, async () => {
  const device = await testDevice();
  const treat = async (toxinDecay: number) => {
    const sim = new Simulation(device, SIZE, SEED);
    sim.settings.toxinDecay = toxinDecay;
    await sim.advanceAndWait(CLEAN_STEPS);
    const doses = [];
    let last = await sim.measure();
    for (let dose = 0; dose < DOSES; dose++) {
      const before = last;
      sim.flood(DOSE);
      let lowest = before.population;
      let peak = 0;
      for (let step = 0; step < DOSE_EVERY; step += CHECK_EVERY) {
        await sim.advanceAndWait(CHECK_EVERY);
        last = await sim.measure();
        lowest = Math.min(lowest, last.population);
        peak = Math.max(peak, last.tolerance);
      }
      doses.push({ killed: 1 - lowest / before.population, before: before.tolerance, peak, after: last.tolerance });
    }
    await sim.advanceAndWait(REST - DOSE_EVERY);
    return { toxinDecay, doses, rested: (await sim.measure()).tolerance };
  };
  const result = { seed: SEED, lasting: await treat(0.9995), clearing: await treat(0.995) };
  mkdirSync('experiments/results/fading', { recursive: true });
  writeFileSync(`experiments/results/fading/seed-${SEED}.json`, `${JSON.stringify(result, null, 2)}\n`);
  expect(result.clearing.rested).toBeLessThan(result.lasting.rested);
});
