import { type Place, type Probe, think } from './brain';
import { drawBrain } from './brain-chart';
import { element } from './dom';
import type { Families } from './families';
import type { Simulation } from './simulation';

const POISON = 0.6; // the same as poisoning the whole dish
const RESISTS = 0.6;
const REACTION = 0.2; // a smaller change is not worth calling a reaction
const MAX_ENERGY = 2;
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('pt-BR');

function dietName(diet: number): string {
  if (diet > 0.2) return 'Açúcar';
  if (diet < -0.2) return 'Restos';
  return 'Os dois';
}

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

/** The panel about one cell. It follows the cell until it dies. */
export class Xray {
  private probe: Probe | null = null;
  private alive = false;
  private litFamily = false;
  private shown = '';
  private request = 0;
  private readonly panel = element('xray');

  constructor(
    private readonly sim: Simulation,
    private families: Families,
    private readonly on: { close: () => void; lightFamily: () => void },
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
    this.dimFamily();
    this.panel.hidden = true;
    element('readings').hidden = false;
    this.on.close();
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
      element('xray-status').textContent = this.probe
        ? 'Não há célula viva nesse ponto. O painel ainda mostra a anterior.'
        : 'Não há célula viva nesse ponto. Aproxime a placa e clique em uma.';
      element('xray-body').hidden = !this.probe;
      return;
    }
    this.probe = probe;
    this.alive = true;
    element('xray-status').textContent = '';
    element('xray-body').hidden = false;
    element('xray-body').classList.remove('dead');
    this.show(probe);
    element('xray-announcement').textContent =
      `${element('xray-id').textContent}. ${element('xray-verdict').textContent}`;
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
      probe.neurons.length === 1 ? '1 neurônio no meio' : `${probe.neurons.length} neurônios no meio`;
    bar('xray-energy', cell.energy / MAX_ENERGY);
    bar('xray-tolerance', now.tolerance);
    element('xray-diet').style.setProperty('--share', `${Math.round((1 - now.diet) * 50)}%`);

    const situations: Place[] = [
      place,
      { ...place, poison: Math.max(place.poison, POISON) },
      { ...place, sugar: 0, waste: 0 },
    ];
    const thoughts = situations.map((situation) => think({ ...probe, place: situation }));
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
    if (this.probe) drawBrain(element<HTMLCanvasElement>('brain'), this.probe, think(this.probe));
  }

  private showFamilyButton() {
    const button = element('xray-family');
    button.setAttribute('aria-pressed', String(this.litFamily));
    button.textContent = this.litFamily ? 'Mostrar todas as famílias' : 'Acender a família dela';
  }
}
