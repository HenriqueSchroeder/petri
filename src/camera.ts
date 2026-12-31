export type Point = { x: number; y: number };
export type Frame = Point & { width: number; height: number };

const MARGIN = 26;
const RIM = 2; // squares next to the glass where nothing lives, as in the shader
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

  /** Whether a brush at this point touches any square where cells can live. */
  reaches({ x, y }: Point, radius: number): boolean {
    return Math.hypot(x - this.size / 2, y - this.size / 2) < this.size / 2 - RIM + radius;
  }

  /** Pans just enough to bring a point into the frame. The zoom stays. */
  reveal({ x, y }: Point, margin: number) {
    const { scale, frame } = this;
    const outside = (offset: number, half: number) => offset - Math.min(Math.max(offset, -half), half);
    const dx = outside((x - this.x) * scale, Math.max(frame.width / 2 - margin, 0));
    const dy = outside((y - this.y) * scale, Math.max(frame.height / 2 - margin, 0));
    if (dx !== 0 || dy !== 0) this.pan(-dx, -dy);
  }

  private moveTo(x: number, y: number) {
    if (this.zoom === 1) {
      this.reset();
      return;
    }
    Object.assign(this, this.clamp({ x, y }));
  }
}
