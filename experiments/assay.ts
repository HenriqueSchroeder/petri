import { CELL_BYTES, CELL_WORD, GENOME_BYTES } from '../src/layout';
import type { Simulation } from '../src/simulation';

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

type Colony = { genome: Genome; founder: number };

/** Fills a fresh dish with evenly spaced 4 x 4 colonies and turns mutation off. */
function plant(sim: Simulation, seed: number, colonyAt: (row: number, column: number, index: number) => Colony) {
  sim.clear(seed);
  sim.settings.mutationRate = 0;
  sim.settings.resizeRate = 0;
  let index = 0;
  for (let row = 1; row < SIZE / COLONY_SPACING; row++) {
    for (let column = 1; column < SIZE / COLONY_SPACING; column++) {
      const [x, y] = [column * COLONY_SPACING, row * COLONY_SPACING];
      if (Math.hypot(x - SIZE / 2, y - SIZE / 2) > SIZE / 2 - 10) continue;
      const { genome, founder } = colonyAt(row, column, index++);
      for (let cell = 0; cell < 16; cell++) {
        sim.implant((y + (cell >> 2)) * SIZE + x + (cell & 3), genome, founder);
      }
    }
  }
}

function pick(pool: Genome[], index: number): Genome {
  const genome = pool[index % pool.length];
  if (!genome) throw new Error('Empty genome pool');
  return genome;
}

export const DUEL_STEP = 100;
type Duel = { a: Genome[]; b: Genome[]; seed: number; steps: number; doseAt?: (step: number) => number };

/** Colonies of A and B alternate in a fresh dish. Returns A's share of the survivors. */
export async function duel(sim: Simulation, { a, b, seed, steps, doseAt = () => 0 }: Duel): Promise<number> {
  plant(sim, seed, (row, column, index) => {
    const isA = (row + column + seed) % 2 === 0;
    return { genome: pick(isA ? a : b, index), founder: isA ? 1 : 2 };
  });
  for (let done = 0; done < steps; done += DUEL_STEP) {
    const dose = doseAt(done);
    if (dose > 0) sim.flood(dose);
    await sim.advanceAndWait(DUEL_STEP);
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

/** Mean resistance of the genomes grown alone, all in the same mild poison, so only inheritance can differ. */
export async function plantAlone(sim: Simulation, genomes: Genome[], seed: number): Promise<number> {
  plant(sim, seed, (_row, _column, index) => ({ genome: pick(genomes, index), founder: 1 }));
  sim.flood(0.05);
  await sim.advanceAndWait(30);
  return (await sim.measure()).tolerance;
}

/** Duels twice with the positions swapped, which cancels the luck of the layout. */
export async function fairDuel(sim: Simulation, match: Duel): Promise<number> {
  const first = await duel(sim, match);
  const second = await duel(sim, { ...match, a: match.b, b: match.a });
  return (first + 1 - second) / 2;
}
