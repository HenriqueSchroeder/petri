import { type Cell, decodeBrain, decodeCell, type Probe } from './brain';
import { CELL_BYTES, CELL_WORD, FIELD_BYTES, GENOME_BYTES, MARK } from './layout';
import source from './sim.wgsl?raw';
import { parseStats, STATS_WORDS, type Stats } from './stats';

const PARAMS_BYTES = 64;
const MARK_BYTES = 4;
const PARAMS_STRIDE = 256;
export const MAX_STEPS_PER_BATCH = 32;

export const BRUSH = { food: 1, toxin: 2, scrape: 3, seed: 4 } as const;
export type Brush = keyof typeof BRUSH;
const RESET_MODE = 5;
const CLEAR_MODE = 6;
const NO_TARGET = 8;

const STEP_PASSES = ['think', 'resolve', 'commit', 'deliver', 'diffuse'] as const;
type PassName = (typeof STEP_PASSES)[number] | 'paint' | 'measure' | 'census' | 'light';

export type Settings = {
  mutationRate: number;
  mutationSize: number;
  light: number;
  toxinDecay: number;
  /** Energy per step for each neuron above 4, and saved for each one below. */
  neuronCost: number;
  /** Chance that a child is born with one neuron more or fewer. */
  resizeRate: number;
  /** Neurons of every founder, or 0 to draw a size for each. */
  firstNeurons: number;
};

export const DEFAULT_SETTINGS: Settings = {
  mutationRate: 0.015,
  mutationSize: 0.3,
  light: 1,
  toxinDecay: 0.995,
  neuronCost: 0.0003,
  resizeRate: 0.01,
  firstNeurons: 0,
};

/** How far around a followed cell births are seen: farther than its line can move in the steps of one frame. */
const WATCHED = 7;

/** The squares around one cell right after a step. */
export type Sighting = {
  step: number;
  /** Everyone born there in this very step, and the square of the mother. */
  births: { square: number; mother: number }[];
  /** Undefined outside the squares that were read. */
  cellAt: (square: number) => Cell | undefined;
  genomeAt: (square: number) => ArrayBuffer;
};

/** The square itself first, then the ones around it, closest first. */
const NEARBY: [number, number][] = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

export class Simulation {
  readonly cells: GPUBuffer;
  readonly field: GPUBuffer;
  /** Every genome, then one ancestry mark per cell. */
  readonly genomes: GPUBuffer;
  step = 0;
  settings = { ...DEFAULT_SETTINGS };

  private readonly params: GPUBuffer;
  private readonly stats: GPUBuffer;
  /** Each step overwrites it, so between steps it can carry data to and from the page. */
  private readonly scratch: GPUBuffer;
  private readonly bindGroup: GPUBindGroup;
  private readonly pipelines: Record<PassName, GPUComputePipeline>;

  constructor(
    readonly device: GPUDevice,
    readonly size: number,
    public seed: number,
  ) {
    const count = size * size;
    const storage = (bytes: number) =>
      device.createBuffer({
        size: bytes,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
    this.params = device.createBuffer({
      size: PARAMS_STRIDE * MAX_STEPS_PER_BATCH,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.cells = storage(count * CELL_BYTES);
    this.field = storage(count * FIELD_BYTES);
    this.genomes = storage(count * (GENOME_BYTES + MARK_BYTES));
    this.scratch = storage(count * 4);
    this.stats = storage(STATS_WORDS * 4);
    const buffers = [
      this.cells,
      storage(count * CELL_BYTES),
      this.field,
      storage(count * FIELD_BYTES),
      this.genomes,
      storage(count * (GENOME_BYTES + MARK_BYTES)),
      this.scratch,
      this.stats,
    ];

    const layout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: PARAMS_BYTES },
        },
        ...buffers.map((_, i) => ({
          binding: i + 1,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'storage' as const },
        })),
      ],
    });
    this.bindGroup = device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: this.params, size: PARAMS_BYTES } },
        ...buffers.map((buffer, i) => ({ binding: i + 1, resource: { buffer } })),
      ],
    });
    const module = device.createShaderModule({ code: source });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const pipeline = (entryPoint: PassName) =>
      device.createComputePipeline({ layout: pipelineLayout, compute: { module, entryPoint } });
    this.pipelines = {
      think: pipeline('think'),
      resolve: pipeline('resolve'),
      commit: pipeline('commit'),
      deliver: pipeline('deliver'),
      diffuse: pipeline('diffuse'),
      paint: pipeline('paint'),
      measure: pipeline('measure'),
      census: pipeline('census'),
      light: pipeline('light'),
    };
    this.reset(seed);
  }

  reset(seed: number) {
    this.seed = seed;
    this.step = 0;
    this.runPaint(RESET_MODE, 0, 0, 1, 0);
  }

  clear(seed: number) {
    this.seed = seed;
    this.step = 0;
    this.runPaint(CLEAR_MODE, 0, 0, 1, 0);
  }

  /** Continues from the exact state of another dish of the same size. */
  copyFrom(other: Simulation) {
    if (other.size !== this.size || other.device !== this.device) {
      throw new Error('Dishes must share the same device and size');
    }
    const encoder = this.device.createCommandEncoder();
    for (const name of ['cells', 'field', 'genomes'] as const) {
      encoder.copyBufferToBuffer(other[name], 0, this[name], 0, this[name].size);
    }
    this.device.queue.submit([encoder.finish()]);
    this.seed = other.seed;
    this.step = other.step;
    this.settings = { ...other.settings };
  }

  /** Places a fresh cell that carries only the genome: no memory, chemistry or age. */
  implant(index: number, genome: Uint32Array<ArrayBuffer>, founder: number) {
    const cell = new ArrayBuffer(CELL_BYTES);
    new Float32Array(cell)[CELL_WORD.energy] = 0.8;
    const words = new Uint32Array(cell);
    words[CELL_WORD.alive] = 1;
    words[CELL_WORD.target] = NO_TARGET;
    words[CELL_WORD.founder] = founder;
    this.device.queue.writeBuffer(this.cells, index * CELL_BYTES, cell);
    this.device.queue.writeBuffer(this.genomes, index * GENOME_BYTES, genome);
    const mark = new Uint32Array([MARK.fresh | (founder & MARK.value)]);
    this.device.queue.writeBuffer(this.genomes, this.size ** 2 * GENOME_BYTES + index * MARK_BYTES, mark);
  }

  advance(steps: number) {
    for (let left = steps; left > 0; left -= MAX_STEPS_PER_BATCH) {
      const batch = Math.min(left, MAX_STEPS_PER_BATCH);
      for (let k = 0; k < batch; k++) this.writeParams(k, this.step + k);
      const encoder = this.device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      for (let k = 0; k < batch; k++) {
        for (const name of STEP_PASSES) this.dispatch(pass, name, k);
      }
      pass.end();
      this.device.queue.submit([encoder.finish()]);
      this.step += batch;
    }
  }

  /**
   * For long runs. Without waiting, thousands of steps pile up in the queue, and on a busy GPU
   * the Linux i915 driver gives up on the oldest and lets later ones run out of order, without an error.
   */
  async advanceAndWait(steps: number) {
    for (let left = steps; left > 0; left -= MAX_STEPS_PER_BATCH) {
      this.advance(Math.min(left, MAX_STEPS_PER_BATCH));
      await this.device.queue.onSubmittedWorkDone();
    }
  }

  paint(brush: Brush, x: number, y: number, radius: number, strength = 1) {
    this.runPaint(BRUSH[brush], x, y, radius, strength);
  }

  /** One even dose of poison over the whole dish. */
  flood(dose: number) {
    this.paint('toxin', this.size / 2, this.size / 2, this.size * 100, dose);
  }

  async measure(): Promise<Stats> {
    this.writeParams(0, this.step);
    const encoder = this.device.createCommandEncoder();
    encoder.clearBuffer(this.stats);
    const pass = encoder.beginComputePass();
    this.dispatch(pass, 'measure', 0);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
    return parseStats(new Uint32Array(await this.read(this.stats)));
  }

  /** Tells each cell's ancestor at the previous census, then starts counting from here. Changes no rule. */
  async census(): Promise<Uint32Array> {
    this.run('census');
    return new Uint32Array(await this.read(this.scratch));
  }

  /** Lights the descendants of the cells that were in these squares at the last census. */
  light(squares: number[]) {
    const chosen = new Uint32Array(this.size ** 2);
    for (const square of squares) chosen[square] = 1;
    this.device.queue.writeBuffer(this.scratch, 0, chosen);
    this.run('light');
  }

  /** Reads a cell and everything its network can sense. If the spot is empty, tries the squares around it. */
  async probe(x: number, y: number): Promise<Probe | null> {
    const [column, row] = [Math.floor(x), Math.floor(y)];
    const { size, step, seed } = this;
    if (column < 2 || row < 2 || column > size - 3 || row > size - 3) return null;
    // 5 x 5 squares: the neighborhood of any of the nine candidates.
    const rows = [-2, -1, 0, 1, 2].map((dy) => (row + dy) * size + column - 2);
    // All copies are submitted together, so they show the same instant.
    const [cells, field, genomes] = await Promise.all([
      Promise.all(rows.map((start) => this.read(this.cells, start * CELL_BYTES, 5 * CELL_BYTES))),
      Promise.all(rows.map((start) => this.read(this.field, start * FIELD_BYTES, 5 * FIELD_BYTES))),
      Promise.all(rows.map((start) => this.read(this.genomes, start * GENOME_BYTES, 5 * GENOME_BYTES))),
    ]);
    const line = (buffers: ArrayBuffer[], dy: number) => buffers[dy + 2] ?? new ArrayBuffer(0);
    const cellAt = (dx: number, dy: number) => decodeCell(line(cells, dy), dx + 2);
    const found = NEARBY.find(([dx, dy]) => cellAt(dx, dy).alive);
    if (!found) return null;
    const [dx, dy] = found;
    const [sugar = 0, waste = 0, poison = 0] = new Float32Array(line(field, dy), (dx + 2) * FIELD_BYTES, 3);
    const start = (dx + 2) * GENOME_BYTES;
    return {
      index: (row + dy) * size + column + dx,
      step,
      seed,
      cell: cellAt(dx, dy),
      neighbors: NEARBY.slice(1)
        .map(([ox, oy]) => cellAt(dx + ox, dy + oy))
        .filter(({ alive }) => alive),
      place: { sugar, waste, poison },
      ...decodeBrain(line(genomes, dy).slice(start, start + GENOME_BYTES)),
    };
  }

  /**
   * Reads the squares around one, and who gave birth to whom in the last step. The copy enters the GPU queue now.
   * Call it right after `advance(1)`: only then does the scratch buffer hold the winner that `resolve` chose for
   * each square, which is the mother of the cell that `commit` put there.
   */
  async watch(square: number): Promise<Sighting> {
    const { size, step } = this;
    const span = (middle: number) => [Math.max(middle - WATCHED, 0), Math.min(middle + WATCHED, size - 1)] as const;
    const [left, right] = span(square % size);
    const [top, bottom] = span(Math.floor(square / size));
    const [width, height] = [right - left + 1, bottom - top + 1];
    const parts = [
      [this.cells, CELL_BYTES],
      [this.genomes, GENOME_BYTES],
      [this.scratch, 4],
    ] as const;
    const staging = this.device.createBuffer({
      size: width * height * (CELL_BYTES + GENOME_BYTES + 4),
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const encoder = this.device.createCommandEncoder();
    let offset = 0;
    for (const [buffer, bytes] of parts) {
      for (let row = top; row <= bottom; row++) {
        encoder.copyBufferToBuffer(buffer, (row * size + left) * bytes, staging, offset, width * bytes);
        offset += width * bytes;
      }
    }
    this.device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const data = staging.getMappedRange().slice(0);
    staging.destroy();

    const genomes = width * height * CELL_BYTES;
    const winners = new Uint32Array(data, genomes + width * height * GENOME_BYTES);
    const placeOf = (at: number) => {
      const [x, y] = [(at % size) - left, Math.floor(at / size) - top];
      return x >= 0 && x < width && y >= 0 && y < height ? y * width + x : undefined;
    };
    const births: Sighting['births'] = [];
    winners.forEach((winner, place) => {
      const born = (top + Math.floor(place / width)) * size + left + (place % width);
      if (winner > 0) births.push({ square: born, mother: winner - 1 });
    });
    return {
      step,
      births,
      cellAt: (at) => {
        const place = placeOf(at);
        return place === undefined ? undefined : decodeCell(data, place);
      },
      genomeAt: (at) => {
        const start = genomes + (placeOf(at) ?? 0) * GENOME_BYTES;
        return data.slice(start, start + GENOME_BYTES);
      },
    };
  }

  async read(buffer: GPUBuffer, offset = 0, size = buffer.size - offset): Promise<ArrayBuffer> {
    const staging = this.device.createBuffer({
      size,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    });
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(buffer, offset, staging, 0, size);
    this.device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const copy = staging.getMappedRange().slice(0);
    staging.destroy();
    return copy;
  }

  private run(name: PassName) {
    this.writeParams(0, this.step);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    this.dispatch(pass, name, 0);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  private runPaint(mode: number, x: number, y: number, radius: number, strength: number) {
    this.writeParams(0, this.step, mode, [x, y, radius, strength]);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    this.dispatch(pass, 'paint', 0);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  private dispatch(pass: GPUComputePassEncoder, name: PassName, slot: number) {
    pass.setPipeline(this.pipelines[name]);
    pass.setBindGroup(0, this.bindGroup, [slot * PARAMS_STRIDE]);
    pass.dispatchWorkgroups(Math.ceil(this.size / 8), Math.ceil(this.size / 8));
  }

  private writeParams(slot: number, step: number, mode = 0, brush = [0, 0, 1, 0]) {
    const data = new ArrayBuffer(PARAMS_BYTES);
    new Uint32Array(data, 0, 4).set([this.size, step, this.seed, mode]);
    const { mutationRate, mutationSize, light, toxinDecay, neuronCost, resizeRate, firstNeurons } = this.settings;
    new Float32Array(data, 16).set([...brush, mutationRate, mutationSize, light, toxinDecay, neuronCost, resizeRate]);
    new Uint32Array(data, 56).set([firstNeurons]);
    this.device.queue.writeBuffer(this.params, slot * PARAMS_STRIDE, data);
  }
}
