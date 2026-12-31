import { tick } from 'svelte';

/** Runs an action whose button goes away meanwhile, then gives the lost focus to where work goes on. */
export async function keepFocus(root: ParentNode, action: unknown, ...places: string[]) {
  await action;
  await tick();
  if (document.activeElement && document.activeElement !== document.body) return;
  for (const place of places) {
    const el = root.querySelector<HTMLElement>(place);
    if (el) return el.focus();
  }
}

/** A button that is off while it works drops the focus. Gives it back once it is on again, unless the user went elsewhere. */
export function returnFocus() {
  let lost: HTMLElement | null = null;
  const watch = new MutationObserver((changes) => {
    for (const { target } of changes) {
      const el = target as HTMLElement;
      const focused = document.activeElement as HTMLElement;
      if (el.matches(':disabled')) {
        if (el.contains(focused)) lost = focused;
      } else if (lost && el.contains(lost)) {
        if (focused === document.body) lost.focus({ preventScroll: true });
        lost = null;
      }
    }
  });
  watch.observe(document.body, { subtree: true, attributeFilter: ['disabled'] });
  return () => watch.disconnect();
}
