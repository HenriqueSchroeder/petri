import { History, type Sample } from './history';
import type { Dose } from './setup';
import type { Simulation } from './simulation';

/**
 * Runs the dish and keeps its history. Doses and samples stop the run at their own steps, so neither
 * depends on how many steps a frame runs. A sample shows the dish before a dose at the same step.
 * There is none at step 0: no brain has run yet, and its zero resistance would not be a measure.
 */
export class Recorder {
  history: History;
  private pending: Promise<Sample>[] = [];

  constructor(
    private readonly sim: Simulation,
    private readonly capacity?: number,
  ) {
    this.history = new History(capacity);
  }

  /** Call after the dish starts over. */
  restart() {
    this.history = new History(this.capacity);
    this.pending = [];
  }

  advance(steps: number, doses: Dose[], onDose: (dose: Dose) => void) {
    const { sim } = this;
    const { interval } = this.history;
    const end = sim.step + steps;
    while (sim.step < end) {
      let stop = Math.min(end, (Math.floor(sim.step / interval) + 1) * interval);
      for (const dose of doses) {
        if (dose.step === sim.step) {
          sim.flood(dose.dose);
          onDose(dose);
        } else if (dose.step > sim.step) stop = Math.min(stop, dose.step);
      }
      sim.advance(stop - sim.step);
      if (sim.step % interval === 0) this.sample();
    }
  }

  /** Waits for the samples of the last advance and stores them. Awaited on every frame, they never pile up. */
  async settle() {
    const { history, pending } = this;
    this.pending = [];
    for (const sample of await Promise.all(pending)) history.add(sample);
  }

  /** The measure enters the GPU queue now, between two steps, and is read later. */
  private sample() {
    const { step } = this.sim;
    this.pending.push(this.sim.measure().then((stats) => ({ ...stats, step })));
  }
}
