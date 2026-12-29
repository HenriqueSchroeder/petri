/** Sum of the poison level over `steps`, felt from one dose. Cells feel it before each decay. */
export function exposure(dose: number, decay: number, steps: number): number {
  return (dose * (1 - decay ** steps)) / (1 - decay);
}

/** Dose that, repeated every `interval` steps, adds up to the same exposure as a single `pulse` at the start. */
export function constantDose(pulse: number, decay: number, steps: number, interval: number): number {
  let perUnit = 0;
  for (let start = 0; start < steps; start += interval) perUnit += exposure(1, decay, steps - start);
  return exposure(pulse, decay, steps) / perUnit;
}
