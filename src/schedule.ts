import type { Dose } from './setup';
import type { Simulation } from './simulation';

/** Stops at each scheduled step to pour its dose, so the result does not depend on how many steps a frame runs. */
export function advanceWithDoses(sim: Simulation, steps: number, doses: Dose[], onDose: (dose: Dose) => void) {
  const end = sim.step + steps;
  for (const dose of doses) {
    if (dose.step < sim.step || dose.step >= end) continue;
    sim.advance(dose.step - sim.step);
    sim.flood(dose.dose);
    onDose(dose);
  }
  sim.advance(end - sim.step);
}
