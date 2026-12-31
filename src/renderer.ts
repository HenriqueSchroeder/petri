import source from './render.wgsl?raw';
import type { Simulation } from './simulation';

export type View = { x: number; y: number; scale: number };
export type Ring = { x: number; y: number; radius: number };
export type Overlay = { cursor?: Ring; marker?: Ring; lit?: { family: number } | 'marked' };

const UNIFORM_BYTES = 64;
const NO_RING: Ring = { x: 0, y: 0, radius: 0 };

export class Renderer {
  private readonly pipeline: GPURenderPipeline;
  private readonly uniforms: GPUBuffer;
  private readonly bindGroup: GPUBindGroup;

  constructor(
    private readonly sim: Simulation,
    format: GPUTextureFormat,
    seeThrough = false,
  ) {
    const { device } = sim;
    const module = device.createShaderModule({ code: source });
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module },
      fragment: { module, targets: [{ format }], constants: { SEE_THROUGH: Number(seeThrough) } },
    });
    this.uniforms = device.createBuffer({
      size: UNIFORM_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.bindGroup = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [this.uniforms, sim.cells, sim.field, sim.genomes].map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    });
  }

  draw(target: GPUTexture, view: View, mode: number, { cursor = NO_RING, marker = NO_RING, lit }: Overlay = {}) {
    const { device, size } = this.sim;
    const { width, height } = target;
    const data = new ArrayBuffer(UNIFORM_BYTES);
    new Float32Array(data).set([width, height, view.x, view.y, view.scale, size, mode, cursor.radius]);
    new Float32Array(data, 32).set([cursor.x, cursor.y, marker.x, marker.y, marker.radius]);
    new Uint32Array(data, 52).set(lit === 'marked' ? [2] : lit ? [1, lit.family] : [0]);
    device.queue.writeBuffer(this.uniforms, 0, data);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bindGroup);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
}
