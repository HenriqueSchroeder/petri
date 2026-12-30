import { beforeAll, expect, test } from 'vitest';
import { decodeCell, think } from '../src/brain';
import { Families } from '../src/families';
import { CELL_BYTES, CELL_WORD, GENOME_BYTES } from '../src/layout';
import { type Overlay, Renderer } from '../src/renderer';
import { Simulation } from '../src/simulation';
import { ageText, verdict } from '../src/xray';
import { testDevice } from './gpu';

const SIZE = 128;
let device: GPUDevice;
beforeAll(async () => {
  device = await testDevice();
});

test('the network computed on the page matches the one that runs on the GPU', async () => {
  const sim = new Simulation(device, SIZE, 7);
  sim.advance(300);
  sim.flood(0.3);
  const before = [];
  for (let y = 12; y < SIZE - 12; y += 5) {
    for (let x = 12; x < SIZE - 12; x += 5) before.push(await sim.probe(x + 0.5, y + 0.5));
  }
  sim.advance(1);
  const after = await sim.read(sim.cells);
  let compared = 0;
  for (const probe of before) {
    if (!probe) continue;
    const next = decodeCell(after, probe.index);
    if (!next.alive || next.age !== probe.cell.age + 1) continue;
    const { diet, tolerance, secretion, outputs } = think(probe);
    const traits = new Int8Array(after, probe.index * CELL_BYTES + CELL_WORD.traits * 4, 4);
    for (const [i, expected] of [diet, tolerance, secretion, outputs[11] ?? 0].entries()) {
      expect(Math.abs((traits[i] ?? 0) / 127 - expected)).toBeLessThan(0.02);
    }
    const blend = (old: number[], first: number) => old.map((v, i) => v * 0.8 + (outputs[first + i] ?? 0) * 0.2);
    const capped = (x = 0, y = 0) => [x, y].map((v) => v / Math.max(1, Math.hypot(x, y)));
    const chem = blend(probe.cell.chem, 0);
    const expected = [...capped(chem[0], chem[1]), ...capped(chem[2], chem[3]), ...blend(probe.cell.mem, 4)];
    for (const [i, value] of [...next.chem, ...next.mem].entries()) {
      expect(Math.abs(value - (expected[i] ?? 0))).toBeLessThan(0.02);
    }
    compared++;
  }
  expect(compared).toBeGreaterThan(150);
});

test('probing finds the nearest living cell and never reads outside the dish', async () => {
  const sim = new Simulation(device, SIZE, 1);
  sim.clear(1);
  expect(await sim.probe(64.5, 64.5)).toBeNull();
  sim.implant(64 * SIZE + 65, new Uint32Array(GENOME_BYTES / 4), 9);
  expect((await sim.probe(64.5, 64.5))?.index).toBe(64 * SIZE + 65);
  expect(await sim.probe(62.5, 64.5)).toBeNull();
  for (const [x, y] of [
    [-5, 60],
    [60, 1e6],
    [0, 0],
    [SIZE - 1, SIZE - 1],
  ] as const) {
    expect(await sim.probe(x, y)).toBeNull();
  }
});

test('every colony gets its own small number, the same for everyone who opens that dish', async () => {
  const sim = new Simulation(device, SIZE, 7);
  const cells = new Uint32Array(await sim.read(sim.cells));
  const founders = new Set<number>();
  for (let at = 0; at < cells.length; at += CELL_BYTES / 4) {
    if (cells[at + CELL_WORD.alive] === 1) founders.add(cells[at + CELL_WORD.founder] ?? 0);
  }
  const families = new Families(SIZE, 7);
  const numbers = [...founders].map((founder) => families.numberOf(founder));
  expect(new Set(numbers).size).toBe(founders.size);
  expect(Math.max(...numbers)).toBeLessThanOrEqual(9); // 3 x 3 blocks, none of them unknown
  const again = new Families(SIZE, 7);
  expect([...founders].reverse().map((founder) => again.numberOf(founder))).toEqual(numbers.reverse());
});

test('the verdict tells protection, reaction and weakness apart', () => {
  expect(verdict(0.9, 0.95)).toContain('com ou sem veneno');
  expect(verdict(0.1, 0.9)).toContain('Reagiria');
  expect(verdict(0.9, 0.1)).toContain('perderia a proteção');
  expect(verdict(0.1, 0.3)).toContain('não se protegeria');
  expect(verdict(0.59, 0.61)).toContain('com ou sem veneno');
});

test('lighting a family or a branch keeps its color and turns the others gray', async () => {
  const sim = new Simulation(device, SIZE, 1);
  sim.clear(1);
  const [left, right] = [64 * SIZE + 40, 64 * SIZE + 88];
  for (const [square, founder] of [
    [left, 5],
    [right, 9],
  ] as const) {
    sim.implant(square, new Uint32Array(GENOME_BYTES / 4), founder);
    const tint = new Int16Array([30000, -20000]);
    device.queue.writeBuffer(sim.cells, square * CELL_BYTES + 60, tint);
  }
  const renderer = new Renderer(sim, 'rgba8unorm');
  const pixels = 512;
  const colorfulness = async (lit?: Overlay['lit']) => {
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC;
    const texture = device.createTexture({ size: [pixels, pixels], format: 'rgba8unorm', usage });
    const copy = device.createBuffer({
      size: pixels * pixels * 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    renderer.draw(texture, { x: SIZE / 2, y: SIZE / 2, scale: pixels / SIZE }, 0, { lit });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer: copy, bytesPerRow: pixels * 4 }, [pixels, pixels]);
    device.queue.submit([encoder.finish()]);
    const image = new Uint8Array(await sim.read(copy));
    return [left, right].map((square) => {
      const [x, y] = [(square % SIZE) + 0.5, Math.floor(square / SIZE) + 0.5].map((v) => (v * pixels) / SIZE);
      const at = ((y ?? 0) * pixels + (x ?? 0)) * 4;
      const rgb = image.subarray(at, at + 3);
      return Math.max(...rgb) - Math.min(...rgb);
    });
  };
  const [bothLeft = 0, bothRight = 0] = await colorfulness();
  expect(Math.min(bothLeft, bothRight)).toBeGreaterThan(60);
  const [litLeft = 0, litRight = 0] = await colorfulness({ family: 5 });
  expect(litLeft).toBe(bothLeft);
  expect(litRight).toBeLessThan(25);

  await sim.census();
  sim.light([right]);
  const [markedLeft = 0, markedRight = 0] = await colorfulness('marked');
  expect(markedLeft).toBeLessThan(25);
  expect(markedRight).toBe(bothRight);
});

test('an age of one step is singular', () => {
  expect([0, 1, 2, 250].map(ageText)).toEqual(['0 passo', '1 passo', '2 passos', '250 passos']);
});
