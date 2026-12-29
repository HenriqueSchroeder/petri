import { element } from './dom';
import type { Families } from './families';
import { type Branch, Lineage } from './lineage';
import type { Simulation } from './simulation';

const CENSUS_EVERY = 100;
const MAX_ROWS = 12;
const ROW = 26; // px, the same as in the style sheet
const LABELS = 128; // px kept for names and shares
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

export type Row = { branch: Branch; start: number; parent: Row | null };

/** Parents come before their children, and the latest child comes first so lines do not cross. */
function inOrder(rows: Row[], parent: Row | null = null): Row[] {
  return rows
    .filter((row) => row.parent === parent)
    .sort((a, b) => (parent ? b.start - a.start : a.branch.family - b.branch.family) || a.branch.id - b.branch.id)
    .flatMap((row) => [row, ...inOrder(rows, row)]);
}

/** Hides the smallest living branches when there are too many, and the extinct ones that then connect nothing. */
export function visible(all: Branch[], selected: number | null = null): Row[] {
  const made = new Map<Branch, Row>();
  const rowOf = (branch: Branch): Row => {
    const known = made.get(branch);
    if (known) return known;
    const row = { branch, start: branch.start, parent: branch.parent && rowOf(branch.parent) };
    made.set(branch, row);
    return row;
  };
  const shown = new Set(all.map(rowOf));
  const childrenOf = (row: Row) => [...shown].filter(({ parent }) => parent === row);
  const forks = [...shown].filter((row) => row.branch.end !== null && childrenOf(row).length > 0);
  while (shown.size > MAX_ROWS) {
    const smallest = [...shown]
      .filter((row) => row.branch.end === null && row.branch.id !== selected && childrenOf(row).length === 0)
      .sort((a, b) => a.branch.count - b.branch.count)[0];
    if (!smallest) break;
    shown.delete(smallest);
    // Children come after their parents, so going backwards settles a whole chain of forks at once.
    for (const fork of forks.toReversed()) {
      const [heir, ...others] = shown.has(fork) ? childrenOf(fork) : [];
      if (others.length > 0 || !shown.has(fork)) continue;
      if (heir) Object.assign(heir, { start: fork.start, parent: fork.parent });
      shown.delete(fork);
    }
  }
  return inOrder([...shown]);
}

/** The panel with the family tree. It takes a census now and then and draws what the lineage found. */
export class FamilyTree {
  private lineage: Lineage;
  private counted = 0;
  private counting = false;
  private rows: Row[] = [];
  private readonly items = new Map<number, HTMLLIElement>();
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
      this.counting = false;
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
    // While a census is being read, the marks already refer to it but the lineage does not. `update` lights then.
    if (this.selected !== null && !this.counting) this.sim.light(this.lineage.squaresOf(this.selected));
  }

  private show() {
    const { living, branches } = this.lineage;
    this.rows = visible(branches, this.selected);
    const shown = new Set(this.rows.map(({ branch }) => branch));
    const hidden = branches.filter((branch) => !shown.has(branch));
    const rest = hidden.reduce((sum, { count }) => sum + count, 0) / Math.max(living, 1);
    element('tree-note').textContent =
      this.counted === 0
        ? `A árvore aparece quando a placa chegar ao passo ${CENSUS_EVERY}.`
        : `Clique em um ramo para acender na placa.${rest > 0 ? ` Ramos menores, fora da árvore: ${percent.format(rest)}.` : ''}`;

    const list = element('tree-rows');
    const focused = document.activeElement;
    for (const [id, item] of this.items) {
      if ([...shown].some((branch) => branch.id === id)) continue;
      item.remove();
      this.items.delete(id);
    }
    for (const [i, row] of this.rows.entries()) {
      const item = this.items.get(row.branch.id) ?? this.addItem(row.branch.id);
      if (list.children[i] !== item) list.insertBefore(item, list.children[i] ?? null);
      this.label(item, row, living);
    }
    // Moving a row makes the browser drop its focus.
    if (focused instanceof HTMLElement && list.contains(focused)) focused.focus({ preventScroll: true });
    this.drawLines();
  }

  /** Each branch keeps its own button, so a census never changes what is under the pointer or the focus. */
  private addItem(id: number): HTMLLIElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.append(document.createElement('span'), document.createElement('span'));
    button.onclick = () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      this.select(this.selected === id ? null : id);
    };
    const item = document.createElement('li');
    item.append(button);
    this.items.set(id, item);
    return item;
  }

  private label(item: HTMLLIElement, { branch, parent }: Row, living: number) {
    const button = item.firstElementChild;
    const [name, share] = button?.children ?? [];
    if (!button || !name || !share) return;
    const portion = branch.count / Math.max(living, 1);
    name.textContent = branch.name.includes('.') ? branch.name : `Família ${branch.name}`;
    share.textContent = branch.end !== null ? 'sumiu' : portion < 0.01 ? '<1%' : percent.format(portion);
    button.setAttribute('aria-disabled', String(branch.end !== null));
    button.setAttribute('aria-pressed', String(branch.id === this.selected));
    const origin = parent ? `, saiu do ramo ${parent.branch.name}` : '';
    button.setAttribute('aria-label', `${name.textContent}${origin}, ${share.textContent}`);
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
    const row = new Map(this.rows.map((line, i) => [line, i * ROW + ROW / 2]));

    g.fillStyle = color('--poison');
    for (const dose of this.doses()) if (dose <= this.counted) g.fillRect(x(dose), 0, 1.5, height);
    for (const [{ branch, start, parent }, y] of row) {
      const extinct = branch.end !== null;
      const lit = branch.id === this.selected;
      g.strokeStyle = color(extinct || (this.selected !== null && !lit) ? '--faint' : '--text');
      g.lineWidth = 1;
      const from = parent && row.get(parent);
      if (from) {
        g.beginPath();
        g.moveTo(x(start), from);
        g.lineTo(x(start), y);
        g.stroke();
      }
      g.lineWidth = extinct ? 1.5 : 1.5 + 9 * Math.sqrt(branch.count / Math.max(this.lineage.living, 1));
      const end = x(branch.end ?? this.counted);
      g.beginPath();
      g.moveTo(x(start), y);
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
