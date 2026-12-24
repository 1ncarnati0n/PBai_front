export type Choice = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

// The same key and rule are in app.html, which sets the theme before the first paint.
const KEY = 'pbai.theme';
const system = matchMedia('(prefers-color-scheme: light)');

function saved(): Choice {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

let choice = $state<Choice>(saved());
let systemLight = $state(system.matches);
system.addEventListener('change', (e) => {
  systemLight = e.matches;
  apply();
});

const now = (): Theme => (choice === 'system' ? (systemLight ? 'light' : 'dark') : choice);
function apply() {
  document.documentElement.dataset.theme = now();
  document.documentElement.style.colorScheme = now();
}

export const theme = {
  get choice() {
    return choice;
  },
  set choice(next: Choice) {
    choice = next;
    if (next === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
    apply();
  },
  /** What is on the screen. */
  get now() {
    return now();
  }
};
