import { MAX_NEURONS } from './layout';
import { DEFAULT_SETTINGS, type Settings } from './simulation';

export type Dose = { step: number; dose: number };

/** Everything that decides how a dish unfolds, in the units people read. The page address carries it. */
export type Setup = {
  seed: number;
  size: number;
  /** Percent. */
  mutation: number;
  mutationSize: number;
  light: number;
  /** Steps for the poison to drop to half. */
  halfLife: number;
  /** Of every founder, or 0 to draw a size for each. */
  neurons: number;
  neuronCost: number;
  /** Percent. */
  resize: number;
  doses: Dose[];
};
export type Rule = Exclude<keyof Setup, 'doses'>;
type Range = { param: string; min: number; max: number; step: number; only?: number[] };

/** Limits for the form and for the address, which can hold anything. A whole `step` asks for whole numbers. */
export const RULES: Record<Rule, Range> = {
  seed: { param: 'seed', min: 1, max: 2 ** 32 - 1, step: 1 },
  size: { param: 'size', min: 128, max: 512, step: 128, only: [128, 256, 384, 512] },
  mutation: { param: 'mutation', min: 0, max: 6, step: 0.1 },
  mutationSize: { param: 'mutation-size', min: 0, max: 1, step: 0.05 },
  light: { param: 'light', min: 0, max: 2, step: 0.1 },
  halfLife: { param: 'half-life', min: 10, max: 2000, step: 1 },
  neurons: { param: 'neurons', min: 0, max: MAX_NEURONS, step: 1 },
  neuronCost: { param: 'neuron-cost', min: 0, max: 0.01, step: 0.0001 },
  resize: { param: 'resize', min: 0, max: 10, step: 0.1 },
};
const RULE_NAMES = Object.keys(RULES) as Rule[];
export const MAX_DOSES = 60;
export const MAX_DOSE = 3; // the most poison a square holds
export const MAX_DOSE_STEP = 9_999_999;

const halfLifeOf = (decay: number) => Math.round(Math.log(0.5) / Math.log(decay));

export const DEFAULT_SETUP: Setup = {
  seed: 1,
  size: 384,
  mutation: DEFAULT_SETTINGS.mutationRate * 100,
  mutationSize: DEFAULT_SETTINGS.mutationSize,
  light: DEFAULT_SETTINGS.light,
  halfLife: halfLifeOf(DEFAULT_SETTINGS.toxinDecay),
  neurons: DEFAULT_SETTINGS.firstNeurons,
  neuronCost: DEFAULT_SETTINGS.neuronCost,
  resize: DEFAULT_SETTINGS.resizeRate * 100,
  doses: [],
};

export function settingsOf(setup: Setup): Settings {
  return {
    mutationRate: setup.mutation / 100,
    mutationSize: setup.mutationSize,
    light: setup.light,
    // The half-life is rounded for reading. The default must stay exact, or old dishes would change.
    toxinDecay: setup.halfLife === DEFAULT_SETUP.halfLife ? DEFAULT_SETTINGS.toxinDecay : 0.5 ** (1 / setup.halfLife),
    neuronCost: setup.neuronCost,
    resizeRate: setup.resize / 100,
    firstNeurons: setup.neurons,
  };
}

/** The value as the address can carry it, or null when the rule does not allow it. */
export function accept(rule: Rule, value: number): number | null {
  const { min, max, step, only } = RULES[rule];
  const rounded = Number(value.toFixed(6));
  if (!(rounded >= min && rounded <= max)) return null;
  if (step >= 1 && !Number.isInteger(rounded)) return null;
  return only && !only.includes(rounded) ? null : rounded;
}

/** `Number` alone would also take spaces, exponents and hexadecimal. */
const plainNumber = (text: string) => (/^\d{1,10}(\.\d{1,6})?$/.test(text) ? Number(text) : Number.NaN);

export function isDose({ step, dose }: Dose): boolean {
  return Number.isInteger(step) && step >= 0 && step <= MAX_DOSE_STEP && dose >= 0.01 && dose <= MAX_DOSE;
}

/** All or nothing: a schedule missing one dose would be a different experiment. */
function parseDoses(text: string): Dose[] | null {
  const parts = text.split(',', MAX_DOSES + 1);
  if (parts.length > MAX_DOSES) return null;
  const doses = parts.map((part) => {
    const [step = '', dose = '', ...rest] = part.split('x');
    return { step: rest.length > 0 ? Number.NaN : plainNumber(step), dose: plainNumber(dose) };
  });
  return doses.every(isDose) ? inOrder(doses) : null;
}

export const inOrder = (doses: Dose[]) => doses.toSorted((a, b) => a.step - b.step);
export const formatDoses = (doses: Dose[]) => doses.map(({ step, dose }) => `${step}x${dose}`);

/** Bad values fall back to the defaults, and `rejected` tells which ones they were. */
export function parseSetup(search: string, otherwiseSeed: number): { setup: Setup; rejected: (keyof Setup)[] } {
  const query = new URLSearchParams(search);
  const setup: Setup = { ...DEFAULT_SETUP, seed: otherwiseSeed };
  const rejected: (keyof Setup)[] = [];
  for (const rule of RULE_NAMES) {
    const text = query.get(RULES[rule].param);
    if (!text) continue;
    const value = accept(rule, plainNumber(text));
    if (value === null) rejected.push(rule);
    else setup[rule] = value;
  }
  const text = query.get('doses');
  if (text) {
    const doses = parseDoses(text);
    if (doses) setup.doses = doses;
    else rejected.push('doses');
  }
  return { setup, rejected };
}

/** The same grid and seed under the default rules, with no dose. */
export const withDefaultRules = ({ seed, size }: Setup): Setup => ({ ...DEFAULT_SETUP, seed, size });

/** What a person who never opened the advanced level would not expect from this dish. */
export function changesOf(setup: Setup): string[] {
  const rules = RULE_NAMES.some((rule) => rule !== 'seed' && rule !== 'size' && setup[rule] !== DEFAULT_SETUP[rule]);
  return [...(setup.doses.length > 0 ? ['doses agendadas'] : []), ...(rules ? ['regras alteradas'] : [])];
}

/** The seed and whatever differs from the defaults. */
export function setupQuery(setup: Setup): [string, string][] {
  const rules = RULE_NAMES.filter((rule) => rule === 'seed' || setup[rule] !== DEFAULT_SETUP[rule]);
  const query = rules.map((rule): [string, string] => [
    RULES[rule].param,
    setup[rule].toFixed(6).replace(/\.?0+$/, ''),
  ]);
  return setup.doses.length > 0 ? [...query, ['doses', formatDoses(setup.doses).join(',')]] : query;
}
