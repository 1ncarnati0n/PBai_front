// Where the backend is and how to authenticate. Entered once in the browser,
// so one build works against Mac, WSL or an always-on server.
export type Connection = { baseUrl: string; token: string };

const KEY = 'pbai.connection';

/**
 * The address offered on the connection screen: the backend's default port on
 * the host that served this page, so another device is not pointed at itself.
 */
export function defaultBaseUrl({ protocol, hostname }: Pick<Location, 'protocol' | 'hostname'>): string {
  // The backend listens on 127.0.0.1 only, which `localhost` may not resolve to.
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return 'http://127.0.0.1:8780';
  return `${protocol}//${hostname}:8780`;
}

/** The page's own origin when it also answers as the backend (one address for both), else null. */
export async function sameOriginApi(origin: string, get: typeof fetch = fetch): Promise<string | null> {
  try {
    // Without a token the backend answers 401 as JSON; a static host answers with the page or a 404.
    const r = await get(`${origin}/api/v1/health`);
    return r.status === 401 && r.headers.get('content-type')?.includes('json') ? origin : null;
  } catch {
    return null;
  }
}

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

/** Trims a pasted token; throws a Korean message when no HTTP header could carry it. */
export function normalizeToken(raw: string): string {
  const token = raw.trim();
  if (!/^[\x21-\x7e]+$/.test(token)) {
    throw new Error('토큰에는 영문 · 숫자 · 기호만 쓸 수 있습니다. 공백이나 한글이 섞이지 않았는지 확인하세요.');
  }
  return token;
}

/** Why a page made from this branch must not use that server, or ''. Only main and stage show the real account. */
export function refusal(source: string, branch: string): string {
  if (source !== 'live' || branch === 'main' || branch === 'stage') return '';
  return '작업 브랜치의 화면은 실계좌 서버에 연결하지 않습니다. 백엔드를 make dev PBAI_SOURCE=mock으로 다시 띄우세요.';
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
