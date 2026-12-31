import { element } from './dom';
import { type IssueKind, issueUrl } from './issue';

const KINDS: IssueKind[] = ['ideia', 'resultado', 'erro'];

/** One form with two homes: a tab in the advanced level and a dialog in the simple one. */
export function setUpSuggestion(link: () => string) {
  const form = element<HTMLFormElement>('suggestion');
  const text = element<HTMLTextAreaElement>('suggestion-text');
  const error = element('suggestion-error');
  const dialog = element<HTMLDialogElement>('suggest-dialog');
  const parts = [...element('panel-suggest').children];
  const complain = (message: string) => {
    error.textContent = message;
    text.focus();
  };
  text.oninput = () => {
    error.textContent = '';
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    if (text.value.trim() === '') return complain('Escreva a sugestão antes de continuar.');
    const kind = KINDS.find((known) => known === new FormData(form).get('kind')) ?? 'ideia';
    const url = issueUrl(kind, text.value, element<HTMLInputElement>('suggestion-link').checked ? link() : null);
    if (!url) return complain('O texto ficou longo demais para abrir no GitHub. Encurte e tente de novo.');
    window.open(url, '_blank', 'noopener');
  };
  element('suggest').onclick = () => {
    dialog.append(...parts);
    dialog.showModal();
  };
  dialog.onclose = () => element('panel-suggest').append(...parts);
}
