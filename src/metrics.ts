import { drawChart, History, type Sample } from './chart';
import { element } from './dom';

const number = new Intl.NumberFormat('pt-BR');
const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const MIN_MARK_GAP = 50;

export class Metrics {
  private history = new History();
  /** The steps when poison was poured. */
  marks: number[] = [];

  constructor(private readonly capacity: number) {}

  clear() {
    this.history = new History();
    this.marks = [];
  }

  markDose(step: number) {
    this.marks.push(step);
  }

  /** A brush paints on every frame, so nearby strokes share one mark. */
  markStroke(step: number) {
    if (step - (this.marks.at(-1) ?? -Infinity) >= MIN_MARK_GAP) this.marks.push(step);
  }

  show(sample: Sample) {
    this.history.add(sample);
    element('tolerance').textContent = percent.format(sample.tolerance);
    element('species').textContent = number.format(sample.species);
    element('population').textContent = number.format(sample.population);
    element('generation').textContent = number.format(Math.round(sample.meanGeneration));
    element('neurons').textContent = decimal.format(sample.neurons);
    element('step').textContent = number.format(sample.step);
    this.draw();
  }

  private draw() {
    const canvas = element<HTMLCanvasElement>('chart');
    const { samples } = this.history;
    const style = getComputedStyle(canvas);
    const color = (name: string) => style.getPropertyValue(name);
    drawChart(
      canvas,
      samples.map((sample) => sample.step),
      [
        { values: samples.map((sample) => sample.population / this.capacity), color: color('--quiet') },
        { values: samples.map((sample) => sample.tolerance), color: color('--resistant') },
      ],
      this.marks,
      color('--poison'),
    );
  }
}
