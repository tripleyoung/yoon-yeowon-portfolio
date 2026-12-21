import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const projectNames = [
  'Modak',
  'UGOT Live 음성 AI',
  'UGOT Space',
  'Q 운세',
  'UGOT Platform',
];

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(dimensions.viewport, 'mobile content should not enlarge the layout viewport').toBe(page.viewportSize()!.width);
  expect(dimensions.document, 'document should fit the viewport').toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.body, 'body should fit the viewport').toBeLessThanOrEqual(dimensions.viewport);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  (page as Page & { portfolioErrors: string[] }).portfolioErrors = errors;
  // The document view: what phones, print and "문서로 보기" show. The space view has its own tests below.
  await page.goto('/?view=doc');
});

test.afterEach(async ({ page }) => {
  expect((page as Page & { portfolioErrors: string[] }).portfolioErrors, 'browser errors').toEqual([]);
});

test('all projects and their images remain readable without horizontal overflow', async ({ page }) => {
  await expect(page).toHaveTitle(/윤여원/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.locator('#projects article')).toHaveCount(projectNames.length);
  await expectNoHorizontalOverflow(page);

  for (const name of projectNames) {
    const project = page.getByRole('article', { name, exact: true });
    await project.scrollIntoViewIfNeeded();
    await expect(project.getByRole('heading', { name, exact: true })).toBeVisible();
    const image = project.getByRole('img');
    await expect(image).toHaveAttribute('alt', /\S/);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    await expectNoHorizontalOverflow(page);
  }
});

test('top menu items never wrap and the header fits the viewport', async ({ page }) => {
  // 10/13: at 390px '해결 기록' and '개발하는 방식' broke onto two lines.
  const items = await page.locator('header nav a').evaluateAll(links => links
    .filter(link => (link as HTMLElement).offsetParent !== null)
    .map(link => {
      const range = document.createRange();
      range.selectNodeContents(link);
      // Rects that overlap vertically share a line (the arrow glyph sits a little higher than the text).
      let lines = 0;
      let bottom = -Infinity;
      for (const rect of [...range.getClientRects()].filter(r => r.width > 0).sort((a, b) => a.top - b.top)) {
        if (rect.top >= bottom - 1) lines += 1;
        bottom = Math.max(bottom, rect.bottom);
      }
      const box = link.getBoundingClientRect();
      return { text: link.textContent!.trim(), lines, right: box.right, left: box.left };
    }));
  expect(items.length).toBeGreaterThanOrEqual(3);
  const width = page.viewportSize()!.width;
  for (const item of items) {
    expect(item.lines, `"${item.text}" stays on one line`).toBe(1);
    expect(item.left, `"${item.text}" starts inside the viewport`).toBeGreaterThanOrEqual(0);
    expect(item.right, `"${item.text}" ends inside the viewport`).toBeLessThanOrEqual(width);
  }
  const header = await page.locator('.header-inner').evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth }));
  expect(header.scroll, 'header content fits its row').toBeLessThanOrEqual(header.client);
  await expectNoHorizontalOverflow(page);
});

test('Modak leads, and Space and Q 운세 show concrete work, service links and a dated PDF reference', async ({ page }) => {
  const modak = page.locator('#projects article').first();
  await expect(modak).toHaveAttribute('id', 'modak');
  await expect(modak.getByRole('link', { name: 'Modak 들어가기' })).toHaveAttribute('href', 'https://modak.ugot.uk/');
  // 12/18: the front page carries career only; no project links into a problem record.
  await expect(modak.locator('a[href^="#case-"]')).toHaveCount(0);
  await expect(modak.locator('img')).toHaveJSProperty('complete', true);
  expect(await modak.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280);
  const space = page.locator('#space');
  await expect(space).toContainText('Codex 로컬 실행·검증 환경');
  await expect(space).toContainText('상태가 바뀐 부분만');
  await expect(space.getByRole('link', { name: 'Space 서비스' })).toHaveAttribute('href', 'https://space.ugot.uk/');
  await expect(page.locator('#fortune')).toContainText('아버지가 사주 관련 핵심 기능을 맡고');
  await expect(page.locator('#fortune').getByRole('link', { name: '웹 서비스' })).toHaveAttribute('href', 'https://fortune.ugot.uk/ko/home');
  // The PDF is this page printed (tools/portfolio/print-pdf.mjs); the closing states its date and page count.
  await expect(page.locator('.closing')).toContainText('2026.12.19에 갱신한 11페이지');
  await expect(page.locator('.closing')).toContainText('이 페이지를 그대로 인쇄해 만들어');
  await expect(page.locator('.hero .eyebrow')).toContainText('YOUN YEO WON');
  for (const link of await page.locator('a[target="_blank"]').all()) {
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
});

test('the front page opens with a name and role at a modest size, not a slogan', async ({ page }) => {
  // Instructor review 2026-12-02: for a resume-like page, shrink the header and lead with what must be said.
  const title = page.locator('#intro-title');
  await expect(title).toHaveText('윤여원 AI 프로덕트 엔지니어');
  expect(await title.evaluate((h) => parseFloat(getComputedStyle(h).fontSize))).toBeLessThanOrEqual(44);
  await expect(page).toHaveTitle('윤여원 — AI 프로덕트 엔지니어 포트폴리오');
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', '윤여원 — AI 프로덕트 엔지니어 포트폴리오');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/assets\/og-home\.png$/);
});

test('line breaks hidden on phones never glue two words together', async ({ page }) => {
  // Phones hide the hero note's <br>. A <br> with no space on either side would print "않게하는" as one word.
  const glued = await page.evaluate(() =>
    [...document.querySelectorAll('br')]
      .filter((br) => getComputedStyle(br).display === 'none')
      .map((br) => [br.previousSibling?.textContent ?? '', br.nextSibling?.textContent ?? ''])
      .filter(([before, after]) => before.trim() !== '' && after.trim() !== '' && !/\s$/.test(before) && !/^\s/.test(after))
      .map(([before, after]) => `${before.trim().slice(-6)}|${after.trim().slice(0, 6)}`),
  );
  expect(glued).toEqual([]);
});

test('the voice AI project shows the quantization and fine-tuning work, and the UGOT Live card links to it', async ({ page }) => {
  await expect(page.locator('#top .note-tags')).toContainText('AI 경량화');
  const voice = page.locator('#voice-ai');
  await expect(voice.locator('h3')).toHaveText('UGOT Live 음성 AI');
  await expect(voice).toContainText('Metal 컴퓨트 셰이더');
  await expect(voice).toContainText('3.9GB에서 1.1GB');
  // The comparison keeps the measure where the public model is still ahead.
  await expect(voice).toContainText('17.71% 대 14.97%');
  await expect(voice.getByRole('link', { name: /음성 인식 4비트 모델/ })).toHaveAttribute('href', 'https://huggingface.co/yeowon/qwen3_asr_1.7b_ko-MLX-4bit');
  await expect(voice.getByRole('link', { name: /음성 합성 파인튜닝 모델/ })).toHaveAttribute('href', 'https://huggingface.co/yeowon/index-tts-ko');
  // The card keeps one pointer instead of repeating the numbers, and the pointer has to look like a link.
  const pointer = page.locator('.live-facts a[href="#voice-ai"]');
  await expect(pointer).toHaveText('UGOT Live 음성 AI');
  await expect(pointer).toHaveCSS('text-decoration-line', 'underline');
});

test('keyboard skip link and navigation bring the destination below the sticky header', async ({ page }) => {
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: '본문 바로가기' });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);

  const navigation = page.getByRole('navigation', { name: '주요 메뉴' });
  for (const [label, target] of [['프로젝트', '#projects'], ['경력', '#cases']]) {
    await navigation.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${target}$`));
    const heading = page.locator(target).getByRole('heading', { level: 2 }).first();
    await expect(heading).toBeInViewport();
    const headingBounds = await heading.boundingBox();
    const headerBounds = await page.getByRole('banner').boundingBox();
    expect(headingBounds!.y).toBeGreaterThanOrEqual(headerBounds!.y + headerBounds!.height);
  }

  await page.getByRole('contentinfo').getByRole('link', { name: '맨 위로' }).click();
  await expect(page).toHaveURL(/#top$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
});

test('design decisions expand and collapse with the keyboard', async ({ page }) => {
  const decisions = page.locator('#projects details');
  // Space folds the old tool cards into one; the platform card keeps its design note.
  await expect(decisions).toHaveCount(1);
  for (const decision of await decisions.all()) {
    const summary = decision.locator('summary');
    const explanation = decision.locator('p');
    await expect(explanation).toBeHidden();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(explanation).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press('Space');
    await expect(explanation).toBeHidden();
    await expect(summary).toBeFocused();
  }
});

test('image previews preserve captions, keyboard focus and reading position', async ({ page }) => {
  const previews = page.locator('#projects a[data-image-title]');
  await expect(previews).toHaveCount(projectNames.length);

  for (const [index, preview] of (await previews.all()).entries()) {
    await preview.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    const title = await preview.getAttribute('data-image-title');
    const alt = await preview.locator('img').getAttribute('alt');
    const caption = await preview.locator('..').locator('figcaption').innerText();
    if (index === 0) {
      await preview.focus();
      await page.keyboard.press('Enter');
    } else {
      await preview.click();
    }

    const dialog = page.getByRole('dialog', { name: title!, exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img', { name: alt!, exact: true })).toBeVisible();
    await expect(dialog.locator('.dialog-caption')).toHaveText(caption);
    const closeButton = dialog.getByRole('button', { name: '이미지 닫기' });
    await expect(closeButton).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');

    if (index % 2 === 0) await page.keyboard.press('Escape');
    else await closeButton.click();

    await expect(dialog).toBeHidden();
    await expect(preview).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
  }
});

test('local links resolve and the PDF action downloads a real PDF', async ({ page, request }) => {
  const anchors = await page.locator('a[href]').evaluateAll(elements => elements.map(element => (element as HTMLAnchorElement).href));
  const origin = new URL(page.url()).origin;
  const localPaths = new Set<string>();
  const otherAnchors: Record<string, Set<string>> = {};
  for (const href of anchors) {
    const target = new URL(href);
    if (target.origin !== origin) continue;
    if (target.hash && target.pathname === new URL(page.url()).pathname) {
      await expect(page.locator(target.hash), `${href} should have an anchor target`).toHaveCount(1);
    } else {
      localPaths.add(target.pathname);
      if (target.hash) (otherAnchors[target.pathname] ??= new Set()).add(decodeURIComponent(target.hash.slice(1)));
    }
  }
  for (const path of localPaths) {
    const response = await request.get(path);
    expect(response.ok(), `${path} should load`).toBe(true);
    const body = otherAnchors[path] ? await response.text() : '';
    for (const id of otherAnchors[path] ?? []) expect(body, `${path}#${id} should have an anchor target`).toContain(`id="${id}"`);
  }

  const downloadLink = page.getByRole('link', { name: '포트폴리오 PDF 받기' });
  const pdfResponse = await request.get((await downloadLink.getAttribute('href'))!);
  expect(pdfResponse.headers()['content-type']).toMatch(/application\/pdf/);
  expect((await pdfResponse.body()).subarray(0, 5).toString()).toBe('%PDF-');
  const downloadPromise = page.waitForEvent('download');
  await downloadLink.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('yoon-yeowon-portfolio.pdf');
  expect(await download.failure()).toBeNull();
  const downloadedFile = await download.path();
  expect((await readFile(downloadedFile!)).subarray(0, 5).toString()).toBe('%PDF-');
  await expect(page).toHaveTitle(/윤여원/);
});

test('the career timeline shows one era at a time', async ({ page }) => {
  const map = page.getByRole('group', { name: '경력 연표' });
  const shown = () => page.locator('.jm-item:visible');
  await expect(shown()).toHaveCount(1);
  await expect(page.locator('#era-own')).toBeVisible();

  for (const id of ['era-xr', 'era-aiffel', 'era-meta', 'era-own']) {
    const node = map.locator(`[data-item="${id}"]`);
    await node.click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(shown()).toHaveCount(1);
    await expect(page.locator(`#${id} h3`)).toBeInViewport();
    await expect(node).toHaveAttribute('aria-current', 'true');
  }
  await expectNoHorizontalOverflow(page);
});

test('without scripts every era is listed', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('.jm-item:visible')).toHaveCount(4);
  await expect(page.locator('.cs-fig')).toHaveCount(0);
  await context.close();
});

test('the front page carries the career only: no problem record and no troubleshooting notes', async ({ page, request }) => {
  // 12/18: the author keeps only what they can explain in person; the notes page is taken down with them.
  await expect(page.locator('#cases .jm-item')).toHaveCount(4);
  await expect(page.locator('.cs-case, .tl-point, .jm-points, .cases-more, #cause-map, [id^="case-"]')).toHaveCount(0);
  await expect(page.locator('a[href*="notes/"], a[href^="#case-"], a[href^="#cause-"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: '경력', exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('해결 기록');
  expect((await request.get('/notes/')).status()).toBe(404);
});

test('the page carries no glossary, no term links and no working-method section', async ({ page }) => {
  // 12/18: only the author's own work and cases stay; a link that goes nowhere must not be left behind.
  await expect(page.locator('#glossary, #approach, a.term')).toHaveCount(0);
  const dangling = await page.locator('a[href^="#"]').evaluateAll(links =>
    links.map(link => link.getAttribute('href')!).filter(href => href.length > 1 && !document.getElementById(href.slice(1))));
  expect(dangling).toEqual([]);
});

test('the toolkit says why it exists, how it differs from an agent, where it runs and who uses it', async ({ page }) => {
  const facts = page.locator('.bundle-facts');
  await expect(facts.locator('dt')).toHaveText(['왜 만들었나', 'Hermes 같은 에이전트와 다른 점', '어디서 도나', '누가 쓰나']);
  // 12/18: the notes are gone, and with them the count of fact sentences the page used to state.
  await expect(facts).not.toContainText('사실 문장');
  await expectNoHorizontalOverflow(page);
});

test('the PDF is the printed page: its page count is the one the closing states, and Modak is in it', async ({ page, request }) => {
  const said = (await page.locator('.closing').textContent())!.match(/(\d+)페이지/);
  expect(said, 'closing states the PDF page count').not.toBeNull();
  const pdf = (await (await request.get('assets/yoon-yeowon-portfolio.pdf')).body()).toString('latin1');
  const pages = pdf.match(/\/Type\s*\/Page(?![s\w])/g) ?? [];
  expect(pages.length, 'node tools/portfolio/print-pdf.mjs reprints it').toBe(Number(said![1]));
  // Printing shows every era.
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.jm-item')).toHaveCount(4);
  for (const item of await page.locator('.jm-item').all()) await expect(item).toBeVisible();
  await expect(page.locator('#cases iframe')).toHaveCount(0);
  await expect(page.locator('#modak')).toBeVisible();
});

test('Modak opens inside the page only when asked, and the picture comes back', async ({ page }, testInfo) => {
  // 운영 서버에 실제로 붙지 않도록 빈 문서로 대신한다. 여기서 보는 것은 포폴 쪽 동작뿐이다.
  await page.route('https://modak.ugot.uk/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>modak</title>' }));
  const modak = page.locator('#modak');
  const enter = modak.getByRole('button', { name: '여기서 바로 들어가기' });
  await expect(modak.locator('iframe')).toHaveCount(0);
  if (testInfo.project.name !== 'desktop') {
    await expect(enter).toBeHidden();
    return;
  }
  const still = await modak.locator('figcaption').textContent();
  await enter.click();
  const frame = modak.locator('.live-stage iframe');
  await expect(frame).toHaveAttribute('src', 'https://modak.ugot.uk/');
  await expect(frame).toHaveAttribute('title', /\S/);
  await expect(frame).toBeVisible();
  await expect(modak.getByRole('img')).toBeHidden();
  await expect(modak.locator('figcaption')).not.toHaveText(still!);
  await expectNoHorizontalOverflow(page);
  await modak.getByRole('button', { name: '사진으로 돌아가기' }).click();
  await expect(modak.locator('iframe')).toHaveCount(0);
  await expect(modak.getByRole('img')).toBeVisible();
  await expect(modak.locator('figcaption')).toHaveText(still!);
});

test('the project shelf lists the five projects in order and each one lands on its project', async ({ page }) => {
  const shelf = page.getByRole('navigation', { name: '프로젝트 바로 가기' });
  const links = shelf.getByRole('link');
  await expect(links).toHaveText(projectNames);
  await expectNoHorizontalOverflow(page);
  for (const name of projectNames) {
    const link = shelf.getByRole('link', { name, exact: true });
    const target = (await link.getAttribute('href'))!;
    const article = page.locator(`#projects article${target}`);
    await expect(article).toHaveCount(1);
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${target}$`));
    const heading = article.getByRole('heading', { name, exact: true });
    await expect(heading).toBeInViewport();
    const headerBounds = await page.getByRole('banner').boundingBox();
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(headerBounds!.y + headerBounds!.height);
  }
  await page.emulateMedia({ media: 'print' });
  await expect(shelf).toBeHidden();
});

const spaceParts = ['live', 'camp', 'modak', 'voice-ai', 'space', 'fortune', 'platform', 'cases', 'closing'];

test('window height never switches the view on a computer: a small window shows the same scene, scaled', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const root = page.locator('html');
  if (testInfo.project.name !== 'desktop') {
    // A phone turned sideways is wide but short and touch-only: it keeps the document.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/');
    await expect(root).not.toHaveClass(/in-space/);
    return;
  }
  const hub = page.getByRole('navigation', { name: '전체 보기' });
  const sizes = [
    { width: 1280, height: 600 },
    { width: 1536, height: 580 },
    { width: 1024, height: 500 },
    { width: 800, height: 450 },
    { width: 1920, height: 400 },
    { width: 768, height: 1024 },
    // Tall enough for the intro note by the old fixed threshold, but the panel with it did not fit.
    { width: 1366, height: 768 },
    { width: 1280, height: 761 },
    { width: 1100, height: 780 },
    { width: 1024, height: 768 },
  ];
  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(root, `${size.width}x${size.height}`).toHaveClass(/in-space/);
    if (size.width < 1100 || size.height < 620) await expect(root).toHaveClass(/is-scaled/);
    await expect(hub.getByRole('link')).toHaveCount(spaceParts.length);
    await expect(page.getByRole('link', { name: '문서로 보기' })).toBeVisible();
    const layout = await page.evaluate(() => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      return {
        header: box(document.querySelector('.header')!),
        intro: box(document.querySelector('main > #top')!),
        parts: [...document.querySelectorAll('.hub-node')].map(box),
        width: innerWidth,
        height: innerHeight,
        scrolls: document.documentElement.scrollHeight > innerHeight,
      };
    });
    const where = `${size.width}x${size.height}`;
    expect(layout.scrolls, `${where} fits one screen`).toBe(false);
    expect(layout.intro.top, `${where} intro below the header`).toBeGreaterThanOrEqual(layout.header.bottom - 1);
    expect(layout.intro.bottom, `${where} intro inside the window`).toBeLessThanOrEqual(layout.height + 1);
    for (const part of layout.parts) {
      const overlapsIntro =
        Math.min(part.right, layout.intro.right) - Math.max(part.left, layout.intro.left) > 2 &&
        Math.min(part.bottom, layout.intro.bottom) - Math.max(part.top, layout.intro.top) > 2;
      expect(overlapsIntro, `${where} the intro panel covers no part`).toBe(false);
      expect(part.left, `${where} part inside the window`).toBeGreaterThanOrEqual(-1);
      expect(part.right, `${where} part inside the window`).toBeLessThanOrEqual(layout.width + 1);
      expect(part.bottom, `${where} part inside the window`).toBeLessThanOrEqual(layout.height + 1);
    }
    await expectNoHorizontalOverflow(page);
  }
  // With motion reduced the name is not split into letters; it must still be painted, not left transparent.
  const namePainted = await page.evaluate(() => {
    const title = document.querySelector('#intro-title')!;
    return title.querySelector('.soft-char') !== null || getComputedStyle(title).backgroundImage !== 'none';
  });
  expect(namePainted, 'the name in the intro panel is visible').toBe(true);
  // A part still opens in place and closes back in a short window.
  await hub.getByRole('link', { name: 'Modak' }).click();
  await expect(root).toHaveAttribute('data-room', 'modak');
  await page.keyboard.press('Escape');
  await expect(root).not.toHaveAttribute('data-room', /.+/);
  await expect(hub.getByRole('link')).toHaveCount(spaceParts.length);
});

test('a lost WebGL context falls back to the still background instead of leaving a blank canvas', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the space view is for wide screens');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Lose the sky's context right after it is created, before anything is drawn: the case that turned the page white.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const context = (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
      if (type === 'webgl' && context && this.classList.contains('space-bg')) {
        (window as unknown as { skyContextSeen: boolean }).skyContextSeen = true;
        setTimeout(() => (context as WebGLRenderingContext).getExtension('WEBGL_lose_context')?.loseContext(), 0);
      }
      return context;
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto('/');
  const root = page.locator('html');
  await expect(root).toHaveClass(/in-space/);
  const hadContext = await page.evaluate(() => (window as unknown as { skyContextSeen?: boolean }).skyContextSeen === true);
  test.skip(!hadContext, 'this browser has no WebGL, so there is no context to lose');
  await expect(root).not.toHaveClass(/has-sky/);
  await expect(page.locator('canvas.space-bg')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
});

test('on a wide screen every part is on one screen, opens in place and closes back', async ({ page }, testInfo) => {
  // Still layout: the parts drift when motion is allowed, and this test is about where they are and what they open.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const root = page.locator('html');
  const hub = page.getByRole('navigation', { name: '전체 보기' });
  if (testInfo.project.name !== 'desktop') {
    await expect(root).not.toHaveClass(/in-space/);
    await expect(hub).toHaveCount(0);
    await expect(page.getByRole('link', { name: '문서로 보기' })).toBeHidden();
    return;
  }
  await expect(root).toHaveClass(/in-space/);
  await expect(hub.getByRole('link')).toHaveCount(spaceParts.length);
  for (const name of projectNames) await expect(hub.getByRole('link', { name })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight);
  expect(fits, 'the overview needs no scrolling').toBe(true);
  for (const node of await hub.getByRole('link').all()) {
    const box = (await node.boundingBox())!;
    expect(box.y, 'every part is inside the screen').toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    const reachable = await node.evaluate(el => {
      const face = el.querySelector('.hub-thumb, .hub-disc')!.getBoundingClientRect();
      return el.contains(document.elementFromPoint(face.left + face.width / 2, face.top + face.height / 2));
    });
    expect(reachable, `${await node.getAttribute('href')} is not covered by another part`).toBe(true);
  }

  for (const id of spaceParts) {
    await hub.locator(`a[href="#${id}"]`).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(root).toHaveAttribute('data-room', id);
    const part = page.locator(`#${id}`);
    await expect(part).toBeFocused();
    const heading = part.getByRole('heading').first();
    await expect(heading).toBeInViewport();
    const headerBounds = (await page.getByRole('banner').boundingBox())!;
    expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(headerBounds.y + headerBounds.height);
    await expect(hub).toBeHidden();
    await expectNoHorizontalOverflow(page);
    await page.getByRole('navigation', { name: '공간 이동' }).getByRole('link', { name: '전체 보기' }).click();
    await expect(root).not.toHaveAttribute('data-room', /./);
    await expect(hub.locator(`a[href="#${id}"]`)).toBeFocused();
  }

  await page.emulateMedia({ media: 'print' });
  await expect(hub).toBeHidden();
  for (const name of projectNames) await expect(page.locator('#projects').getByRole('heading', { name, exact: true })).toBeVisible();
});

test('in the space view an address opens its part, Escape closes it and Modak still opens in place', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'the space view is for wide screens');
  await page.route('https://modak.ugot.uk/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>modak</title>' }),
  );
  const root = page.locator('html');
  await page.goto('/#era-xr');
  await expect(root).toHaveAttribute('data-room', 'cases');
  await expect(page.locator('#era-xr')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(root).not.toHaveAttribute('data-room', /./);

  // Letters are split so each can react to the pointer; a word must still read as one word.
  await expect(page.locator('#intro-title .soft-char').first()).toBeAttached();
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('윤여원 AI 프로덕트 엔지니어');
  const menu = page.getByRole('navigation', { name: '주요 메뉴' });
  await menu.getByRole('link', { name: '프로젝트', exact: true }).click();
  await expect(root).toHaveAttribute('data-room', 'modak');
  await menu.getByRole('link', { name: '경력' }).click();
  await expect(root).toHaveAttribute('data-room', 'cases');

  const dock = page.getByRole('navigation', { name: '공간 이동' });
  await dock.getByRole('link').last().click();
  await expect(root).toHaveAttribute('data-room', 'closing');
  await expect(page.getByRole('contentinfo')).toBeVisible();

  // With motion allowed, picking a part dives through the portal first and then opens it.
  await page.goto('/');
  await page.getByRole('navigation', { name: '전체 보기' }).locator('a[href="#fortune"]').dispatchEvent('click');
  await expect(root).toHaveClass(/is-diving/);
  await expect(root).toHaveAttribute('data-room', 'fortune');
  await expect(root).not.toHaveClass(/is-diving/);
  await expect(page.locator('#fortune').getByRole('heading', { name: 'Q 운세', exact: true })).toBeInViewport();

  await page.goto('/#modak');
  const modak = page.locator('#modak');
  await modak.getByRole('button', { name: '여기서 바로 들어가기' }).click();
  await expect(modak.locator('.live-stage iframe')).toHaveAttribute('src', 'https://modak.ugot.uk/');
  await expectNoHorizontalOverflow(page);
  await modak.getByRole('button', { name: '사진으로 돌아가기' }).click();
  await expect(modak.locator('.live-stage iframe')).toHaveCount(0);
});
