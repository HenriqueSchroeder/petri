import { expect, test } from 'vitest';
import { Camera, MAX_ZOOM } from '../src/camera';

const cameraOf = () => Object.assign(new Camera(384), { frame: { x: 200, y: 0, width: 800, height: 600 } });

test('the point under the cursor stays put while zooming', () => {
  const camera = cameraOf();
  const pixel = { x: 450, y: 250 };
  const before = camera.toDish(pixel);
  camera.zoomAt(pixel, 5);
  expect(camera.toDish(pixel).x).toBeCloseTo(before.x, 6);
  expect(camera.toDish(pixel).y).toBeCloseTo(before.y, 6);
});

test('zoom stays within limits, panning cannot lose the dish, and zooming out recenters it', () => {
  const camera = cameraOf();
  camera.zoomAt({ x: 0, y: 0 }, 1e6);
  expect(camera.zoom).toBe(MAX_ZOOM);
  camera.pan(-1e9, 1e9);
  expect([camera.x, camera.y]).toEqual([384, 0]);
  camera.zoomAt({ x: 0, y: 0 }, 1e-6);
  expect([camera.zoom, camera.x, camera.y]).toEqual([1, 192, 192]);
});

test('the whole dish sits in the middle of its frame, wherever the frame is', () => {
  const camera = cameraOf();
  const { x, y } = camera.toDish({ x: 600, y: 300 });
  expect([x, y]).toEqual([192, 192]);
  expect(camera.toDish({ x: 600, y: 0 }).y).toBeLessThan(0);
  expect(camera.toDish({ x: 300, y: 300 }).x).toBeLessThan(0);
});
