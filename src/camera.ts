export type Point = { x: number; y: number };
export type Frame = Point & { width: number; height: number };

const MARGIN = 26;
export const MAX_ZOOM = 24;

/** Maps canvas pixels to dish cells. Zoom 1 fits the whole dish in the frame, and zooming in fills the canvas around it. */
export class Camera {
  x: number;
  y: number;
  zoom = 1;
  /** The part of the canvas that no control covers, in pixels. */
  frame: Frame = { x: 0, y: 0, width: 1, height: 1 };

  constructor(private readonly size: number) {
    this.x = this.y = size / 2;
  }

  reset() {
    this.zoom = 1;
    this.x = this.y = this.size / 2;
  }

  get scale(): number {
    return (Math.min(this.frame.width, this.frame.height) / (this.size + MARGIN)) * this.zoom;
  }

  get center(): Point {
    const { x, y, width, height } = this.frame;
    return { x: x + width / 2, y: y + height / 2 };
  }

  toDish(pixel: Point): Point {
    const { scale, center } = this;
    return { x: (pixel.x - center.x) / scale + this.x, y: (pixel.y - center.y) / scale + this.y };
  }

  pan(dx: number, dy: number) {
    this.moveTo(this.x - dx / this.scale, this.y - dy / this.scale);
  }

  /** Zooms while keeping the dish point under `pixel` in place. */
  zoomAt(pixel: Point, factor: number) {
    const before = this.toDish(pixel);
    this.zoom = Math.min(Math.max(this.zoom * factor, 1), MAX_ZOOM);
    const after = this.toDish(pixel);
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
