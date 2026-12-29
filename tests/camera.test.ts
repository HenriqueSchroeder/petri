import { expect, test } from 'vitest';
import { Camera, MAX_ZOOM } from '../src/camera';
import { parseOptions, withSeed } from '../src/options';

const viewport = { width: 800, height: 600 };

test('the point under the cursor stays put while zooming', () => {
  const camera = new Camera(384);
  const pixel = { x: 450, y: 250 };
  const before = camera.toDish(pixel, viewport);
  camera.zoomAt(pixel, 5, viewport);
  expect(camera.toDish(pixel, viewport).x).toBeCloseTo(before.x, 6);
  expect(camera.toDish(pixel, viewport).y).toBeCloseTo(before.y, 6);
});

test('zoom stays within limits, panning cannot lose the dish, and zooming out recenters it', () => {
  const camera = new Camera(384);
  camera.zoomAt({ x: 0, y: 0 }, 1e6, viewport);
  expect(camera.zoom).toBe(MAX_ZOOM);
  camera.pan(-1e9, 1e9, viewport);
  expect([camera.x, camera.y]).toEqual([384, 0]);
  camera.zoomAt({ x: 0, y: 0 }, 1e-6, viewport);
  expect([camera.zoom, camera.x, camera.y]).toEqual([1, 192, 192]);
});

test('address options reject anything unexpected', () => {
  expect(parseOptions('?seed=7&size=512&gpu=high-performance')).toEqual({
    size: 512,
    seed: 7,
    gpu: 'high-performance',
  });
  for (const seed of ['-1', '0', '1.5', 'abc', '4294967296', '1e99', '<script>']) {
    expect(parseOptions(`?seed=${encodeURIComponent(seed)}&size=99999`)).toEqual({
      size: 384,
      seed: null,
      gpu: 'low-power',
    });
  }
  expect(withSeed('https://example.com/petri/?size=256&seed=1#a', 9)).toBe(
    'https://example.com/petri/?size=256&seed=9#a',
  );
});
