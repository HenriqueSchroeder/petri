import { beforeAll, expect, test } from 'vitest';
import { neuronsIn, think } from '../src/brain';
import { ACTIVE_WORD, CELL_BYTES, CELL_WORD, GENOME_BYTES, MAX_NEURONS } from '../src/layout';
import { Simulation } from '../src/simulation';
import { testDevice } from './gpu';

const SIZE = 128;
const GENOME_WORDS = GENOME_BYTES / 4;
const NEURON_WORDS = 9;
let device: GPUDevice;
beforeAll(async () => {
  device = await testDevice();
});

async function livingGenomes(sim: Simulation) {
  const cells = new Uint32Array(await sim.read(sim.cells));
  const genomes = new Uint32Array(await sim.read(sim.genomes));
  return Array.from({ length: SIZE * SIZE }, (_, i) => i)
    .filter((i) => cells[(i * CELL_BYTES) / 4 + CELL_WORD.alive] === 1)
    .map((i) => genomes.slice(i * GENOME_WORDS, (i + 1) * GENOME_WORDS));
}
const sizeOf = (genome: Uint32Array) => neuronsIn(genome[ACTIVE_WORD] ?? 0).length;

test('a dish starts with brains of many sizes, or with the size it was told', async () => {
  const sim = new Simulation(device, 256, 3);
  const { brainSizes } = await sim.measure();
  expect(brainSizes.filter((share) => share > 0).length).toBeGreaterThan(3);
  sim.settings.firstNeurons = 5;
  sim.reset(3);
  expect((await sim.measure()).neurons).toBeCloseTo(5);
});

test('brains only change size by resizing, and the places left empty hold no weights', async () => {
  const sim = new Simulation(device, SIZE, 2);
  sim.settings.firstNeurons = 4;
  sim.settings.resizeRate = 0;
  sim.reset(2);
  sim.advance(200);
  expect((await sim.measure()).brainSizes[3]).toBeCloseTo(1);

  sim.settings.resizeRate = 0.3;
  sim.advance(200);
  const genomes = await livingGenomes(sim);
  const sizes = genomes.map(sizeOf);
  expect(Math.min(...sizes)).toBe(1);
  expect(Math.max(...sizes)).toBe(MAX_NEURONS);
  for (const genome of genomes) {
    const used = neuronsIn(genome[ACTIVE_WORD] ?? 0);
    for (let neuron = 0; neuron < MAX_NEURONS; neuron++) {
      if (used.includes(neuron)) continue;
      const first = neuron * NEURON_WORDS;
      expect(genome.subarray(first, first + NEURON_WORDS).every((word) => word === 0)).toBe(true);
    }
  }
});

test('a copied neuron leaves the behavior as it was', async () => {
  const sim = new Simulation(device, SIZE, 7);
  sim.settings.firstNeurons = 3;
  sim.settings.mutationRate = 0;
  sim.settings.resizeRate = 0;
  sim.reset(7);
  sim.advance(60);
  const parents = new Map<number, Awaited<ReturnType<Simulation['probe']>>>();
  const probes = async () => {
    const found = [];
    for (let y = 10; y < SIZE - 10; y += 2) {
      for (let x = 10; x < SIZE - 10; x += 2) {
        const probe = await sim.probe(x + 0.5, y + 0.5);
        if (probe) found.push(probe);
      }
    }
    return found;
  };
  for (const probe of await probes()) parents.set(probe.cell.founder, probe);
  sim.settings.resizeRate = 1;
  sim.advance(1);
  let copies = 0;
  for (const child of await probes()) {
    const parent = parents.get(child.cell.founder);
    if (!parent || child.neurons.length !== 4) continue;
    copies++;
    const before = think({ ...child, weights: parent.weights, neurons: parent.neurons }).outputs;
    for (const [i, output] of think(child).outputs.entries()) {
      expect(Math.abs(output - (before[i] ?? 0))).toBeLessThan(0.05);
    }
  }
  expect(copies).toBeGreaterThan(5);
});

test('each extra neuron costs energy', async () => {
  const cheap = new Simulation(device, SIZE, 1);
  cheap.settings.firstNeurons = 8;
  cheap.settings.neuronCost = 0;
  cheap.reset(1);
  const costly = new Simulation(device, SIZE, 1);
  costly.copyFrom(cheap);
  costly.settings.neuronCost = 0.001;
  cheap.advance(1);
  costly.advance(1);
  const read = async (sim: Simulation) => {
    const buffer = await sim.read(sim.cells);
    return { f32: new Float32Array(buffer), u32: new Uint32Array(buffer) };
  };
  const [a, b] = [await read(cheap), await read(costly)];
  let compared = 0;
  for (let at = 0; at < a.f32.length; at += CELL_BYTES / 4) {
    const settled = [a, b].every(({ u32 }) => u32[at + CELL_WORD.alive] === 1 && u32[at + CELL_WORD.target] === 8);
    if (!settled || a.f32[at + CELL_WORD.age] !== 1 || b.f32[at + CELL_WORD.age] !== 1) continue;
    expect((a.f32[at + CELL_WORD.energy] ?? 0) - (b.f32[at + CELL_WORD.energy] ?? 0)).toBeCloseTo(0.004, 5);
    compared++;
  }
  expect(compared).toBeGreaterThan(10);
});
