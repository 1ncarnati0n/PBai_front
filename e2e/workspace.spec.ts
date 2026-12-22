import { expect, test, type Page } from '@playwright/test';
import { E2E_TOKEN } from '../playwright.config';

async function connect(page: Page, token: string) {
  await page.goto('/');
  await page.getByLabel('서버 주소').fill('http://127.0.0.1:18780');
  await page.getByLabel(/API 토큰/).fill(token);
  await page.getByRole('button', { name: '연결' }).click();
}

test('a wrong token is refused with a clear message', async ({ page }) => {
  await connect(page, 'wrong');
  await expect(page.getByRole('alert')).toHaveText('토큰이 맞지 않습니다.');
});

test('the layout is saved to the backend and restored after a reload', async ({ page }) => {
  await connect(page, E2E_TOKEN);
  await expect(page.getByTestId('source')).toHaveText('MOCK');
  const tab = (name: string) => page.locator('.dv-tab', { hasText: name });
  for (const name of ['관심종목', '차트', '보유']) await expect(tab(name)).toBeVisible();
  // Docked, not stacked: without dockview's stylesheet the tabs fall into one column.
  const [left, right] = [await tab('관심종목').boundingBox(), await tab('차트').boundingBox()];
  expect(right!.x).toBeGreaterThan(left!.x + 100);
  expect(right!.y).toBe(left!.y);

  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/api/v1/workspaces/default'));
  await tab('보유').click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByTestId('layout-status')).toHaveText('저장됨');

  await page.reload(); // the saved connection reconnects; the layout comes from the server
  await expect(page.getByTestId('layout-status')).toHaveText('레이아웃 복원됨');
  await expect(tab('보유')).toHaveClass(/dv-active-tab/);
  // The holdings panel shows the mock portfolio as the backend computed it, formatted only.
  await expect(page.getByTestId('total-krw')).toHaveText('38,883,100원');
  await expect(page.getByTestId('usd-exposure')).toHaveText('USD 70.58% · KRW 29.42%');
  await expect(page.getByRole('cell', { name: /Vanguard S&P 500 ETF/ })).toBeVisible();
  // 새로고침 stores a new snapshot; the numbers are the same mock account.
  const captured = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/snapshots'));
  await page.getByRole('button', { name: '새로고침' }).click();
  expect((await captured).status()).toBe(201);
  await expect(page.getByRole('button', { name: '새로고침' })).toBeEnabled();
  await expect(page.getByTestId('total-krw')).toHaveText('38,883,100원');
  await page.screenshot({ path: 'test-results/workspace.png' });
});
