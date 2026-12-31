import { type Place, type Probe, think } from './brain';
import { drawBrain } from './brain-chart';
import { areEqual, behaviorChange, compareBrains, type Difference, dietName, genomeChange, REACTION } from './compare';
import { element } from './dom';
import type { Families } from './families';
import { number, percent } from './format';
import { type Ancestor, Line } from './line';
import type { Sighting, Simulation } from './simulation';

const POISON = 0.6; // the same as poisoning the whole dish
const RESISTS = 0.6;
const MAX_ENERGY = 2;
const ANNOUNCE_EVERY_MS = 20_000; // a line can move every second, too often to say it aloud

/** What the cell would do in the next step, from its resistance without and with poison around. */
export function verdict(calm: number, poisoned: number): string {
  if (poisoned < RESISTS) {
    if (calm >= RESISTS) return 'Está protegida, mas perderia a proteção se o veneno chegasse agora.';
    return 'Se o veneno chegasse agora, ela não se protegeria bem.';
  }
  if (poisoned - calm > REACTION) return 'Reagiria ao veneno, ligando a resistência.';
  return 'Está protegida agora, com ou sem veneno por perto.';
}

export const ageText = (age: number) => `${number.format(age)} ${age < 2 ? 'passo' : 'passos'}`;

/** The cell as it is, then with poison, then without food. */
function situationsOf(place: Place): Place[] {
  return [place, { ...place, poison: Math.max(place.poison, POISON) }, { ...place, sugar: 0, waste: 0 }];
}

const nameOf = ({ order }: Ancestor) => (order === 1 ? 'a primeira' : `a ${order}ª célula`);

/** The panel about one cell. It keeps reading the cell until it dies, and can then go on with its daughters. */
export class Xray {
  private probe: Probe | null = null;
  private alive = false;
  private litFamily = false;
  private shown = '';
  private request = 0;
  /** Whether every step is being watched, to move to a daughter when the cell dies. */
  following = false;
  private line: Line | null = null;
  /** The cell on the panel, as a member of the line. */
  private member: Ancestor | null = null;
  private comparedTo: Ancestor | null = null;
  private difference: Difference | undefined;
  private pending: Promise<Sighting>[] = [];
  private announced = -Infinity;
  private readonly panel = element('xray');
  private readonly brainBox = this.panel.querySelector('details') as HTMLDetailsElement;

  constructor(
    private readonly sim: Simulation,
    private families: Families,
    private readonly on: { close: () => void; lightFamily: () => void; follow: () => void; unfollow: () => void },
  ) {
    element('xray-close').onclick = (event) => {
      this.close();
      if (event.detail === 0) element('dish').focus(); // pressed from the keyboard
    };
    element('xray-family').onclick = () => {
      this.litFamily = !this.litFamily;
      if (this.litFamily) this.on.lightFamily();
      this.showFamilyButton();
    };
    this.brainBox.addEventListener('toggle', () => this.drawBrain());
    element('xray-follow').onclick = () => (this.following ? this.unfollow() : this.follow());
    element('compare').onclick = () => {
      const [first = null] = this.line?.ancestors ?? [];
      if (first !== this.member) this.compareTo(this.comparedTo ? null : first);
    };
    element('ancestor').onchange = () => {
      const order = Number(element<HTMLSelectElement>('ancestor').value);
      this.compareTo(this.line?.ancestors.find((ancestor) => ancestor.order === order) ?? null);
    };
  }

  /** Where the examined cell is, while it lives. */
  get position(): { x: number; y: number } | null {
    if (!this.probe || !this.alive) return null;
    const { size } = this.sim;
    return { x: (this.probe.index % size) + 0.5, y: Math.floor(this.probe.index / size) + 0.5 };
  }

  get family(): number | undefined {
    return this.litFamily ? this.probe?.cell.founder : undefined;
  }

  dimFamily() {
    this.litFamily = false;
    this.showFamilyButton();
  }

  reset(families: Families) {
    this.families = families;
    this.close();
  }

  close() {
    this.request++;
    this.probe = null;
    this.alive = false;
    this.leaveLine();
    this.dimFamily();
    this.panel.hidden = true;
    this.on.close();
  }

  async examine(x: number, y: number) {
    const request = ++this.request;
    const probe = await this.sim.probe(x, y);
    if (request !== this.request) return;
    this.panel.hidden = false;
    if (!probe) {
      element('xray-status').textContent = this.probe
        ? 'Não há célula viva nesse ponto. A ficha ainda mostra a anterior.'
        : 'Não há célula viva nesse ponto. Aproxime a placa e clique em uma.';
      element('xray-body').hidden = !this.probe;
      return;
    }
    if (this.following) this.unfollow();
    this.leaveLine();
    this.probe = probe;
    this.alive = true;
    this.showLine();
    element('xray-status').textContent = '';
    element('xray-body').hidden = false;
    element('xray-body').classList.remove('dead');
    this.show(probe);
    this.announce(`${element('xray-id').textContent}. ${element('xray-verdict').textContent}`);
  }

  /** Call right after each step. The reading enters the GPU queue now and waits for `settle`. */
  watch() {
    if (this.following && this.line) this.pending.push(this.sim.watch(this.line.square));
  }

  /** Takes in the steps watched since the last call. Awaited on every frame, they never pile up. */
  async settle() {
    const { line, pending, request } = this;
    this.pending = [];
    if (!line || pending.length === 0) return;
    const sightings = await Promise.all(pending);
    if (request !== this.request || !this.following) return;
    const outcomes = [];
    for (const sighting of sightings) {
      outcomes.push(line.see(sighting));
      if (outcomes.at(-1) === 'ended') return this.endLine();
    }
    if (!outcomes.includes('moved')) return;
    const { size } = this.sim;
    const probe = await this.sim.probe((line.square % size) + 0.5, Math.floor(line.square / size) + 0.5);
    if (request !== this.request) return;
    if (probe?.index !== line.square) return this.endLine();
    this.probe = probe;
    this.member = line.current;
    element('xray-status').textContent = '';
    this.show(probe);
    this.showLine();
    this.compare();
    if (performance.now() - this.announced > ANNOUNCE_EVERY_MS) {
      this.announce(`A linha seguiu até a ${line.current.order}ª célula, geração ${line.current.generation}.`);
    }
  }

  /** Stops following and fits the panel to the level now on screen. */
  changeLevel() {
    if (this.following) this.unfollow();
    // The simple level compares only with the first cell.
    if (this.comparedTo) this.comparedTo = this.line?.ancestors[0] ?? null;
    this.compare();
  }

  /** Reads the same cell again, or reports its death if something else is there now. */
  async refresh() {
    const { probe: last, position } = this;
    if (!last || !position) return;
    const request = this.request;
    const probe = await this.sim.probe(position.x, position.y);
    if (request !== this.request) return;
    const same =
      probe?.index === last.index &&
      probe.cell.founder === last.cell.founder &&
      probe.cell.generation === last.cell.generation &&
      probe.cell.age - last.cell.age === probe.step - last.step;
    if (same) {
      this.probe = probe;
      this.show(probe);
      return;
    }
    if (this.following && this.line) {
      // A brush can kill the cell of a paused dish. No step ran, so there are no births to read.
      this.line.resume(this.sim.step);
      this.watch();
      return this.settle();
    }
    this.die('Esta célula morreu. Os dados são da última leitura.');
  }

  private follow() {
    if (!this.probe || !this.alive) return;
    if (this.line) this.line.resume(this.probe.step);
    else {
      this.line = new Line(this.probe);
      this.member = this.line.current;
    }
    this.following = true;
    this.brainBox.open = true;
    this.on.follow();
    this.showLine();
    this.brainBox.scrollIntoView({ block: 'nearest' });
  }

  private unfollow() {
    this.following = false;
    this.pending = [];
    this.showLine();
    this.on.unfollow();
  }

  private endLine() {
    const order = this.member?.order ?? 1;
    this.unfollow();
    this.die(
      `Esta célula morreu, e nenhuma filha que a página viu nascer está viva. A linha acabou aqui${order > 1 ? `, na ${order}ª célula` : ''}. Clique em outra para tentar de novo.`,
    );
  }

  private leaveLine() {
    this.following = false;
    this.pending = [];
    this.line = this.member = this.comparedTo = null;
    this.compare();
  }

  private die(message: string) {
    this.alive = false;
    this.showLine();
    element('xray-body').classList.add('dead');
    element('xray-status').textContent = message;
  }

  private announce(text: string) {
    this.announced = performance.now();
    element('xray-announcement').textContent = text;
  }

  private showLine() {
    const { following, alive, member, line } = this;
    const button = element('xray-follow');
    button.setAttribute('aria-pressed', String(following));
    button.setAttribute('aria-disabled', String(!alive));
    button.textContent = following ? 'Parar de acompanhar' : 'Acompanhar esta célula';
    const order = member?.order ?? 1;
    const place = order > 1 && alive ? `Esta é a ${order}ª célula da linha.` : '';
    const news =
      order > 1
        ? 'A mãe dela morreu, e a ficha passou para a filha mais nova.'
        : 'Quando ela morrer, a ficha passa para a filha mais nova que nascer a partir de agora.';
    const text = element('xray-line');
    text.textContent = following ? `${place} ${news}`.trim() : place;
    text.hidden = text.textContent === '';

    element('ancestry').hidden = line === null;
    element('compare').setAttribute('aria-disabled', String(order === 1));
    const before = (line?.ancestors ?? []).filter((ancestor) => ancestor.order < order);
    // A long line forgets some cells, but not the one being compared.
    if (this.comparedTo && !before.includes(this.comparedTo)) before.push(this.comparedTo);
    before.sort((a, b) => a.order - b.order);
    const options = before.map(
      ({ order, generation }) => new Option(`${order}ª célula, geração ${number.format(generation)}`, String(order)),
    );
    const list = element<HTMLSelectElement>('ancestor');
    list.disabled = order === 1;
    if (list.options.length === options.length + 1 && list.options[1]?.text === options[0]?.text) return;
    list.replaceChildren(new Option('Nenhuma', ''), ...options);
    list.value = String(this.comparedTo?.order ?? '');
  }

  private compareTo(ancestor: Ancestor | null) {
    this.comparedTo = ancestor;
    this.compare();
    this.brainBox.scrollIntoView({ block: 'nearest' });
    if (this.difference) this.announce(element('difference').textContent ?? '');
  }

  /** The brains never change during a life, so neither does the comparison: it uses one moment of this cell. */
  private compare() {
    const { comparedTo, member, probe } = this;
    this.difference = undefined;
    let text = '';
    if (comparedTo && member && probe) {
      this.difference = compareBrains(member, comparedTo);
      text = genomeChange(this.difference);
      if (!areEqual(this.difference)) {
        const { weights, neurons } = comparedTo;
        const [now, before] = [probe, { ...probe, weights, neurons }].map((brain) =>
          situationsOf(probe.place).map((place) => think({ ...brain, place })),
        );
        text += ` ${behaviorChange(now ?? [], before ?? [], nameOf(comparedTo))}`;
      }
    }
    element('difference').textContent = text;
    element('compare').setAttribute('aria-pressed', String(this.difference !== undefined));
    element<HTMLSelectElement>('ancestor').value = String(comparedTo?.order ?? '');
    element('brain-now').hidden = this.difference !== undefined;
    element('brain-changes').hidden = this.difference === undefined;
    element('brain').setAttribute(
      'aria-label',
      this.difference
        ? 'Rede neural da célula, com o que mudou em destaque. O texto acima resume.'
        : 'Rede neural da célula: 24 entradas, de 1 a 8 neurônios e 12 saídas',
    );
    this.drawBrain();
  }

  private show(probe: Probe) {
    const { cell, place } = probe;
    const content = JSON.stringify([probe.index, cell, place, probe.neighbors]);
    if (content === this.shown) return;
    this.shown = content;
    const now = think(probe);
    const bar = (id: string, share: number) => {
      const node = element(id);
      node.style.setProperty('--share', percent.format(share).replace(/\s/g, ''));
      if (node.nextElementSibling) node.nextElementSibling.textContent = percent.format(share);
    };
    element('xray-id').textContent =
      `Família ${this.families.numberOf(cell.founder)}, geração ${number.format(cell.generation)}, idade ${ageText(cell.age)}`;
    element('xray-neurons').textContent =
      probe.neurons.length === 1 ? '1 neurônio' : `${probe.neurons.length} neurônios`;
    bar('xray-energy', cell.energy / MAX_ENERGY);
    bar('xray-tolerance', now.tolerance);
    element('xray-diet').style.setProperty('--share', `${Math.round((1 - now.diet) * 50)}%`);

    const thoughts = situationsOf(place).map((situation) => think({ ...probe, place: situation }));
    const calm = think({ ...probe, place: { ...place, poison: 0 } });
    element('xray-verdict').textContent = verdict(calm.tolerance, thoughts[1]?.tolerance ?? 0);
    const rows: [string, string[]][] = [
      ['Resistência', thoughts.map(({ tolerance }) => percent.format(tolerance))],
      ['Come', thoughts.map(({ diet }) => dietName(diet))],
      ['Solta veneno', thoughts.map(({ secretion }) => (secretion > 0 ? 'Sim' : 'Não'))],
    ];
    element('xray-table').replaceChildren(
      ...rows.map(([title, values]) => {
        const row = document.createElement('tr');
        const heading = document.createElement('th');
        heading.scope = 'row';
        heading.textContent = title;
        row.append(heading);
        for (const value of values) row.insertCell().textContent = value;
        return row;
      }),
    );
    this.drawBrain();
  }

  private drawBrain() {
    if (this.probe) drawBrain(element<HTMLCanvasElement>('brain'), this.probe, think(this.probe), this.difference);
  }

  private showFamilyButton() {
    const button = element('xray-family');
    button.setAttribute('aria-pressed', String(this.litFamily));
    button.textContent = this.litFamily ? 'Mostrar todas as famílias' : 'Acender a família dela';
  }
}
