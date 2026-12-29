import type { Stats } from './stats';

export type Sample = Stats & { step: number };
export type Line = { values: number[]; color: string };
const MAX_SAMPLES = 600;

/** Keeps the whole run at an even resolution: when full, drops every other sample and records half as often. */
export class History {
  samples: Sample[] = [];
  private gap = 0;

  add(sample: Sample) {
    const last = this.samples.at(-1);
    if (last && (sample.step === last.step || sample.step - last.step < this.gap)) return;
    this.samples.push(sample);
    if (this.samples.length < MAX_SAMPLES) return;
    this.samples = this.samples.filter((_, i) => i % 2 === 0);
    this.gap = (sample.step - (this.samples[0]?.step ?? 0)) / this.samples.length;
  }
}

/** Draws lines of values between 0 and 1 over the same steps, with a vertical mark at each dose. */
export function drawChart(
  canvas: HTMLCanvasElement,
  steps: number[],
  lines: Line[],
  marks: number[],
  markColor: string,
) {
  const ratio = devicePixelRatio;
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  const g = canvas.getContext('2d');
  if (!g) return;
  const last = Math.max(steps.at(-1) ?? 1, 1);
  const x = (step: number) => (step / last) * canvas.width;
  const y = (value: number) => (1 - value) * (canvas.height - 4 * ratio) + 2 * ratio;

  g.fillStyle = 'rgb(255 255 255 / 0.12)';
  for (const level of [0, 0.5, 1]) g.fillRect(0, y(level), canvas.width, ratio);
  g.fillStyle = markColor;
  for (const mark of marks) g.fillRect(x(mark), 0, 1.5 * ratio, canvas.height);
  g.lineWidth = 2 * ratio;
  g.lineJoin = 'round';
  for (const { values, color } of lines) {
    g.strokeStyle = color;
    g.beginPath();
    for (const [i, value] of values.entries()) g.lineTo(x(steps[i] ?? 0), y(value));
    g.stroke();
  }
}
