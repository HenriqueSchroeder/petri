export function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

/** Fills a fieldset with buttons where exactly one is pressed. Returns a function that picks one. */
export function choices<T>(id: string, options: [T, string][], initial: T, onPick: (value: T) => void) {
  const group = element(id);
  const buttons = options.map(([value, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => select(value);
    group.append(button);
    return { value, button };
  });
  function select(picked: T) {
    for (const { value, button } of buttons) button.setAttribute('aria-pressed', String(value === picked));
    onPick(picked);
  }
  select(initial);
  return select;
}
