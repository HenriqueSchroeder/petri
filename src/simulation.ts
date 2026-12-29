import source from './sim.wgsl?raw';
import { parseStats, STATS_WORDS, type Stats } from './stats';

export const CELL_BYTES = 64;
export const CELL_WORD = { energy: 8, age: 9, alive: 10, target: 11, generation: 12, founder: 13, traits: 14 } as const;
export const GENOME_BYTES = 168;
export const FIELD_BYTES = 16;
const PARAMS_BYTES = 48;
const PARAMS_STRIDE = 256;
export const MAX_STEPS_PER_BATCH = 32;

export const BRUSH = { food: 1, toxin: 2, scrape: 3, seed: 4 } as const;
export type Brush = keyof typeof BRUSH;
const RESET_MODE = 5;
const CLEAR_MODE = 6;
const NO_TARGET = 8;

const STEP_PASSES = ['think', 'resolve', 'commit', 'deliver', 'diffuse'] as const;
type PassName = (typeof STEP_PASSES)[number] | 'paint' | 'measure';

export type Settings = {
  mutationRate: number;
  mutationSize: number;
  light: number;
  toxinDecay: number;
};

export const DEFAULT_SETTINGS: Settings = {
  mutationRate: 0.015,
  mutationSize: 0.3,
  light: 1,
  toxinDecay: 0.9995,
};

export class Simulation {
  readonly cells: GPUBuffer;
  readonly field: GPUBuffer;
  readonly genomes: GPUBuffer;
  step = 0;
  settings = { ...DEFAULT_SETTINGS };

  private readonly params: GPUBuffer;
  private readonly stats: GPUBuffer;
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
    this.genomes = storage(count * GENOME_BYTES);
    this.stats = storage(STATS_WORDS * 4);
    const buffers = [
      this.cells,
      storage(count * CELL_BYTES),
      this.field,
      storage(count * FIELD_BYTES),
      this.genomes,
      storage(count * GENOME_BYTES),
      storage(count * 4),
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
    const { mutationRate, mutationSize, light, toxinDecay } = this.settings;
    new Float32Array(data, 16).set([...brush, mutationRate, mutationSize, light, toxinDecay]);
    this.device.queue.writeBuffer(this.params, slot * PARAMS_STRIDE, data);
  }
}
