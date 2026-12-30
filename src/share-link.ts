import { element } from './dom';
import { addressOf, type Page } from './options';
import { fits, type Run, repeatable } from './run';

/** Keeps the address bar and the link field pointing to the dish on screen. */
export class ShareLink {
  private readonly field = element<HTMLInputElement>('link');

  constructor() {
    element('copy-link').onclick = async () => {
      this.field.select();
      const copied = await navigator.clipboard.writeText(this.field.value).then(
        () => true,
        () => false,
      );
      element('link-note').textContent = copied ? 'Link copiado.' : 'O link está selecionado. Copie com Ctrl+C.';
    };
  }

  get address(): string {
    return this.field.value;
  }

  show(run: Run, page: Page) {
    const whole = repeatable(run);
    this.field.value = addressOf(location.href, fits(whole) ? whole : run.setup, page);
    history.replaceState(null, '', this.field.value);
    const notes = [
      run.poured.length > 0 &&
        fits(whole) &&
        'Leva também as doses que você soltou à mão, no passo de cada uma. Já o botão "Repetir esta" recomeça sem as doses soltas à mão.',
      run.brushed && 'Esta placa levou pinceladas, que não cabem no link: ele repete a placa sem elas.',
      !fits(whole) && 'Esta placa levou mais doses à mão do que o link comporta: ele repete a placa sem elas.',
    ].filter((note) => note !== false);
    element('link-note').textContent =
      notes.join(' ') || 'Leva a semente, as regras e as doses na placa inteira. Pinceladas não entram.';
  }
}
