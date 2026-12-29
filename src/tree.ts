import { element } from './dom';
import type { Families } from './families';
import { type Branch, Lineage } from './lineage';
import type { Simulation } from './simulation';

const CENSUS_EVERY = 100;
const MAX_ROWS = 12;
const ROW = 26; // px, the same as in the style sheet
const LABELS = 128; // px kept for names and shares
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

/** Parents come before their children, and the latest child comes first so lines do not cross. */
export function inOrder(branches: Branch[], parent: Branch | null = null): Branch[] {
  return branches
    .filter((branch) => branch.parent === parent)
    .sort((a, b) => (parent ? b.start - a.start : a.family - b.family) || a.id - b.id)
    .flatMap((branch) => [branch, ...inOrder(branches, branch)]);
}

/** Leaves out the smallest living branches that nobody descends from. */
export function visible(all: Branch[]): Branch[] {
  const shown = new Set(all);
  const leaves = () =>
    [...shown].filter((branch) => branch.end === null && ![...shown].some(({ parent }) => parent === branch));
  while (shown.size > MAX_ROWS) {
    const smallest = leaves().sort((a, b) => a.count - b.count)[0];
    if (!smallest) break;
    shown.delete(smallest);
  }
  return inOrder([...shown]);
}

/** The panel with the family tree. It takes a census now and then and draws what the lineage found. */
export class FamilyTree {
  private lineage: Lineage;
  private counted = 0;
  private counting = false;
  private rows: Branch[] = [];
  private selected: number | null = null;

  constructor(
    private readonly sim: Simulation,
    families: Families,
    private readonly doses: () => number[],
    private readonly onSelect: () => void,
  ) {
    this.lineage = new Lineage((founder) => families.numberOf(founder));
    new ResizeObserver(() => this.drawLines()).observe(element('branches'));
  }

  get lit(): boolean {
    return this.selected !== null;
  }

  reset(families: Families) {
    this.lineage = new Lineage((founder) => families.numberOf(founder));
    this.counted = 0;
    this.selected = null;
    this.show();
  }

  unselect() {
    this.select(null);
  }

  /** Call after advancing. The dish keeps running while the census is read. */
  async update() {
    const { sim, lineage } = this;
    if (this.counting || sim.step - this.counted < CENSUS_EVERY) return;
    this.counting = true;
    try {
      const { step } = sim;
      const marks = await sim.census();
      if (lineage !== this.lineage) return; // another dish began meanwhile
      lineage.record(step, marks);
      this.counted = step;
      if (!lineage.branches.some(({ id, end }) => id === this.selected && end === null)) this.selected = null;
      this.light();
      this.show();
    } finally {
      this.counting = false;
    }
  }

  private select(id: number | null) {
    this.selected = id;
    this.light();
    this.show();
    if (id !== null) this.onSelect();
  }

  private light() {
    if (this.selected !== null) this.sim.light(this.lineage.squaresOf(this.selected));
  }

  private show() {
    const { living, branches } = this.lineage;
    this.rows = visible(branches);
    const hidden = branches.filter((branch) => !this.rows.includes(branch));
    const rest = hidden.reduce((sum, { count }) => sum + count, 0) / Math.max(living, 1);
    element('tree-note').textContent =
      this.counted === 0
        ? `A árvore aparece quando a placa chegar ao passo ${CENSUS_EVERY}.`
        : `Clique em um ramo para acender na placa.${rest > 0 ? ` Ramos menores, fora da árvore: ${percent.format(rest)}.` : ''}`;

    const list = element('tree-rows');
    const buttons = [...list.querySelectorAll('button')];
    while (buttons.length > this.rows.length) buttons.pop()?.parentElement?.remove();
    while (buttons.length < this.rows.length) {
      const button = document.createElement('button');
      button.type = 'button';
      button.append(document.createElement('span'), document.createElement('span'));
      const item = document.createElement('li');
      item.append(button);
      list.append(item);
      buttons.push(button);
    }
    for (const [i, branch] of this.rows.entries()) {
      const button = buttons[i];
      if (!button) continue;
      const [name, share] = button.children;
      const extinct = branch.end !== null;
      const portion = branch.count / Math.max(living, 1);
      if (name) name.textContent = branch.parent ? branch.name : `Família ${branch.name}`;
      if (share) share.textContent = extinct ? 'sumiu' : portion < 0.01 ? '<1%' : percent.format(portion);
      const pressed = branch.id === this.selected;
      button.disabled = extinct;
      button.setAttribute('aria-pressed', String(pressed));
      const from = branch.parent ? `Ramo ${branch.name}, saiu do ${branch.parent.name}` : `Família ${branch.name}`;
      button.setAttribute('aria-label', `${from}, ${share?.textContent}`);
      button.onclick = () => this.select(pressed ? null : branch.id);
    }
    this.drawLines();
  }

  private drawLines() {
    const canvas = element<HTMLCanvasElement>('tree-lines');
    const { clientWidth: width, clientHeight: height } = canvas;
    const g = canvas.getContext('2d');
    if (!g) return;
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    if (this.rows.length === 0) return;
    g.scale(devicePixelRatio, devicePixelRatio);
    const style = getComputedStyle(canvas);
    const color = (name: string) => style.getPropertyValue(name);
    const x = (step: number) => 2 + (step / this.counted) * (width - LABELS - 4);
    const row = new Map(this.rows.map((branch, i) => [branch, i * ROW + ROW / 2]));

    g.fillStyle = color('--poison');
    for (const dose of this.doses()) if (dose <= this.counted) g.fillRect(x(dose), 0, 1.5, height);
    for (const [branch, y] of row) {
      const extinct = branch.end !== null;
      const lit = branch.id === this.selected;
      g.strokeStyle = color(extinct || (this.selected !== null && !lit) ? '--faint' : '--text');
      g.lineWidth = 1;
      const from = branch.parent && row.get(branch.parent);
      if (from) {
        g.beginPath();
        g.moveTo(x(branch.start), from);
        g.lineTo(x(branch.start), y);
        g.stroke();
      }
      g.lineWidth = extinct ? 1.5 : 1.5 + 9 * Math.sqrt(branch.count / Math.max(this.lineage.living, 1));
      const end = x(branch.end ?? this.counted);
      g.beginPath();
      g.moveTo(x(branch.start), y);
      g.lineTo(end, y);
      g.stroke();
      if (!extinct) continue;
      g.beginPath();
      g.moveTo(end, y - 5);
      g.lineTo(end, y + 5);
      g.stroke();
    }
  }
}
