import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { type Camera, Renderer } from '../src/renderer';
import { Simulation } from '../src/simulation';
import { testDevice } from '../tests/gpu';
import { poisonDish } from './assay';
import { encodePng } from './png';

const SIZE = 384;
const PIXELS = 768; // 768 * 4 bytes is a multiple of 256, as texture copies require

test('renders the README images', async () => {
  const device = await testDevice();
  const sim = new Simulation(device, SIZE, 7);
  const renderer = new Renderer(sim, 'rgba8unorm');
  const texture = device.createTexture({
    size: [PIXELS, PIXELS],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const pixels = device.createBuffer({
    size: PIXELS * PIXELS * 4,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const whole: Camera = { x: SIZE / 2, y: SIZE / 2, scale: PIXELS / (SIZE + 26) };
  const save = async (name: string, mode = 0, camera = whole) => {
    renderer.draw(texture, camera, mode, { x: 0, y: 0, radius: 0 });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer: pixels, bytesPerRow: PIXELS * 4 }, [PIXELS, PIXELS]);
    device.queue.submit([encoder.finish()]);
    const png = encodePng(new Uint8Array(await sim.read(pixels)), PIXELS, PIXELS);
    writeFileSync(`docs/images/${name}.png`, png);
  };

  sim.advance(120);
  await save('colonies');
  sim.advance(2880);
  await save('species');
  await save('resistance-before', 1);
  await save('close-up', 0, { x: 170, y: 190, scale: 26 });
  poisonDish(sim, 0.6);
  sim.advance(60);
  await save('poisoned', 1);
  sim.advance(600);
  await save('resistance-after', 1);
  expect((await sim.measure()).population).toBeGreaterThan(0);
});
