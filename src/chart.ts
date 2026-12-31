import { element } from './dom';
import { number, onScale } from './format';
import type { Sample } from './history';

export type Series = { name: string; color: string; read: (sample: Sample) => number };
type Options = { series: Series[]; format?: (value: number) => string; max?: number };

const LEFT = 44; // px for the values
const RIGHT = 8;
const TOP = 7;
const BOTTOM = 20; // px for the steps

/** The next round number, so the scale does not move on every measure. */
export function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => candidate >= value) ?? value;
}

/** Lines over the steps, with a vertical mark at each dose and the values under the pointer. */
export class Chart {
  private samples: Sample[] = [];
  private marks: number[] = [];
  private now = 0;
  private pointer: number | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: Options,
  ) {
    canvas.addEventListener('pointermove', (event) => {
      this.pointer = event.offsetX;
      this.draw();
    });
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
      element('tip').hidden = true;
      this.draw();
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  show(samples: Sample[], marks: number[], now: number) {
    this.samples = samples;
    this.marks = marks;
    this.now = now;
    this.draw();
  }

  private draw() {
    const { canvas, samples } = this;
    const { series, max } = this.options;
    const { clientWidth: width, clientHeight: height } = canvas;
    const g = canvas.getContext('2d');
    if (!g || width === 0) return;
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    g.scale(devicePixelRatio, devicePixelRatio);
    const style = getComputedStyle(canvas);
    const color = (name: string) => style.getPropertyValue(name);
    const last = Math.max(this.now, 1);
    const top = max ?? roundUp(Math.max(1, ...samples.flatMap((sample) => series.map(({ read }) => read(sample)))));
    const format = this.options.format ?? onScale(top);
    const x = (step: number) => LEFT + (step / last) * (width - LEFT - RIGHT);
    const y = (value: number) => TOP + (1 - value / top) * (height - TOP - BOTTOM);

    g.font = `12px ${style.fontFamily}`;
    g.textBaseline = 'middle';
    for (const level of [0, top / 2, top]) {
      g.fillStyle = color('--line');
      g.fillRect(LEFT, y(level), width - LEFT - RIGHT, 1);
      g.fillStyle = color('--quiet');
      g.textAlign = 'right';
      g.fillText(format(level), LEFT - 6, y(level));
    }
    const gap = roundUp(last / 4);
    for (let step = 0; step <= last; step += gap) {
      const atEnd = x(step) > width - 24;
      g.textAlign = step === 0 ? 'left' : atEnd ? 'right' : 'center';
      g.fillText(number.format(step), atEnd ? width : x(step), height - 7);
    }
    g.fillStyle = color('--poison');
    for (const mark of this.marks) g.fillRect(x(mark), TOP, 1.5, height - TOP - BOTTOM);
    g.lineWidth = 2;
    g.lineJoin = 'round';
    for (const { color: name, read } of series.toReversed()) {
      g.strokeStyle = color(name);
      g.beginPath();
      for (const sample of samples) g.lineTo(x(sample.step), y(read(sample)));
      g.stroke();
    }
    if (this.pointer === null) return;
    const step = ((this.pointer - LEFT) / (width - LEFT - RIGHT)) * last;
    const [first, ...others] = samples;
    if (!first) return;
    const near = others.reduce((a, b) => (Math.abs(b.step - step) < Math.abs(a.step - step) ? b : a), first);
    g.fillStyle = color('--text');
    g.fillRect(x(near.step), TOP, 1, height - TOP - BOTTOM);
    this.tell(near, x(near.step), format);
  }

  private tell(sample: Sample, x: number, format: (value: number) => string) {
    const tip = element('tip');
    const values = this.options.series.map(({ name, read }) => `${name}: ${format(read(sample))}`);
    tip.textContent = [`Passo ${number.format(sample.step)}`, ...values].join('\n');
    tip.hidden = false;
    const box = this.canvas.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(box.left + x + 12, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(8, box.top - tip.offsetHeight - 4)}px`;
  }
}
