import type { Stats } from './stats';

export type Sample = Stats & { step: number };
const MAX_SAMPLES = 600;

/** Keeps the whole history by halving its resolution when it fills up. */
export function record(history: Sample[], sample: Sample): Sample[] {
  const next = [...history, sample];
  return next.length > MAX_SAMPLES ? next.filter((_, i) => i % 2 === 0) : next;
}

export function drawChart(canvas: HTMLCanvasElement, values: number[], steps: number[], max: number, marks: number[]) {
  const ratio = devicePixelRatio;
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  const g = canvas.getContext('2d');
  if (!g) return;
  const { color } = getComputedStyle(canvas);
  const last = Math.max(steps.at(-1) ?? 1, 1);
  const x = (step: number) => (step / last) * canvas.width;
  const y = (value: number) => canvas.height - 2 * ratio - (value / max) * (canvas.height - 4 * ratio);

  g.strokeStyle = '#d6d43a';
  g.globalAlpha = 0.45;
  for (const mark of marks) {
    g.beginPath();
    g.moveTo(x(mark), 0);
    g.lineTo(x(mark), canvas.height);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.strokeStyle = color;
  g.lineWidth = 1.5 * ratio;
  g.beginPath();
  values.forEach((value, i) => g.lineTo(x(steps[i] ?? 0), y(value)));
  g.stroke();
}
