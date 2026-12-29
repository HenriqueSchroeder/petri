import { beforeAll, describe, expect, test } from 'vitest';
import { CELL_BYTES, CELL_WORD, GENOME_BYTES, MARK } from '../src/layout';
import { type Branch, Lineage } from '../src/lineage';
import { Simulation } from '../src/simulation';
import { visible } from '../src/tree';
import { testDevice } from './gpu';

const SIZE = 128;
let device: GPUDevice;
beforeAll(async () => {
  device = await testDevice();
});

const seed = (founder: number) => (MARK.fresh | founder) >>> 0;
const marks = (...values: (number | null)[]) => Uint32Array.from(values, (value) => value ?? MARK.dead);
const repeat = (count: number, value: number | null) => Array.from({ length: count }, () => value);
const named = (lineage: Lineage, name: string) => lineage.branches.find((branch) => branch.name === name);

describe('the family tree', () => {
  test('separates two notable descendants of one cell at the census where they parted', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(seed(1), ...repeat(29, null)));
    lineage.record(200, marks(0, 0, ...repeat(28, null))); // two children
    expect(lineage.branches.map(({ name, start }) => [name, start])).toEqual([
      ['1', 0],
      ['1.1', 100],
    ]);
    lineage.record(300, marks(...repeat(28, 0), 1, 1));
    expect(named(lineage, '1')?.start).toBe(0);
    expect(lineage.squaresOf(named(lineage, '1.1')?.id ?? 0)).toContain(28);
    expect(lineage.squaresOf(named(lineage, '1')?.id ?? 0)).not.toContain(28);
  });

  test('finds an old split only when the smaller side becomes notable', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(...repeat(100, seed(1))));
    lineage.record(200, marks(...repeat(99, 0), 1));
    expect(lineage.branches).toHaveLength(1);
    lineage.record(300, marks(...repeat(60, 0), ...repeat(40, 99)));
    expect(named(lineage, '1.1')).toMatchObject({ start: 0, count: 40 });
  });

  test('records when a branch died and joins an extinct branch to its only heir', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(seed(1), seed(2), null, null));
    lineage.record(200, marks(0, 0, 0, 1));
    const heir = lineage.branches.find(({ id }) => lineage.squaresOf(id).includes(2));
    expect(heir).toMatchObject({ family: 1, start: 100, parent: { name: '1' } });
    lineage.record(300, marks(2, seed(3), seed(4), seed(5), seed(6)));
    expect(named(lineage, '2')).toMatchObject({ end: 300, count: 0 });
    expect(heir).toMatchObject({ end: null, count: 1, start: 100 });
    // Newer extinctions push the old ones out, so nothing separates the heir from its founder.
    lineage.record(400, marks(0, null, null, null, null));
    expect(heir).toMatchObject({ end: null, start: 0, parent: null });
    expect(named(lineage, '1')).toBeUndefined();
  });

  test('a species seeded in the middle of the run starts there', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(seed(1), null));
    lineage.record(200, marks(0, seed(7)));
    expect(named(lineage, '7')).toMatchObject({ start: 100, parent: null });
  });

  test('a dead dish ends every branch, and life can start again', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(seed(1), seed(2)));
    lineage.record(200, marks(null, null));
    expect(lineage.branches.every(({ end }) => end === 200)).toBe(true);
    lineage.record(300, marks(null, seed(3)));
    expect(named(lineage, '3')?.count).toBe(1);
  });

  test('stays small and true to the families over a long run', async () => {
    const sim = new Simulation(device, SIZE, 7);
    const lineage = new Lineage((founder) => founder);
    for (let k = 0; k < 150; k++) {
      sim.advance(20);
      if (k === 70) sim.flood(0.4);
      if (k === 100) sim.paint('seed', 64, 64, 10, 1);
      lineage.record(sim.step, await sim.census());
      const { branches } = lineage;
      const alive = branches.filter(({ end }) => end === null);
      expect(alive.reduce((sum, { count }) => sum + count, 0)).toBe(lineage.living);
      expect(branches.length).toBeLessThan(60);
      for (const { parent, start } of branches) {
        if (parent) expect(branches).toContain(parent);
        if (parent) expect(start).toBeGreaterThanOrEqual(parent.start);
      }
    }
    const cells = new Uint32Array(await sim.read(sim.cells));
    for (const { id, family } of lineage.branches) {
      for (const square of lineage.squaresOf(id)) {
        const founder = cells[(square * CELL_BYTES) / 4 + CELL_WORD.founder] ?? 0;
        expect(founder & MARK.value).toBe(family);
      }
    }
  }, 60_000);
});

test('a crowded tree drops the smallest living branches and keeps the extinct ones', () => {
  const branch = (id: number, count: number, end: number | null = null): Branch => ({
    ...{ id, name: String(id), family: id, parent: null, start: 0, peak: 0.1 },
    ...{ count, end },
  });
  const all = [branch(1, 0, 300), ...Array.from({ length: 20 }, (_, i) => branch(i + 2, i + 1))];
  const shown = visible(all).map(({ id }) => id);
  expect(shown).toHaveLength(12);
  expect(shown[0]).toBe(1);
  expect(shown).toContain(21);
  expect(shown).not.toContain(2);
});

test('marking ancestors changes nothing in the world', async () => {
  const plain = new Simulation(device, SIZE, 7);
  const marked = new Simulation(device, SIZE, 7);
  for (let k = 0; k < 8; k++) {
    for (const sim of [plain, marked]) {
      if (k === 4) sim.flood(0.2);
      sim.advance(50);
    }
    await marked.census();
    marked.light([64 * SIZE + 64]);
  }
  const world = async (sim: Simulation) => [
    new Uint8Array(await sim.read(sim.cells)),
    new Uint8Array(await sim.read(sim.field)),
    new Uint8Array(await sim.read(sim.genomes, 0, SIZE * SIZE * GENOME_BYTES)),
  ];
  const [a, b] = [await world(plain), await world(marked)];
  expect((await plain.measure()).population).toBeGreaterThan(500);
  for (const [i, bytes] of a.entries()) expect(Buffer.compare(bytes, b[i] ?? bytes.subarray(1))).toBe(0);
});
