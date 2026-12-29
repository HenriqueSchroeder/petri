import { drawChart, record, type Sample } from './chart';
import { element } from './dom';

const number = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const MIN_MARK_GAP = 50;

export class Metrics {
  private history: Sample[] = [];
  private marks: number[] = [];

  constructor(private readonly capacity: number) {}

  clear() {
    this.history = [];
    this.marks = [];
  }

  markPoison(step: number) {
    if (step - (this.marks.at(-1) ?? -Infinity) >= MIN_MARK_GAP) this.marks.push(step);
  }

  show(sample: Sample) {
    if (this.history.at(-1)?.step !== sample.step) this.history = record(this.history, sample);
    element('tolerance').textContent = percent.format(sample.tolerance);
    element('species').textContent = number.format(sample.species);
    element('population').textContent = number.format(sample.population);
    element('generation').textContent = number.format(Math.round(sample.meanGeneration));
    element('step').textContent = number.format(sample.step);
    this.draw();
  }

  private draw() {
    const canvas = element<HTMLCanvasElement>('chart');
    const style = getComputedStyle(canvas);
    const color = (name: string) => style.getPropertyValue(name);
    drawChart(
      canvas,
      this.history.map((sample) => sample.step),
      [
        { values: this.history.map((sample) => sample.population / this.capacity), color: color('--quiet') },
        { values: this.history.map((sample) => sample.tolerance), color: color('--resistant') },
      ],
      this.marks,
      color('--poison'),
    );
  }
}
