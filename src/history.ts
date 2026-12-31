import type { Stats } from './stats';

export type Sample = Stats & { step: number };
const FIRST_INTERVAL = 50;

/** Samples at round steps. When full, it keeps every other one, so two runs always keep the same steps. */
export class History {
  samples: Sample[] = [];
  interval = FIRST_INTERVAL;

  constructor(private readonly capacity = 600) {}

  add(sample: Sample) {
    if (sample.step % this.interval !== 0) return;
    this.samples.push(sample);
    if (this.samples.length < this.capacity) return;
    this.interval *= 2;
    this.samples = this.samples.filter(({ step }) => step % this.interval === 0);
  }
}
