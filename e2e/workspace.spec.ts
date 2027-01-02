import { expect, test, type Locator, type Page } from '@playwright/test';
import { E2E_TOKEN } from '../playwright.config';

async function connect(page: Page, token: string) {
  await page.goto('/');
  await page.getByLabel('서버 주소').fill('http://127.0.0.1:18780');
  await page.getByLabel(/API 토큰/).fill(token);
  await page.getByRole('button', { name: '연결' }).click();
}

// The saved layout may already show the panel. A second click would close it.
async function openPanel(page: Page, name: string) {
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const button = page.getByRole('navigation', { name: '패널 열기' }).getByRole('button', { name, exact: true });
  if (!(await button.getAttribute('aria-current'))) await button.click();
  await expect(button).toHaveAttribute('aria-current', 'true');
}

async function closePanel(page: Page, name: string) {
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const button = page.getByRole('navigation', { name: '패널 열기' }).getByRole('button', { name, exact: true });
  if (await button.getAttribute('aria-current')) await button.click();
  await expect(button).not.toHaveAttribute('aria-current');
}

async function pickOption(trigger: Locator, label: string) {
  await trigger.click();
  const menu = trigger.page().locator('[popover]:popover-open');
  await menu.getByRole('button', { name: label, exact: true }).click();
  await expect(menu).toHaveCount(0);
}

async function openClient(page: Page, tab: string) {
  await page.getByRole('button', { name: '클라이언트 관리' }).click();
  await page.getByRole('group', { name: '클라이언트 정보' }).getByRole('button', { name: tab }).click();
}

const layoutSaved = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/api/v1/workspaces/default') && r.ok());

test('a wrong token is refused with a clear message', async ({ page }) => {
  await connect(page, 'wrong');
  await expect(page.getByRole('alert')).toHaveText('토큰이 맞지 않습니다.');
});

// Runs first: the backend's database is new, and every later test expects saved principles.
test('the first run asks for the principles, computes the cap, and keeps every version', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  const cap = page.getByTestId('risk-cap');
  await expect(cap).toHaveText('입력 필요');
  await expect(page.getByTestId('workspace')).toHaveCount(0);
  await expect(page.getByLabel('가정하는 급락률')).toHaveValue('50');
  await expect(page.getByLabel('비상금')).toHaveValue('3');
  await expect(page.getByRole('button', { name: '나중에 하기' })).toBeVisible();

  // The agreed example: 50M won, 20M set aside, 10M bearable, 50% crash.
  await page.getByLabel('월 필수 생활비').fill('5000000');
  await expect(page.getByText('500만 원')).toBeVisible();
  await page.getByLabel('3년 안에 쓸 돈').fill('5000000');
  await page.getByLabel('감당할 손실액').fill('10000000');
  for (const kind of ['isa', 'pension_savings', 'irp']) await page.getByTestId(`account-${kind}`).getByRole('button', { name: '없음' }).click();
  await expect(page.getByTestId('cap-reasons')).toHaveText(/은행 예금 등/);
  const bank = page.getByTestId('account-other');
  await bank.getByRole('button', { name: '있음' }).click();
  await bank.getByLabel('총액').fill('11,116,900'); // 38,883,100 in the mock account
  await bank.getByLabel('그중 위험자산').fill('0');
  await expect(cap).toHaveText('40.00%');
  await expect(page.getByText('금융자산 50,000,000원 가운데 20,000,000원까지')).toBeVisible();
  await expect(bank.getByLabel('기준일')).not.toHaveValue('');
  // A field that cannot be read is said so, and no stale cap is left standing.
  await page.getByLabel('감당할 손실액').fill('천만');
  await expect(cap).toHaveText('계산 못 함');
  await page.getByLabel('감당할 손실액').fill('10000000');
  await expect(cap).toHaveText('40.00%');
  await page.screenshot({ path: 'test-results/principles.png' });
  await page.getByRole('button', { name: '저장하고 시작' }).click();
  await expect(page.getByTestId('layout-status')).toHaveText('기본 레이아웃');
  await expect(page.getByTestId('today')).toBeVisible();

  // Not asked again; client management holds what was saved.
  await page.reload();
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await openClient(page, '투자 원칙');
  await expect(cap).toHaveText('40.00%');
  await expect(page.getByLabel('감당할 손실액')).toHaveValue('10,000,000');
  const form = page.getByTestId('principles');
  const save = form.getByRole('button', { name: '저장', exact: true });
  await expect(save).toBeDisabled();

  // Raising the cap asks first.
  await page.getByLabel('감당할 손실액').fill('12000000');
  await save.click();
  await expect(page.getByRole('alert').filter({ hasText: '40%에서 48%로 올라갑니다' })).toBeVisible();
  await page.getByRole('button', { name: '확인했고 저장' }).click();
  await expect(page.getByTestId('client-note')).toHaveText('투자 원칙을 저장했습니다');
  await expect(cap).toHaveText('48.00%');
  await page.getByText('바꾼 이력 2건').click();
  await expect(form.getByRole('row').nth(1)).toContainText('12,000,000원');
  await expect(form.getByRole('row').nth(2)).toContainText('10,000,000원');
  const read = page.waitForRequest((r) => r.url().endsWith('/analytics/latest'));
  await page.getByTestId('client-page').getByRole('button', { name: '닫기' }).click();
  await read; // the panels under it show what follows from the cap
  await expect(page.getByTestId('client-page')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '클라이언트 관리' })).toBeFocused();
  await expect(page.getByTestId('workspace')).toBeVisible();
});

test('user information can be edited in client management, and typed values survive a change of tab', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openClient(page, '유저 정보');
  const form = page.getByTestId('profile');
  const save = form.getByRole('button', { name: '저장' });
  await expect(save).toBeDisabled();
  await form.getByLabel('이름').fill('민지');
  await page.getByLabel('출생연도').fill('90');
  await expect(form.getByText('네 자리 숫자로')).toBeVisible();
  await expect(save).toBeDisabled();
  await page.getByLabel('출생연도').fill('1990');
  await form.getByRole('button', { name: '5,500만 원 이하' }).click();

  const tabs = page.getByRole('group', { name: '클라이언트 정보' });
  await tabs.getByRole('button', { name: '투자 원칙' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole('button', { name: '고친 것 버리고 닫기' })).toBeVisible();
  await tabs.getByRole('button', { name: '유저 정보' }).click();
  await expect(form.getByLabel('이름')).toHaveValue('민지');
  await save.click();
  await expect(form.getByText('2045년에 55세가 됩니다')).toBeVisible();
  await expect(form.getByText('세액공제율은 16.5%')).toBeVisible();
  await page.screenshot({ path: 'test-results/profile.png' });

  await page.reload();
  await openClient(page, '유저 정보');
  await expect(page.getByRole('heading', { name: '클라이언트 관리 · 민지' })).toBeVisible();
  await expect(page.getByLabel('출생연도')).toHaveValue('1990');
  // An answer can be taken back.
  await page.getByLabel('출생연도').fill('');
  await save.click();
  await expect(page.getByTestId('client-note')).toHaveText('유저 정보를 저장했습니다');
  await expect(form.getByText('55세가 됩니다')).toHaveCount(0);
});

test('disconnecting asks first, because the token has to be fetched again', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  const leave = page.getByRole('button', { name: '연결 해제', exact: true });
  const ask = page.getByRole('dialog', { name: '연결 해제' });
  await leave.click();
  await expect(ask.getByRole('button', { name: '취소' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(ask).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('source')).toHaveText('MOCK');
  await leave.click();
  await ask.getByRole('button', { name: '지우고 연결 해제' }).click();
  await expect(page.getByLabel(/API 토큰/)).toHaveValue('');
});

// `pnpm dev` serves the API on the page's own address, for embedded browsers that refuse a second port.
test('a saved server that is blocked gives way to the address of the page, but one elsewhere does not', async ({ page, baseURL }) => {
  await page.route(/^http:\/\/(127\.0\.0\.1|other\.example):8780\//, (route) => route.abort());
  await page.route(`${baseURL}/api/**`, (route) => route.continue({ url: route.request().url().replace(baseURL!, 'http://127.0.0.1:18780') }));
  const reopen = async (server: string) => {
    await page.evaluate((c) => localStorage.setItem('pbai.connection', JSON.stringify(c)), { baseUrl: server, token: E2E_TOKEN });
    await page.reload();
  };
  await page.goto('/');
  await reopen('http://other.example:8780');
  await expect(page.getByRole('alert')).toContainText('http://other.example:8780에 연결할 수 없습니다');
  await reopen('http://127.0.0.1:8780');
  await expect(page.getByTestId('source')).toHaveText('MOCK');
});

test('the layout is saved to the backend and restored after a reload', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('source')).toHaveText('MOCK');
  const tab = (name: string) => page.locator('.dv-tab', { hasText: name });
  for (const name of ['관심종목', '차트', '보유']) await expect(tab(name)).toBeVisible();
  const header = page.getByRole('banner');
  await expect(header.getByRole('tablist')).toHaveCount(2);
  await expect(page.getByTestId('workspace').getByRole('tablist')).toHaveCount(0);
  await expect(header.getByRole('tab', { name: /보유/ })).toBeVisible();
  // Both groups share the same header row.
  const [left, right] = [await tab('관심종목').boundingBox(), await tab('차트').boundingBox()];
  expect(right!.x).toBeGreaterThan(left!.x + 100);
  expect(right!.y).toBe(left!.y);
  // Center the combined strip on the viewport, even with unequal header controls.
  for (const width of [1840, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(() => header.getByRole('tablist').evaluateAll((lists) => {
      const start = lists[0]!.getBoundingClientRect().left;
      const end = lists.at(-1)!.getBoundingClientRect().right;
      return Math.abs((start + end - innerWidth) / 2);
    })).toBeLessThan(2);
  }

  // Not just any save: the default layout is saved too, moments after it appears.
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/api/v1/workspaces/default') && !!r.request().postData()?.includes('"activeView":"holdings"'));
  await tab('보유').click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByTestId('layout-status')).toHaveText('레이아웃 저장됨');

  await page.reload(); // the saved connection reconnects; the layout comes from the server
  await expect(page.getByTestId('layout-status')).toHaveText('레이아웃 복원됨');
  await expect(tab('보유')).toHaveClass(/dv-active-tab/);
  // The holdings panel shows the mock portfolio as the backend computed it, formatted only.
  await expect(page.getByTestId('total-krw')).toHaveText('38,883,100원');
  await expect(page.getByTestId('usd-exposure')).toHaveText('달러 70.58% · 원화 29.42%');
  await expect(page.getByTestId('market-exposure')).toHaveText('83.08%'); // nothing leveraged: just what is invested
  await expect(page.getByRole('cell', { name: /Vanguard S&P 500 ETF/ })).toBeVisible();
  // A new read stores a new snapshot; the numbers are the same mock account.
  const captured = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/snapshots'));
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  expect((await captured).status()).toBe(201);
  await expect(page.getByRole('button', { name: '계좌 새로 받기' })).toBeFocused(); // though it was off meanwhile
  await expect(page.getByTestId('total-krw')).toHaveText('38,883,100원');
  await page.screenshot({ path: 'test-results/workspace.png' });
});

test('a layout the server never got is not called saved', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  const status = page.getByTestId('layout-status');
  await expect(status).toHaveText(/레이아웃/);
  const toggle = () => page.getByRole('navigation', { name: '패널 열기' }).getByRole('button', { name: '배우기', exact: true }).click();
  const layout = '**/api/v1/workspaces/default';

  await page.route(layout, (route) => route.abort()); // nothing answers
  await toggle();
  await expect(status).toHaveText('레이아웃 저장 실패: 서버에 연결할 수 없습니다.');
  await expect(status.getByRole('alert')).toBeVisible();
  await page.unroute(layout);
  // What `pnpm dev` answers once the backend behind it is gone: an error without a word.
  await page.route(layout, (route) => route.fulfill({ status: 502, body: '', headers: { 'access-control-allow-origin': '*' } }));
  await toggle();
  await expect(status).toHaveText('레이아웃 저장 실패: 서버가 502로 응답했습니다.');

  await page.unroute(layout);
  await toggle();
  await toggle(); // as it was, for the tests below
  await expect(status).toHaveText('레이아웃 저장됨');
});

// Acceptance case A of ARCHITECTURE §9-2, on screen. Stays in this file and runs
// after the test above: manual classifications are global to the one backend.
test('an assumption changes only the preview; saving it changes the record until the rules take over again', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: '분류 바꿔 보기' }).click();

  const row = page.getByTestId('classify-360750');
  const select = row.getByRole('button', { name: / 분류:/ });
  const recorded = page.getByTestId('recorded-usd');
  await expect(recorded).toHaveText('70.58%');
  await expect(row.getByTestId('basis')).toHaveText('규칙');

  // Assume: both figures side by side, total and quantity untouched.
  await pickOption(select, '국내 상장 해외 ETF · 환헤지');
  await expect(page.getByTestId('assumed-usd')).toHaveText('53.59%');
  await expect(recorded).toHaveText('70.58%');
  await expect(page.getByTestId('assumed-total')).toHaveText('38,883,100원');
  await expect(row.getByTestId('qty')).toHaveText('320');
  await expect(row.getByTestId('basis')).toHaveText('가정');
  await page.screenshot({ path: 'test-results/classification.png' });

  // Cancel: back to the record.
  await row.getByRole('button', { name: /가정 취소/ }).click();
  await expect(page.getByTestId('assumed-usd')).toHaveCount(0);
  await expect(row.getByTestId('basis')).toHaveText('규칙');

  // Save: the same snapshot is read again, no new one is captured, and the holdings panel agrees.
  let captures = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/snapshots')) captures++;
  });
  await pickOption(select, '국내 상장 해외 ETF · 환헤지');
  await row.getByRole('button', { name: /분류 저장/ }).click();
  await expect(recorded).toHaveText('53.59%');
  await expect(row.getByTestId('basis')).toHaveText('수동');
  await expect(page.getByTestId('assumed')).toHaveCount(0);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await expect(page.getByTestId('usd-exposure')).toHaveText('달러 53.59% · 원화 46.41%');

  // A saved classification survives a reload; removing it (204) hands back to the rules.
  await page.waitForTimeout(600); // let the previous tab click's debounced save (500ms) go first
  const saved = layoutSaved(page);
  await page.getByRole('button', { name: '분류 바꿔 보기' }).click();
  await saved;
  await page.reload();
  await expect(recorded).toHaveText('53.59%');
  await row.getByRole('button', { name: /규칙으로 되돌리기/ }).click();
  await expect(recorded).toHaveText('70.58%');
  await expect(row.getByTestId('basis')).toHaveText('규칙');
  await expect(page.locator('p[role=alert]')).toHaveCount(0); // the dock keeps an empty alert region outside the panels
  expect(captures).toBe(0);

  // A new snapshot while an assumption is pending: the record stays the record.
  await pickOption(select, '국내 상장 해외 ETF · 환헤지');
  await expect(page.getByTestId('assumed-usd')).toHaveText('53.59%');
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  const captured = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/snapshots'));
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  expect((await captured).status()).toBe(201);
  await expect(page.getByTestId('usd-exposure')).toHaveText('달러 70.58% · 원화 29.42%');
  await page.getByRole('button', { name: '분류 바꿔 보기' }).click();
  await expect(recorded).toHaveText('70.58%');
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('a restored layout without the panel can still open it', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  const tab = page.locator('.dv-tab', { hasText: '분류 · 가정' });
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await tab.click(); // only the front tab shows its close button
  // Not just any save: restoring a layout saves it once more, and that one still has the panel.
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.ok() && !r.request().postDataJSON().layout.panels.classification);
  await tab.locator('.dv-default-tab-action').click();
  await saved;
  await page.reload();
  await expect(page.getByTestId('layout-status')).toHaveText('레이아웃 복원됨');
  await expect(tab).toHaveCount(0);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: '분류 바꿔 보기' }).click();
  await expect(tab).toHaveClass(/dv-active-tab/);
  await expect(page.getByTestId('recorded-usd')).toHaveText('70.58%');
});

test('a closed panel comes back from the side buttons, and a reload keeps the widths', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const tab = page.locator('.dv-tab', { hasText: '관심종목' });
  const side = page.getByRole('navigation', { name: '패널 열기' }).getByRole('button', { name: '관심종목' });
  const groupWidth = async () => (await page.locator('.dv-groupview', { has: page.getByRole('search') }).boundingBox())!.width;
  await expect(side).toHaveAttribute('aria-current', 'true');
  const tip = page.getByRole('tooltip');
  await expect(side).toHaveText('');
  await side.hover();
  await expect(tip).toHaveText('관심종목');
  await tab.hover();
  await expect(tip).toBeHidden();
  await side.focus();
  await page.keyboard.press('Tab');
  await expect(tip).toHaveText('차트');
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await tab.locator('.dv-default-tab-action').click();
  await expect(tab).toHaveCount(0);
  await expect(side).not.toHaveAttribute('aria-current', 'true');
  const saved = layoutSaved(page);
  await side.click();
  await expect(tab).toBeVisible();
  await expect(side).toHaveAttribute('aria-current', 'true');
  await saved;
  const width = await groupWidth();
  expect(width).toBeLessThan(400);
  await side.click();
  await expect(tab).toHaveCount(0);
  await expect(side).not.toHaveAttribute('aria-current', 'true');
  await side.click();
  await expect(side).toHaveAttribute('aria-current', 'true');
  await expect(tab).toBeVisible();
  expect(await groupWidth()).toBe(width);
  for (let i = 0; i < 3; i++) {
    const again = layoutSaved(page).catch(() => {}); // restoring may save too
    await page.reload();
    await expect(tab).toBeVisible();
    await Promise.race([again, page.waitForTimeout(900)]);
  }
  expect(Math.abs((await groupWidth()) - width)).toBeLessThan(1);
});

// Count the price colours on the canvas, including after a change of theme or style.
const DARK = [0xf87171, 0x60a5fa];
const LIGHT = [0xdc2626, 0x2563eb];
const painted = (page: Page, colors = DARK) =>
  page.getByTestId('chart').evaluate((el, colors) => {
    const counts = colors.map(() => 0);
    for (const c of el.querySelectorAll('canvas')) {
      if (!c.width || !c.height) continue;
      const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < px.length; i += 4) {
        const rgb = (px[i]! << 16) | (px[i + 1]! << 8) | px[i + 2]!;
        const at = colors.indexOf(rgb);
        if (at >= 0 && px[i + 3] === 255) counts[at]!++;
      }
    }
    return counts.every((count) => count > 200);
  }, colors);

/** How many pixels are drawn in a colour, written with how opaque it is: bars of a volume are translucent, candles are not. */
const inked = (part: Locator, color: string) =>
  part.locator('canvas').evaluateAll((canvases, color) => {
    const want = [1, 3, 5, 7].map((i) => parseInt(color.slice(i, i + 2), 16));
    let count = 0;
    for (const c of canvases as HTMLCanvasElement[]) {
      if (!c.width || !c.height) continue;
      const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < px.length; i += 4) if (want.every((v, j) => Math.abs(v - px[i + j]!) < 4)) count++;
    }
    return count;
  }, color);

test('a holding opens its daily chart, which survives a reload', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const tab = (name: string) => page.locator('.dv-tab', { hasText: name });
  const posts: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST') posts.push(new URL(r.url()).pathname);
  });
  await tab('보유').click();
  await page.getByRole('button', { name: 'KODEX 미국나스닥100(H)' }).click();
  await expect(tab('차트')).toHaveClass(/dv-active-tab/);
  await expect(page.getByTestId('chart-title')).toContainText('KODEX 미국나스닥100(H)');
  await expect(page.getByTestId('chart-close')).toHaveText('16,100');
  await expect(page.getByTestId('chart-change')).toHaveText(/^[+-]?[\d,]+ \([+-]?\d+\.\d\d%\)$/);
  await expect(page.getByTestId('chart-change').locator('span')).toHaveClass(/text-(up|down)/);
  await expect(page.getByTestId('study-sma:120')).toContainText('자료가 모자랍니다'); // 90 bars: the long average stays unknown, not 0
  await expect(page.getByRole('link', { name: /TradingView Lightweight Charts/ })).toBeVisible();
  expect(posts).toEqual(['/api/v1/charts/KR/379810/bar-sets']); // first view downloads once

  await expect.poll(() => painted(page)).toBe(true);

  // Keyboard reaches every bar the mouse can.
  const date = page.getByTestId('chart-date');
  const last = await date.textContent();
  await page.getByTestId('chart').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(date).not.toHaveText(last!);
  await page.keyboard.press('End');
  await expect(date).toHaveText(last!);
  await page.screenshot({ path: 'test-results/chart-short.png' });

  await tab('보유').click();
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  await page.mouse.move(5, 5); // left where it clicked, the mouse would read the bar under it
  await expect(page.getByTestId('chart-close')).toHaveText('542.50');
  await expect(page.getByTestId('study-sma:120')).toHaveText(/MA 120\s+\d/);
  await expect(page.getByTestId('average-price')).toHaveText('480.00'); // held, so its cost is on the chart
  await expect.poll(() => painted(page)).toBe(true);
  await page.mouse.move(700, 300);
  await page.screenshot({ path: 'test-results/chart.png' });

  await page.waitForTimeout(700); // the debounced layout save (500ms)
  await expect(page.getByTestId('layout-status')).toHaveText('레이아웃 저장됨');
  posts.length = 0;
  await page.reload();
  await expect(page.getByTestId('chart-title')).toContainText('Vanguard S&P 500 ETF');
  await expect(page.getByTestId('chart-close')).toHaveText('542.50');
  await expect.poll(() => painted(page)).toBe(true);
  await page.screenshot({ path: 'test-results/chart-restored.png' });
  expect(posts).toEqual([]); // stored bars; the provider is not asked again
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('price styles keep the range and studies, and the layout remembers the choice', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  const menu = page.getByRole('button', { name: /^차트 유형:/ });
  const styles = page.getByRole('group', { name: '차트 유형' });
  const span = page.getByRole('button', { name: '3개월' });
  await span.click();
  await menu.click();
  await page.screenshot({ path: 'test-results/chart-menu.png' });
  const current = styles.getByRole('button', { pressed: true });
  await expect(current).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(styles.getByRole('button', { name: /^채운 캔들/ })).toBeFocused();
  await expect(menu).toHaveText('캔들');
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  const choose = async (name: string) => {
    await menu.click();
    await styles.getByRole('button', { name: new RegExp('^' + name) }).click();
    await expect(menu).toHaveText(name);
    await expect(styles).toBeHidden();
  };
  for (const [name, file] of [['OHLC 바', 'bar'], ['종가 선', 'line'], ['계단선', 'step'], ['종가 영역', 'area'], ['채운 캔들', 'solid']] as const) {
    await choose(name);
    await expect.poll(() => painted(page, file === 'bar' || file === 'solid' ? DARK : [0xe1e1e1])).toBe(true);
    await expect(span).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('study-sma:20')).toBeVisible();
    await page.screenshot({ path: `test-results/chart-${file}.png` });
  }
  const palette = page.getByRole('button', { name: /^상승·하락 색상:/ });
  const us = page.getByRole('button', { name: /^미국식/ });
  const bounds = await page.getByTestId('chart').boundingBox();
  await palette.click();
  expect(await page.getByTestId('chart').boundingBox()).toEqual(bounds);
  await us.click();
  await expect.poll(() => painted(page, [0x34d399, 0xf87171])).toBe(true);
  await page.screenshot({ path: 'test-results/chart-us.png' });
  const kept = page.waitForResponse((r) => r.request().method() === 'PUT' && r.ok() && r.request().postDataJSON().layout?.panels?.chart?.params?.settings?.style === 'heikin');
  await choose('하이킨아시');
  await expect(page.getByTestId('heikin-values')).toBeVisible();
  await expect(page.getByTestId('chart-close')).toHaveText('542.50');
  await expect(span).toHaveAttribute('aria-pressed', 'true');
  await kept;
  await page.screenshot({ path: 'test-results/chart-heikin.png' });
  const chart = page.getByTestId('chart');
  const info = page.getByRole('button', { name: '차트 정보' });
  const canvas = await chart.boundingBox();
  expect((await info.boundingBox())!.y).toBeGreaterThan(canvas!.y);
  await info.click();
  await expect(page.getByTestId('chart-values')).toBeHidden();
  expect(await chart.boundingBox()).toEqual(canvas);
  await info.click();
  await expect(page.getByTestId('chart-values')).toBeVisible();
  await page.reload();
  await expect(menu).toHaveText('하이킨아시');
  await expect(palette).toHaveText('미국식');
  await palette.click();
  await expect(us).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  const ha = page.getByTestId('heikin-values');
  const latest = await ha.innerText();
  await page.getByTestId('chart').press('ArrowLeft');
  await expect(page.getByTestId('chart-close')).not.toHaveText('542.50');
  await expect(ha).not.toHaveText(latest);
  await expect(page.getByTestId('chart-latest')).toContainText('542.50달러');
  await palette.click();
  await page.getByRole('button', { name: /^한국식/ }).click();
  const saved = layoutSaved(page);
  await choose('캔들');
  await expect(ha).toHaveCount(0);
  await expect.poll(() => painted(page)).toBe(true);
  await saved;
});

test('zooming out fetches older history without jumping back to today', async ({ page }) => {
  const opened = page.waitForResponse((r) => r.url().includes('/charts/US/VOO/latest') && r.ok());
  await connect(page, E2E_TOKEN);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  const response = await opened;
  const initial = await response.json();
  expect(initial.bars.length).toBe(+new URL(response.url()).searchParams.get('limit')!);
  expect(initial.bars.length).toBeGreaterThan(130);
  expect(initial.bars.length).toBeLessThan(250);
  expect(initial.totalBars).toBe(1000);
  const start = page.getByTestId('history-start');
  const chart = page.getByTestId('chart');
  await expect(start).toContainText(initial.bars[0].date);
  const posts: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/bar-sets')) posts.push(new URL(r.url()).searchParams.get('depth')!);
  });
  const spans = page.getByRole('group', { name: '보이는 기간' });
  const earlier = page.waitForResponse((r) => r.url().includes('/bar-sets/' + initial.barSetId + '/chart'));
  await spans.getByRole('button', { name: '1년' }).click();
  const pageResponse = await earlier;
  const chunk = await pageResponse.json();
  expect(+new URL(pageResponse.url()).searchParams.get('skip')!).toBe(initial.bars.length);
  expect(chunk.bars.length + initial.bars.length).toBe(282);
  expect(chunk.bars.at(-1).date < initial.bars[0].date).toBe(true);
  await expect(start).toContainText(chunk.bars[0].date);
  await expect(spans.getByRole('button', { name: '1년' })).toHaveAttribute('aria-pressed', 'true');
  const all = spans.getByRole('button', { name: '전체' });
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  const first = initial.firstDate;
  await expect(start).toContainText(first);
  await chart.hover();
  await page.mouse.wheel(0, 400);
  await expect(start).not.toContainText(first);
  expect((await start.innerText()).slice(0, 10) < first).toBe(true);
  expect(posts).toEqual(['2']);
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + 12, box.y + 80);
  await expect.poll(async () => (await page.getByTestId('chart-date').innerText()) < first).toBe(true);
  await page.screenshot({ path: 'test-results/chart-history.png' });
});

test('a span chosen while older bars are on their way shows all of it once they are here', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  const start = page.getByTestId('history-start');
  await expect(start).toContainText('봉');
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let dates: string[] = [];
  await page.route('**/bar-sets/*/chart*', async (route) => {
    const response = await route.fetch();
    dates = (await response.json()).bars.map((b: { date: string }) => b.date);
    await held;
    await route.fulfill({ response });
  });
  const spans = page.getByRole('group', { name: '보이는 기간' });
  await spans.getByRole('button', { name: '전체' }).click();
  await spans.getByRole('button', { name: '1년' }).click();
  const before = Number((await start.innerText()).match(/(\d+)봉/)![1]);
  release();
  await expect(start).not.toContainText(before + '봉');
  await expect(start).toContainText(dates[0]!);
  await expect(spans.getByRole('button', { name: '1년' })).toHaveAttribute('aria-pressed', 'true');
  // At the left edge is a day of about 250 bars back, not where the bars began before.
  const box = (await page.getByTestId('chart').boundingBox())!;
  const at = async () => {
    await page.mouse.move(box.x + 40, box.y + 80);
    await page.mouse.move(box.x + 6, box.y + 80);
    return dates.length + before - dates.indexOf(await page.getByTestId('chart-date').innerText());
  };
  await expect.poll(async () => Math.abs((await at()) - 250) < 8).toBe(true);
});

test('the theme follows the system until one is chosen, and the chart follows with it', async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const sidebar = page.getByRole('navigation', { name: '패널 열기' });
  await page.emulateMedia({ colorScheme: 'light' });
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await expect.poll(background).toBe('rgb(245, 245, 245)');
  await expect(sidebar).toHaveCSS('background-color', await background());
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await expect(page.getByTestId('total-krw')).toBeVisible();
  await page.screenshot({ path: 'test-results/light-holdings.png' });
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  await expect.poll(() => painted(page, LIGHT)).toBe(true);
  const panel = page.locator('.chart-panel');
  await expect(panel).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.screenshot({ path: 'test-results/light-chart.png' });

  await page.emulateMedia({ colorScheme: 'dark' }); // the system changes while the page is open
  await expect(panel).toHaveCSS('background-color', 'rgb(25, 25, 25)');
  await expect.poll(background).toBe('rgb(16, 16, 16)');
  await expect(sidebar).toHaveCSS('background-color', await background());
  await expect.poll(() => painted(page)).toBe(true);

  await page.getByRole('button', { name: '시스템 설정 따르기' }).press('ArrowRight');
  await expect(page.getByRole('button', { name: '라이트 모드' })).toBeFocused();
  await expect.poll(background).toBe('rgb(245, 245, 245)');
  await page.reload(); // a choice outlives the page, whatever the system says
  await expect(page.getByRole('button', { name: '라이트 모드' })).toHaveAttribute('aria-pressed', 'true');
  expect(await background()).toBe('rgb(245, 245, 245)');
  await page.getByRole('button', { name: '시스템 설정 따르기' }).click();
  await expect.poll(background).toBe('rgb(16, 16, 16)');
});

test('a phone shows one panel at a time and restores the split when widened', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  const nav = page.getByRole('navigation', { name: '패널 열기' });
  const open = (name: string) => nav.getByRole('button', { name, exact: true }).click();
  const search = page.getByLabel('종목 검색');
  const chart = page.getByTestId('chart');
  await expect(search).toBeVisible();
  await page.setViewportSize({ width: 390, height: 820 });
  await open('관심종목');
  await expect(page.getByRole('banner').getByRole('tablist')).toHaveCount(0);
  await expect(page.getByTestId('workspace').getByRole('tablist').first()).toBeAttached();
  await expect.poll(() => page.getByRole('banner').evaluate((el) => el.clientHeight)).toBeLessThan(60);
  await expect(search).toBeVisible();
  await expect(chart).toBeHidden();
  await open('보유');
  await expect(search).toBeHidden();
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  await expect(page.getByTestId('chart-close')).toBeVisible();
  await expect.poll(() => chart.evaluate((el) => el.clientWidth)).toBeGreaterThan(360);
  await expect(nav.locator('[aria-current]')).toHaveAccessibleName('차트');
  await expect(page.getByRole('button', { name: '지표 값' })).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => painted(page)).toBe(true);
  const tools = page.getByRole('button', { name: '그리기', exact: true });
  const indicators = page.getByRole('button', { name: '지표', exact: true });
  const plot = (await chart.boundingBox())!;
  expect((await tools.boundingBox())!.y).toBeLessThan(plot.y);
  expect((await tools.boundingBox())!.y).toBe((await indicators.boundingBox())!.y);
  const toolbar = page.getByRole('toolbar', { name: '차트 도구' });
  await expect(toolbar).toHaveCSS('height', '32px');
  await page.screenshot({ path: 'test-results/chart-phone.png' });
  await indicators.click();
  const menu = page.getByRole('group', { name: '지표 도구' });
  await expect(menu).toBeVisible();
  const bounds = (await menu.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await menu.getByRole('button', { name: '단순이동평균', exact: true }).click();
  await menu.getByRole('button', { name: 'MA 60 선 설정' }).click();
  await expect(menu.getByRole('group', { name: 'MA 60 굵기' })).toBeInViewport();
  await page.screenshot({ path: 'test-results/chart-indicators-phone.png' });
  await menu.getByRole('button', { name: '지표 목록으로' }).click();
  await expect(menu.getByLabel('지표 찾기')).toBeVisible();
  await tools.click();
  await expect(menu).toBeHidden();
  await expect(page.getByRole('button', { name: '추세선 긋기' })).toBeVisible();
  expect(await chart.boundingBox()).toEqual(plot);
  await page.keyboard.press('Escape');
  await expect(tools).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 320, height: 740 });
  await expect.poll(() => toolbar.evaluate((el) => el.clientWidth)).toBeLessThan(320);
  await expect(toolbar).toHaveCSS('height', '32px');
  await tools.click();
  const drawing = page.getByRole('group', { name: '그리기 도구' });
  await expect(drawing).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: 'test-results/chart-drawing-phone.png' });
  await tools.click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(search).toBeVisible();
  await expect(chart).toBeVisible();
  await expect(page.getByRole('button', { name: '지표 값' })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('banner').getByRole('tablist')).toHaveCount(2);
  // Dockview restores the split asynchronously. Read both boxes after the resize.
  const periods = page.getByRole('group', { name: '보이는 기간' });
  await expect(async () => {
    const plot = (await chart.boundingBox())!;
    expect((await tools.boundingBox())!.y).toBeLessThan(plot.y);
    expect((await tools.boundingBox())!.x).toBeGreaterThan((await indicators.boundingBox())!.x);
    expect(plot.x).toBe((await toolbar.locator('..').boundingBox())!.x);
    expect((await periods.boundingBox())!.y).toBeGreaterThanOrEqual(plot.y + plot.height);
  }).toPass({ timeout: 5000 });
});

test('a security is found, watched, charted and removed', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const watched = page.getByRole('list', { name: '관심종목' }).getByRole('listitem');
  const found = page.getByRole('list', { name: '검색 결과' }).getByRole('listitem');
  const search = page.getByLabel('종목 검색');
  await expect(page.getByText('아직 관심종목이 없습니다.')).toBeVisible();
  await page.getByRole('button', { name: '관심종목 추가' }).click();
  await expect(search).toBeFocused();

  await search.fill('없는종목');
  await expect(page.getByTestId('search-status')).toHaveText('찾은 종목이 없습니다.');
  await page.getByRole('button', { name: '검색어 지우기' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await search.fill('005930');
  await expect(found).toHaveCount(1);
  await search.press('Enter');
  await expect(page.getByTestId('chart-title')).toContainText('삼성전자');
  await search.fill('naver');
  await expect(found).toContainText(['NAVER']);
  await expect(found).toHaveCount(1);
  const naverLogo = 'img[src="/logos/naver.png"]';
  await expect(found.locator(naverLogo)).toBeVisible();
  await page.getByRole('button', { name: 'NAVER 추가' }).click();
  await expect.poll(() => watched.locator(naverLogo).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(watched).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'NAVER 추가됨' })).toBeDisabled();
  await search.fill('s&p');
  await page.getByRole('button', { name: 'SPDR S&P 500 ETF 추가' }).click();
  await expect(watched).toHaveCount(2);

  // Prices come by themselves, for an item just added too.
  await expect(watched.first()).toContainText('212,500원');
  await expect(watched.first()).toContainText(/[+-][\d,]+ \([+-]\d+\.\d\d%\)/);
  await expect(watched.nth(1)).toContainText('590.20달러');
  await expect(watched.nth(1).locator('img')).toHaveAttribute('src', '/logos/ssga.gif');

  const help = page.getByText('단축키와 사용법');
  const shortcut = page.getByText('다른 패널에서 이동', { exact: false });
  await expect(shortcut).toBeHidden();
  await help.click();
  await expect(shortcut).toBeVisible();
  await help.click();

  // The quote and name open the same chart. The drag handle and heart are separate.
  await expect(watched.getByRole('button', { name: 'NAVER', exact: true })).toHaveAccessibleDescription(/035420.*212,500원/);
  await watched.first().getByText('212,500원', { exact: true }).click();
  await expect(page.getByTestId('chart-title')).toContainText('NAVER');
  await expect(page.locator('.dv-tab', { hasText: '차트' })).toHaveClass(/dv-active-tab/);
  await expect(watched.getByRole('button', { name: 'NAVER', exact: true })).toHaveAttribute('aria-current', 'true');
  await expect.poll(() => painted(page)).toBe(true);
  await page.screenshot({ path: 'test-results/watchlist.png' });

  await search.press('Escape');
  await expect(found).toHaveCount(0);
  await page.getByRole('button', { name: 'NAVER 빼기' }).press('Enter');
  await expect(watched).toHaveCount(1);
  await expect(page.getByRole('button', { name: '되돌리기' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(watched).toHaveCount(2);
  await expect(watched.getByRole('button', { name: 'NAVER', exact: true })).toBeFocused();

  await page.reload(); // the list lives on the server
  await expect(watched).toHaveCount(2);
  await expect(page.getByRole('button', { name: '되돌리기' })).toHaveCount(0);

  // The undone one is back in its place; the order can be changed by key or by drag, and stays.
  await expect(watched.first()).toContainText('NAVER');
  await page.getByRole('button', { name: /^NAVER 순서 바꾸기/ }).press('ArrowDown');
  await expect(watched.nth(1)).toContainText('NAVER');
  await expect(page.getByRole('button', { name: /^NAVER 순서 바꾸기/ })).toBeFocused();
  await page.getByRole('button', { name: /^NAVER 순서 바꾸기/ }).dragTo(watched.first());
  await expect(watched.first()).toContainText('NAVER');
  await page.getByRole('button', { name: /^SPDR S&P 500 ETF 순서 바꾸기/ }).press('ArrowUp');
  await expect(watched.first()).toContainText('SPDR');
  await page.reload();
  await expect(watched.first()).toContainText('SPDR');
  const sort = page.getByRole('button', { name: /^정렬:/ });
  const menu = page.getByRole('group', { name: '정렬', exact: true });
  const before = await watched.first().boundingBox();
  await sort.click();
  await expect(menu.getByRole('button', { name: '내 순서', pressed: true })).toBeFocused();
  expect(await watched.first().boundingBox()).toEqual(before);
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('button', { name: '이름순' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(sort).toBeFocused();
  await expect(watched.first()).toContainText('NAVER');
  await page.reload();
  await expect(sort).toHaveText('이름순');
  await sort.click();
  await expect(menu.getByRole('button', { name: '이름순', pressed: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(sort).toHaveText('이름순');
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('indicators are added, tuned, hidden and removed, on daily or weekly bars, and a reload keeps them', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  const study = (key: string) => page.getByTestId(`study-${key}`);
  const dialog = page.getByRole('dialog', { name: '지표' });
  await expect(study('sma:20')).toBeVisible();

  const indicators = page.getByRole('button', { name: '지표', exact: true });
  const menu = page.getByRole('group', { name: '지표 도구' });
  const initial = await page.getByTestId('chart').boundingBox();
  await indicators.click();
  await expect(dialog).toHaveCount(0);
  await expect(menu).toBeVisible();
  expect(await page.getByTestId('chart').boundingBox()).toEqual(initial);
  await page.screenshot({ path: 'test-results/chart-indicators.png' });
  const select = (name: string) => menu.getByRole('button', { name, exact: true }).click();
  const presets = menu.getByRole('button', { name: /^저장한 조합/ });
  const ma20 = menu.locator('[data-key="sma:20"]');
  await ma20.getByRole('button', { name: '단순이동평균 숨기기' }).click();
  await expect(study('sma:20')).toContainText('숨김');
  await ma20.getByRole('button', { name: '단순이동평균 보이기' }).click();
  await expect(study('sma:20')).not.toContainText('숨김');
  await select('기간 추가');
  await expect(menu.locator('[data-key="sma:21"] input')).toBeFocused();
  await select('MA 21 빼기');
  await select('MA 60 선 설정');
  const ma60 = menu.getByRole('group', { name: 'MA 60 색상', exact: true });
  const sky = ma60.getByRole('button', { name: '하늘' });
  const line60 = study('sma:60').locator('line');
  await expect(ma60.getByRole('button', { name: '초록' })).toHaveAttribute('aria-pressed', 'true');
  await sky.click();
  await expect(sky).toHaveAttribute('aria-pressed', 'true');
  await expect(line60).toHaveAttribute('stroke', '#0891b2');
  await expect(line60).toHaveAttribute('stroke-dasharray', '6 4');
  const width60 = menu.getByRole('group', { name: 'MA 60 굵기' });
  const dash60 = menu.getByRole('group', { name: 'MA 60 선 모양' });
  await width60.getByRole('button', { name: '2px' }).press('ArrowRight');
  await expect(line60).toHaveAttribute('stroke-width', '3');
  await dash60.getByRole('button', { name: '점선', exact: true }).click();
  await expect(line60).toHaveAttribute('stroke-dasharray', '2 2');
  await dash60.getByRole('button', { name: '실선' }).click();
  await expect(line60).toHaveAttribute('stroke-dasharray', '');
  await expect(study('sma:20').locator('line')).toHaveAttribute('stroke-width', '2');
  await expect(study('sma:20').locator('line')).toHaveAttribute('stroke', '#c98500');
  await menu.getByLabel('지표 찾기').fill('볼린저');
  await select('볼린저밴드 추가');
  await expect(menu).toBeVisible();
  await expect(study('bb:20:2')).toBeVisible();
  const tones = menu.getByRole('group', { name: 'BB 20, 2 색상' });
  const slate = tones.getByRole('button', { name: '슬레이트' });
  const sage = tones.getByRole('button', { name: '세이지' });
  await expect(slate).toHaveAttribute('aria-pressed', 'true');
  await slate.press('ArrowRight');
  await expect(sage).toHaveAttribute('aria-pressed', 'true');
  await expect(study('bb:20:2').locator('line').first()).toHaveAttribute('stroke', '#8db6a5');
  await menu.getByLabel('지표 찾기').fill('');
  for (const name of ['RSI', 'MACD', '일목균형표', '거래량 이동평균']) await menu.getByRole('button', { name: `${name} 추가`, exact: true }).click();
  await select('RSI');
  const period = menu.getByLabel('RSI 기간');
  await period.fill('9');
  await period.press('Enter');
  await expect(study('rsi:9')).toHaveText(/RSI 9\s+\d+\.\d\d/);
  await period.fill('0');
  await period.press('Enter');
  await expect(period).toHaveAttribute('aria-invalid', 'true');
  await expect(menu.getByRole('alert')).toContainText('1부터 400까지의 정수');
  await page.screenshot({ path: 'test-results/indicators.png' });
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(study('bb:20:2')).toHaveText(/상단\s+[\d.]+\s+중심\s+[\d.]+\s+하단\s+[\d.]+/);
  await expect(study('macd:12:26:9')).toHaveText(/차이.+MACD.+신호/s);
  // The bars above and below zero are in the colours of up and down, as its sample says.
  const [up, down] = ['#f87171', '#60a5fa'];
  await expect(study('macd:12:26:9').locator('rect').first()).toHaveAttribute('fill', up);
  await expect(study('macd:12:26:9').locator('rect').last()).toHaveAttribute('fill', down);
  const macd = page.getByTestId('chart').locator('table tr').nth(-2); // above the dates
  for (const color of [up, down]) await expect.poll(() => inked(macd, color + '88')).toBeGreaterThan(50);
  // Left alone, the chart draws nothing again.
  await page.mouse.move(5, 5);
  const redrawn = () => page.evaluate(async () => {
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    let count = 0;
    CanvasRenderingContext2D.prototype.clearRect = function (...box) {
      count++;
      clear.apply(this, box);
    };
    await new Promise((done) => setTimeout(done, 300));
    CanvasRenderingContext2D.prototype.clearRect = clear;
    return count;
  });
  await expect.poll(redrawn).toBe(0);

  await page.screenshot({ path: 'test-results/chart-studies.png' });
  // Each pane's name lies in its own pane, under the prices and the volume.
  const y = async (key: string) => (await study(key).boundingBox())!.y;
  const chart = (await page.getByTestId('chart').boundingBox())!;
  await expect.poll(async () => (await y('rsi:9')) > chart.y + chart.height * 0.4 && (await y('macd:12:26:9')) > (await y('rsi:9')) + 30).toBe(true);
  // On a small phone it has one line there, above the dates.
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(study('macd:12:26:9')).not.toHaveText(/차이/);
  const floor = async (part: Locator) => {
    const box = (await part.boundingBox())!;
    return box.y + box.height;
  };
  await expect.poll(async () => (await floor(macd)) - (await floor(study('macd:12:26:9').locator('..')))).toBeGreaterThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole('button', { name: '주', exact: true }).click();
  await expect(page.getByTestId('chart-title')).toContainText('주봉');
  const saved = layoutSaved(page);
  await page.getByRole('button', { name: '로그 눈금' }).click();
  await saved;
  await page.screenshot({ path: 'test-results/chart-weekly.png' });
  await page.reload();
  await expect(page.getByTestId('chart-title')).toContainText('주봉');
  await expect(page.getByRole('button', { name: '로그 눈금' })).toHaveAttribute('aria-pressed', 'true');
  await expect(study('rsi:9')).toHaveText(/RSI 9\s+\d/);

  await study('rsi:9').getByRole('button').click();
  await expect(menu.getByLabel('RSI 기간')).toBeFocused();
  await select('단순이동평균');
  await select('MA 60 선 설정');
  await expect(sky).toHaveAttribute('aria-pressed', 'true');
  await expect(width60.getByRole('button', { name: '3px' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dash60.getByRole('button', { name: '실선' })).toHaveAttribute('aria-pressed', 'true');
  const row60 = menu.locator('[data-key="sma:60"]');
  await row60.getByRole('button', { name: '단순이동평균 숨기기' }).click();
  await row60.getByRole('button', { name: '단순이동평균 보이기' }).click();
  await expect(line60).toHaveAttribute('stroke', '#0891b2');
  await select('RSI');
  await menu.getByRole('button', { name: 'RSI 숨기기' }).click();
  await expect(study('rsi:9')).toHaveCount(0);
  await select('MACD');
  await menu.getByRole('button', { name: 'MACD 12, 26, 9 빼기' }).click();
  await expect(study('macd:12:26:9')).toHaveCount(0);

  // A named set comes back after a reload, and replaces what is on the chart.
  await presets.click();
  await expect(dialog).toHaveCount(0);
  await menu.getByLabel('조합 이름').fill('밴드');
  const kept = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/workspaces/chart-presets') && r.ok());
  await menu.getByRole('button', { name: '저장', exact: true }).click();
  await kept;
  await menu.getByRole('button', { name: '기본으로' }).click();
  await expect(study('bb:20:2')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: '지표', exact: true }).click();
  await presets.click();
  await menu.getByRole('button', { name: /^밴드/ }).first().click();
  await expect(study('bb:20:2')).toBeVisible();
  await select('단순이동평균');
  await select('MA 60 선 설정');
  await expect(sky).toHaveAttribute('aria-pressed', 'true');
  await expect(line60).toHaveAttribute('stroke-width', '3');
  await expect(line60).toHaveAttribute('stroke-dasharray', '');
  await select('볼린저밴드');
  await expect(sage).toHaveAttribute('aria-pressed', 'true');
  await presets.click();
  await menu.getByRole('button', { name: '밴드 조합 지우기' }).click();
  await expect(menu.getByRole('list', { name: '저장한 조합' }).getByRole('listitem')).toHaveCount(0);

  // Back to how a chart starts; the tests share one saved layout.
  await menu.getByRole('button', { name: '기본으로' }).click();
  await expect(study('bb:20:2')).toHaveCount(0);
  await menu.getByRole('button', { name: '되돌리기' }).press('Enter');
  await expect(study('bb:20:2')).toBeVisible();
  await expect(menu.getByRole('button', { name: '기본으로' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(study('bb:20:2')).toHaveCount(0);
  await expect(study('sma:60')).toBeVisible();
  await page.keyboard.press('Escape');
  // The readout floats over the canvas. Folding it must leave the plot in place.
  const info = page.getByRole('button', { name: '차트 정보' });
  const plot = page.getByTestId('chart');
  const bounds = (await plot.boundingBox())!;
  const values = page.getByTestId('chart-values');
  expect((await values.boundingBox())!.y).toBeGreaterThanOrEqual(bounds.y);
  expect((await study('sma:60').boundingBox())!.y).toBeGreaterThan(bounds.y);
  await info.click();
  await expect(values).toBeHidden();
  await expect(study('sma:60')).toBeHidden();
  expect(await plot.boundingBox()).toEqual(bounds);
  await info.click();
  await expect(values).toBeVisible();
  // Names only, then the whole workspace for the chart, and both back.
  await page.getByRole('button', { name: '지표 값' }).click();
  await expect(study('sma:60')).toHaveText(/^\s*MA 60\s*$/);
  await page.getByRole('button', { name: '지표 값' }).click();
  await expect(study('sma:60')).toHaveText(/MA 60\s+\d/);
  const width = async () => (await page.getByTestId('chart').boundingBox())!.width;
  const before = await width();
  await page.getByRole('button', { name: '차트 크게 보기' }).click();
  await expect.poll(width).toBeGreaterThan(before + 200);
  await page.screenshot({ path: 'test-results/chart-maximized.png' });
  await page.getByRole('button', { name: '차트 크게 보기' }).click();
  await expect.poll(width).toBeLessThan(before + 5);
  await page.getByRole('button', { name: '로그 눈금' }).click();
  const reset = layoutSaved(page);
  await page.getByRole('button', { name: '일', exact: true }).click();
  await reset;
  await expect(page.getByTestId('chart-title')).toContainText('일봉');
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('the volume goes off and on like an indicator, and minute bars follow', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(...new URL(r.url()).searchParams.getAll('indicator')));
  await connect(page, E2E_TOKEN);
  await openPanel(page, '보유');
  await page.getByRole('button', { name: '삼성전자', exact: true }).first().click();
  const name = page.getByTestId('study-Volume');
  const menu = page.getByRole('group', { name: '지표 도구' });
  const opener = page.getByRole('button', { name: '지표', exact: true });
  const rows = page.getByTestId('chart').locator('table tr'); // the prices, a line, the volume, ...
  const prices = async () => (await rows.first().boundingBox())!.height;
  // Named in its own pane, with the figure of the day.
  await expect(name).toHaveText(/거래량\s+[\d,]+/);
  await expect.poll(async () => (await name.boundingBox())!.y - (await rows.nth(2).boundingBox())!.y).toBeGreaterThanOrEqual(0);
  const before = await prices();

  await name.getByRole('button').click();
  await expect(menu.getByRole('button', { name: '거래량 숨기기', exact: true })).toBeFocused();
  await expect(menu.getByRole('button', { name: '거래량 빼기' })).toHaveCount(0);
  const off = layoutSaved(page);
  await page.keyboard.press('Enter');
  await off;
  await expect(name).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused(); // the name that opened the menu is gone
  await expect.poll(prices).toBeGreaterThan(before + 40); // the prices take its place
  await page.screenshot({ path: 'test-results/chart-no-volume.png' });
  await page.reload();
  await expect(page.getByTestId('study-sma:20')).toBeVisible();
  await expect(name).toHaveCount(0);
  await expect.poll(prices).toBeGreaterThan(before + 40);

  // Minute bars have no other indicator, and the same switch.
  await pickOption(page.getByRole('button', { name: '1분', exact: true }), '5분');
  const minutes = page.getByRole('region', { name: '5분봉' });
  const bars = async () => Math.min(await inked(minutes, '#f8717188'), await inked(minutes, '#60a5fa88'));
  await expect.poll(() => inked(minutes, '#60a5faff')).toBeGreaterThan(50); // the candles
  expect(await bars()).toBeLessThan(20);
  await opener.click();
  await expect(menu.getByRole('button', { name: '단순이동평균', exact: true })).toHaveCount(0);
  await menu.getByRole('button', { name: '거래량 전체 보이기' }).click();
  await expect.poll(bars).toBeGreaterThan(200);
  await page.screenshot({ path: 'test-results/minutes-volume.png' });
  await page.keyboard.press('Escape');

  const reset = layoutSaved(page);
  await page.getByRole('button', { name: '일', exact: true }).click();
  await reset; // the tests share one saved layout
  await expect(name).toBeVisible();
  await expect.poll(prices).toBe(before);
  expect(asked).toContain('sma:20');
  expect(asked).not.toContain('Volume'); // the bars carry it

  await name.getByRole('button').press('Enter');
  await menu.getByLabel('지표 찾기').fill('v');
  await expect(menu.getByRole('heading', { level: 3 })).toHaveText('거래량가중 이동평균'); // the first of the list, not of the catalogue
  await page.keyboard.press('Escape');
  await expect(name.getByRole('button')).toBeFocused();

  // In a low window the name stands beside the mark of TradingView, not on it. A phone folds the other figures, which has nothing to do with this one.
  await page.setViewportSize({ width: 390, height: 667 });
  await expect(name).toHaveText(/거래량\s+[\d,]+/);
  const [mark, label] = [page.locator('#tv-attr-logo'), name.locator('..')];
  await expect.poll(async () => (await label.boundingBox())!.x - (await mark.boundingBox())!.x).toBeGreaterThan(35);
  await page.screenshot({ path: 'test-results/volume-phone.png' });
});

test('a chart opened under a resting mouse shows the latest day, and the mouse then picks days', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const date = page.getByTestId('chart-values').locator('div').first();
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  const name = page.getByRole('button', { name: 'Vanguard S&P 500 ETF' });
  await name.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await name.boundingBox())!;
  await name.click();
  await expect.poll(() => painted(page)).toBe(true);
  const chart = (await page.getByTestId('chart').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  expect(x > chart.x && y > chart.y && y < chart.y + chart.height * 0.7).toBe(true); // it rests on the candles, not an axis
  await page.waitForTimeout(300); // time for the browser's own mouse event after the layout change
  const latest = await date.textContent();
  await page.getByTestId('chart').press('End');
  await expect(date).toHaveText(latest!);
  await page.mouse.move(x + 20, y, { steps: 2 });
  await expect(date).not.toHaveText(latest!);
});

test('a chart restored behind another tab opens on the latest months and the latest day', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const holdings = page.locator('.dv-tab', { hasText: '보유' });
  const name = page.getByRole('button', { name: 'Vanguard S&P 500 ETF' });
  const date = page.getByTestId('chart-values').locator('div').first();
  await holdings.click();
  await name.click();
  await expect.poll(() => painted(page)).toBe(true);
  // Not the save that opening the chart caused a moment ago: on a slow machine it can still be under way.
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.ok() && !!r.request().postData()?.includes('"activeView":"holdings"'));
  await holdings.click();
  await saved;
  await page.reload();
  await name.click();
  await expect.poll(() => painted(page)).toBe(true);
  const latest = (await date.textContent())!;

  const leftmost = async () => {
    const box = (await page.getByTestId('chart').boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 100);
    await page.mouse.move(box.x + 6, box.y + 100, { steps: 3 });
    await expect(date).not.toHaveText(latest);
    return Date.parse((await date.textContent())!.match(/\d{4}-\d\d-\d\d/)![0]);
  };
  const months = (Date.parse(latest.match(/\d{4}-\d\d-\d\d/)![0]) - (await leftmost())) / (30 * 86_400_000);
  expect(months).toBeGreaterThan(4);
  expect(months).toBeLessThan(8);

  // Leaving for another tab and back is a fresh look, not the day last read.
  await holdings.click();
  await name.click();
  await page.waitForTimeout(300);
  await expect(date).toHaveText(latest);
});

test('the holdings sort by a column, and fit a narrow panel without scrolling sideways', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  const first = page.locator('tbody tr').first();
  const header = (name: string) => page.getByRole('columnheader', { name });
  await expect(first).toContainText('Vanguard');
  await header('수익률').getByRole('button').click();
  await expect(first).toContainText('NVIDIA'); // 18.22%, not "8.09%" as text would sort
  await expect(header('수익률')).toHaveAttribute('aria-sort', 'descending');
  await header('수익률').getByRole('button').click();
  await expect(first).toContainText('Microsoft'); // 6.83%
  await header('수익률').getByRole('button').click();
  await expect(first).toContainText('Vanguard');

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(header('수익률')).toBeHidden();
  await expect(first).toContainText('+13.02%'); // under the profit now
  const table = page.locator('.card', { has: page.getByRole('table') });
  await expect.poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.screenshot({ path: 'test-results/holdings-phone.png' });
});

// The mock account holds no leveraged fund, so the backend's answer is edited here; its arithmetic is tested in Go.
test('leverage is shown per holding and in total, and an unknown factor stops the total', async ({ page }) => {
  let unknown = false;
  await page.route('**/api/v1/portfolio', async (route) => {
    const response = await route.fetch();
    const p = await response.json();
    Object.assign(p.holdings[0], { leverage: '2', exposurePct: '39.06' });
    Object.assign(p.holdings[1], unknown ? { leverage: null, exposurePct: null } : { leverage: '-2', exposurePct: '-33.98' });
    p.marketExposure = unknown
      ? { investedPct: '83.08', grossPct: null, netPct: null, leveraged: 1, unknown: [p.holdings[1].name] }
      : { investedPct: '83.08', grossPct: '119.6', netPct: '51.64', leveraged: 2, unknown: [] };
    await route.fulfill({ response, json: p });
  });
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  const rows = page.locator('tbody tr');
  const total = page.getByTestId('market-exposure');
  await expect(total).toHaveText('119.60% · 순 51.64%');
  await expect(rows.nth(0)).toContainText('2배');
  await expect(rows.nth(0)).toContainText('노출 39.06%');
  await expect(rows.nth(1)).toContainText('-2배');
  await expect(rows.nth(2)).not.toContainText('배');
  await page.screenshot({ path: 'test-results/leverage.png' });

  unknown = true;
  await page.reload();
  await page.locator('.dv-tab', { hasText: '보유' }).click(); // the layout may not have been saved yet
  await expect(total).toHaveText('배수를 몰라 계산 안 함');
  await expect(page.getByText('레버리지 배수를 모르는 종목이 있어')).toBeVisible();
  await expect(rows.nth(1)).toContainText('배수 모름');
});

test('holdings that follow the same thing are grouped, and a group can be corrected and undone', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: '자산별' }).click();
  const group = (id: string) => page.getByTestId(`group-${id}`);
  // Across tracks: a Korean and a US fund on one index. 19.53 + 16.99, rounded once.
  await expect(group('sp500')).toContainText('노출 36.53%');
  await expect(group('sp500').getByRole('listitem')).toHaveCount(2);
  await expect(group('US:NVDA')).toContainText('규칙 없음');

  const nvda = page.getByRole('button', { name: /^NVIDIA Corporation 묶음:/ });
  await pickOption(nvda, '미국 반도체(NYSE)');
  await expect(group('us_semiconductor')).toContainText('직접 지정');
  await expect(group('US:NVDA')).toHaveCount(0);
  await expect(nvda).toBeFocused(); // its row was rebuilt in another group
  await page.screenshot({ path: 'test-results/underlyings.png' });

  await page.reload();
  await page.locator('.dv-tab', { hasText: '보유' }).click(); // the layout may not have been saved yet
  await page.getByRole('button', { name: '자산별' }).click();
  await expect(group('us_semiconductor')).toContainText('NVIDIA');
  await page.getByRole('button', { name: 'NVIDIA Corporation 묶음 규칙으로 되돌리기' }).click();
  await expect(group('US:NVDA')).toContainText('규칙 없음');
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('a concentration limit the user sets warns, can differ per asset, and can be removed', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: '자산별' }).click();
  const warning = page.getByTestId('concentration');
  const field = page.getByLabel('한 자산 노출 한도', { exact: true });
  await expect(page.getByText('한도를 넣기 전에는 경고하지 않습니다.')).toBeVisible();
  await expect(warning).toHaveCount(0);

  await field.fill('많이');
  await field.press('Enter');
  await expect(page.locator('p[role=alert]')).toContainText('숫자를 넣으세요');
  await field.fill('0');
  await field.press('Enter');
  await expect(page.locator('p[role=alert]')).toContainText('0보다 크고'); // the backend's own check
  await field.fill('30');
  await field.press('Enter');
  await expect(warning).toContainText('S&P 500: 노출 36.53% · 한도 30.00% · 6.53%p 초과');
  await expect(page.getByTestId('group-sp500')).toContainText('한도 초과');
  await page.screenshot({ path: 'test-results/concentration.png' });
  // The warning shows in the plain list too.
  await page.getByRole('button', { name: '종목별' }).click();
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: '자산별' }).click();

  await page.getByRole('button', { name: 'S&P 500 한도 따로 정하기' }).click();
  await page.getByLabel('S&P 500 한도', { exact: true }).fill('50');
  await page.getByLabel('S&P 500 한도', { exact: true }).press('Enter');
  await expect(page.getByTestId('group-sp500')).toContainText('한도 50.00% (이 자산만)');
  await expect(page.getByRole('button', { name: 'S&P 500 한도 따로 정하기' })).toBeFocused();
  await expect(warning).toHaveCount(0);

  await page.getByRole('button', { name: '한 자산 노출 한도 없애기' }).click();
  await expect(page.getByTestId('group-US:NVDA')).toContainText('한도 없음');
  await page.getByRole('button', { name: 'S&P 500 한도 따로 정하기' }).click();
  await page.getByRole('button', { name: 'S&P 500 한도 없애기' }).click();
  await expect(page.getByText('한도를 넣기 전에는 경고하지 않습니다.')).toBeVisible();
});

test('the change since an earlier snapshot is split, and the start can be chosen', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  const refresh = page.getByRole('button', { name: '계좌 새로 받기' });
  for (let i = 0; i < 2; i++) {
    const captured = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/snapshots'));
    await refresh.click();
    expect((await captured).status()).toBe(201);
    await expect(refresh).toBeEnabled();
  }
  // The real backend: the mock account never moves.
  await page.getByRole('button', { name: '변화', exact: true }).click();
  await expect(page.getByTestId('change-total')).toContainText('총자산 변화 0원');
  await expect(page.getByText('달라진 종목이 없습니다.')).toBeVisible();
  await expect(page.getByTestId('change-rest')).toContainText('남은 금액0원');
  const chosen = page.waitForRequest((r) => /\/change\?from=./.test(r.url()));
  const select = page.getByRole('button', { name: /^비교할 기록:/ });
  await select.click();
  await page.getByRole('group', { name: '비교할 기록' }).getByRole('button', { pressed: false }).first().click();
  const id = new URL((await chosen).url()).searchParams.get('from')!;
  await expect(select).toHaveAttribute('value', id);

  // Moves the mock account cannot make, in the backend's own shape.
  await page.route('**/change*', async (route) => {
    const body = await (await route.fetch()).json();
    const row = { market: 'US', fromQuantity: '100', toQuantity: '10', changeKrw: '21000', priceKrw: '10000', fxKrw: '11000', tradeKrw: '0' };
    Object.assign(body.change, {
      totalKrw: '-29000', priceKrw: '10000', fxKrw: '-4000', otherKrw: '-35000',
      holdings: [{ ...row, code: 'RGTU', name: 'RGTU', status: 'restated' }, { ...row, code: 'MSFT', name: 'MSFT', status: 'sold', toQuantity: '0', tradeKrw: '-55000' }],
      underlyings: [{ id: 'US:CLSE', label: 'CLSE', fromPct: '0', toPct: null, changePct: null }, { id: 'silver', label: '은', fromPct: '60', toPct: '63.28', changePct: '3.28' }]
    });
    await route.fulfill({ json: body });
  });
  await refresh.click();
  await expect(page.getByTestId('change-total')).toContainText('-29,000원');
  await expect(page.getByRole('row', { name: /RGTU/ })).toContainText('분할·병합으로 보임');
  await expect(page.getByRole('row', { name: /MSFT/ })).toContainText('-55,000');
  await expect(page.getByLabel('자산별 노출 변화')).toContainText('+3.28%p');
  await expect(page.getByLabel('자산별 노출 변화')).toContainText('0.00% → 배수 모름');
  await page.screenshot({ path: 'test-results/change.png' });

  await page.unroute('**/change*');
  await page.route('**/change*', (route) => route.abort());
  await refresh.click();
  await expect(page.locator('p[role=alert]')).toContainText('변화를 읽지 못했습니다');
  await page.unroute('**/change*');
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByTestId('change-total')).toContainText('0원');
});

test('the holdings screen says whether the server records by itself, and when that failed', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await expect(page.getByTestId('daily-capture')).toHaveText('자동 기록 꺼짐'); // the e2e backend runs with it off

  await page.route('**/jobs/daily-capture', (route) =>
    route.fulfill({
      json: {
        enabled: true, at: '07:00', timeZone: 'Asia/Seoul', next: '2026-12-24T22:00:00Z',
        last: { at: '2026-12-23T22:20:00Z', state: 'failed', detail: '증권사가 요청을 거절했습니다', attempts: 3 }
      }
    })
  );
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  await expect(page.getByTestId('daily-capture')).toContainText('자동 기록 매일 07:00 (한국 시간)');
  await expect(page.getByTestId('daily-capture')).toContainText('자동 기록 실패');
  await expect(page.getByTestId('daily-capture')).toContainText('3번 시도): 증권사가 요청을 거절했습니다');
  await page.screenshot({ path: 'test-results/daily.png' });

  // The note is optional: without it the portfolio still shows.
  await page.unroute('**/jobs/daily-capture');
  await page.route('**/jobs/daily-capture', (route) => route.abort());
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  await expect(page.getByTestId('daily-capture')).toHaveCount(0);
  await expect(page.getByTestId('total-krw')).toHaveText('38,883,100원');
});

test('the trend draws one measure at a time over the stored days', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  // The real backend holds one day only: the value shows, and no line is promised.
  await page.getByRole('button', { name: '추이', exact: true }).click();
  await expect(page.getByTestId('trend-value')).toContainText('38,883,100원');
  await expect(page.getByText('기록이 하루치뿐입니다.')).toBeVisible();
  await expect(page.getByTestId('trend-chart')).toBeHidden();

  // More days than the mock account can have, in the backend's own shape.
  const day = (date: string, totalKrw: string, grossPct: string | null, silver: string | null, extra: object[] = []) => ({
    date, snapshotId: date, capturedAt: `${date}T00:00:00Z`, totalKrw, fxUsdKrw: '1400', usdEffectivePct: '70.58', grossPct,
    exposures: [...(silver === '' ? [] : [{ id: 'silver', grossPct: silver }]), ...extra]
  });
  await page.route('**/history', (route) =>
    route.fulfill({
      json: {
        points: [day('2026-12-19', '8000000', '80', ''), day('2026-12-20', '8100000', null, null), day('2026-12-22', '8291443.4', '90.38', '63.16')],
        underlyings: [{ id: 'silver', label: '은' }],
        incompleteDays: ['2026-12-21'],
        truncated: false
      }
    })
  );
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  const value = page.getByTestId('trend-value');
  await expect(value).toHaveText('2026-12-22 8,291,443원');
  await expect(page.getByText('뺀 날 1일: 2026-12-21')).toBeVisible();
  const chart = page.getByTestId('trend-chart');
  await expect(chart.locator('canvas').first()).toBeVisible();
  // The chart had no width until there was something to draw: the days must still fill it, not sit at its right edge.
  await chart.hover({ position: { x: 20, y: 60 } });
  await expect(value).toHaveText('2026-12-19 8,000,000원');
  await chart.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await expect(value).toHaveText('2026-12-20 8,100,000원');

  await pickOption(page.getByRole('button', { name: /^보는 값:/ }), '은 노출');
  await expect(value).toHaveText('2026-12-22 63.16%');
  // The unknown day can still be reached, and says so.
  await chart.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await expect(value).toHaveText('2026-12-20 배수 모름');
  await page.keyboard.press('End');
  await page.getByText('표로 보기').click();
  const rows = page.getByRole('table', { name: '은 노출 날짜별 값' }).getByRole('row');
  await expect(rows.nth(1)).toHaveText('2026-12-2263.16%');
  await expect(rows.nth(2)).toHaveText('2026-12-20배수 모름'); // unknown is not 0
  await expect(rows.nth(3)).toHaveText('2026-12-190.00%'); // not held is 0
  await page.screenshot({ path: 'test-results/trend.png' });
});

test('targets are set per asset, drift is shown, and new money goes where it is short without passing the cap', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: '목표', exact: true }).click();
  const form = page.getByTestId('targets-form');
  const save = form.getByRole('button', { name: '저장', exact: true });
  const left = page.getByTestId('targets-left');
  await expect(left).toHaveText('100% 남음');
  await form.getByLabel('S&P 500 목표 비중').fill('50');
  const addAsset = form.getByRole('button', { name: '갖고 있지 않은 자산 더하기' });
  await pickOption(addAsset, '금');
  await addAsset.press('ArrowDown');
  const choices = form.getByRole('group', { name: '갖고 있지 않은 자산 더하기' });
  await expect(choices.getByRole('button').first()).toBeFocused();
  await expect(choices.getByRole('button', { name: '금', exact: true })).toHaveCount(0);
  await page.keyboard.press('End');
  await expect(choices.getByRole('button').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(addAsset).toBeFocused();
  await form.getByLabel('금 목표 비중', { exact: true }).fill('5.5');
  await form.getByLabel('현금 목표 비중').fill('삼십');
  await expect(left).toHaveText(/숫자가 아닌 칸/);
  await form.getByLabel('현금 목표 비중').fill('54.5');
  await expect(left).toHaveText('10% 넘음');
  await expect(save).toBeDisabled();
  await form.getByLabel('현금 목표 비중').fill('44.5');
  await expect(left).toHaveText('합 100%');

  // The principles saved by the first test cap risky assets at 48%: 55.5% of this account is 43.16% of everything.
  await save.click();
  await expect(page.getByTestId('targets')).toBeVisible();
  await expect(page.getByTestId('target-sp500')).toContainText('36.53%');
  await expect(page.getByTestId('target-sp500')).toContainText('-13.47%p');
  await expect(page.getByTestId('target-gold')).toContainText('모자람');
  await expect(page.getByTestId('target-US:NVDA')).toContainText('목표에 없음');

  const preview = page.getByTestId('rebalance');
  await preview.locator('summary').click();
  await preview.getByLabel('매매 수수료율 (%)').fill('0.1');
  await preview.getByLabel('매도세율 (%)').fill('0.2');
  await preview.getByRole('button', { name: '미리 계산하기' }).click();
  const plan = page.getByTestId('rebalance-result');
  await expect(plan).toContainText('매도');
  await expect(plan).toContainText('매수');
  await expect(plan).toContainText('보유 종목과 가격이 없어');
  await page.setViewportSize({ width: 1280, height: 1500 });
  await preview.scrollIntoViewIfNeeded();
  await preview.screenshot({ path: 'test-results/rebalance.png' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await preview.getByLabel('이번 달 적립금').fill('1000000');
  await preview.getByLabel('매도 없이 적립금만 배분').check();
  await preview.getByRole('button', { name: '미리 계산하기' }).click();
  await expect(plan).toContainText('기존 현금은 유지합니다');
  await expect(plan).not.toContainText('매도 ');
  await preview.getByLabel('매도세율 (%)').fill('0');
  await expect(plan).toBeHidden();
  // Another reading of the account takes the answer away, not what was entered.
  await preview.getByRole('button', { name: '미리 계산하기' }).click();
  await expect(plan).toBeVisible();
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  await expect(plan).toHaveCount(0);
  await expect(preview.getByLabel('매매 수수료율 (%)')).toHaveValue('0.1');
  await expect(preview.getByLabel('이번 달 적립금')).toHaveValue('1,000,000');
  await preview.locator('summary').click();

  // Risky assets are already above the cap, so nothing is bought.
  const split = page.getByTestId('contribution');
  await split.getByLabel('금액').fill('1000000');
  await expect(page.getByTestId('contribution-cash')).toHaveText('1,000,000원');
  await expect(split.getByText('상한을 넘어서 현금으로')).toBeVisible();
  await split.getByLabel('금액').fill('99000000');
  await split.getByRole('button', { name: '계좌에 있는 현금' }).click();
  await expect(split.getByText('계좌의 현금 6580000원보다 많습니다')).toBeVisible();
  await page.screenshot({ path: 'test-results/targets.png' });
  // A phone shows every column that is left without scrolling sideways.
  await split.getByRole('button', { name: '새로 넣을 돈' }).click();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByTestId('contribution-cash')).toBeVisible();
  const wide = page.getByTestId('targets').locator('table');
  await expect.poll(() => wide.evaluateAll((all) => all.map((t) => t.scrollWidth <= t.parentElement!.clientWidth))).toEqual([true, true]);
  await page.getByTestId('targets').evaluate((e) => e.scrollIntoView());
  await page.screenshot({ path: 'test-results/targets-phone.png' });
  await preview.locator('summary').click();
  await preview.getByRole('button', { name: '미리 계산하기' }).click();
  await expect(plan).toBeVisible();
  expect(await plan.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await preview.locator('summary').click();
  await page.setViewportSize({ width: 1280, height: 720 });

  // Above the cap: asked first. A reload keeps what was confirmed.
  await page.getByRole('button', { name: '목표 고치기' }).click();
  await form.getByLabel('S&P 500 목표 비중').fill('94.5');
  await form.getByLabel('현금 목표 비중').fill('0');
  await save.click();
  await expect(form.getByRole('alert')).toContainText('상한 48%를 넘습니다');
  await form.getByRole('button', { name: '확인했고 저장' }).click();
  await expect(page.getByTestId('targets')).toContainText('넘습니다');
  await page.reload();
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: '목표', exact: true }).click();
  await expect(page.getByTestId('target-sp500')).toContainText('94.50%');
});

// Ends with everything counted again: the later tests expect the whole account.
test('holdings are listed on the left, and a hidden one leaves every figure until it is included again', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '오늘의 점검');
  const today = page.getByTestId('today');
  const back = page.getByTestId('today-return');
  await expect(back).toHaveText(/^\+\d+\.\d\d%$/);
  const whole = await back.innerText();
  await page.getByRole('group', { name: '목록', exact: true }).getByRole('button', { name: '보유' }).click();
  const held = page.getByRole('list', { name: '보유 종목' }).getByRole('listitem');
  const hidden = page.getByRole('list', { name: '숨긴 종목' }).getByRole('listitem');
  const total = page.getByTestId('held-total');
  await expect(held).toHaveCount(8);
  await expect(held.first()).toContainText('Vanguard S&P 500 ETF 10주 · 19.53%');
  await expect(total).toHaveText('38,883,100원');

  const name = (n: string) => page.getByRole('button', { name: n, exact: true });
  // Only a hidden one shows the eye. On the others it is for a touch screen, and for the keyboard once it is on it.
  const eye = name('삼성전자 숨기기');
  await expect(eye).toHaveCSS('width', '1px');
  const screen = await page.context().newCDPSession(page);
  await screen.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await expect(eye).toHaveCSS('width', '24px');
  await screen.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await expect(eye).toHaveCSS('width', '1px');
  await name('삼성전자').focus();
  await page.keyboard.press('Tab');
  await expect(eye).toBeFocused();
  await expect(eye).toHaveCSS('width', '24px');
  await page.keyboard.press('Enter');
  await expect(total).toHaveText('35,575,600원');
  await expect(hidden).toContainText(['삼성전자 45주']);
  const undo = page.getByRole('button', { name: '되돌리기' });
  await expect(undo).toBeFocused();
  await undo.press('Enter');
  await expect(held).toHaveCount(8);
  await expect(name('삼성전자')).toBeFocused();
  await expect(undo).toHaveCount(0);

  // By right click too: a menu inside the window, in place of the browser's own. Escape closes it with nothing changed.
  const menu = page.locator('[popover]:popover-open');
  const nvidia = held.filter({ hasText: 'NVIDIA' });
  const corner = { bubbles: true, cancelable: true, clientX: 1280, clientY: 720 };
  expect(await nvidia.evaluate((row, at) => row.dispatchEvent(new MouseEvent('contextmenu', at)), corner)).toBe(false);
  await expect(menu).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(held).toHaveCount(8);
  await nvidia.click({ button: 'right' });
  await expect(page.locator('[popover]:popover-open:hover')).toHaveText('NVIDIA Corporation 숨기기'); // under the pointer, or Safari and Firefox would close it
  await page.screenshot({ path: 'test-results/holding-menu.png' });
  await menu.getByRole('button').click();
  await expect(name('NVIDIA Corporation 다시 포함')).toHaveCSS('width', '24px');
  await expect(undo).toBeFocused();

  for (const n of ['삼성전자', 'Vanguard S&P 500 ETF']) {
    await name(`${n} 숨기기`).press('Enter');
    await expect(name(`${n} 다시 포함`)).toBeVisible();
  }
  await expect(total).toHaveText('24,465,200원');
  await expect(page.getByTestId('hidden-total')).toHaveText('14,417,900원');
  await expect(today).toContainText(/총자산 · 숨긴 종목 제외→\s*24,465,200원/);
  await expect(back).toHaveText(/^\+\d+\.\d\d%$/);
  expect(await back.innerText()).not.toBe(whole); // asked again, though the snapshot is the same
  await page.screenshot({ path: 'test-results/hidden.png' });

  // Folded, only its line stays, without the amount, after a reload too, and the keys pass it by.
  const fold = page.getByRole('button', { name: /^숨긴 종목 3/ });
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(hidden).toHaveCount(0);
  await expect(page.getByTestId('hidden-total')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/hidden-folded.png' });
  await page.reload();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await held.first().locator('[data-name]').focus();
  await page.keyboard.press('End');
  await expect(held.last().locator('[data-name]')).toBeFocused();
  await fold.click();
  await expect(hidden).toHaveCount(3);
  await expect(page.getByTestId('hidden-total')).toHaveText('14,417,900원');
  await openPanel(page, '오늘의 점검');

  // By key through both lists; a hidden one is still held, so its chart has the average price.
  await held.first().locator('[data-name]').focus();
  await page.keyboard.press('End');
  await expect(page.getByTestId('chart-title')).toContainText('삼성전자');
  await expect(name('삼성전자')).toBeFocused();
  await expect(page.getByTestId('average-price')).toBeVisible();

  // The server keeps it, and the browser the list. What is asked about the account follows at once.
  await page.reload();
  await expect(hidden).toHaveCount(3);
  await openPanel(page, '보유');
  await expect(page.getByTestId('total-krw')).toHaveText('24,465,200원');
  await expect(page.getByTestId('hidden-note')).toHaveText('숨긴 종목 3개 14,417,900원 제외');
  await page.getByRole('button', { name: '목표', exact: true }).click();
  const split = page.getByTestId('contribution');
  await split.getByLabel('금액').fill('1000000');
  await expect(split.getByTestId('contribution-cash')).toBeVisible();
  const again = page.waitForRequest((r) => r.url().includes('/targets/contribution'));
  const preview = page.getByTestId('rebalance');
  await preview.locator('summary').click();
  await preview.getByRole('button', { name: '미리 계산하기' }).click();
  const plan = page.getByTestId('rebalance-result');
  await expect(plan).toContainText('숨긴 종목은 금융자산과 위험자산에 세지 않았습니다');
  for (const n of ['Vanguard S&P 500 ETF', 'NVIDIA Corporation']) {
    await name(`${n} 다시 포함`).click();
    await expect(name(`${n} 숨기기`)).toBeVisible();
  }
  await hidden.click({ button: 'right' });
  await menu.getByRole('button', { name: '삼성전자 다시 포함' }).click();
  await expect(page.getByTestId('total-krw')).toHaveText('38,883,100원');
  await expect(page.getByTestId('hidden-note')).toHaveCount(0);
  await expect(hidden).toHaveCount(0);
  await again;
  await expect(plan).toHaveCount(0); // it was for the holdings before
});

test('the ledger says what was put in, what came of it, and lists the transactions', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await expect(page.getByTestId('daily-profit')).toHaveText('일간 +118,100원 · +0.37%');
  await openClient(page, '계좌와 거래');
  const client = page.getByTestId('client-page');
  await expect(page.getByTestId('net-paid-in')).toHaveText('34,673,660원');
  await expect(page.getByTestId('gain')).toHaveText('+4,209,440원');
  await expect(page.getByTestId('ledger-notices')).toHaveCount(0);
  await expect(page.getByRole('table', { name: '해마다 합계' }).getByRole('row')).toHaveCount(3);
  const rows = page.getByRole('table', { name: '거래내역' }).getByRole('row');
  await expect(rows).toHaveCount(18);
  await page.screenshot({ path: 'test-results/ledger.png' });
  await pickOption(page.getByRole('button', { name: /^거래 종류:/ }), '배당 · 이자');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Vanguard S&P 500 ETF');
  await expect(rows.nth(1)).toContainText('23.25달러');

  // What cannot be known is said, not shown as zero.
  await page.route('**/ledger', async (route) => {
    const body = await (await route.fetch()).json();
    body.gain = { decision: { state: 'withheld', reason: '채권을 갖고 있어 총자산을 모릅니다' }, totalKrw: null, gainKrw: null };
    await route.fulfill({ json: body });
  });
  await client.getByRole('button', { name: '계좌 새로 받기' }).click();
  await expect(page.getByTestId('gain')).toHaveText('계산 안 함');
  await expect(page.getByTestId('ledger-notices')).toContainText('채권을 갖고 있어');
  await page.unroute('**/ledger');
  await page.route('**/ledger', (route) => route.abort());
  await client.getByRole('button', { name: '계좌 새로 받기' }).click();
  await expect(page.getByRole('alert').filter({ hasText: '거래내역을 읽지 못했습니다' })).toBeVisible();
});

test('securities are compared over the days they share, and a reload keeps the choice', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '비교');
  await page.getByRole('button', { name: '종목 고르기' }).click();
  const rows = page.getByRole('table', { name: '비교 결과' }).locator('tbody tr');
  const window = page.getByRole('dialog', { name: '비교할 종목' });
  await window.getByRole('button', { name: 'Vanguard S&P 500 ETF 비교에 추가' }).first().click();
  await window.getByRole('button', { name: 'KODEX 미국나스닥100(H) 비교에 추가' }).first().click();
  await window.getByLabel('비교할 종목 찾기').fill('naver');
  await window.getByRole('button', { name: 'NAVER 비교에 추가' }).click();
  await page.keyboard.press('Escape');
  await expect(rows).toHaveCount(3);
  await page.getByRole('toolbar', { name: '비교 도구' }).getByText('1년').click();
  // 90 bars of one hold all of them to its first day.
  await expect(page.getByText(/KODEX 미국나스닥100\(H\) 자료가 .* 모두 그날부터 견줍니다/)).toBeVisible();
  await expect(rows.first()).toContainText(/[+-]\d+\.\d\d%/);
  const factors = page.getByText('모멘텀 · 위험 · 최소분산 비중');
  await factors.click();
  await expect(page.getByRole('table', { name: '팩터 분석' }).locator('tbody tr')).toHaveCount(3);
  await page.getByLabel('20일과 60일 모두 상승한 종목만 보기').check();
  await factors.click();

  // Everything starts at nought on the first shared day.
  await page.getByTestId('compare-chart').focus();
  await page.keyboard.press('Home');
  await expect(page.getByTestId('compare-values').getByText(/^\s*0\.00%\s*$/)).toHaveCount(3);
  await page.keyboard.press('End');
  await page.screenshot({ path: 'test-results/compare.png' });

  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.ok() && r.request().postDataJSON().layout.panels?.compare?.params?.items?.length === 2);
  await page.getByRole('button', { name: 'NAVER 비교에서 빼기' }).click();
  await saved;
  await page.reload();
  await expect(rows).toHaveCount(2);
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('a span of the chart is measured between two bars', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await expect(page.getByTestId('total-krw')).toBeVisible(); // the comparison before it lists the same names
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).click();
  await expect(page.getByTestId('chart-close')).toHaveText('542.50');
  const chart = page.getByTestId('chart');
  const box = (await chart.boundingBox())!;
  const drawing = page.getByRole('button', { name: '그리기', exact: true });
  await drawing.press('ArrowDown');
  await expect(page.getByRole('button', { name: '추세선 긋기' })).toBeFocused();
  await page.screenshot({ path: 'test-results/chart-drawing.png' });
  await page.keyboard.press('End');
  await expect(page.getByRole('button', { name: '구간 재기', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(drawing).toHaveAttribute('aria-expanded', 'false');
  await expect(chart).toBeFocused();
  const strip = page.getByTestId('measure');
  await expect(strip).toContainText('시작 봉');
  expect(await chart.boundingBox()).toEqual(box);
  expect((await strip.boundingBox())!.width).toBeLessThan(box.width / 2);
  const at = (x: number) => page.mouse.click(box.x + box.width * x, box.y + box.height * 0.3);
  await page.mouse.move(box.x + 50, box.y + 60);
  await at(0.3);
  await expect(strip).toContainText('끝 봉을 누르세요');
  await at(0.7);
  await expect(strip).toContainText(/수익률\s*[+-]?\d+\.\d\d%/);
  await expect(strip).toContainText(/변동성\(연\)\s*\d+\.\d\d%/);
  expect(await chart.boundingBox()).toEqual(box);
  await page.screenshot({ path: 'test-results/measure.png' });

  // The same by keyboard, over one day: too short for a yearly volatility.
  await page.getByTestId('chart').focus();
  for (const key of ['End', 'ArrowLeft', 'ArrowLeft', 'Enter', 'ArrowLeft', 'Enter']) await page.keyboard.press(key);
  await expect(strip).toContainText('1거래일');
  await expect(strip).toContainText('20거래일 미만');
  await page.keyboard.press('Escape');
  await expect(strip).toHaveCount(0);
  expect(await chart.boundingBox()).toEqual(box);
});

test('lines are drawn, moved, repriced, deleted and undone, and stay with their security', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const holding = async (name: string) => {
    await page.locator('.dv-tab', { hasText: '보유' }).click();
    await expect(page.getByTestId('total-krw')).toBeVisible();
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByTestId('chart-title')).toContainText(name);
    await expect(page.getByTestId('chart-close')).toBeVisible();
  };
  // The layout is saved a moment later, and the reload below needs it.
  const kept = page.waitForResponse((r) => r.request().method() === 'PUT' && r.ok() && r.request().postDataJSON().layout?.panels?.chart?.params?.code === '005930');
  await holding('삼성전자');
  await kept;
  const strip = page.getByTestId('lines');
  const lines = strip.getByRole('list', { name: '그은 선' }).getByRole('button', { name: /선 [\d,]+/ });
  const box = async () => (await page.getByTestId('chart').boundingBox())!;
  const at = async (x: number, y: number) => {
    const b = await box();
    return [b.x + b.width * x, b.y + b.height * y] as const;
  };

  const drawing = page.getByRole('button', { name: '그리기', exact: true });
  const original = await box();
  const hint = page.getByTestId('drawing');
  await pickOption(drawing, '수평선 긋기');
  await expect(hint).toContainText('선을 그을 가격');
  expect(await box()).toEqual(original);
  await page.mouse.click(...(await at(0.5, 0.12)));
  await expect(lines).toHaveCount(1);
  await expect(lines.first()).toHaveAttribute('aria-pressed', 'true');
  expect(await box()).toEqual(original);
  await drawing.click();
  await expect(page.getByRole('button', { name: '수평선 긋기' })).toHaveAttribute('aria-pressed', 'false'); // one line per press
  await drawing.click();

  // An exact price by hand, and the line is where that price is: it can be dragged from there.
  const field = strip.getByLabel('수평선 가격');
  await field.fill('72000');
  await field.press('Enter');
  await expect(lines.first()).toHaveText('수평선 72,000');
  await page.reload();
  await drawing.click();
  await expect(page.getByRole('button', { name: '선 목록 1개' })).toBeVisible();
  const restored = await box();
  await page.getByRole('button', { name: '선 목록 1개' }).click();
  expect(await box()).toEqual(restored);
  await expect(lines.first()).toHaveText('수평선 72,000');

  // A trend line in two quick clicks, then by its end somewhere else.
  await pickOption(drawing, '추세선 긋기');
  await expect(hint).toContainText('시작 점');
  expect(await box()).toEqual(restored);
  await page.mouse.click(...(await at(0.2, 0.3)));
  await expect(hint).toContainText('끝 점');
  const end = await at(0.6, 0.2);
  expect(await box()).toEqual(restored);
  await page.mouse.click(...end);
  await expect(lines).toHaveCount(2);
  expect(await box()).toEqual(restored);
  const drawn = await lines.nth(1).textContent();
  await page.screenshot({ path: 'test-results/lines.png' });

  // By keyboard, at closes; Escape gives up.
  await pickOption(drawing, '추세선 긋기');
  await page.getByTestId('chart').focus();
  for (const key of ['End', 'ArrowLeft', 'Enter', 'Escape']) await page.keyboard.press(key);
  await expect(hint).toHaveCount(0);
  await pickOption(drawing, '수평선 긋기');
  await page.getByTestId('chart').focus();
  await page.keyboard.press('End');
  // A frame may redraw the crosshair between choosing the last bar and confirming it.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.keyboard.press('Enter');
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(2)).toHaveText('수평선 73,500');

  // Dragged from where it was put; the chart under it stays.
  await pickOption(drawing, '수평선 긋기');
  await page.waitForTimeout(200);
  const spot = await at(0.4, 0.1);
  await page.mouse.click(...spot);
  await expect(lines).toHaveCount(4);
  await page.waitForTimeout(300);
  const dates = page.getByTestId('chart-date');
  const placed = await lines.nth(3).textContent();
  // Locate the line by its cursor, allowing for price snapping.
  const find = async (from: number) => {
    for (let y = from; y <= from + 160; y += 3) {
      await page.mouse.move(spot[0] - 150, y);
      if (await page.getByTestId('chart').evaluate((el) => [...el.querySelectorAll('*')].some((n) => (n as HTMLElement).style.cursor === 'pointer'))) return y;
    }
    throw new Error('no line under the mouse');
  };
  const top = await find(spot[1] - 10);
  const day = await dates.textContent();
  await page.mouse.down();
  await page.mouse.move(spot[0] - 150, top + 60, { steps: 5 });
  await page.mouse.up();
  await expect(lines.nth(3)).not.toHaveText(placed!);
  await expect(dates).toHaveText(day!);
  expect(+(await lines.nth(3).textContent())!.replace(/\D/g, '')).toBeLessThan(+placed!.replace(/\D/g, ''));

  await strip.getByRole('button', { name: '되돌리기' }).click(); // a move can be taken back too
  await expect(lines.nth(3)).toHaveText(placed!);

  // A press on a line opens the strip only when let go, so a drag from a closed strip follows the mouse too.
  await strip.getByRole('button', { name: '선 목록 닫기' }).click();
  await expect(strip).toHaveCount(0);
  await page.waitForTimeout(300);
  await find((await box()).y + 5);
  await page.mouse.down();
  await expect(strip).toHaveCount(0);
  await page.mouse.up();
  await expect(strip.getByRole('button', { pressed: true })).toHaveCount(1);

  // Delete works in the list too, and leaves the focus on the way back.
  await strip.getByRole('button', { pressed: true }).press('Delete');
  await expect(lines).toHaveCount(3);
  await expect(strip.getByRole('button', { name: '되돌리기' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(lines).toHaveCount(4);

  // Each security has its own.
  await holding('SK하이닉스');
  await drawing.click();
  await expect(page.getByRole('button', { name: /^선 목록 \d/ })).toHaveCount(0);
  await drawing.click();
  await holding('삼성전자');
  await expect(lines.filter({ hasText: drawn! })).toHaveCount(1); // an undone one goes last
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('watched securities are grouped, show their last months, and are stepped through by key', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('layout-status')).toHaveText(/레이아웃/);
  const search = page.getByLabel('종목 검색');
  const list = (name: string) => page.getByRole('list', { name, exact: true }).getByRole('listitem');
  await expect(list('관심종목')).toHaveCount(2); // left by an earlier test
  await expect(page.getByRole('img', { name: /종가 [+-]\d/ })).toHaveCount(2);

  const naming = async (name: string) => {
    await page.getByRole('textbox', { name: '묶음 이름' }).fill(name);
    await page.getByRole('textbox', { name: '묶음 이름' }).press('Enter');
  };
  await page.getByRole('button', { name: /^정렬:/ }).click();
  await page.getByRole('group', { name: '정렬', exact: true }).getByRole('button', { name: '내 순서' }).click();
  for (const name of ['지수', '성장주']) {
    await page.getByRole('button', { name: '묶음 만들기' }).click();
    await naming(name);
    await expect(page.getByRole('heading', { name: `${name} 0` })).toBeVisible();
    await expect(page.getByRole('button', { name: '묶음 만들기' })).toBeFocused();
  }
  // By drag onto a header, and by key past the end of a group.
  await page.getByRole('button', { name: /^SPDR S&P 500 ETF 순서/ }).dragTo(page.getByRole('heading', { name: '지수 0' }));
  await expect(list('지수')).toHaveCount(1);
  const naver = page.getByRole('button', { name: /^NAVER 순서/ });
  await naver.press('ArrowDown');
  await expect(list('지수').first()).toContainText('NAVER');
  await expect(naver).toBeFocused();
  await naver.press('ArrowDown');
  await expect(list('지수').nth(1)).toContainText('NAVER');
  await naver.press('ArrowDown');
  await expect(list('성장주')).toHaveCount(1);

  await page.getByRole('button', { name: '성장주 묶음 이름 바꾸기' }).click();
  await naming('국내 성장');
  await page.getByRole('button', { name: '국내 성장 묶음 위로' }).click();
  await expect(page.getByRole('heading', { level: 4 })).toHaveText([/묶음 없음/, /국내 성장/, /지수/]);
  await page.reload();
  await expect(page.getByRole('heading', { level: 4 })).toHaveText([/묶음 없음/, /국내 성장/, /지수/]);
  await expect(list('국내 성장').first()).toContainText('NAVER');

  // Without dragging: the grip brings out buttons, and the focus stays on the one in use.
  await naver.click();
  const moving = page.getByRole('group', { name: 'NAVER 옮기기' });
  await moving.getByRole('button', { name: '아래로' }).click();
  await expect(list('지수').first()).toContainText('NAVER');
  await expect(moving.getByRole('button', { name: '아래로' })).toBeFocused();
  await pickOption(moving.getByRole('button', { name: /^NAVER 묶음/ }), '국내 성장');
  await expect(list('국내 성장').first()).toContainText('NAVER');
  await expect(naver).toBeFocused();
  await naver.press('Enter');
  await expect(moving).toHaveCount(0);

  // The arrows go through the list as shown, across groups, and the chart follows.
  const title = page.getByTestId('chart-title');
  await list('국내 성장').getByRole('button', { name: 'NAVER', exact: true }).click();
  await expect(title).toContainText('NAVER');
  const spy = list('지수').getByRole('button', { name: 'SPDR S&P 500 ETF', exact: true });
  await list('국내 성장').getByRole('button', { name: 'NAVER', exact: true }).press('ArrowDown');
  await expect(title).toContainText('SPDR');
  await expect(spy).toBeFocused();
  await page.getByTestId('chart').focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(title).toContainText('NAVER');
  await expect(page.getByTestId('chart-date')).toBeVisible();
  await expect(page.getByTestId('chart')).toBeFocused(); // the arrows go on working there
  const full = page.getByRole('button', { name: '차트 크게 보기' });
  await full.press('Enter');
  await expect(full).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(full).toHaveAttribute('aria-pressed', 'false');
  await search.focus();
  await page.keyboard.press('Alt+ArrowDown'); // not while typing
  await page.waitForTimeout(300);
  await expect(title).toContainText('NAVER');
  await page.screenshot({ path: 'test-results/groups.png' });

  // The span shown is marked until the chart is moved away from it.
  const spans = page.getByRole('group', { name: '보이는 기간' });
  const marked = spans.getByRole('button', { pressed: true });
  await expect(marked).toHaveText('6개월');
  await spans.getByRole('button', { name: '1년' }).click();
  await page.waitForTimeout(300);
  await expect(marked).toHaveText('1년');
  await page.getByTestId('chart').hover();
  await page.mouse.wheel(0, -400);
  await expect(marked).toHaveCount(0);

  await page.getByRole('button', { name: '지수 묶음 없애기' }).click();
  await expect(list('묶음 없음')).toHaveCount(1);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect(list('지수')).toHaveCount(1);
  await expect(page.locator('p[role=alert]')).toHaveCount(0);
});

test('the return counts when money went in, and is set against one simple fund', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await page.locator('.dv-tab', { hasText: '보유' }).click();
  await page.getByRole('button', { name: '성과', exact: true }).click();
  const returns = page.getByTestId('returns');
  await expect(returns).toContainText('첫 입금 2025-03-04부터');
  await expect(returns).toContainText('+4,209,440원');
  const attribution = page.getByTestId('attribution');
  await expect(attribution).toContainText('배당 (세후)+74,618원');
  await expect(attribution).toContainText('남은 금액0원');
  await expect(page.getByTestId('return-period')).toHaveText(/^\+\d+\.\d\d%$/);
  // The bars are downloaded once, without being asked for.
  const table = page.getByTestId('benchmark');
  await expect(table).toContainText('TIGER 미국S&P500');
  await pickOption(page.getByRole('button', { name: /^비교할 것:/ }), '한국 KOSPI 200 (KODEX 200)');
  await expect(table).toContainText('KODEX 200');
  await page.screenshot({ path: 'test-results/returns.png' });
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(table).toBeVisible();
  await expect.poll(() => table.evaluate((t) => t.scrollWidth <= t.parentElement!.clientWidth)).toBe(true);
  const views = page.getByRole('group', { name: '보유 보기 방식' });
  await expect.poll(() => views.evaluate((g) => g.getBoundingClientRect().right <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.route('**/returns*', async (route) => {
    const body = await (await route.fetch()).json();
    for (const k of ['return', 'benchmark']) delete body[k];
    Object.assign(body, { decision: { state: 'withheld', reason: '달러 현금을 모릅니다' }, gainKrw: null, totalKrw: null, netPaidInKrw: null });
    await route.fulfill({ json: body });
  });
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  await expect(page.getByTestId('returns-notices')).toContainText('달러 현금을 모릅니다');
  await expect(returns).toBeHidden();
});

test('alerts show what goes on and what is over, and the trend shows the drawdown', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  // The real backend: the first test saves a cap of 40%, then 48%. The alert keeps the figure it opened with.
  const bell = page.getByRole('button', { name: /^알림/ });
  await expect(bell).toHaveAccessibleName(/안 읽은 것 \d+개/);
  await bell.click();
  const box = page.getByTestId('alerts');
  await expect(box.getByText(/투자 원칙의 상한 4[08]%를 넘었습니다/).first()).toBeVisible();
  await expect(box.getByText('새 알림').first()).toBeVisible();
  await expect(bell).toHaveAccessibleName('알림'); // seen, so no longer unread
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(bell).toBeFocused();
  // Each leads to where it can be looked into.
  await bell.click();
  await box.getByRole('button', { name: '투자 원칙 보기' }).first().click();
  await expect(box).toHaveCount(0);
  await expect(page.getByTestId('principles')).toBeVisible();
  await page.getByTestId('client-page').getByRole('button', { name: '닫기' }).click();

  // A fall the mock account cannot have, in the backend's own shape.
  const alert = { accountId: 'a', subject: '', readAt: null, closedAt: null };
  await page.route('**/api/v1/alerts', (route) => route.fulfill({ json: { unread: 1, alerts: [
    { ...alert, id: '1', kind: 'drawdown', message: '계좌가 가장 높았던 2026-12-02보다 16.62% 내렸습니다', openedAt: '2026-12-04T01:00:00Z' },
    { ...alert, id: '2', kind: 'capture', message: '매일 자동 기록을 하지 못했습니다', openedAt: '2026-12-01T01:00:00Z', closedAt: '2026-12-02T01:00:00Z', readAt: '2026-12-01T02:00:00Z' }
  ] } }));
  await page.route('**/api/v1/alerts/read', (route) => route.abort());
  await bell.click();
  await expect(box).toContainText('16.62%');
  await expect(box).toContainText('7일 뒤에 다시 저장해야');
  await box.getByText('지난 것 1').click();
  await expect(box).toContainText('끝남');
  await page.screenshot({ path: 'test-results/alerts.png' });
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => box.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })).toBe(true);
  await page.screenshot({ path: 'test-results/alerts-phone.png' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await box.getByRole('button', { name: '자산 추이 보기' }).click();
  await expect(box).toHaveCount(0);
  const risk = page.getByTestId('risk');
  await expect(risk).toContainText('이틀 치 이상 쌓이면');
  await page.route('**/risk', (route) => route.fulfill({ json: {
    asOf: '2026-12-04T01:00:00Z', since: '2026-12-01', records: 4, decision: { state: 'allowed', reason: '' },
    risk: { drawdownPct: '-16.62', peakDate: '2026-12-02', maxDrawdownPct: '-20', maxPeakDate: '2026-12-02', maxTroughDate: '2026-12-03', volatilityPct: null }
  } }));
  await page.getByRole('button', { name: '계좌 새로 받기' }).click();
  await expect(page.getByTestId('drawdown')).toHaveText('-16.62%');
  await expect(risk).toContainText('계산 안 함');
});

test('a backtest is run, compared, kept, and judged by how many were tried', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '백테스트');
  await page.getByRole('button', { name: '자료 내려받기' }).click();
  const form = page.getByRole('form', { name: '백테스트 설정' });
  await form.getByLabel('미국 주식', { exact: true }).fill('70');
  await form.getByRole('button', { name: '돌려 보기' }).click();
  await expect(page.getByText('비중의 합이 100%여야 합니다. 지금 110%입니다')).toBeVisible();
  await form.getByLabel('미국 주식', { exact: true }).fill('60');
  await form.getByRole('button', { name: '돌려 보기' }).click();
  const result = page.getByTestId('backtest-result');
  await expect(result.getByRole('heading')).toHaveText('미국 주식 60% + 10년 국채 40% · 해마다 되돌림');
  await expect(result).toContainText('지어낸 자료로 돌린 결과입니다');
  await expect(page.getByTestId('backtest-table').getByRole('columnheader')).toHaveCount(5);
  await expect(page.getByTestId('confidence')).toContainText('해 본 설정 1가지');
  const after = await page.getByTestId('backtest-table').getByRole('row', { name: /한 해 수익률/ }).textContent();
  await result.getByRole('button', { name: '세금 전' }).click();
  await expect(page.getByTestId('backtest-table').getByRole('row', { name: /한 해 수익률/ })).not.toHaveText(after!);
  await page.screenshot({ path: 'test-results/backtest.png' });

  await form.getByLabel(/추세 규칙/).check();
  await form.getByLabel('평균을 내는 기간').fill('1');
  await expect(form.getByRole('button', { name: '돌려 보기' })).toBeDisabled();
  await form.getByLabel('평균을 내는 기간').fill('8');
  await form.getByRole('button', { name: '돌려 보기' }).click();
  await expect(page.getByTestId('confidence')).toContainText('해 본 설정 2가지');
  // Kept: an earlier one opens again as it came out.
  await page.getByRole('button', { name: /해마다 되돌림(?! · 8)/ }).click();
  await expect(result.getByRole('heading')).toHaveText('미국 주식 60% + 10년 국채 40% · 해마다 되돌림');
  await expect(page.getByTestId('confidence')).toContainText('해 본 설정 2가지');

  await page.setViewportSize({ width: 390, height: 800 });
  // Only the table may scroll sideways, inside its card.
  await expect.poll(() => result.evaluate((e) => e.scrollWidth <= e.clientWidth && e.parentElement!.parentElement!.scrollWidth <= e.parentElement!.parentElement!.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/backtest-phone.png' });
});

test('minute trades and Korean cash flows use the same chart security', async ({page}) => {
  // Drop the first live connection. The replacement must refresh the broker candles immediately.
  let minuteReads = 0;
  page.on('request', (req) => { if (req.url().includes('/minutes/KR/005930')) minuteReads++; });
  await page.addInitScript(() => {
    const Native = window.WebSocket;
    let first = true;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (first && String(url).includes('/stream/trades')) {
          first = false;
          this.addEventListener('open', () => setTimeout(() => this.close(), 100));
        }
      }
    };
  });
  await connect(page,E2E_TOKEN);
  await openPanel(page,'보유');
  await page.getByRole('button',{name:'삼성전자',exact:true}).first().click();
  const days = page.getByRole('button',{name:'일',exact:true});
  const place = (await days.boundingBox())!;
  await pickOption(page.getByRole('button',{name:'1분',exact:true}), '1분');
  const panel = page.getByRole('region',{name:'1분봉'});
  await expect(page.getByRole('button',{name:'1분: 1분'})).toBeFocused();
  const now = (await days.boundingBox())!;
  expect(Math.hypot(now.x - place.x, now.y - place.y)).toBeLessThan(1); // the tools stay where they are
  await expect(panel).toContainText('거래량');
  await expect.poll(() => minuteReads).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId('trade')).toContainText('최근 체결');
  await page.screenshot({path:'test-results/minutes.png'});
  // Longer bars, from the same place, and back to the days.
  const asked = page.waitForResponse((r) => r.url().endsWith('/minutes/KR/005930?unit=60') && r.ok());
  const kept = page.waitForResponse((r) => r.request().method() === 'PUT' && r.ok() && r.request().postDataJSON().layout?.panels?.chart?.params?.settings?.minutes === '60');
  await pickOption(page.getByRole('button',{name:'1분: 1분'}), '60분');
  expect((await (await asked).json()).unit).toBe(60);
  await kept;
  await page.reload();
  await expect(page.getByRole('region',{name:'60분봉'})).toContainText('거래량');
  await page.screenshot({path:'test-results/minutes-60.png'});
  await page.getByRole('button',{name:'년',exact:true}).click();
  await expect(page.getByRole('region',{name:'60분봉'})).toHaveCount(0);
  await expect(page.getByTestId('chart-title')).toContainText('연봉');
  await expect.poll(() => painted(page)).toBe(true);
  await page.screenshot({path:'test-results/chart-yearly.png'});
  const reset = layoutSaved(page);
  await days.click();
  await reset; // the tests share one saved layout
  await expect(page.getByTestId('chart-title')).toContainText('일봉');
  await expect(panel).toHaveCount(0);
  await openPanel(page,'백테스트');
  const form = page.getByRole('form', { name: '백테스트 설정' });
  const download = page.getByRole('button', { name: '자료 내려받기' });
  await expect(form.or(download)).toBeVisible();
  if (await download.isVisible()) await download.click();
  await form.getByLabel(/국내 종목 · 월 적립/).check();
  await form.getByLabel('국내 종목 코드').fill('005930');
  await form.getByLabel('국내 비중').fill('20');
  await form.getByLabel('미국 주식',{exact:true}).fill('40');
  await form.getByLabel('월 적립금',{exact:true}).fill('100000');
  await form.getByLabel('환전 비용',{exact:true}).fill('0.2');
  await form.getByLabel('연 운용 보수',{exact:true}).fill('0.1');
  await form.getByLabel('국내 배당·세금과 자산별 추가 보수').check();
  await form.getByLabel('국내 연 배당률').fill('2');
  await form.getByLabel('국내 배당세율').fill('15');
  await form.getByLabel('국내 종목 추가 연 보수').fill('0.3');
  await form.getByRole('button',{name:'돌려 보기'}).click();
  const result=page.getByTestId('backtest-result');
  await expect(result.getByRole('heading')).toContainText('국내 005930 20%');
  await expect(result).toContainText('세후 잔액');
  await expect(result).toContainText('납입 원금');
  await expect(result).toContainText('국내 연 배당률 2%');
  await expect(result).toContainText('국내 종목 추가 연 보수 0.3%');
  await expect(result).toContainText('거래·환전 비용 2배');
});

test('a strategy is written down, tested, followed on paper, and given up with a reason', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '전략');
  await expect(page.getByTestId('strategy-in-use')).toContainText('투자 원칙과 목표 비중만으로 운용합니다');
  await page.getByRole('button', { name: '새 전략 적기' }).click();
  const form = page.getByRole('form', { name: '새 전략 적기' });
  await form.getByLabel('이름').fill('추세로 덜 떨어지기');
  await form.getByLabel('왜 통할 것으로 보나').fill('크게 내리기 전에 빠져나온다');
  await form.getByLabel(/추세 규칙/).check();
  await expect(form.getByRole('button', { name: '적어 두기' })).toBeDisabled(); // no limit yet
  await form.getByLabel('백테스트 낙폭이 이보다 깊으면').fill('99');
  await form.getByLabel('그대로 둔 것보다 이만큼 넘게 뒤지면').fill('20');
  await page.screenshot({ path: 'test-results/strategy-form.png' });
  await closePanel(page, '전략');
  await openPanel(page, '전략');
  await expect(form.getByLabel('이름')).toHaveValue('추세로 덜 떨어지기'); // what is written stays while the panel is away
  await form.getByRole('button', { name: '적어 두기' }).click();

  // The principles let it go as far as the paper run by itself.
  const card = page.getByRole('article', { name: '추세로 덜 떨어지기' });
  await expect(card).toContainText('모의 운용 중');
  await expect(card).toContainText('모의 자료');
  await expect(card.getByRole('list', { name: '모의 운용 점검' }).getByRole('listitem')).toHaveCount(5);
  await expect(card.getByRole('button', { name: '쓸지 정하기' })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/strategies.png' });
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => card.evaluate((e) => e.scrollWidth <= e.clientWidth && e.parentElement!.scrollWidth <= e.parentElement!.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/strategies-phone.png' });
  await page.setViewportSize({ width: 1280, height: 800 });

  await card.getByRole('button', { name: '버리기' }).click();
  const why = card.getByRole('form', { name: '전략 버리기' });
  await expect(why.getByRole('button', { name: '버리기' })).toBeDisabled();
  await why.getByLabel(/까닭/).fill('시험이었다');
  await why.getByRole('button', { name: '버리기' }).click();
  await page.getByText('지난 전략 1').click();
  await card.getByText('적어 둔 것과 기록').click();
  await expect(card.getByRole('list', { name: '기록', exact: true })).toContainText('버림: 시험이었다');
});

test('a candidate from papers is taken to the form with its sources, and one from a paper that does not exist cannot be', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '전략');
  const research = page.getByTestId('research');
  await research.getByText(/^모은 자료/).click();
  const papers = research.getByRole('list', { name: '모은 자료' });
  await expect(papers.getByRole('listitem')).toHaveCount(2); // gathered when the server started

  // A source is looked up before it is taken.
  const adding = research.getByRole('form', { name: '자료 더하기' });
  await adding.getByLabel(/ISBN/).fill('10.0000/nothing.here');
  await adding.getByRole('button', { name: '더하기' }).click();
  await expect(research.getByRole('alert')).toContainText('그런 자료를 찾지 못했습니다');
  await adding.getByLabel(/ISBN/).fill('978-0-00-000000-2');
  await adding.getByLabel(/요지/).fill('버는 것보다 아끼는 것이 먼저다');
  await adding.getByRole('button', { name: '더하기' }).click();
  await expect(papers.getByRole('listitem').first()).toContainText('내가 더함');
  await page.screenshot({ path: 'test-results/research-papers.png' });

  await research.getByRole('button', { name: '새 자료 3개에서 후보 찾기' }).click();
  await expect(research.getByText('확인을 통과한 후보 1개, 걸러진 후보 1개')).toBeVisible();
  await research.getByText('걸러진 후보 1', { exact: true }).click();
  const made = research.getByRole('article', { name: '지어낸 후보: 없는 논문' });
  await expect(made).toContainText('그런 자료가 없습니다');
  await expect(made.getByRole('button')).toHaveCount(0);
  await expect(research.getByRole('button', { name: '새 자료 3개에서 후보 찾기' })).toBeEnabled(); // the invented agent read nothing for good

  const good = research.getByRole('article', { name: '지어낸 후보: 추세로 줄이기' });
  await good.getByText('판단 기록 0건').click();
  await good.getByLabel('판단 근거').fill('근거 자료 추가 확인');
  await good.getByRole('button', {name:'보류', exact:true}).click();
  await expect(good.getByText('판단 기록 1건 · 보류')).toBeVisible();
  await expect(good).toContainText('근거 자료 추가 확인');
  await good.getByText('판단 기록 1건 · 보류').click();
  await expect(good.getByRole('link')).toHaveAttribute('href', /.+/);
  await page.screenshot({ path: 'test-results/research.png' });
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => research.evaluate((e) => e.scrollWidth <= e.clientWidth && e.parentElement!.scrollWidth <= e.parentElement!.clientWidth)).toBe(true);
  await good.scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/research-phone.png' });
  await page.setViewportSize({ width: 1280, height: 800 });

  await good.getByRole('button', { name: '전략 양식으로 옮기기' }).click();
  const form = page.getByRole('form', { name: '새 전략 적기' });
  await expect(form.getByLabel('이름')).toHaveValue('지어낸 후보: 추세로 줄이기');
  await expect(form.getByLabel('이름')).toBeFocused(); // brought into view
  await expect(form.getByLabel('근거 (선택)')).toHaveValue(/Invented/);
  await expect(form.getByLabel(/추세 규칙/)).toBeChecked();
  await expect(form.getByRole('button', { name: '적어 두기' })).toBeDisabled(); // when to give up is the user's to say
  await form.getByLabel('백테스트 낙폭이 이보다 깊으면').fill('99');
  await form.getByLabel('그대로 둔 것보다 이만큼 넘게 뒤지면').fill('20');
  await page.screenshot({ path: 'test-results/research-form.png' });
  await form.getByRole('button', { name: '적어 두기' }).click();
  await expect(good).toContainText('전략으로 적어 두었습니다');

  // The search is no conversation with the agent.
  await openPanel(page, '에이전트');
  await expect(page.getByTestId('agent-spent')).toBeAttached();
  await expect(page.getByText(/전략 후보 찾기/)).toHaveCount(0);
});

test('approving a strategy says what it means first, and it can be taken back', async ({ page }) => {
  // Three months of paper run cannot pass here, so the answers from the first one on are changed.
  let use = false;
  const sent: { confirmed: boolean; current: string }[] = [];
  type View = { items: Record<string, unknown>[]; current: string };
  let view: View;
  const answer = () => {
    const [first] = view.items as [{ id: string; paper: object }];
    const changed = { ...first, state: use ? 'active' : 'paper', paper: { ...first.paper, ready: true } };
    const share = { sharePct: '10', decision: { state: 'allowed', reason: '' }, amountKrw: '3888310', over: false, lines: [{ asset: 'us_stock', pct: '6', amountKrw: '2332986' }, { asset: 'us_bond', pct: '4', amountKrw: '1555324' }] };
    return { ...view, current: use ? first.id : '', items: [use ? { ...changed, use: share } : changed] };
  };
  await page.route('**/api/v1/strategies', async (route) => {
    const response = await route.fetch();
    if (response.ok() && route.request().method() === 'GET') {
      view = (await response.json()) as View;
      return route.fulfill({ response, json: answer() });
    }
    return route.fulfill({ response });
  });
  await page.route('**/api/v1/strategies/*/approve', (route) => {
    const body = route.request().postDataJSON() as { confirmed: boolean; current: string };
    sent.push(body);
    if (!body.confirmed) return route.fulfill({ status: 428, contentType: 'application/problem+json', body: JSON.stringify({ detail: '확인이 필요합니다: 지금 약 3,888,310원을 이 전략에 맡깁니다. 주문은 하지 않습니다.' }) });
    use = true;
    return route.fulfill({ json: answer() });
  });
  await page.route('**/api/v1/strategies/revert', (route) => {
    use = false;
    return route.fulfill({ json: answer() });
  });

  await connect(page, E2E_TOKEN);
  await openPanel(page, '전략');
  await page.getByRole('button', { name: '쓸지 정하기' }).click();
  const form = page.getByRole('form', { name: '전략 승인' });
  await form.getByLabel('증권 계좌에서 맡길 비중').fill('10');
  await form.getByLabel(/까닭/).fill('적게 써 본다');
  await form.getByRole('button', { name: '승인하면 어떻게 되는지 보기' }).click();
  await expect(form.getByRole('status')).toHaveText('지금 약 3,888,310원을 이 전략에 맡깁니다. 주문은 하지 않습니다.');
  // Another share is another decision.
  await form.getByLabel('증권 계좌에서 맡길 비중').fill('12');
  await expect(form.getByRole('status')).toHaveCount(0);
  await form.getByLabel('증권 계좌에서 맡길 비중').fill('10');
  await form.getByRole('button', { name: '승인하면 어떻게 되는지 보기' }).click();
  await page.screenshot({ path: 'test-results/strategy-approve.png' });
  await form.getByRole('button', { name: '읽었고, 승인합니다' }).click();
  const now = page.getByTestId('strategy-in-use');
  await expect(now).toContainText('증권 계좌의 10%');
  await expect(now).toContainText('약 2,332,986원');
  await expect(form).toHaveCount(0);
  await expect(page.locator('body')).not.toBeFocused(); // the form went away with the focus in it
  expect(sent.map((x) => x.confirmed)).toEqual([false, false, true]);
  await page.screenshot({ path: 'test-results/strategy-use.png' });

  await now.getByRole('button', { name: '되돌리기' }).click();
  await now.getByLabel(/까닭/).fill('자료가 틀렸다');
  await now.getByRole('button', { name: '되돌리기' }).click();
  await expect(now).toContainText('투자 원칙과 목표 비중만으로 운용합니다');
});

test('the agent answers with the figures of the server, leaves out one without evidence, and shows what was sent', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '보유'); // the examples are about the screen beside the agent
  await openPanel(page, '에이전트');
  await expect(page.getByText('시험용으로 지어낸 답입니다')).toBeVisible();
  await page.getByRole('button', { name: '지금 내 계좌를 설명해 주세요' }).click();
  await expect(page.getByTestId('agent-run')).toHaveCount(0); // an example is only filled in
  await page.keyboard.press('Enter');
  const first = page.getByTestId('agent-run').first();
  await expect(first.getByTestId('agent-answer')).toContainText(/총자산: [\d,]+원/);
  await expect(first.getByRole('list')).toContainText('계좌 구성');
  // The amount on the screen is not in what went out.
  await first.getByText(/^AI에 보낸 것/).click();
  await expect(first.locator('pre').last()).toContainText('총자산 | (금액');
  const total = /총자산: ([\d,]+원)/.exec(await first.getByTestId('agent-answer').innerText())![1];
  for (const sent of await first.locator('pre').allInnerTexts()) expect(sent).not.toContain(total);

  await page.getByLabel('이어서 묻기').fill('근거 없는 숫자도 써 주세요');
  await page.getByRole('button', { name: '묻기', exact: true }).click();
  const second = page.getByTestId('agent-run').nth(1);
  await expect(second.getByTestId('agent-answer')).toContainText('근거 없는 숫자 뺌');
  await expect(second.getByTestId('agent-answer')).not.toContainText('98,765,432');
  await page.screenshot({ path: 'test-results/agent.png' });

  // Figures say which days they cover wherever that changes, and a wrong citation takes its sentence away.
  const other = '2020-01-02~2020-12-30 · 표본 364일';
  await page.route('**/api/v1/agent/runs/*', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    if (body.question === '얼마나 벌었나요?' && body.state === 'done') {
      const [first] = body.facts;
      body.facts.push({ ...first, id: 'other', period: other });
      for (const fact of ['other', first.id]) body.answer.push({ kind: 'fact', text: ' 1일', fact });
      body.answer.push({ kind: 'withheld', text: '인용한 숫자의 기간이 다릅니다', fact: '' });
    }
    await route.fulfill({ response: res, json: body });
  });
  await page.getByLabel('이어서 묻기').fill('얼마나 벌었나요?');
  await page.getByRole('button', { name: '묻기', exact: true }).click();
  const third = page.getByTestId('agent-run').nth(2);
  await expect(third.getByTestId('agent-answer')).toContainText('문장 보류');
  const spans = (await third.getByTestId('agent-answer').innerText()).match(/\d{4}-\d\d-\d\d~\d{4}-\d\d-\d\d · 표본 \d+일/g)!;
  expect(spans).toEqual([spans[0], other, spans[0]]);
  expect(await third.getByRole('listitem').filter({ hasText: spans[0] }).count()).toBeGreaterThan(2);
  await page.screenshot({ path: 'test-results/agent-period.png' });

  await page.getByText('이번 달').click();
  await page.getByLabel('한 달 한도(달러)').fill('5');
  await page.getByRole('button', { name: '한도 저장' }).click();
  await expect(page.getByTestId('agent-spent')).toHaveText('0.00 / 5.00');
  await page.getByRole('button', { name: '새 대화' }).click();
  await page.getByRole('button', { name: '지난 대화' }).click();
  await page.getByRole('group', { name: '지난 대화' }).getByRole('button', { name: /지금 내 계좌를 설명해 주세요/ }).click();
  await expect(page.getByTestId('agent-run')).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => first.evaluate((e) => e.parentElement!.scrollWidth <= e.parentElement!.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/agent-phone.png' });
});

test('a stopped agent says why and asks nothing', async ({ page }) => {
  await page.route('**/api/v1/agent', async (route) => {
    const res = await route.fetch();
    if (!res.ok()) return route.fulfill({ response: res });
    await route.fulfill({ response: res, json: { ...(await res.json()), invented: false, ready: false, reason: '이번 달 비용 한도 10달러에 닿아 멈췄습니다.' } });
  });
  await connect(page, E2E_TOKEN);
  await openPanel(page, '에이전트');
  await expect(page.getByRole('tabpanel', { name: '에이전트' }).getByText('한도 10달러에 닿아 멈췄습니다')).toBeVisible();
  let asked = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/agent/runs')) asked++;
  });
  const box = page.getByRole('textbox', { name: '내 계좌에 대해 물어보세요' });
  await box.fill('질문');
  await expect(page.getByRole('button', { name: '묻기', exact: true })).toBeDisabled();
  await box.press('Enter');
  await page.getByRole('button', { name: '묻기', exact: true }).click({ force: true });
  await page.waitForTimeout(200);
  expect(asked).toBe(0);
});

test('the button that asks the agent also stops it, but not by a double click or a held key', async ({ page }) => {
  // The invented answer comes at once, so it is held back until it is stopped.
  let stops = 0;
  await page.route(/\/agent\/runs\/[^/]+(\/cancel)?$/, async (route) => {
    if (route.request().url().endsWith('/cancel')) stops++;
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), state: stops ? 'cancelled' : 'running', reason: '멈췄습니다', answer: [], facts: [] } });
  });
  await connect(page, E2E_TOKEN);
  await openPanel(page, '에이전트');
  const ask = page.getByRole('button', { name: '묻기', exact: true });
  const stop = page.getByRole('button', { name: '멈추기' });
  await page.getByRole('textbox', { name: '내 계좌에 대해 물어보세요' }).fill('오래 누른 질문');
  await ask.focus();
  await page.keyboard.down('Enter');
  await expect(stop).toBeFocused();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page.getByText('생각하는 중…')).toBeVisible();
  // Another conversation cannot ask meanwhile, and says why.
  await page.getByRole('button', { name: '새 대화' }).click();
  await expect(page.getByText('AI가 다른 일을 하고 있습니다')).toBeVisible();
  await expect(ask).toBeDisabled();
  await page.getByRole('button', { name: '지난 대화' }).click();
  await page.getByRole('group', { name: '지난 대화' }).getByRole('button', { name: /오래 누른 질문/ }).click();
  await expect(page.getByTestId('agent-run')).toHaveCount(1); // asked once
  await stop.press('Enter');
  await expect(page.getByTestId('agent-run')).toContainText('멈췄습니다');
  expect(await page.getByText('AI가 다른 일을 하고 있습니다').count()).toBe(0);
  await expect(ask).toBeFocused(); // the same button, so the keyboard keeps its place
  expect(stops).toBe(1);

  await page.getByRole('textbox', { name: '이어서 묻기' }).fill('두 번 누른 질문');
  await expect(ask).toBeEnabled();
  stops = 0;
  await ask.dblclick({ delay: 60 });
  await stop.press('Enter');
  await expect(page.getByTestId('agent-run').nth(1)).toContainText('멈췄습니다');
  expect(stops).toBe(1);
});

test('the agent opens as a column at the right, hears which screen it is asked about, and is a card on a phone', async ({ page }) => {
  const sent: { screen?: object }[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/agent/runs')) sent.push(r.postDataJSON());
  });
  const button = page.getByRole('button', { name: 'AI에게 묻기' });
  const panel = page.getByRole('tabpanel', { name: '에이전트' });
  const runs = page.getByTestId('agent-run');
  const columns = () => page.locator('.dock .dv-groupview').evaluateAll((all) => all.map((g) => Math.round(g.getBoundingClientRect().width)).sort((a, b) => a - b));
  // The first layout has no agent at this width, so the key is the first to read anything of it.
  await page.route('**/api/v1/workspaces/default', (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 404, json: {} }) : route.fulfill({ status: 200, json: {} })));
  await connect(page, E2E_TOKEN);
  await openPanel(page, '보유');
  await page.getByRole('group', { name: '보유 보기 방식' }).getByRole('button', { name: '목표' }).click();
  await expect(button).toHaveCount(0);
  const before = await columns();

  // The key by its place, which works with Hangul on as well.
  await page.keyboard.press('Control+KeyJ');
  await expect(panel.getByRole('textbox', { name: '내 계좌에 대해 물어보세요' })).toBeFocused();
  const [dock, side] = [(await page.getByTestId('workspace').boundingBox())!, (await panel.boundingBox())!];
  expect(side.x + side.width).toBeGreaterThan(dock.x + dock.width - 12);
  const along = page.getByRole('button', { name: /^보고 있는 화면 함께 보내기/ });
  await expect(along).toHaveText('보유 · 목표');
  await panel.getByRole('button', { name: '목표에서 얼마나 벗어났나요?' }).click();
  await page.keyboard.press('Enter');
  await expect(runs.first().getByTestId('agent-answer')).toBeVisible();
  await runs.first().getByText(/^AI에 보낸 것/).click();
  await expect(runs.first().locator('pre').first()).toContainText('지금 보는 화면: 보유 > 목표');
  await page.screenshot({ path: 'test-results/agent-side.png' });

  // The screen beside it can still be used, and what is asked next is about the new one.
  await page.getByRole('group', { name: '보유 보기 방식' }).getByRole('button', { name: '종목별' }).click();
  await page.getByRole('button', { name: 'Vanguard S&P 500 ETF' }).first().click();
  await expect(along).toHaveText('차트 · Vanguard S&P 500 ETF');
  await expect.poll(() => painted(page)).toBe(true);
  await panel.getByRole('textbox', { name: '이어서 묻기' }).fill('이 종목은 어떻게 움직였나요?');
  await page.keyboard.press('Enter');
  await expect(runs.nth(1).getByTestId('agent-answer')).toContainText(/가격 변화: −?[\d.]+%/);
  await page.screenshot({ path: 'test-results/agent-side-chart.png' });
  await along.click();
  await expect(along).toHaveAttribute('aria-pressed', 'false');
  await panel.getByRole('textbox', { name: '이어서 묻기' }).fill('화면은 빼고 물어요');
  await page.keyboard.press('Enter');
  await expect(runs.nth(2).getByTestId('agent-answer')).toBeVisible();
  expect(sent.map((q) => q.screen)).toEqual([{ name: 'targets' }, { name: 'chart', securities: ['US:VOO'] }, undefined]);

  // The same key goes to it from elsewhere, and closes it from inside. The others keep their widths, and it the conversation.
  await page.getByRole('navigation', { name: '패널 열기' }).getByRole('button', { name: '차트' }).focus();
  await page.keyboard.press('Control+KeyJ');
  await expect(panel.getByRole('textbox', { name: '이어서 묻기' })).toBeFocused();
  await page.keyboard.press('Control+KeyJ');
  await expect(panel).toHaveCount(0);
  await expect.poll(columns).toEqual(before);
  await page.keyboard.press('Control+KeyJ');
  await expect(runs).toHaveCount(3);
  await expect(runs.last()).toBeInViewport(); // not where the conversation began
  await closePanel(page, '에이전트');

  await page.setViewportSize({ width: 390, height: 800 });
  // It never lies over the panels: the corner of nearly every one holds figures.
  const [b, phone] = [(await button.boundingBox())!, (await page.getByTestId('workspace').boundingBox())!];
  expect(b.y).toBeGreaterThanOrEqual(phone.y + phone.height);
  await expect(page.getByRole('navigation', { name: '패널 열기' }).getByRole('button', { name: '에이전트' })).toHaveCount(0); // not twice in one bar
  await button.click();
  const card = page.getByRole('dialog', { name: 'AI에게 묻기' });
  await expect(along).toHaveText('차트 · Vanguard S&P 500 ETF'); // what was in use beside the agent
  await expect(runs).toHaveCount(3);
  await expect(card).toBeInViewport({ ratio: 1 });
  await expect.poll(() => card.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/agent-corner-phone.png' });
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(button).toBeFocused();
});

test('a wide screen starts with the agent at the right, beside charts that stay wide', async ({ page }) => {
  await page.route('**/api/v1/workspaces/default', (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 404, json: {} }) : route.fulfill({ status: 200, json: {} })));
  await page.setViewportSize({ width: 1728, height: 1000 });
  await connect(page, E2E_TOKEN);
  await expect(page.getByRole('tabpanel', { name: '에이전트' })).toBeVisible();
  const widths = await page.locator('.dock .dv-groupview').evaluateAll((all) => all.map((g) => Math.round(g.getBoundingClientRect().width)));
  expect(widths).toHaveLength(3);
  expect(Math.max(...widths)).toBeGreaterThan(760);
  expect(widths.toSorted((a, b) => a - b)[1]).toBe(392); // 400 less the space between columns
  await expect(page.getByTestId('today')).toBeVisible();
  await page.screenshot({ path: 'test-results/agent-default.png' });
  await page.setViewportSize({ width: 1280, height: 800 }); // a tab alone in its strip is never cut
  const alone = page.getByRole('banner').getByRole('tablist').filter({ has: page.locator('.dv-tab:only-child') });
  await expect.poll(() => alone.evaluateAll((all) => all.map((t) => t.scrollWidth - t.clientWidth))).toEqual([0, 0]);
});

test('the lessons open under the agent, and the columns keep their widths whatever comes and goes', async ({ page }) => {
  await page.route('**/api/v1/workspaces/default', (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 404, json: {} }) : route.fulfill({ status: 200, json: {} })));
  await page.setViewportSize({ width: 1728, height: 1000 });
  await connect(page, E2E_TOKEN);
  const place = async (name: string) => (await page.getByRole('tabpanel', { name, exact: true }).boundingBox())!;
  const [list, today, column] = [await place('관심종목'), await place('오늘의 점검'), await place('에이전트')];
  await openPanel(page, '배우기');
  const [agent, lessons] = [await place('에이전트'), await place('배우기')];
  expect([agent.x, agent.y, agent.width]).toEqual([column.x, column.y, column.width]);
  expect([lessons.x, lessons.width, lessons.height]).toEqual([agent.x, agent.width, agent.height]);
  expect(lessons.y).toBeGreaterThan(agent.y + agent.height);
  expect(await place('오늘의 점검')).toEqual(today);
  await page.getByTestId('lessons').getByRole('button').first().click();
  await expect(page.getByRole('button', { name: /^보고 있는 화면 함께 보내기/ })).toHaveText('오늘의 점검'); // not what is beside it
  await page.screenshot({ path: 'test-results/learning-side.png' });

  // Each has the column to itself when the other is closed, and its own half again when it is back.
  await closePanel(page, '에이전트');
  expect(await place('배우기')).toEqual(column);
  await openPanel(page, '에이전트');
  expect([await place('에이전트'), await place('배우기')]).toEqual([agent, lessons]);

  // Without a wide panel the two fill its place, and give it back to the next one. So does one alone.
  for (const name of ['오늘의 점검', '차트', '비교', '보유', '분류 · 가정']) {
    const tab = page.locator('.dv-tab', { hasText: name });
    await tab.click();
    await tab.locator('.dv-default-tab-action').click();
    await expect(tab).toHaveCount(0);
  }
  expect((await place('배우기')).width).toBeGreaterThan(today.width);
  await openPanel(page, '오늘의 점검');
  expect([await place('오늘의 점검'), await place('에이전트'), await place('배우기')]).toEqual([today, agent, lessons]);
  await closePanel(page, '배우기');
  await closePanel(page, '오늘의 점검');
  await expect(page.getByRole('button', { name: /^보고 있는 화면 함께 보내기/ })).toHaveCount(0); // what is closed is not asked about
  await openPanel(page, '차트');
  expect([await place('차트'), await place('에이전트')]).toEqual([today, column]);

  // The watchlist alone fills the screen, and is as narrow as before beside the next one.
  await closePanel(page, '차트');
  await closePanel(page, '에이전트');
  expect((await place('관심종목')).width).toBeGreaterThan(today.width);
  await openPanel(page, '오늘의 점검');
  await openPanel(page, '에이전트');
  expect([await place('관심종목'), await place('오늘의 점검'), await place('에이전트')]).toEqual([list, today, column]);

  // Two wide ones side by side are as wide as each other, as those two are, but not one column.
  await openPanel(page, '차트');
  await page.locator('.dv-tab', { hasText: '차트' }).dragTo(page.getByRole('tabpanel', { name: '차트' }), { targetPosition: { x: today.width - 40, y: 300 } });
  const [left, right] = [await place('오늘의 점검'), await place('차트')];
  expect(right.x).toBeGreaterThan(left.x + left.width);
  await closePanel(page, '에이전트');
  await openPanel(page, '배우기');
  expect([await place('오늘의 점검'), await place('차트'), await place('배우기')]).toEqual([left, right, column]);

  // What is at the side does not take the room of the watchlist, even where it is the widest.
  await page.mouse.move(column.x - 4, 500);
  await page.mouse.down();
  await page.mouse.move(column.x - 204, 500, { steps: 5 });
  await page.mouse.up();
  const side = await place('배우기');
  expect(side.width).toBeGreaterThan(left.width);
  await closePanel(page, '관심종목');
  expect(await place('배우기')).toEqual(side);

  // In a narrow window both are tabs.
  await closePanel(page, '배우기');
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(async () => (await place('차트')).x + (await place('차트')).width).toBeLessThan(1024);
  const centre = await place('오늘의 점검');
  for (const name of ['에이전트', '배우기']) {
    await openPanel(page, name);
    expect(await place(name)).toEqual(centre);
  }
  const back = page.getByRole('button', { name: '목록으로' });
  await page.getByTestId('lessons').getByRole('button').first().click();
  await expect(back).toBeVisible();
  await openPanel(page, '오늘의 점검');
  await openPanel(page, '배우기');
  await expect(back).toBeVisible(); // the lesson goes on

  // A phone has the same layout. The watchlist opened there is not the widest one here.
  await page.setViewportSize({ width: 390, height: 800 });
  await openPanel(page, '관심종목');
  await page.setViewportSize({ width: 1728, height: 1000 });
  await expect.poll(async () => (await place('배우기')).width - (await place('관심종목')).width).toBeGreaterThan(100);

  // From behind another tab they do not cover the screen, but go to the side if there is room.
  await closePanel(page, '차트');
  await openPanel(page, '에이전트');
  expect(await place('에이전트')).toEqual(column);
  await openPanel(page, '오늘의 점검');
  await openPanel(page, '배우기');
  expect([await place('에이전트'), await place('배우기')]).toEqual([agent, lessons]);
  await expect(page.getByRole('tabpanel', { name: '오늘의 점검' })).toBeVisible();
});

test('on a phone a question goes on while the agent is closed, and its button says when the answer is there', async ({ page }) => {
  let held = true; // the invented answer comes at once
  await page.route(/\/agent\/runs\/[^/]+$/, async (route) => {
    const res = await route.fetch();
    const run = await res.json();
    await route.fulfill({ response: res, json: held ? { ...run, state: 'running', answer: [], facts: [] } : run });
  });
  await connect(page, E2E_TOKEN);
  await closePanel(page, '에이전트');
  await page.setViewportSize({ width: 390, height: 800 });
  const button = page.getByRole('button', { name: /AI에게 묻기|답하는 중|답이 왔습니다/ });
  await button.click();
  await page.getByRole('textbox', { name: '내 계좌에 대해 물어보세요' }).fill('지금 내 계좌는 어떤가요?');
  await page.keyboard.press('Enter');
  await expect(page.getByText('생각하는 중…')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button).toHaveText(/^답하는 중…/);
  held = false;
  await expect(button).toHaveText(/^답이 왔습니다/);
  await button.click();
  await expect(page.getByTestId('agent-answer')).toBeVisible();
  await page.getByRole('dialog', { name: 'AI에게 묻기' }).getByRole('button', { name: '닫기' }).click();
  await expect(button).toHaveText(/^AI에게 묻기/);
});

test('a lesson is asked before it is explained, marked by the server, and help makes it practice', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '배우기');
  const lessons = page.getByTestId('lessons').getByRole('button');
  await expect(lessons).toHaveCount(7);
  await page.screenshot({ path: 'test-results/learning.png' });
  await lessons.nth(0).click();
  const back = page.getByRole('button', { name: '목록으로' });
  await expect(back).toBeFocused(); // at the top, wherever the list was scrolled to
  const form = page.getByRole('form', { name: '문제' });
  await expect(form.getByRole('button', { name: '답하기' })).toBeDisabled();
  await form.getByRole('radio').first().check();
  await form.getByRole('button', { name: '답하기' }).click();
  const result = page.getByTestId('lesson-result');
  await expect(result).toContainText(/맞습니다|틀렸습니다/);
  await expect(result).toBeFocused();
  await expect(result).not.toContainText('연습으로 칩니다'); // nothing was seen before it
  await page.getByRole('button', { name: '설명 보기' }).click();
  await expect(page.getByRole('region', { name: '설명' })).toBeVisible();
  await result.getByRole('button', { name: '한 문제 더(연습)' }).click();
  await expect(form).toContainText('연습으로 칩니다');
  await page.getByRole('textbox', { name: /AI에게 묻기/ }).fill('어디서 시작하나요?');
  await page.getByRole('button', { name: '묻기', exact: true }).click();
  await expect(page.getByTestId('agent-answer')).toContainText('힌트');
  await page.screenshot({ path: 'test-results/lesson.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(() => form.evaluate((e) => e.parentElement!.scrollWidth <= e.parentElement!.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/lesson-phone.png' });
  await back.click();
  await expect(lessons.nth(0)).toContainText('배우는 중');
  await expect(lessons.nth(0)).toBeFocused();
});

test('today keeps the chart evidence and the review across reloads', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '오늘의 점검');
  const home = page.getByTestId('today');
  await expect(home).toContainText('총자산');
  await expect(home).toContainText('자동 기록');
  await expect(home.getByTestId('today-return')).toContainText('%');
  await expect(home).toContainText('보유 종목 평가 수익률');
  await home.getByRole('button', { name: '전체 보유 →' }).click();
  await page.getByRole('button', { name: '삼성전자', exact: true }).first().click();
  await expect(page.getByTestId('chart-title')).toContainText('삼성전자');
  await page.getByRole('button', { name: '판단 노트 쓰기' }).click();
  const editor = page.getByRole('dialog', { name: '판단 노트' });
  await editor.getByLabel('판단과 이유').fill('실적 확인 전까지 판단을 보류합니다.');
  await page.keyboard.press('Escape'); // put away, not thrown away
  await page.getByRole('button', { name: '판단 노트 쓰기' }).click();
  await expect(editor.getByLabel('판단과 이유')).toHaveValue('실적 확인 전까지 판단을 보류합니다.');
  const save = editor.getByRole('button', { name: '노트 저장' });
  await expect(save).toBeDisabled();
  await editor.getByLabel('다시 확인할 조건').fill('다음 실적 발표');
  await editor.getByLabel('재검토 날짜').fill('2025-01-01');
  await save.click();
  await expect(editor).toBeHidden();
  await page.getByRole('button', { name: '시세 새로 받기' }).click();
  await openPanel(page, '오늘의 점검');
  const notes = home.getByRole('region', { name: '판단 노트' });
  await expect(notes).toContainText('재검토 1건');
  await expect(notes).toContainText('삼성전자');
  await home.getByRole('button', { name: /^S&P 500 .*모자람$/ }).click(); // what is off leads to where it can be changed
  await expect(page.getByTestId('targets')).toBeVisible();
  await openPanel(page, '오늘의 점검');
  await notes.getByRole('button', { name: '당시 근거 열기' }).click();
  await expect(notes.getByRole('img', { name: '기록 당시 일봉 추이' })).toBeVisible();
  await expect(notes).toContainText('당시 총자산');
  await page.screenshot({ path: 'test-results/today.png' });
  await notes.getByRole('button', { name: '검토 완료' }).click();
  await notes.getByRole('button', { name: '완료로 남기기' }).click(); // it cannot be taken back, so it asks
  await expect(notes).toContainText('검토 완료 ·');
  await page.reload();
  await openPanel(page, '오늘의 점검');
  await expect(notes).toContainText('검토 완료 ·');
  await expect(notes).toContainText('다음 실적 발표');
  await page.setViewportSize({ width: 390, height: 820 });
  await expect(home).toBeVisible();
  await expect.poll(() => home.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.screenshot({ path: 'test-results/today-mobile.png' });
});

test('screen all listings, filter on risk and open a stock chart', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await openPanel(page, '종목 스크리너');
  const panel = page.getByRole('region', { name: '종목 스크리너' });
  await panel.getByRole('button', { name: /나머지 .*개 분석/ }).click();
  await expect(panel.getByRole('button', { name: /나머지 .*개 분석|중지/ })).toHaveCount(0);
  await expect(panel.locator('tbody tr').nth(8)).toBeVisible();
  await panel.getByLabel('연 변동성 상한 (%)').fill('0');
  await expect(panel.getByRole('status')).toContainText('조건 일치 0개');
  await panel.getByText('필터 초기화').click();
  await panel.getByRole('button', { name: '미국', exact: true }).click();
  await panel.getByLabel('검색할 종목').fill('AAPL');
  await panel.getByRole('button', { name: '조회', exact: true }).click();
  await expect(panel.getByRole('status')).toContainText('조건 일치 1개');
  await page.screenshot({ path: 'test-results/screener.png' });
  await panel.getByRole('button', { name: '애플', exact: true }).click();
  await expect(page.locator('.chart-panel header')).toContainText('AAPL');
});

test('a refused screen says so and goes on from the same listing', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  const offsets: number[] = [];
  let refused = false;
  await page.route('**/api/v1/screener?*', async (route) => {
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'));
    offsets.push(offset);
    if (offset < 8 || refused) return route.continue();
    refused = true;
    const origin = await page.evaluate(() => location.origin);
    await route.fulfill({
      status: 503, contentType: 'application/problem+json', headers: { 'Access-Control-Allow-Origin': origin },
      body: JSON.stringify({ status: 503, detail: '증권사 호출 한도를 넘었습니다. 잠시 뒤 다시 시도하세요' })
    });
  });
  await openPanel(page, '종목 스크리너');
  const panel = page.getByRole('region', { name: '종목 스크리너' });
  const rest = panel.getByRole('button', { name: /나머지 .*개 분석/ });
  await rest.click();
  await expect(panel.getByRole('alert')).toContainText('호출 한도');
  await expect(panel.locator('tbody tr')).toHaveCount(8);
  await page.screenshot({ path: 'test-results/screener-refused.png' });
  await rest.click();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.locator('tbody tr').nth(8)).toBeVisible();
  expect(offsets.slice(0, 3)).toEqual([0, 8, 8]);
});
