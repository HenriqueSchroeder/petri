import { writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Renderer, type View } from '../src/renderer';
import { Simulation } from '../src/simulation';
import { testDevice } from '../tests/gpu';
import { encodePng } from './png';

const SIZE = 384;
const LARGE = 768;
const SMALL = 320; // both sizes make rows that are a multiple of 256 bytes, as texture copies require

test('renders the README images', async () => {
  const device = await testDevice();
  const sim = new Simulation(device, SIZE, 7);
  const renderer = new Renderer(sim, 'rgba8unorm');
  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC;
  const save = async (path: string, mode = 0, pixels = LARGE, closeUp?: View) => {
    const view = closeUp ?? { x: SIZE / 2, y: SIZE / 2, scale: pixels / (SIZE + 26) };
    const texture = device.createTexture({ size: [pixels, pixels], format: 'rgba8unorm', usage });
    const copy = device.createBuffer({
      size: pixels * pixels * 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    renderer.draw(texture, view, mode);
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer: copy, bytesPerRow: pixels * 4 }, [pixels, pixels]);
    device.queue.submit([encoder.finish()]);
    writeFileSync(path, encodePng(new Uint8Array(await sim.read(copy)), pixels, pixels));
  };

  await sim.advanceAndWait(120);
  await save('docs/images/colonies.png');
  await save('public/preview.png');
  await sim.advanceAndWait(2880);
  await save('docs/images/species.png');
  await save('docs/images/close-up.png', 0, LARGE, { x: 170, y: 190, scale: 26 });
  await save('docs/images/resistance-before.png', 1);
  await save('public/story-before.png', 1, SMALL);
  sim.flood(0.6);
  await sim.advanceAndWait(60);
  await save('docs/images/poisoned.png', 1);
  await save('public/story-poisoned.png', 1, SMALL);
  await sim.advanceAndWait(600);
  await save('docs/images/resistance-after.png', 1);
  await save('public/story-after.png', 1, SMALL);
  expect((await sim.measure()).population).toBeGreaterThan(0);
});
