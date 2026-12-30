import { beforeAll, expect, test } from 'vitest';
import { neuronsIn, think } from '../src/brain';
import { ACTIVE_WORD, CELL_BYTES, CELL_WORD, GENOME_BYTES, MAX_NEURONS } from '../src/layout';
import { Renderer } from '../src/renderer';
import { copyingErrors, DEFAULT_SETTINGS, Simulation } from '../src/simulation';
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
  expect(Math.min(...sizes)).toBeLessThan(3);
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

test.each([
  [8, 0.004],
  [1, -0.003],
])('a brain of %i neurons costs %f more than one of four', async (neurons, extra) => {
  const cheap = new Simulation(device, SIZE, 1);
  cheap.settings.firstNeurons = neurons;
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
    expect((a.f32[at + CELL_WORD.energy] ?? 0) - (b.f32[at + CELL_WORD.energy] ?? 0)).toBeCloseTo(extra, 5);
    compared++;
  }
  expect(compared).toBeGreaterThan(10);
});

test('one control rules both kinds of copying error', () => {
  expect(copyingErrors(0)).toEqual({ mutationRate: 0, resizeRate: 0 });
  const { mutationRate, resizeRate } = DEFAULT_SETTINGS;
  expect(copyingErrors(mutationRate)).toEqual({ mutationRate, resizeRate });
  expect(resizeRate).toBeGreaterThan(0);
});

test('a child that only gained a neuron keeps the color of its family', async () => {
  const sim = new Simulation(device, SIZE, 7);
  Object.assign(sim.settings, { firstNeurons: 3, mutationRate: 0, resizeRate: 0 });
  sim.reset(7);
  sim.advance(60);
  const read = async () => {
    const cells = await sim.read(sim.cells);
    const genomes = new Uint32Array(await sim.read(sim.genomes));
    const [words, tints] = [new Uint32Array(cells), new Int16Array(cells)];
    return Array.from({ length: SIZE * SIZE }, (_, i) => i)
      .filter((i) => words[(i * CELL_BYTES) / 4 + CELL_WORD.alive] === 1)
      .map((i) => ({
        founder: words[(i * CELL_BYTES) / 4 + CELL_WORD.founder] ?? 0,
        neurons: neuronsIn(genomes[i * GENOME_WORDS + ACTIVE_WORD] ?? 0).length,
        tint: [tints[(i * CELL_BYTES) / 2 + 30] ?? 0, tints[(i * CELL_BYTES) / 2 + 31] ?? 0],
      }));
  };
  const parents = new Map((await read()).map((cell) => [cell.founder, cell.tint]));
  expect(new Set([...parents.values()].map(String)).size).toBeGreaterThan(2);
  sim.settings.resizeRate = 1;
  sim.advance(1);
  const grown = (await read()).filter(({ neurons }) => neurons === 4);
  expect(grown.length).toBeGreaterThan(5);
  for (const { founder, tint } of grown) {
    const shift = tint.map((value, i) => Math.abs(value - (parents.get(founder)?.[i] ?? 0)) / 32767);
    expect(Math.max(...shift)).toBeLessThan(0.01);
  }
});

test('the brain view paints larger brains lighter', async () => {
  const sim = new Simulation(device, SIZE, 1);
  const renderer = new Renderer(sim, 'rgba8unorm');
  const brightness = async (neurons: number) => {
    sim.clear(1);
    const genome = new Uint32Array(GENOME_WORDS);
    genome[ACTIVE_WORD] = 2 ** neurons - 1;
    sim.implant(64 * SIZE + 64, genome, 1);
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC;
    const texture = device.createTexture({ size: [64, 64], format: 'rgba8unorm', usage });
    const copy = device.createBuffer({ size: 64 * 64 * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    renderer.draw(texture, { x: 64.5, y: 64.5, scale: 64 }, 4);
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer: copy, bytesPerRow: 256 }, [64, 64]);
    device.queue.submit([encoder.finish()]);
    const pixel = new Uint8Array(await sim.read(copy)).subarray((32 * 64 + 12) * 4);
    return (pixel[0] ?? 0) + (pixel[1] ?? 0) + (pixel[2] ?? 0);
  };
  const [small, middle, large] = [await brightness(1), await brightness(4), await brightness(8)];
  expect(middle).toBeGreaterThan(small + 50);
  expect(large).toBeGreaterThan(middle + 50);
});
