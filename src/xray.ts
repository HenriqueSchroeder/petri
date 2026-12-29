import { type Place, type Probe, think } from './brain';
import { drawBrain } from './brain-chart';
import { element } from './dom';
import type { Families } from './families';
import type { Simulation } from './simulation';

const POISON = 0.6; // the same as poisoning the whole dish
const RESISTS = 0.6;
const MAX_ENERGY = 2;
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('pt-BR');

function dietName(diet: number): string {
  if (diet > 0.2) return 'Açúcar';
  if (diet < -0.2) return 'Restos';
  return 'Os dois';
}

function verdict(probe: Probe): string {
  const resists = (poison: number) => think({ ...probe, place: { ...probe.place, poison } }).tolerance >= RESISTS;
  const [calm, poisoned] = [resists(0), resists(POISON)];
  if (calm && poisoned) return 'Resiste sempre, mesmo sem veneno por perto. Isso gasta energia o tempo todo.';
  if (poisoned) return 'Só liga a resistência quando o veneno chega.';
  if (calm) return 'Resiste sem veneno por perto, mas falha quando ele chega.';
  return 'Não consegue se proteger bem do veneno.';
}

/** The panel about one cell. It follows the cell until it dies. */
export class Xray {
  private probe: Probe | null = null;
  private alive = false;
  private litFamily = false;
  private request = 0;
  private readonly panel = element('xray');

  constructor(
    private readonly sim: Simulation,
    private families: Families,
  ) {
    element('xray-close').onclick = () => this.close();
    element('xray-family').onclick = () => {
      this.litFamily = !this.litFamily;
      this.showFamilyButton();
    };
    this.panel.querySelector('details')?.addEventListener('toggle', () => this.drawBrain());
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

  reset(families: Families) {
    this.families = families;
    this.close();
  }

  close() {
    this.request++;
    this.probe = null;
    this.alive = false;
    this.litFamily = false;
    this.showFamilyButton();
    this.panel.hidden = true;
    element('readings').hidden = false;
  }

  async examine(x: number, y: number) {
    const request = ++this.request;
    const probe = await this.sim.probe(x, y);
    if (request !== this.request) return;
    const wasHidden = this.panel.hidden;
    this.panel.hidden = false;
    element('readings').hidden = true;
    if (wasHidden) this.panel.scrollIntoView({ block: 'nearest' });
    if (!probe) {
      element('xray-status').textContent = 'Não há célula viva nesse ponto. Aproxime a placa e clique em uma.';
      if (!this.probe) element('xray-body').hidden = true;
      return;
    }
    this.probe = probe;
    this.alive = true;
    this.show(probe);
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
    this.alive = false;
    element('xray-body').classList.add('dead');
    element('xray-status').textContent = 'Esta célula morreu. Os dados são da última leitura.';
  }

  private show(probe: Probe) {
    const { cell, place } = probe;
    const now = think(probe);
    const bar = (id: string, share: number) => {
      const node = element(id);
      node.style.setProperty('--share', percent.format(share).replace(/\s/g, ''));
      if (node.nextElementSibling) node.nextElementSibling.textContent = percent.format(share);
    };
    element('xray-status').textContent = '';
    element('xray-body').hidden = false;
    element('xray-body').classList.remove('dead');
    element('xray-id').textContent =
      `Família ${this.families.numberOf(cell.founder)}, geração ${number.format(cell.generation)}, idade ${cell.age} passos`;
    bar('xray-energy', cell.energy / MAX_ENERGY);
    bar('xray-tolerance', now.tolerance);
    element('xray-diet').style.setProperty('--share', `${Math.round((1 - now.diet) * 50)}%`);
    element('xray-verdict').textContent = verdict(probe);

    const situations: Place[] = [
      place,
      { ...place, poison: Math.max(place.poison, POISON) },
      { ...place, sugar: 0, waste: 0 },
    ];
    const thoughts = situations.map((situation) => think({ ...probe, place: situation }));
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
    if (this.probe) drawBrain(element<HTMLCanvasElement>('brain'), this.probe, think(this.probe));
  }

  private showFamilyButton() {
    const button = element('xray-family');
    button.setAttribute('aria-pressed', String(this.litFamily));
    button.textContent = this.litFamily ? 'Mostrar todas as famílias' : 'Acender a família dela';
  }
}
