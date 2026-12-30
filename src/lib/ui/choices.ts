// Segments select immediately. A menu waits for Enter or Space.
export function moveChoice(event: KeyboardEvent, direction: 'horizontal' | 'vertical') {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const current = event.currentTarget as HTMLButtonElement;
  const buttons = [...current.parentElement!.querySelectorAll('button:enabled')] as HTMLButtonElement[];
  const i = buttons.indexOf(current);
  const horizontal = direction === 'horizontal';
  let next: number;
  switch (event.key) {
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    case horizontal ? 'ArrowLeft' : 'ArrowUp': next = (i + buttons.length - 1) % buttons.length; break;
    case horizontal ? 'ArrowRight' : 'ArrowDown': next = (i + 1) % buttons.length; break;
    default: return;
  }
  event.preventDefault();
  buttons[next]?.focus();
  if (horizontal && i !== next) buttons[next]?.click();
}
