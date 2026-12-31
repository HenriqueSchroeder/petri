import { element } from './dom';
import { number } from './format';
import { accept, type Dose, inOrder, isDose, MAX_DOSES, RULES, type Rule, type Setup, withDefaultRules } from './setup';

const EXAMPLE = Array.from({ length: 10 }, (_, i) => ({ step: 2000 + i * 200, dose: 0.12 }));
const plain = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 6 });

/** The rules for the next dish. Nothing here touches the dish on screen until the form is sent. */
export class SetupForm {
  private doses: Dose[] = [];
  private readonly rules = (Object.keys(RULES) as Rule[]).map((rule) => {
    const input = element<HTMLInputElement | HTMLSelectElement>(`rule-${rule}`);
    const help = element(`help-${rule}`);
    return { rule, input, help, hint: help.textContent };
  });

  constructor(
    private current: Setup,
    private readonly onStart: (setup: Setup) => void,
  ) {
    for (const { rule, input } of this.rules) {
      const { min, max, step } = RULES[rule];
      if (input instanceof HTMLInputElement) Object.assign(input, { min, max, step });
      input.oninput = () => this.check();
    }
    element<HTMLFormElement>('setup').onsubmit = (event) => {
      event.preventDefault();
      const draft = this.check();
      if (draft) this.onStart(draft);
      else this.rules.find(({ input }) => input.getAttribute('aria-invalid') === 'true')?.input.focus();
    };
    element('setup-undo').onclick = () => this.load(this.current);
    element('setup-default').onclick = () => {
      const { seed, size } = this.check() ?? this.current;
      this.load(withDefaultRules({ ...this.current, seed, size }));
    };
    element('dose-add').onclick = () => this.addDoses();
    element('dose-form').onkeydown = (event) => {
      if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
      event.preventDefault(); // Enter would start a new dish
      this.addDoses();
    };
    element('dose-example').onclick = () => {
      this.setDoses(
        EXAMPLE,
        'Dose de 0,12 a cada 200 passos, do passo 2.000 ao 3.800. No experimento a grade era 256.',
      );
    };
    element('dose-clear').onclick = () => this.setDoses([], 'Nenhuma dose agendada.');
    this.load(current);
  }

  /** Another dish began. Changes still waiting in the form keep waiting. */
  follow(setup: Setup) {
    const before = this.current;
    this.current = setup;
    for (const { rule, input } of this.rules) {
      if (input.value === String(before[rule])) input.value = String(setup[rule]);
    }
    if (JSON.stringify(this.doses) === JSON.stringify(before.doses)) this.doses = setup.doses;
    this.showDoses();
  }

  private load(setup: Setup) {
    for (const { rule, input } of this.rules) input.value = String(setup[rule]);
    this.setDoses(setup.doses, setup.doses.length === 0 ? 'Nenhuma dose agendada.' : '');
  }

  /** Shows what is wrong or different, and returns the setup when all of it is valid. */
  private check(): Setup | null {
    const draft = { ...this.current, doses: this.doses };
    let wrong = 0;
    let changes = JSON.stringify(this.doses) === JSON.stringify(this.current.doses) ? 0 : 1;
    for (const { rule, input, help, hint } of this.rules) {
      const value = input.value.trim() === '' ? null : accept(rule, Number(input.value));
      const { min, max, step } = RULES[rule];
      input.setAttribute('aria-invalid', String(value === null));
      help.textContent =
        value === null
          ? `Use um número${step >= 1 ? ' inteiro' : ''} de ${plain.format(min)} a ${plain.format(max)}.`
          : hint;
      if (value === null) wrong++;
      else draft[rule] = value;
      const changed = value !== this.current[rule];
      input.classList.toggle('changed', changed);
      if (changed) changes++;
    }
    element('setup-status').textContent =
      wrong > 0
        ? 'Corrija o valor marcado.'
        : changes === 0
          ? 'A placa atual já usa estas regras.'
          : `${changes} ${changes === 1 ? 'mudança espera' : 'mudanças esperam'} a próxima placa.`;
    element('apply').classList.toggle('pending', changes > 0);
    element('setup-undo').hidden = changes === 0;
    return wrong > 0 ? null : draft;
  }

  private addDoses() {
    const read = (id: string) => element<HTMLInputElement>(id).valueAsNumber;
    const [step, times, gap] = [read('dose-step'), read('dose-times'), read('dose-gap')];
    const dose = Number(read('dose-strength').toFixed(6));
    const status = element('dose-status');
    if (!Number.isInteger(times) || times < 1 || (times > 1 && !(Number.isInteger(gap) && gap >= 1))) {
      status.textContent = 'Confira quantas vezes e o intervalo: números inteiros, a partir de 1.';
      return;
    }
    if (this.doses.length + times > MAX_DOSES) {
      status.textContent = `Cabem até ${MAX_DOSES} doses. Já ${this.doses.length === 1 ? 'há 1' : `são ${this.doses.length}`}.`;
      return;
    }
    const added = Array.from({ length: times }, (_, i) => ({ step: step + (i === 0 ? 0 : i * gap), dose }));
    if (!added.every(isDose)) {
      status.textContent = 'Confira os números: passo inteiro de 0 a 9.999.999 e dose de 0,01 a 3.';
      return;
    }
    this.setDoses([...this.doses, ...added], times === 1 ? 'Dose agendada.' : `${times} doses agendadas.`);
  }

  private setDoses(doses: Dose[], message: string) {
    this.doses = inOrder(doses);
    element('dose-status').textContent = message;
    this.showDoses();
  }

  private showDoses() {
    element('dose-clear').hidden = this.doses.length === 0;
    element('doses').replaceChildren(
      ...this.doses.map((dose) => {
        const item = document.createElement('li');
        const [step, strength] = [document.createElement('span'), document.createElement('span')];
        step.textContent = `Passo ${number.format(dose.step)}`;
        strength.textContent = `dose ${plain.format(dose.dose)}`;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Remover';
        remove.setAttribute('aria-label', `Remover a dose do passo ${number.format(dose.step)}`);
        remove.onclick = () => {
          this.setDoses(
            this.doses.filter((other) => other !== dose),
            'Dose removida.',
          );
          element('dose-add').focus();
        };
        item.append(step, strength, remove);
        return item;
      }),
    );
    this.check();
  }
}
