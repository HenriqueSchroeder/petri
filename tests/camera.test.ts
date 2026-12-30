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

test('a point counts only when its brush reaches the squares where cells live', () => {
  const camera = cameraOf();
  expect(camera.reaches({ x: 192, y: 192 }, 0)).toBe(true);
  expect(camera.reaches({ x: 1, y: 192 }, 0)).toBe(false);
  expect(camera.reaches({ x: 10, y: 10 }, 0)).toBe(false); // a corner of the square grid, outside the circle
  expect(camera.reaches({ x: -20, y: 192 }, 20)).toBe(false);
  expect(camera.reaches({ x: -20, y: 192 }, 23)).toBe(true);
});

test('revealing a cell pans it into the frame without zooming', () => {
  const camera = cameraOf();
  camera.zoomAt(camera.center, 6);
  const before = { ...camera };
  camera.reveal({ x: 200, y: 192 }, 40);
  expect({ ...camera }).toEqual(before);
  camera.reveal({ x: 60, y: 300 }, 40);
  const pixel = {
    x: camera.center.x + (60 - camera.x) * camera.scale,
    y: camera.center.y + (300 - camera.y) * camera.scale,
  };
  expect(camera.zoom).toBe(before.zoom);
  expect(pixel.x).toBeCloseTo(240, 6);
  expect(pixel.y).toBeCloseTo(560, 6);
});
