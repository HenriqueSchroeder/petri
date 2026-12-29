import { beforeAll, describe, expect, test } from 'vitest';
import { random } from '../experiments/assay';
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

  test('dates an old split within a few percent of the run, however late it is found', () => {
    const lineage = new Lineage((founder) => founder);
    const still = Array.from({ length: 100 }, (_, square) => square);
    lineage.record(1, marks(...repeat(100, seed(1))));
    for (let census = 2; census < 150; census++) lineage.record(census, marks(...repeat(100, 0)));
    lineage.record(150, marks(...repeat(97, 0), ...repeat(3, 1)));
    for (let census = 151; census < 600; census++) lineage.record(census, marks(...still));
    lineage.record(600, marks(...repeat(50, 0), ...repeat(50, 97)));
    const branch = named(lineage, '1.1');
    expect(branch?.count).toBe(50);
    expect(Math.abs((branch?.start ?? 0) - 149)).toBeLessThan(600 * 0.04);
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

  test('an older split found later becomes the parent of the branches that left after it', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(...repeat(100, seed(1))));
    lineage.record(200, marks(...repeat(97, 0), ...repeat(3, 1))); // two lines, one still tiny
    lineage.record(300, marks(...repeat(60, 0), ...repeat(37, 1), ...repeat(3, 97)));
    expect(named(lineage, '1.1')).toMatchObject({ start: 100, parent: { name: '1' } });
    lineage.record(400, marks(...repeat(20, 0), ...repeat(20, 60), ...repeat(60, 97))); // the tiny one took over
    expect(named(lineage, '1.2')).toMatchObject({ start: 0, parent: { name: '1' } });
    expect(named(lineage, '1.1')?.parent?.name).toBe('1.2');
  });

  test('a species seeded in the middle of the run starts there', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(seed(1), null));
    lineage.record(200, marks(0, seed(7)));
    expect(named(lineage, '7')).toMatchObject({ start: 100, parent: null });
  });

  test('a species seeded across several censuses is one family', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(seed(7), null, null));
    lineage.record(200, marks(0, seed(7), null));
    lineage.record(300, marks(0, 1, seed(7)));
    expect(lineage.branches.map(({ name, count }) => [name, count])).toEqual([['7', 3]]);
  });

  test('a branch never goes extinct while its own cells live', () => {
    const lineage = new Lineage((founder) => founder);
    lineage.record(100, marks(...repeat(100, seed(1))));
    lineage.record(200, marks(...repeat(4, 0), ...repeat(96, 1))); // a tiny line and a large one
    lineage.record(300, marks(...repeat(4, 0), ...repeat(56, 4), ...repeat(40, 5))); // the large one splits
    lineage.record(400, marks(...repeat(4, 0), ...repeat(96, 60))); // and only its new branch survives
    lineage.record(500, marks(...repeat(10, 0), ...repeat(90, 4))); // now the tiny one is notable
    expect(named(lineage, '1')).toMatchObject({ end: null, count: 10 });
    expect(named(lineage, '1.1')).toMatchObject({ end: null, count: 90 });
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

test('a branch descends from another exactly when the raw history says so', () => {
  let compared = 0;
  for (let run = 0; run < 12; run++) {
    // A made-up world where a few random cells of each census father all the next ones.
    const next = random(run);
    const lineage = new Lineage((founder) => founder);
    const history: Uint32Array[] = [];
    for (let census = 1; census <= 60; census++) {
      const fathers = Array.from({ length: 5 + Math.floor(next() * 60) }, () => Math.floor(next() * 200));
      const marks = Uint32Array.from({ length: 200 }, (_, square) =>
        census === 1 ? seed(1 + (square % 4)) : (fathers[Math.floor(next() * fathers.length)] ?? 0),
      );
      history.push(marks);
      lineage.record(census * 100, marks);
      compared += compareWithHistory(lineage, history);
    }
  }
  expect(compared).toBeGreaterThan(10_000);
});

test('a run too long to keep every census still knows who descends from whom', () => {
  let compared = 0;
  for (let run = 0; run < 4; run++) {
    // Slow turnover, so splits from the beginning can still become notable much later.
    const next = random(run);
    const lineage = new Lineage((founder) => founder);
    const history: Uint32Array[] = [];
    for (let census = 1; census <= 500; census++) {
      const marks = Uint32Array.from({ length: 200 }, (_, square) => {
        if (census === 1) return seed(1 + (square % 4));
        return next() < 0.3 ? Math.floor(next() * 200) : square;
      });
      history.push(marks);
      lineage.record(census * 100, marks);
      if (census % 20 === 0) compared += compareWithHistory(lineage, history, Math.ceil(census / 25));
    }
  }
  expect(compared).toBeGreaterThan(1000);
});

/** Follows the marks of every living cell back to the first census and checks each branch against them. */
function compareWithHistory(lineage: Lineage, history: Uint32Array[], tolerance = 0): number {
  let compared = 0;
  const paths = new Map<Branch, Set<number>[]>();
  // Where the ancestors of a branch's living cells were at each census, straight from the marks.
  for (const branch of lineage.branches.filter(({ end }) => end === null)) {
    const path: Set<number>[] = [];
    let squares = new Set(lineage.squaresOf(branch.id));
    for (let k = history.length - 1; k >= 0; k--) {
      path[k] = squares;
      const above = [...squares].map((square) => history[k]?.[square] ?? MARK.dead);
      squares = new Set(above.filter((mark) => (mark & MARK.fresh) === 0));
    }
    paths.set(branch, path);
  }
  for (const [branch, path] of paths) {
    if (!branch.parent) continue;
    const agrees = (census: number) => {
      const [origin = -1, ...others] = path[census] ?? [];
      if (others.length > 0) return false;
      return [...paths].every(([other, line]) => {
        let ancestor: Branch | null = other;
        while (ancestor && ancestor !== branch) ancestor = ancestor.parent;
        return line[census]?.has(origin) === (ancestor === branch);
      });
    };
    const first = branch.start / 100; // the census after the split
    expect(Array.from({ length: tolerance + 1 }, (_, i) => first + i).some(agrees)).toBe(true);
    compared += paths.size;
  }
  return compared;
}

test('lighting a branch marks exactly the descendants of its cells', async () => {
  const sim = new Simulation(device, SIZE, 7);
  const lineage = new Lineage((founder) => founder);
  sim.advance(200);
  lineage.record(sim.step, await sim.census());
  const largest = lineage.branches.sort((a, b) => b.count - a.count)[0];
  const squares = lineage.squaresOf(largest?.id ?? 0);
  sim.light(squares);
  sim.advance(40);
  const lit = new Uint32Array(await sim.read(sim.genomes, SIZE * SIZE * GENOME_BYTES));
  const ancestors = await sim.census();
  const chosen = new Set(squares);
  let [inside, outside] = [0, 0];
  for (const [square, ancestor] of ancestors.entries()) {
    if (ancestor === MARK.dead) continue;
    expect(((lit[square] ?? 0) & MARK.lit) !== 0).toBe(chosen.has(ancestor));
    if (chosen.has(ancestor)) inside++;
    else outside++;
  }
  expect(Math.min(inside, outside)).toBeGreaterThan(100);
});

test('a crowded tree drops the smallest living branches and keeps the extinct ones', () => {
  const branch = (id: number, count: number, end: number | null = null): Branch => ({
    ...{ id, name: String(id), family: id, parent: null, start: 0, peak: 0.1 },
    ...{ count, end },
  });
  const all = [branch(1, 0, 300), ...Array.from({ length: 20 }, (_, i) => branch(i + 2, i + 1))];
  const shown = visible(all).map((row) => row.branch.id);
  expect(shown).toHaveLength(12);
  expect(shown[0]).toBe(1);
  expect(shown).toContain(21);
  expect(shown).not.toContain(2);
  expect(visible(all, 2).map((row) => row.branch.id)).toContain(2); // the one lit on the dish stays

  // A chain of extinct forks, each with one small child, must not hide a large branch at its end.
  const chain: Branch[] = [];
  let fork: Branch | null = null;
  for (let i = 0; i < 14; i++) {
    const next: Branch = { ...branch(100 + i, 0, 300), parent: fork, start: i };
    chain.push(next, { ...branch(200 + i, 1 + i), parent: next, start: i });
    fork = next;
  }
  chain.push({ ...branch(300, 900), parent: fork, start: 14 });
  const rows = visible(chain);
  expect(rows.length).toBeLessThanOrEqual(12);
  expect(rows.some((row) => row.branch.id === 300)).toBe(true);
  for (const { parent } of rows) if (parent) expect(rows).toContain(parent);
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
