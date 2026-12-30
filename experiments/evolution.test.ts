import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Simulation } from '../src/simulation';
import { testDevice } from '../tests/gpu';
import { duel, plantAlone, SIZE, sampleGenomes } from './assay';

const SEED = Number(process.env.SEED ?? 1);
const CLEAN_STEPS = 2000;
const TREATMENT_STEPS = 2000;
const DUEL_STEPS = 600;
const DOSE = 0.12;
const DOSE_EVERY = 200;

test(`evolution, seed ${SEED}`, async () => {
  const device = await testDevice();
  const timeline: { step: number; control: number; treated: number }[] = [];
  const control = new Simulation(device, SIZE, SEED);
  const treated = new Simulation(device, SIZE, SEED);
  const frozen = new Simulation(device, SIZE, SEED);
  frozen.settings.mutationRate = 0;
  frozen.settings.resizeRate = 0;
  await frozen.advanceAndWait(CLEAN_STEPS + TREATMENT_STEPS);
  const ancestors = await sampleGenomes(control, 200, SEED);

  for (let step = 0; step <= CLEAN_STEPS + TREATMENT_STEPS; step += DOSE_EVERY) {
    timeline.push({
      step,
      control: (await control.measure()).tolerance,
      treated: (await treated.measure()).tolerance,
    });
    if (step === CLEAN_STEPS + TREATMENT_STEPS) break;
    if (step >= CLEAN_STEPS) treated.flood(DOSE);
    await control.advanceAndWait(DOSE_EVERY);
    await treated.advanceAndWait(DOSE_EVERY);
  }

  const fromControl = await sampleGenomes(control, 200, SEED + 100);
  const otherControl = await sampleGenomes(control, 200, SEED + 200);
  const fromTreated = await sampleGenomes(treated, 200, SEED + 300);
  const selectedOnly = await sampleGenomes(frozen, 200, SEED + 400);
  const arena = new Simulation(device, SIZE, SEED);
  const fight = (a: typeof ancestors, b: typeof ancestors, dose = 0) =>
    duel(arena, { a, b, seed: SEED + 1000, steps: DUEL_STEPS, doseAt: () => dose });

  const result = {
    seed: SEED,
    descendantsVsAncestors: await fight(fromControl, ancestors),
    withMutationVsWithout: await fight(fromControl, selectedOnly),
    withoutMutationVsAncestors: await fight(selectedOnly, ancestors),
    sameVsSame: await fight(fromControl, otherControl),
    treatedVsControlWithPoison: await fight(fromTreated, fromControl, 0.25),
    treatedVsControlClean: await fight(fromTreated, fromControl),
    inheritedResistance: {
      control: await plantAlone(arena, fromControl, SEED + 500),
      treated: await plantAlone(arena, fromTreated, SEED + 500),
    },
    timeline,
  };
  mkdirSync('experiments/results', { recursive: true });
  writeFileSync(`experiments/results/seed-${SEED}.json`, `${JSON.stringify(result, null, 2)}\n`);
  const { timeline: _, ...summary } = result;
  console.log(summary, timeline.at(-1));
  expect(result.descendantsVsAncestors).toBeGreaterThan(0.5);
});
