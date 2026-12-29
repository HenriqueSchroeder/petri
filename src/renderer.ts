import source from './render.wgsl?raw';
import type { Simulation } from './simulation';

export type View = { x: number; y: number; scale: number };
export type Cursor = { x: number; y: number; radius: number };

export class Renderer {
  private readonly pipeline: GPURenderPipeline;
  private readonly uniforms: GPUBuffer;
  private readonly bindGroup: GPUBindGroup;

  constructor(
    private readonly sim: Simulation,
    format: GPUTextureFormat,
  ) {
    const { device } = sim;
    const module = device.createShaderModule({ code: source });
    this.pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module },
      fragment: { module, targets: [{ format }] },
    });
    this.uniforms = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bindGroup = device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [this.uniforms, sim.cells, sim.field].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  }

  draw(target: GPUTexture, view: View, mode: number, cursor: Cursor) {
    const { device, size } = this.sim;
    const { width, height } = target;
    device.queue.writeBuffer(
      this.uniforms,
      0,
      new Float32Array([width, height, view.x, view.y, view.scale, size, mode, cursor.radius, cursor.x, cursor.y]),
    );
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
