import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// The pictures of the latest character stay out of the public copy (.gitattributes).
const drawn = existsSync(join(__dirname, '../assets/me-face.webp'));

const cases = [
  { file: '/camp-lease.html', name: '계약서 특약 점검기', number: '24건 중 23건' },
  { file: '/camp-napda.html', name: '냅다 NAPDA', number: '0.0594달러' },
];
const steps = ['문제', '내 역할 · 판단', '과정', '결과', '배운 점', '링크'];

test('the three project slots hold two cases and one waiting', async ({ page }) => {
  await page.goto('/#camp');
  const cards = page.locator('#camp .camp-card');
  await expect(cards).toHaveCount(3);
  for (const item of cases) {
    const card = cards.filter({ hasText: item.name });
    await expect(card.getByRole('link', { name: /케이스 보기/ })).toHaveAttribute('href', item.file.slice(1));
  }
  await expect(cards.nth(2)).toContainText(/최종 프로젝트 · 예정.*다온 사주 개선/s);
  await expect(cards.nth(2).getByRole('link')).toHaveCount(0);
  await expect(page.locator('#top .camp-strengths li')).toHaveCount(3);
});

for (const item of cases) {
  test(`${item.name} case reads in the six-step order and fits the screen`, async ({ page }) => {
    const failed: string[] = [];
    page.on('pageerror', (error) => failed.push(String(error)));
    page.on('response', (response) => {
      if (!drawn && response.url().includes('/assets/me-face')) return;
      if (response.status() >= 400 && new URL(response.url()).host === new URL(page.url()).host) failed.push(response.url());
    });
    await page.goto(item.file);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(item.name);
    await expect(page.locator('.camp-step h2')).toHaveText(steps.map((step, index) => `${index + 1} ${step}`));
    await expect(page.locator('.camp-step').nth(3)).toContainText(item.number);
    // The step bar follows the reading and never leaves the screen.
    const bar = page.getByRole('navigation', { name: '이 글의 단계' });
    await expect(bar.getByRole('link')).toHaveCount(6);
    for (const [name, id] of [['결과', 's4'], ['판단', 's2'], ['링크', 's6']]) {
      await bar.getByRole('link', { name, exact: true }).click();
      await expect(bar.locator('[aria-current="step"]')).toHaveText(name);
      await expect(bar).toBeInViewport();
      // The page scrolls smoothly: wait until the heading has come to rest below the bar.
      await expect
        .poll(async () => {
          const heading = (await page.locator(`#${id}`).boundingBox())!;
          const barBox = (await bar.boundingBox())!;
          return heading.y - (barBox.y + barBox.height);
        })
        .toBeGreaterThanOrEqual(0);
    }
    const links = page.locator('.camp-links a');
    expect(await links.count()).toBeGreaterThanOrEqual(2);
    for (const link of await links.all()) await expect(link).toHaveAttribute('href', /^https:\/\//);
    const shot = page.locator('.camp-shot :is(img, video)');
    await expect(shot).toBeVisible();
    if (item.file.includes('napda')) {
      // The film we made plays by itself, silent, and its reader can stop it.
      await shot.scrollIntoViewIfNeeded();
      await expect.poll(() => shot.evaluate((film: HTMLVideoElement) => film.currentTime > 0 && !film.paused && film.muted && film.controls)).toBe(true);
    } else expect(await shot.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('link', { name: /프로젝트 3칸으로 돌아가기/ }).click();
    await expect(page).toHaveURL(/\/#camp$/);
    expect(failed).toEqual([]);
  });
}
