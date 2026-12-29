import { beforeAll, expect, test } from 'vitest';
import { decodeCell, think } from '../src/brain';
import { Families } from '../src/families';
import { CELL_BYTES, CELL_WORD } from '../src/layout';
import { Simulation } from '../src/simulation';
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
    const { diet, tolerance } = think(probe);
    expect(Math.abs(next.diet - diet)).toBeLessThan(0.02);
    expect(Math.abs(next.tolerance - tolerance)).toBeLessThan(0.02);
    compared++;
  }
  expect(compared).toBeGreaterThan(150);
});

test('probing finds the nearest living cell and never reads outside the dish', async () => {
  const sim = new Simulation(device, SIZE, 1);
  sim.clear(1);
  expect(await sim.probe(64.5, 64.5)).toBeNull();
  sim.implant(64 * SIZE + 65, new Uint32Array(42), 9);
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
