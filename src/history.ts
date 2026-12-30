import type { Stats } from './stats';

export type Sample = Stats & { step: number };
const MAX_SAMPLES = 600;

/** Keeps the whole run at an even resolution: when full, drops every other sample and records half as often. */
export class History {
  samples: Sample[] = [];
  private gap = 0;

  add(sample: Sample) {
    const last = this.samples.at(-1);
    if (last && (sample.step === last.step || sample.step - last.step < this.gap)) return;
    this.samples.push(sample);
    if (this.samples.length < MAX_SAMPLES) return;
    this.samples = this.samples.filter((_, i) => i % 2 === 0);
    this.gap = (sample.step - (this.samples[0]?.step ?? 0)) / this.samples.length;
  }
}
