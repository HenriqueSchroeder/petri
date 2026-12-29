import { expect, test } from 'vitest';
import { constantDose, exposure } from '../experiments/exposure';

/** Replays the shader's rule: poison is added, cells feel it, then it decays. */
function replay(doseAt: (step: number) => number, decay: number, steps: number) {
  let level = 0;
  let felt = 0;
  for (let step = 0; step < steps; step++) {
    level += doseAt(step);
    felt += level;
    level *= decay;
  }
  return felt;
}

test('one pulse and its small doses add up to the same exposure', () => {
  const small = constantDose(1.5, 0.995, 2000, 50);
  const pulse = replay((step) => (step === 0 ? 1.5 : 0), 0.995, 2000);
  const spread = replay((step) => (step % 50 === 0 ? small : 0), 0.995, 2000);
  expect(exposure(1.5, 0.995, 2000)).toBeCloseTo(pulse, 6);
  expect(spread).toBeCloseTo(pulse, 6);
});
