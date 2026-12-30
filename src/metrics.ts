import { Chart, type Series } from './chart';
import { element } from './dom';
import { decimal, number, percent } from './format';
import { History, type Sample } from './history';
import { capacityOf } from './run';

const MIN_MARK_GAP = 50;
const LATEST = 6;
const whole = (value: number) => number.format(value);

/** Keeps the measures of the dish and shows them as numbers, charts and a table. */
export class Metrics {
  private history = new History();
  /** The steps when poison was poured. */
  marks: number[] = [];
  private readonly charts: Chart[];
  private readonly bars: { share: HTMLElement; bar: HTMLElement }[];

  constructor(size: number, neurons: number) {
    const chart = (id: string, series: Series[], format: (value: number) => string, max?: number) =>
      new Chart(element<HTMLCanvasElement>(id), { series, format, max });
    const resistance: Series = { name: 'Resistência', color: '--resistant', read: ({ tolerance }) => tolerance };
    const capacity = capacityOf(size);
    const occupied: Series = { name: 'Placa ocupada', color: '--quiet', read: (s) => s.population / capacity };
    this.charts = [
      chart('mini-chart', [resistance], percent.format, 1),
      chart('chart', [resistance, occupied], percent.format, 1),
      chart('species-chart', [{ name: 'Espécies', color: '--text', read: ({ species }) => species }], whole),
      chart('generation-chart', [{ name: 'Geração', color: '--text', read: (s) => s.meanGeneration }], whole),
      chart('neurons-chart', [{ name: 'Neurônios', color: '--brain', read: (s) => s.neurons }], whole, neurons),
    ];
    this.bars = Array.from({ length: neurons }, (_, i) => {
      const [item, share, bar, label] = ['li', 'span', 'i', 'b'].map((tag) => document.createElement(tag));
      if (!item || !share || !bar || !label) throw new Error('No elements');
      label.textContent = String(i + 1);
      item.append(share, bar, label);
      element('brain-sizes').append(item);
      return { share, bar };
    });
  }

  get samples(): Sample[] {
    return this.history.samples;
  }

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
    const texts: Record<string, string> = {
      tolerance: percent.format(sample.tolerance),
      species: whole(sample.species),
      population: whole(sample.population),
      generation: whole(sample.meanGeneration),
      neurons: decimal.format(sample.neurons),
      step: whole(sample.step),
    };
    for (const output of document.querySelectorAll<HTMLElement>('[data-measure]')) {
      const text = texts[output.dataset.measure ?? ''];
      if (text !== undefined) output.textContent = text;
    }
    for (const chart of this.charts) chart.show(this.samples, this.marks);
    this.showBrains(sample.brainSizes);
    this.showLatest();
  }

  private showBrains(shares: number[]) {
    const most = Math.max(...shares, 0.01);
    for (const [i, { share, bar }] of this.bars.entries()) {
      const value = shares[i] ?? 0;
      share.textContent = percent.format(value);
      bar.style.setProperty('--share', String(value / most));
    }
  }

  private showLatest() {
    const kept = this.samples.length;
    element('export-note').textContent =
      `${whole(kept)} ${kept === 1 ? 'medida guardada' : 'medidas guardadas'} desta placa. Os arquivos levam também as regras e as doses.`;
    element('samples').replaceChildren(
      ...this.samples
        .slice(-LATEST)
        .toReversed()
        .map((s) => {
          const row = document.createElement('tr');
          const cells = [s.step, s.population].map(whole);
          cells.push(percent.format(s.tolerance), whole(s.species), whole(s.meanGeneration), decimal.format(s.neurons));
          for (const text of cells) row.insertCell().textContent = text;
          return row;
        }),
    );
  }
}
