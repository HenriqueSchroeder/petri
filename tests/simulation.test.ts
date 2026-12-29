import { beforeAll, expect, test } from 'vitest';
import { CELL_BYTES, CELL_WORD, GENOME_BYTES, Simulation } from '../src/simulation';
import { testDevice } from './gpu';

const SIZE = 128;
const CELL_WORDS = CELL_BYTES / 4;
const GENOME_WORDS = GENOME_BYTES / 4;
let device: GPUDevice;
beforeAll(async () => {
  device = await testDevice();
});

const words = async (sim: Simulation, buffer: GPUBuffer) => new Uint32Array(await sim.read(buffer));

async function livingCells(sim: Simulation) {
  const cells = await words(sim, sim.cells);
  return Array.from({ length: SIZE * SIZE }, (_, i) => i).filter((i) => cells[i * CELL_WORDS + CELL_WORD.alive] === 1);
}
const genomeOf = (genomes: Uint32Array, i: number) => genomes.subarray(i * GENOME_WORDS, (i + 1) * GENOME_WORDS).join();

test('the same seed always produces the same dish', async () => {
  const run = async (seed: number) => {
    const sim = new Simulation(device, SIZE, seed);
    sim.advance(100);
    return words(sim, sim.cells);
  };
  const first = await run(5);
  expect(await run(5)).toEqual(first);
  expect(await run(6)).not.toEqual(first);
});

test('advancing in one batch or in several gives the same result', async () => {
  const whole = new Simulation(device, SIZE, 3);
  const split = new Simulation(device, SIZE, 3);
  whole.advance(70);
  split.advance(1);
  split.advance(69);
  expect(await words(split, split.cells)).toEqual(await words(whole, whole.cells));
});

test('no cell ever lives outside the glass', async () => {
  const sim = new Simulation(device, SIZE, 1);
  sim.advance(300);
  const living = await livingCells(sim);
  expect(living.length).toBeGreaterThan(1_000);
  for (const i of living) {
    expect(Math.hypot((i % SIZE) + 0.5 - SIZE / 2, Math.floor(i / SIZE) + 0.5 - SIZE / 2)).toBeLessThan(SIZE / 2 - 2);
  }
});

test('without mutation every genome is an exact copy of a founder, with mutation it is not', async () => {
  const strangers = async (mutationRate: number) => {
    const sim = new Simulation(device, SIZE, 2);
    const before = await words(sim, sim.genomes);
    const founders = new Set((await livingCells(sim)).map((i) => genomeOf(before, i)));
    sim.settings.mutationRate = mutationRate;
    sim.advance(200);
    const after = await words(sim, sim.genomes);
    return (await livingCells(sim)).filter((i) => !founders.has(genomeOf(after, i))).length;
  };
  expect(await strangers(0)).toBe(0);
  expect(await strangers(0.05)).toBeGreaterThan(1_000);
});

test('poison kills and scraping empties only the brushed area', async () => {
  const sim = new Simulation(device, SIZE, 1);
  sim.advance(200);
  const before = (await sim.measure()).population;
  sim.paint('toxin', SIZE / 2, SIZE / 2, SIZE * 100, 3);
  sim.advance(20);
  expect((await sim.measure()).population).toBeLessThan(before * 0.8);

  sim.reset(1);
  sim.advance(200);
  sim.paint('scrape', 64, 64, 15);
  const near = (i: number) => Math.hypot((i % SIZE) + 0.5 - 64, Math.floor(i / SIZE) + 0.5 - 64) <= 15;
  const living = await livingCells(sim);
  expect(living.filter(near)).toHaveLength(0);
  expect(living.length).toBeGreaterThan(before * 0.6);
});

test('an implanted genome is stored untouched and the cell starts with a clean state', async () => {
  const sim = new Simulation(device, SIZE, 1);
  sim.clear(1);
  expect(await livingCells(sim)).toHaveLength(0);
  const genome = Uint32Array.from({ length: GENOME_WORDS }, (_, i) => i * 7919);
  const index = 64 * SIZE + 64;
  sim.implant(index, genome, 9);
  expect(await livingCells(sim)).toEqual([index]);
  expect(genomeOf(await words(sim, sim.genomes), index)).toBe(genome.join());
  expect((await words(sim, sim.cells))[index * CELL_WORDS + CELL_WORD.founder]).toBe(9);
});

test('a copied dish continues exactly like the original', async () => {
  const original = new Simulation(device, SIZE, 4);
  original.settings.toxinDecay = 0.99;
  original.advance(120);
  const copy = new Simulation(device, SIZE, 99);
  copy.copyFrom(original);
  original.advance(80);
  copy.advance(80);
  expect(await words(copy, copy.cells)).toEqual(await words(original, original.cells));
  expect(() => copy.copyFrom(new Simulation(device, 256, 4))).toThrow('same device and size');
});
