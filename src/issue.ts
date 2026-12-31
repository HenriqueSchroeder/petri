const NEW_ISSUE = 'https://github.com/HenriqueSchroeder/petri/issues/new';
/** Browsers and GitHub refuse very long addresses. Accents take six characters each once encoded. */
export const MAX_ISSUE_URL = 8_000;
const MAX_TITLE = 70;

export type IssueKind = 'ideia' | 'resultado' | 'erro';

/** A GitHub page with the suggestion already typed, or null when it does not fit. Nothing is sent until the person publishes. */
export function issueUrl(kind: IssueKind, text: string, link: string | null): string | null {
  const firstLine = [...(text.trim().split('\n')[0] ?? '')];
  const title = firstLine.length > MAX_TITLE ? `${firstLine.slice(0, MAX_TITLE).join('')}…` : firstLine.join('');
  const body = link ? `${text.trim()}\n\nPlaca usada: ${link}` : text.trim();
  const url = `${NEW_ISSUE}?${new URLSearchParams({ title: `[${kind}] ${title}`, body })}`;
  return url.length > MAX_ISSUE_URL ? null : url;
}
