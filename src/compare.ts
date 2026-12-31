import { type Brain, GROWING, OUTPUT_CONSTANTS, type Thought, weightsOfNeuron } from './brain';
import { percent } from './format';
import type { Ancestor } from './line';

export const REACTION = 0.2; // a smaller change is not worth calling a reaction
const SECRETION = 0.05;

export type Difference = {
  before: Brain;
  /** In the order of their places. A place emptied and filled again has two. */
  neurons: { place: number; state: 'kept' | 'gained' | 'lost' }[];
  /** Weights that both brains have, and how many of them are different. */
  shared: number;
  changed: number;
  /** Of those, the ones that only choose where to grow, outside the diagram. */
  growing: number;
};

export function dietName(diet: number): string {
  if (diet > 0.2) return 'Açúcar';
  if (diet < -0.2) return 'Restos';
  return 'Os dois';
}

const foodOf = (diet: number) => (Math.abs(diet) > 0.2 ? dietName(diet).toLowerCase() : 'açúcar e restos');

/** Compares a cell with one that came before it in the same line. */
export function compareBrains(now: Ancestor, before: Ancestor): Difference {
  const neurons: Difference['neurons'] = [];
  const shared = [...OUTPUT_CONSTANTS, ...GROWING];
  for (const place of [...new Set([...now.neurons, ...before.neurons])].sort((a, b) => a - b)) {
    const [id, idBefore] = [now.neuronIds.get(place), before.neuronIds.get(place)];
    if (id === idBefore) {
      neurons.push({ place, state: 'kept' });
      shared.push(...weightsOfNeuron(place));
      continue;
    }
    if (idBefore !== undefined) neurons.push({ place, state: 'lost' });
    if (id !== undefined) neurons.push({ place, state: 'gained' });
  }
  const different = (at: number) => now.weights[at] !== before.weights[at];
  return {
    before,
    neurons,
    shared: shared.length,
    changed: shared.filter(different).length,
    growing: GROWING.filter(different).length,
  };
}

export const areEqual = ({ neurons, changed }: Difference) =>
  changed === 0 && neurons.every(({ state }) => state === 'kept');

export function genomeChange(difference: Difference): string {
  const { neurons, shared, changed, growing } = difference;
  const count = (wanted: string) => neurons.filter(({ state }) => state === wanted).length;
  const neuronsText = (n: number) => `${n} ${n === 1 ? 'neurônio' : 'neurônios'}`;
  const sizes = [
    ...(count('gained') > 0 ? [`ganhou ${neuronsText(count('gained'))}`] : []),
    ...(count('lost') > 0 ? [`perdeu ${neuronsText(count('lost'))}`] : []),
  ];
  if (areEqual(difference)) return `Nenhum dos ${shared} pesos mudou: os dois cérebros são iguais.`;
  const weights =
    changed === 0
      ? `Nenhum dos ${shared} pesos em comum mudou`
      : `${changed} dos ${shared} pesos em comum ${changed === 1 ? 'mudou' : 'mudaram'}`;
  let unseen = '';
  if (growing === 1) unseen = ' 1 deles só decide para onde crescer e fica fora do desenho.';
  if (growing > 1) unseen = ` ${growing} deles só decidem para onde crescer e ficam fora do desenho.`;
  return `${[weights, ...(sizes.length > 0 ? [sizes.join(' e ')] : [])].join(', e ')}.${unseen}`;
}

/** What both brains would do in the same three situations: as it is, with poison and without food. */
export function behaviorChange(now: Thought[], before: Thought[], other: string): string {
  const [asIs, poisoned] = now;
  const [asIsBefore, poisonedBefore] = before;
  if (!asIs || !poisoned || !asIsBefore || !poisonedBefore) return '';
  const changes: string[] = [];
  const resistance = poisoned.tolerance - poisonedBefore.tolerance;
  if (Math.abs(resistance) > REACTION) {
    const [mine, hers] = [poisoned, poisonedBefore].map(({ tolerance }) => percent.format(tolerance));
    changes.push(`resistiria ${resistance > 0 ? 'mais' : 'menos'} ao veneno do que ${other} (${mine} contra ${hers})`);
  }
  const [food, foodBefore] = [asIs, asIsBefore].map(({ diet }) => foodOf(diet));
  if (food !== foodBefore && Math.abs(asIs.diet - asIsBefore.diet) > REACTION) {
    changes.push(`comeria ${food} (${other}: ${foodBefore})`);
  }
  const secretes = asIs.secretion > 0;
  if (secretes !== asIsBefore.secretion > 0 && Math.abs(asIs.secretion - asIsBefore.secretion) > SECRETION) {
    changes.push(secretes ? `soltaria veneno (${other}: não)` : `não soltaria veneno (${other}: sim)`);
  }
  if (changes.length === 0) {
    return `Na mesma situação, resistência, comida e veneno solto seriam quase iguais aos d${other}.`;
  }
  const last = changes.pop();
  return `Na mesma situação, esta ${changes.length > 0 ? `${changes.join(', ')} e ${last}` : last}.`;
}
