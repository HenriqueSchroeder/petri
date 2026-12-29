export type Point = { x: number; y: number };
export type Viewport = { width: number; height: number };

const MARGIN = 26;
export const MAX_ZOOM = 24;

/** Maps canvas pixels to dish cells. Zoom 1 fits the whole dish. */
export class Camera {
  x: number;
  y: number;
  zoom = 1;

  constructor(private readonly size: number) {
    this.x = this.y = size / 2;
  }

  reset() {
    this.zoom = 1;
    this.x = this.y = this.size / 2;
  }

  scale({ width, height }: Viewport): number {
    return (Math.min(width, height) / (this.size + MARGIN)) * this.zoom;
  }

  toDish(pixel: Point, viewport: Viewport): Point {
    const scale = this.scale(viewport);
    return {
      x: (pixel.x - viewport.width / 2) / scale + this.x,
      y: (pixel.y - viewport.height / 2) / scale + this.y,
    };
  }

  pan(dx: number, dy: number, viewport: Viewport) {
    const scale = this.scale(viewport);
    this.moveTo(this.x - dx / scale, this.y - dy / scale);
  }

  /** Zooms while keeping the dish point under `pixel` in place. */
  zoomAt(pixel: Point, factor: number, viewport: Viewport) {
    const before = this.toDish(pixel, viewport);
    this.zoom = Math.min(Math.max(this.zoom * factor, 1), MAX_ZOOM);
    const after = this.toDish(pixel, viewport);
    this.moveTo(this.x + before.x - after.x, this.y + before.y - after.y);
  }

  clamp({ x, y }: Point): Point {
    const inside = (value: number) => Math.min(Math.max(value, 0), this.size);
    return { x: inside(x), y: inside(y) };
  }

  private moveTo(x: number, y: number) {
    if (this.zoom === 1) {
      this.reset();
      return;
    }
    Object.assign(this, this.clamp({ x, y }));
  }
}
