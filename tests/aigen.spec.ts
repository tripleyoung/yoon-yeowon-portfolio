import { expect, test, type Page } from '@playwright/test';

const route = '/aigen/';
const pdfPath = '/assets/yoon-yeowon-sk-aigen-portfolio.pdf';
const browserErrors = new WeakMap<Page, string[]>();

const forbiddenIpPattern =
  /World-GRAM|world-gram|요약본만|Apex-Infer|\bApex\b|TLQ|OHD|Householder|Dory|Astra|TheoremFlow|SkinTokens|CuMesh|Pixal3D|rkyv|LMDB|NANITE|3DGS|ilhae|ugot-ai|dory-ko-astra|world-gram-llm|픽스사인|FixSign|모두의 창업|Q 운세|Q운세|가상 오디오 드라이버|가상 드라이버|BlackHole|수익 서비스로 채운|유입을 뒤집은|\bRust\b|러스트|macOS|Apple 공증|1\.63-bit|RTX 4090|양자화|1,210토큰|추론|토큰|프로세스|대역폭/i;
const unicodeEmojiPattern =
  /[\u{1F300}-\u{1FAFF}\u2600-\u26FF\u2700-\u27BF\u{1F1E6}-\u{1F1FF}]/u;

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
});

test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page) ?? []).toEqual([]);
});

test('serves SK AIGEN portfolio route cleanly with zero layout overflow, zero leaks, and crisp media', async ({
  page,
}, testInfo) => {
  const failedAssets: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon.ico')) {
      failedAssets.push(`${res.status()} ${res.url()}`);
    }
  });

  const response = await page.goto(route, { waitUntil: 'networkidle' });
  expect(response?.status()).toBe(200);
  await page.evaluate(() => document.fonts?.ready);

  expect(failedAssets, 'all CSS, images, and favicons must return HTTP < 400').toEqual([]);

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(forbiddenIpPattern);
  expect(bodyText).not.toMatch(unicodeEmojiPattern);
  expect(bodyText).toContain('SK AIGEN');
  expect(bodyText).toContain('정식 출시 전 시제품');
  expect(bodyText).toContain('365MB');
  expect(bodyText).toContain('3.4~4.3배');
  expect(bodyText).toContain('과학기술정보통신부 장관상');
  expect(bodyText).toContain('프로그램 하나로');

  const sectionCount = await page.locator('section.a4-sheet').count();
  expect(sectionCount).toBe(4);

  const imgStates = await page.evaluate(() =>
    Array.from(document.querySelectorAll('img')).map((img) => ({
      src: img.getAttribute('src'),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
    })),
  );
  expect(imgStates.length).toBe(4);
  for (const img of imgStates) {
    expect(img.complete, `${img.src} failed to load`).toBe(true);
    expect(img.naturalWidth, `${img.src} has zero naturalWidth`).toBeGreaterThan(0);
    expect(img.naturalHeight, `${img.src} has zero naturalHeight`).toBeGreaterThan(0);
  }

  const chartBoxes = await page.evaluate(() =>
    Array.from(document.querySelectorAll('svg.svg-chart')).map((el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height };
    }),
  );
  expect(chartBoxes.length).toBe(1);
  for (const box of chartBoxes) {
    expect(box.width).toBeGreaterThan(180);
    expect(box.height).toBeGreaterThan(20);
  }

  const externalTargetCheck = await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[target="_blank"]')).map((a) => ({
      href: a.getAttribute('href'),
      rel: a.getAttribute('rel') ?? '',
    })),
  );
  for (const link of externalTargetCheck) {
    expect(link.rel, `${link.href} missing noopener`).toContain('noopener');
    expect(link.rel, `${link.href} missing noreferrer`).toContain('noreferrer');
  }

  if (testInfo.project.name === 'desktop') {
    const headerStats = await page.evaluate(() => {
      const header = document.querySelector('header.site-header');
      const rect = header?.getBoundingClientRect();
      const navLinks = Array.from(document.querySelectorAll('.site-nav a')).map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return {
          text: el.textContent?.trim(),
          rects: range.getClientRects().length,
        };
      });
      return { height: rect?.height ?? 0, navLinks };
    });
    expect(headerStats.height).toBeLessThanOrEqual(80);
    for (const item of headerStats.navLinks) {
      expect(item.rects, `nav link wrapped: ${item.text}`).toBe(1);
    }
  }
});

test('serves dedicated SK AIGEN PDF asset cleanly', async ({ request }) => {
  const res = await request.get(pdfPath);
  expect(res.ok(), `GET ${pdfPath} must return 200`).toBe(true);
  expect(res.headers()['content-type']).toMatch(/application\/pdf/);
  const body = await res.body();
  expect(body.subarray(0, 5).toString()).toBe('%PDF-');
  expect(body.byteLength).toBeGreaterThan(50_000);
  expect(body.byteLength).toBeLessThan(20 * 1024 * 1024);
});
