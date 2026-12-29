import { CELL_BYTES, CELL_WORD, GENOME_BYTES, Simulation } from '../src/simulation';

export const SIZE = 256;
const COLONY_SPACING = 20;
const CELL_WORDS = CELL_BYTES / 4;
const GENOME_WORDS = GENOME_BYTES / 4;

export type Genome = Uint32Array<ArrayBuffer>;

/** Small deterministic generator so every run samples the same cells. */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export async function sampleGenomes(sim: Simulation, count: number, seed: number): Promise<Genome[]> {
  const cells = new Uint32Array(await sim.read(sim.cells));
  const genomes = new Uint32Array(await sim.read(sim.genomes));
  const living: number[] = [];
  for (let i = 0; i < cells.length / CELL_WORDS; i++) {
    if (cells[i * CELL_WORDS + CELL_WORD.alive] === 1) living.push(i);
  }
  if (living.length === 0) throw new Error('The dish is dead, nothing to sample');
  const next = random(seed);
  return Array.from({ length: count }, () => {
    const cell = living[Math.floor(next() * living.length)] ?? 0;
    return genomes.slice(cell * GENOME_WORDS, (cell + 1) * GENOME_WORDS);
  });
}

export function poisonDish(sim: Simulation, dose: number) {
  sim.paint('toxin', sim.size / 2, sim.size / 2, sim.size * 100, dose);
}

type Duel = { a: Genome[]; b: Genome[]; seed: number; steps: number; dose?: number };

/** Colonies of A and B alternate in a fresh dish. Returns A's share of the survivors. */
export async function duel(sim: Simulation, { a, b, seed, steps, dose = 0 }: Duel): Promise<number> {
  sim.clear(seed);
  sim.settings.mutationRate = 0;
  let placed = 0;
  for (let row = 1; row < SIZE / COLONY_SPACING; row++) {
    for (let column = 1; column < SIZE / COLONY_SPACING; column++) {
      const [x, y] = [column * COLONY_SPACING, row * COLONY_SPACING];
      if (Math.hypot(x - SIZE / 2, y - SIZE / 2) > SIZE / 2 - 10) continue;
      const isA = (row + column + seed) % 2 === 0;
      const pool = isA ? a : b;
      const genome = pool[placed++ % pool.length];
      if (!genome) throw new Error('Empty genome pool');
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 4; dx++) sim.implant((y + dy) * SIZE + x + dx, genome, isA ? 1 : 2);
      }
    }
  }
  for (let done = 0; done < steps; done += 100) {
    if (dose > 0) poisonDish(sim, dose);
    sim.advance(100);
  }
  const cells = new Uint32Array(await sim.read(sim.cells));
  const survivors = { a: 0, b: 0 };
  for (let i = 0; i < cells.length; i += CELL_WORDS) {
    if (cells[i + CELL_WORD.alive] !== 1) continue;
    survivors[cells[i + CELL_WORD.founder] === 1 ? 'a' : 'b']++;
  }
  const total = survivors.a + survivors.b;
  if (total === 0) throw new Error('Both sides died, the assay is inconclusive');
  return survivors.a / total;
}
