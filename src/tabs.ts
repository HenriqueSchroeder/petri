/** Arrow keys move between tabs, as in any desktop program. Returns a function that opens one by its id. */
export function setUpTabs(list: HTMLElement) {
  const tabs = [...list.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  const open = (id: string) => {
    for (const tab of tabs) {
      const chosen = tab.id === id;
      tab.setAttribute('aria-selected', String(chosen));
      tab.tabIndex = chosen ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
      if (panel) panel.hidden = !chosen;
      if (chosen) panel?.parentElement?.scrollTo(0, 0);
    }
  };
  for (const [i, tab] of tabs.entries()) {
    tab.onclick = () => open(tab.id);
    tab.onkeydown = ({ key }) => {
      const next = tabs.at((i + (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0)) % tabs.length);
      if (!next || next === tab) return;
      open(next.id);
      next.focus();
    };
  }
  open(tabs[0]?.id ?? '');
  return open;
}
