import { hash, hash3, unit } from './hash';
import { ACTIVE_WORD, CELL_BYTES, CELL_WORD, MAX_NEURONS } from './layout';

const CELL_WORDS = CELL_BYTES / 4;
const LIFESPAN = 300;
const WEIGHT_SCALE = 2;
export const INPUTS = 24;
export const OUTPUTS = 12;
const NEURON_GENES = INPUTS + OUTPUTS;

export type Cell = {
  alive: boolean;
  chem: number[];
  mem: number[];
  energy: number;
  age: number;
  generation: number;
  founder: number;
};

export type Place = { sugar: number; waste: number; poison: number };

/** What a genome builds. It never changes during a life. */
export type Brain = {
  weights: Float32Array;
  /** Which of the eight places for neurons are in use. */
  neurons: number[];
};

export type Probe = Brain & {
  index: number;
  step: number;
  seed: number;
  cell: Cell;
  /** Only the living ones. */
  neighbors: Cell[];
  place: Place;
};

export type Thought = {
  inputs: number[];
  /** One value for each neuron in use. */
  hidden: number[];
  outputs: number[];
  /** From 1, only sugar, to -1, only waste. */
  diet: number;
  tolerance: number;
  secretion: number;
};

export function decodeCell(buffer: ArrayBuffer, index: number): Cell {
  const f32 = new Float32Array(buffer, index * CELL_BYTES, CELL_WORDS);
  const u32 = new Uint32Array(buffer, index * CELL_BYTES, CELL_WORDS);
  const word = (name: keyof typeof CELL_WORD) => u32[CELL_WORD[name]] ?? 0;
  return {
    alive: word('alive') === 1,
    chem: [...f32.subarray(0, 4)],
    mem: [...f32.subarray(4, 8)],
    energy: f32[CELL_WORD.energy] ?? 0,
    age: f32[CELL_WORD.age] ?? 0,
    generation: word('generation'),
    founder: word('founder'),
  };
}

export function decodeGenome(buffer: ArrayBuffer): Float32Array {
  return Float32Array.from(new Int8Array(buffer), (gene) => Math.max(gene / 127, -1) * WEIGHT_SCALE);
}

export const neuronsIn = (active: number) =>
  Array.from({ length: MAX_NEURONS }, (_, neuron) => neuron).filter((neuron) => (active >> neuron) & 1);

export const decodeBrain = (genome: ArrayBuffer): Brain => ({
  weights: decodeGenome(genome),
  neurons: neuronsIn(new Uint32Array(genome)[ACTIVE_WORD] ?? 0),
});

/** Strength of the connection between two neurons, in the layout the shader uses. */
export const firstLayer = (weights: Float32Array, input: number, neuron: number) =>
  weights[neuron * NEURON_GENES + input] ?? 0;
export const secondLayer = (weights: Float32Array, neuron: number, output: number) =>
  weights[neuron * NEURON_GENES + INPUTS + output] ?? 0;
export const bias = (weights: Float32Array, output: number) => weights[MAX_NEURONS * NEURON_GENES + output] ?? 0;

const range = (first: number, count: number) => Array.from({ length: count }, (_, i) => first + i);
/** Where each group of weights sits in the genome. */
export const weightsOfNeuron = (neuron: number) => range(neuron * NEURON_GENES, NEURON_GENES);
export const OUTPUT_CONSTANTS = range(MAX_NEURONS * NEURON_GENES, OUTPUTS);
/** They score the directions to reproduce into. */
export const GROWING = range(MAX_NEURONS * NEURON_GENES + OUTPUTS, 6);

/** Runs the cell's network as the next step would. `place` lets us ask what it would do somewhere else. */
export function think({ index, step, seed, cell, neighbors, place, weights, neurons }: Probe): Thought {
  const crowd = neighbors.length;
  const average = (read: (cell: Cell) => number[]) =>
    [0, 1, 2, 3].map((i) => neighbors.reduce((sum, other) => sum + (read(other)[i] ?? 0), 0) / Math.max(crowd, 1));
  const chance = unit(hash((hash3(index, step, seed) + 9) >>> 0)) * 2 - 1;
  const inputs = [
    ...cell.chem,
    ...cell.mem,
    ...average((other) => other.chem),
    ...average((other) => other.mem),
    place.sugar,
    place.waste,
    place.poison,
    cell.energy,
    1,
    crowd / 8,
    cell.age / LIFESPAN,
    chance,
  ];
  const hidden = neurons.map((neuron) =>
    Math.tanh(inputs.reduce((sum, value, input) => sum + value * firstLayer(weights, input, neuron), 0)),
  );
  const outputs = Array.from({ length: OUTPUTS }, (_, output) =>
    Math.tanh(
      hidden.reduce(
        (sum, value, i) => sum + value * secondLayer(weights, neurons[i] ?? 0, output),
        bias(weights, output),
      ),
    ),
  );
  return {
    inputs,
    hidden,
    outputs,
    diet: outputs[8] ?? 0,
    tolerance: Math.max(outputs[9] ?? 0, 0),
    secretion: Math.max((outputs[10] ?? 0) - 0.3, 0),
  };
}
