import { beforeAll, expect, test } from 'vitest';
import type { Cell, Probe } from '../src/brain';
import { CELL_BYTES, CELL_WORD, GENOME_BYTES, MARK } from '../src/layout';
import { Line } from '../src/line';
import { type Sighting, Simulation } from '../src/simulation';
import { testDevice } from './gpu';

const SIZE = 128;
let device: GPUDevice;
beforeAll(async () => {
  device = await testDevice();
});

const cellOf = (generation: number, age: number, founder = 5): Cell => ({
  alive: true,
  chem: [0, 0, 0, 0],
  mem: [0, 0, 0, 0],
  energy: 1,
  age,
  generation,
  founder,
});
const genomeWith = (neurons: number[], fill = 1) => {
  const genome = new Int8Array(GENOME_BYTES).fill(fill);
  new Uint32Array(genome.buffer)[77] = neurons.reduce((bits, neuron) => bits | (1 << neuron), 0);
  return genome.buffer;
};
const probeOf = (index: number, step: number, cell: Cell): Probe => ({
  index,
  step,
  seed: 1,
  cell,
  neighbors: [],
  place: { sugar: 0, waste: 0, poison: 0 },
  weights: new Float32Array(GENOME_BYTES),
  neurons: [0, 1],
});
/** What the page would read after a step, from the cells still there and the births of that step. */
const sighting = (
  step: number,
  cells: Record<number, Cell>,
  births: Sighting['births'] = [],
  genome = genomeWith([0, 1]),
): Sighting => ({ step, births, cellAt: (square) => cells[square], genomeAt: () => genome });

test('the line moves to the youngest living daughter', () => {
  const line = new Line(probeOf(100, 10, cellOf(3, 4)));
  const mother = (age: number) => ({ 100: cellOf(3, age) });
  expect(line.see(sighting(11, { ...mother(5), 101: cellOf(4, 0) }, [{ square: 101, mother: 100 }]))).toBe('same');
  expect(
    line.see(sighting(12, { ...mother(6), 101: cellOf(4, 1), 99: cellOf(4, 0) }, [{ square: 99, mother: 100 }])),
  ).toBe('same');
  expect(line.see(sighting(13, { 101: cellOf(4, 2), 99: cellOf(4, 1) }))).toBe('moved');
  expect(line.square).toBe(99);
  expect(line.current).toMatchObject({ order: 2, generation: 4 });
  expect(line.see(sighting(14, { 101: cellOf(4, 3) }))).toBe('ended'); // a sister is not a daughter
});

test('a look-alike whose birth was not seen is never taken for a daughter', () => {
  const start = () => new Line(probeOf(100, 10, cellOf(3, 4)));
  const daughter = { 101: cellOf(4, 0) };
  const birth = [{ square: 101, mother: 100 }];
  // Same family, next generation, right beside, but another mother.
  expect(start().see(sighting(11, daughter, [{ square: 101, mother: 102 }]))).toBe('ended');
  // Born before following began.
  expect(start().see(sighting(11, { 101: cellOf(4, 7) }))).toBe('ended');
  // Steps were skipped, so the mother's square may have changed hands.
  expect(start().see(sighting(13, daughter, birth))).toBe('ended');
  // A stranger painted over the mother gave birth there.
  expect(start().see(sighting(11, { 101: cellOf(4, 0, 8) }, birth))).toBe('ended');
  // The daughter died and another cell took her square.
  const line = start();
  expect(line.see(sighting(11, { 100: cellOf(3, 5), ...daughter }, birth))).toBe('same');
  expect(line.see(sighting(12, { 101: cellOf(4, 0) }))).toBe('ended');
  // The control: with nothing wrong, the same birth counts, even in the step that kills the mother.
  expect(start().see(sighting(11, daughter, birth))).toBe('moved');
});

test('a paused dish can lose the cell to a brush, and births already seen do not count twice', () => {
  const line = new Line(probeOf(100, 10, cellOf(3, 4)));
  const birth = [{ square: 101, mother: 100 }];
  line.see(sighting(11, { 100: cellOf(3, 5), 101: cellOf(4, 0) }, birth));
  expect(line.see(sighting(11, { 101: cellOf(4, 0) }, birth))).toBe('moved');
  expect(line.square).toBe(101);
});

test('a long line keeps few ancestors, always with the first and the current one', () => {
  let square = 100;
  const line = new Line(probeOf(square, 0, cellOf(0, 0)));
  const first = line.current;
  for (let step = 1; step <= 1_000; step++) {
    const next = square === 100 ? 101 : 100;
    expect(line.see(sighting(step, { [next]: cellOf(step, 0) }, [{ square: next, mother: square }]))).toBe('moved');
    square = next;
    expect(line.ancestors.length).toBeLessThanOrEqual(48);
    expect(line.ancestors[0]).toBe(first);
    expect(line.current.order).toBe(step + 1);
  }
  expect(line.ancestors.length).toBeGreaterThan(20);
  const orders = line.ancestors.map(({ order }) => order);
  expect(orders).toEqual([...new Set(orders)].sort((a, b) => a - b));
});

test('a neuron lost and another gained later in the same place are not taken for the same one', () => {
  const line = new Line(probeOf(100, 0, cellOf(0, 0)));
  const [first] = line.ancestors;
  line.see(sighting(1, { 101: cellOf(1, 0) }, [{ square: 101, mother: 100 }], genomeWith([0])));
  line.see(sighting(2, { 100: cellOf(2, 0) }, [{ square: 100, mother: 101 }], genomeWith([0, 1])));
  expect(line.current.neuronIds.get(0)).toBe(first?.neuronIds.get(0));
  expect(line.current.neuronIds.get(1)).not.toBe(first?.neuronIds.get(1));
});

/**
 * The ground truth is another mechanism of the shader: every cell gets a mark with its own square before the step,
 * and children inherit the mark of the mother along with the genome.
 */
for (const { stride, steps } of [
  { stride: 1, steps: 400 },
  { stride: 6, steps: 420 }, // several steps before the page looks at any of them, as at the fastest speed
]) {
  test(`every daughter is a real one and none is missed, ${stride} at a time`, async () => {
    const sim = new Simulation(device, SIZE, 7);
    await sim.advanceAndWait(600);
    /** Follows whoever lives near this point. */
    const start = async (x: number, y: number) => {
      const probe = await sim.probe(x, y);
      return probe && { line: new Line(probe), x, y, name: names[probe.index], since: mothers.size, ended: false };
    };
    // The true name of the cell in each square, and of everyone's mother.
    const names = Array.from({ length: SIZE * SIZE }, (_, square) => `${square} at the start`);
    const mothers = new Map<string, string | undefined>();
    const birthOf = (square: number) => Number(names[square]?.split('birth ')[1]);
    const points = Array.from({ length: 36 }, (_, i) => [24 + (i % 6) * 16, 24 + Math.floor(i / 6) * 16] as const);
    let lines = await Promise.all(points.map(([x, y]) => start(x, y)));
    const count = { moved: 0, ended: 0 };
    await sim.census();
    for (let done = 0; done < steps; done += stride) {
      const seen = [];
      for (let k = 0; k < stride; k++) {
        sim.advance(1);
        seen.push({ sightings: lines.map((entry) => entry && sim.watch(entry.line.square)), truth: sim.census() });
      }
      for (const { sightings, truth } of seen) {
        const before = [...names];
        (await truth).forEach((mark, square) => {
          if (mark === MARK.dead) names[square] = '';
          else if (mark !== square) {
            names[square] = `${square}, birth ${mothers.size}`;
            mothers.set(names[square], before[mark]);
          }
        });
        for (const [i, entry] of lines.entries()) {
          const sighting = await sightings[i];
          if (!entry || entry.ended || !sighting) continue;
          const { line } = entry;
          const outcome = line.see(sighting);
          if (outcome === 'same') {
            expect(names[line.square]).toBe(entry.name);
            continue;
          }
          expect(names).not.toContain(entry.name);
          const daughters = names.flatMap((name, square) => (mothers.get(name) === entry.name ? [square] : []));
          count[outcome]++;
          if (outcome === 'ended') {
            entry.ended = true;
            expect(daughters.filter((square) => birthOf(square) >= entry.since)).toEqual([]);
            continue;
          }
          expect(daughters).toContain(line.square);
          entry.name = names[line.square];
          if (stride > 1) continue; // the dish is already some steps ahead
          const probe = await sim.probe((line.square % SIZE) + 0.5, Math.floor(line.square / SIZE) + 0.5);
          expect(line.current.weights).toEqual(probe?.weights);
          expect(line.current.neurons).toEqual(probe?.neurons);
        }
      }
      lines = await Promise.all(lines.map((entry) => (entry?.ended ? start(entry.x, entry.y) : entry)));
    }
    expect(count.moved).toBeGreaterThan(50);
    expect(count.ended).toBeGreaterThan(20);
  });
}

test('watching changes nothing, and works beside the rim', async () => {
  const run = async (watching: boolean) => {
    const sim = new Simulation(device, SIZE, 3);
    for (let step = 0; step < 60; step++) {
      sim.advance(1);
      if (watching) await sim.watch(64 * SIZE + 2 + step * 2);
    }
    return new Uint32Array(await sim.read(sim.cells));
  };
  expect(await run(true)).toEqual(await run(false));
  const sim = new Simulation(device, SIZE, 3);
  sim.advance(1);
  const corner = await sim.watch(2 * SIZE + 64);
  expect(corner.cellAt(2 * SIZE + 64)).toBeDefined();
  expect(corner.cellAt(2 * SIZE + 80)).toBeUndefined();
  const cells = new Uint32Array(await sim.read(sim.cells));
  const wall = await sim.watch(64 * SIZE + 126);
  for (const square of [60 * SIZE + 125, 64 * SIZE + 119, 71 * SIZE + 127]) {
    expect(wall.cellAt(square)?.alive).toBe(cells[square * (CELL_BYTES / 4) + CELL_WORD.alive] === 1);
  }
  expect(wall.cellAt(65 * SIZE)).toBeUndefined(); // the next row, not the next column
});
