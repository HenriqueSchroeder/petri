import type { Camera, Point } from './camera';

/** A finger must rest this long before painting, so a pinch does not leave a stain. */
const TOUCH_DELAY_MS = 90;

export class DishInput {
  cursor: Point | null = null;

  private readonly fingers = new Map<number, Point>();
  private strokes: Point[] = [];
  private painting = false;
  private paintFrom = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: Camera,
    private readonly brushRadius: () => number,
  ) {
    canvas.addEventListener('pointerdown', this.press);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.release);
    canvas.addEventListener('pointercancel', this.release);
    canvas.addEventListener('pointerleave', () => {
      this.cursor = null;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', this.wheel, { passive: false });
  }

  /** Dish points to paint now. Events are queued, so a click shorter than one frame still counts. */
  takeStrokes(): Point[] {
    if (this.painting && performance.now() < this.paintFrom) return [];
    if (this.painting && this.strokes.length === 0 && this.cursor) return [this.cursor];
    const strokes = this.strokes;
    this.strokes = [];
    return strokes;
  }

  private readonly press = (event: PointerEvent) => {
    this.canvas.setPointerCapture(event.pointerId);
    this.fingers.set(event.pointerId, this.pixel(event));
    if (this.fingers.size > 1) {
      this.painting = false;
      this.strokes = [];
      this.cursor = null;
      return;
    }
    if (event.button !== 0) return;
    this.painting = true;
    this.paintFrom = event.pointerType === 'touch' ? performance.now() + TOUCH_DELAY_MS : 0;
    this.stroke(event);
  };

  private readonly move = (event: PointerEvent) => {
    const pixel = this.pixel(event);
    const previous = this.fingers.get(event.pointerId);
    if (previous) {
      if (this.fingers.size === 2) this.pinch(event.pointerId, previous, pixel);
      else if (event.buttons & 2) this.camera.pan(pixel.x - previous.x, pixel.y - previous.y, this.canvas);
      this.fingers.set(event.pointerId, pixel);
    }
    if (this.fingers.size > 1) return;
    this.cursor = this.camera.toDish(pixel, this.canvas);
    if (this.painting) this.stroke(event);
  };

  private readonly release = (event: PointerEvent) => {
    this.fingers.delete(event.pointerId);
    this.painting = false;
    if (event.pointerType === 'touch') this.cursor = null;
  };

  private readonly wheel = (event: WheelEvent) => {
    event.preventDefault();
    this.camera.zoomAt(this.pixel(event), Math.exp(-event.deltaY * 0.0015), this.canvas);
  };

  private pinch(moved: number, from: Point, to: Point) {
    const anchor = [...this.fingers].find(([id]) => id !== moved)?.[1];
    if (!anchor) return;
    const spread = (p: Point) => Math.max(Math.hypot(p.x - anchor.x, p.y - anchor.y), 1);
    const middle = { x: (to.x + anchor.x) / 2, y: (to.y + anchor.y) / 2 };
    this.camera.pan((to.x - from.x) / 2, (to.y - from.y) / 2, this.canvas);
    this.camera.zoomAt(middle, spread(to) / spread(from), this.canvas);
  }

  private stroke(event: PointerEvent) {
    const point = this.camera.toDish(this.pixel(event), this.canvas);
    this.cursor = point;
    const last = this.strokes.at(-1);
    if (last && Math.hypot(last.x - point.x, last.y - point.y) < this.brushRadius() / 3) return;
    this.strokes.push(point);
  }

  private pixel(event: MouseEvent): Point {
    const box = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * this.canvas.width,
      y: ((event.clientY - box.top) / box.height) * this.canvas.height,
    };
  }
}
