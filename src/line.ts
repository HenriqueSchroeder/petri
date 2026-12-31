import { type Brain, type Cell, decodeBrain, type Probe } from './brain';
import type { Sighting } from './simulation';

const MAX_KEPT = 48;

/** A cell of the line, with the brain it was born with. */
export type Ancestor = Brain & {
  /** 1 for the cell that was followed first. */
  order: number;
  generation: number;
  /** Tells whether the neuron in each place is the same one as in another cell of the line, or a later one. */
  neuronIds: ReadonlyMap<number, number>;
};

/**
 * A cell never leaves its square, and a square gets at most one cell per step, so a square and the step of
 * birth name one single cell. `mother` is the name of the mother.
 */
type Kin = { name: string; square: number; birth: number; generation: number; mother: string };

const nameOf = (square: number, birth: number) => `${square}@${birth}`;

/**
 * Follows a cell, then a daughter, then a daughter of hers. A cell counts as a daughter only if the page saw her
 * birth, one step at a time, so daughters born before following began are unknown and never guessed.
 */
export class Line {
  /** The first cell followed, then the ones after it. A long line keeps fewer of them, always with both ends. */
  ancestors: Ancestor[];
  /** The step of the last sighting. */
  private step: number;
  private readonly founder: number;
  /** The living descendants whose birth was seen, by square. */
  private readonly kin = new Map<number, Kin>();
  private followed: Kin;
  private nextNeuron = 0;

  constructor(probe: Probe) {
    const { index, step, cell } = probe;
    this.step = step;
    this.founder = cell.founder;
    this.followed = this.born(index, step - cell.age, cell.generation, '');
    this.ancestors = [this.remember(probe, 1)];
  }

  get square(): number {
    return this.followed.square;
  }

  get current(): Ancestor {
    return this.ancestors.at(-1) as Ancestor;
  }

  /** Skips to a step that nobody watched. Births until then stay unknown. */
  resume(step: number) {
    this.step = step;
  }

  /** Takes in the next step. When the followed cell is gone, moves to its youngest living daughter, if there is one. */
  see({ step, births, cellAt, genomeAt }: Sighting): 'same' | 'moved' | 'ended' {
    const newborns: Kin[] = [];
    // After a gap the mother's square may have changed hands, so those births prove nothing.
    if (step === this.step + 1) {
      for (const { square, mother } of births) {
        const [parent, cell] = [this.kin.get(mother), cellAt(square)];
        if (!parent || !cell) continue;
        const child = { name: nameOf(square, step), square, birth: step, generation: parent.generation + 1 };
        // A brush may have put a stranger in the mother's square just before this step.
        if (this.is(child, step, cell)) newborns.push({ ...child, mother: parent.name });
      }
    }
    this.step = step;
    for (const relative of this.kin.values()) {
      if (!this.is(relative, step, cellAt(relative.square))) this.kin.delete(relative.square);
    }
    for (const newborn of newborns) this.kin.set(newborn.square, newborn);
    if (this.kin.get(this.square) === this.followed) return 'same';

    let heir: Kin | undefined;
    for (const relative of this.kin.values()) {
      if (relative.mother === this.followed.name && relative.birth > (heir?.birth ?? -1)) heir = relative;
    }
    if (!heir) return 'ended';
    this.followed = heir;
    this.ancestors.push(this.remember(decodeBrain(genomeAt(heir.square)), this.current.order + 1));
    if (this.ancestors.length > MAX_KEPT) {
      const last = this.ancestors.length - 1;
      this.ancestors = this.ancestors.filter((_, i) => i % 2 === 0 || i === last);
    }
    return 'moved';
  }

  private is({ birth, generation }: Pick<Kin, 'birth' | 'generation'>, step: number, cell: Cell | undefined): boolean {
    return (
      cell?.alive === true &&
      cell.founder === this.founder &&
      cell.generation === generation &&
      cell.age === step - birth
    );
  }

  private born(square: number, birth: number, generation: number, mother: string): Kin {
    const kin = { name: nameOf(square, birth), square, birth, generation, mother };
    this.kin.set(square, kin);
    return kin;
  }

  /** One birth cannot empty a place and fill it again, so a place in use on both sides holds the same neuron. */
  private remember({ weights, neurons }: Brain, order: number): Ancestor {
    const before = this.ancestors?.at(-1)?.neuronIds;
    const neuronIds = new Map(neurons.map((neuron) => [neuron, before?.get(neuron) ?? this.nextNeuron++]));
    return { order, generation: this.followed.generation, weights, neurons, neuronIds };
  }
}
