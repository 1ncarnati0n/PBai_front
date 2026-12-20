// Where the backend is and how to authenticate. Entered once in the browser,
// so one build works against Mac, WSL or an always-on server.
export type Connection = { baseUrl: string; token: string };

const KEY = 'pbai.connection';

export const DEFAULT_BASE_URL = 'http://127.0.0.1:8780';

/** Trims and validates a server URL; throws a Korean message for the form. */
export function normalizeBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('서버 주소 형식이 아닙니다. 예: http://127.0.0.1:8780');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('http 또는 https 주소만 쓸 수 있습니다.');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

export function loadConnection(): Connection | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Connection | null;
    return c?.baseUrl && c.token ? c : null;
  } catch {
    return null;
  }
}

export function saveConnection(c: Connection): void {
  localStorage.setItem(KEY, JSON.stringify(c));
}

export function clearConnection(): void {
  localStorage.removeItem(KEY);
}
