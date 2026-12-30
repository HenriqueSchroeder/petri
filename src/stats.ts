import { MAX_NEURONS } from './layout';

const HEADER_WORDS = 8;
const SPECIES_BINS = 24 * 24;
export const STATS_WORDS = HEADER_WORDS + SPECIES_BINS + MAX_NEURONS;
const MIN_SPECIES_SHARE = 0.002;

export type Stats = {
  population: number;
  energy: number;
  tolerance: number;
  wasteEaters: number;
  maxGeneration: number;
  meanGeneration: number;
  species: number;
  dominance: number;
  neurons: number;
  /** Share of the living cells with 1, 2, 3... neurons. */
  brainSizes: number[];
};

export function parseStats(words: Uint32Array): Stats {
  const word = (i: number) => words[i] ?? 0;
  const population = word(0);
  const perCell = Math.max(population, 1);
  const bins = words.subarray(HEADER_WORDS, HEADER_WORDS + SPECIES_BINS);
  let species = 0;
  let largest = 0;
  for (const count of bins) {
    if (count > 0 && count >= population * MIN_SPECIES_SHARE) species++;
    largest = Math.max(largest, count);
  }
  const brainSizes = Array.from({ length: MAX_NEURONS }, (_, i) => word(HEADER_WORDS + SPECIES_BINS + i) / perCell);
  return {
    population,
    energy: word(1) / 1000 / perCell,
    tolerance: word(2) / 1000 / perCell,
    wasteEaters: word(3) / perCell,
    maxGeneration: word(4),
    meanGeneration: (word(5) * 4) / perCell,
    species,
    dominance: largest / perCell,
    neurons: brainSizes.reduce((sum, share, i) => sum + share * (i + 1), 0),
    brainSizes,
  };
}
