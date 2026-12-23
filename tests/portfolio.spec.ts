import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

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

const site = join(__dirname, '..');
// The pictures of the latest character stay out of the public copy (.gitattributes); its tests need them.
const drawn = existsSync(join(site, 'assets/me-face.webp'));
// What only the 3D desk does is tested where there is a graphics chip (playwright.config.ts).
const chip = Boolean(process.env.PORTFOLIO_GPU);

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    if (!drawn && message.location().url.includes('/assets/me-face')) return; // left out of the public copy on purpose
    errors.push(message.text());
  });
  (page as Page & { portfolioErrors: string[] }).portfolioErrors = errors;
  await page.goto('/');
});

// Every part is read where a visitor reads it: opened from the desk by its address.
async function openPart(page: Page, id: string) {
  await page.goto(`/#${id}`);
  await expect(page.locator('html')).toHaveAttribute('data-room', id);
  // Positions are read once the sheet has come to rest: a tool that scrolls while it slides in measures a moving target.
  await page.locator('.is-room').evaluate(sheet => Promise.allSettled(sheet.getAnimations().map(slide => slide.finished)));
}
const partOf: Record<string, string> = { Modak: 'modak', 'UGOT Live 음성 AI': 'voice-ai', 'UGOT Space': 'space', 'Q 운세': 'fortune', 'UGOT Platform': 'platform' };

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
    await openPart(page, partOf[name]);
    const project = page.getByRole('article', { name, exact: true });
    await expect(project.getByRole('heading', { name, exact: true })).toBeVisible();
    const image = project.getByRole('img');
    await expect(image).toHaveAttribute('alt', /\S/);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    await expectNoHorizontalOverflow(page);
  }
});

test('top menu items never wrap and the header fits the viewport', async ({ page }) => {
  // 10/13: at 390px '해결 기록' and '개발하는 방식' broke onto two lines.
  await openPart(page, 'modak');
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

test('Modak leads, and Space and Q 운세 show concrete work, service links', async ({ page }) => {
  await openPart(page, 'modak');
  const modak = page.locator('#projects article').first();
  await expect(modak).toHaveAttribute('id', 'modak');
  await expect(modak.getByRole('link', { name: 'Modak 들어가기' })).toHaveAttribute('href', 'https://modak.ugot.uk/');
  // 12/18: the front page carries career only; no project links into a problem record.
  await expect(modak.locator('a[href^="#case-"]')).toHaveCount(0);
  await expect(modak.locator('img')).toHaveJSProperty('complete', true);
  expect(await modak.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280);
  await openPart(page, 'space');
  const space = page.locator('#space');
  await expect(space).toContainText('Codex 로컬 실행·검증 환경');
  await expect(space).toContainText('상태가 바뀐 부분만');
  await expect(space.getByRole('link', { name: 'Space 서비스' })).toHaveAttribute('href', 'https://space.ugot.uk/');
  await openPart(page, 'fortune');
  await expect(page.locator('#fortune')).toContainText('아버지가 사주 관련 핵심 기능을 맡고');
  await expect(page.locator('#fortune').getByRole('link', { name: '웹 서비스' })).toHaveAttribute('href', 'https://fortune.ugot.uk/ko/home');
  for (const link of await page.locator('a[target="_blank"]').all()) {
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
});

test('the first screen says who this is, what they do and the three projects, with no slogan and no scrolling', async ({ page }) => {
  // Instructor review 2026-12-02: like a resume, lead with what must be said.
  const title = page.locator('#intro-title');
  await expect(title).toHaveText('윤여원 AI 프로덕트 엔지니어');
  for (const said of [title, page.locator('#top .hero-lead'), ...(await page.locator('#top .camp-strengths li').all()), ...(await page.locator('.hub-case').all())]) await expect(said).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator('#top .camp-strengths li')).toHaveCount(3);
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
  await openPart(page, 'voice-ai');
  const voice = page.locator('#voice-ai');
  await expect(voice.locator('h3')).toHaveText('UGOT Live 음성 AI');
  await expect(voice).toContainText('Metal 컴퓨트 셰이더');
  await expect(voice).toContainText('3.9GB에서 1.1GB');
  // The comparison keeps the measure where the public model is still ahead.
  await expect(voice).toContainText('17.71% 대 14.97%');
  await expect(voice.getByRole('link', { name: /음성 인식 4비트 모델/ })).toHaveAttribute('href', 'https://huggingface.co/yeowon/qwen3_asr_1.7b_ko-MLX-4bit');
  await expect(voice.getByRole('link', { name: /음성 합성 파인튜닝 모델/ })).toHaveAttribute('href', 'https://huggingface.co/yeowon/index-tts-ko');
});

test('keyboard skip link and navigation bring the destination below the sticky header', async ({ page }) => {
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: '본문 바로가기' });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);

  await openPart(page, 'camp');
  const navigation = page.getByRole('navigation', { name: '주요 메뉴' });
  for (const [label, target] of [['프로젝트', '#projects'], ['경력', '#cases']]) {
    await navigation.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${target}$`));
    const heading = page.locator(target).getByRole('heading').first();
    await expect(heading).toBeInViewport();
    const headingBounds = await heading.boundingBox();
    const headerBounds = await page.getByRole('banner').boundingBox();
    expect(headingBounds!.y).toBeGreaterThanOrEqual(headerBounds!.y + headerBounds!.height);
  }

  await page.getByRole('banner').getByRole('link', { name: /윤여원/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
});

test('design decisions expand and collapse with the keyboard', async ({ page }) => {
  const decisions = page.locator('#projects details');
  await openPart(page, 'platform');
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
    await openPart(page, partOf[projectNames[index]]);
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

test('local links resolve, and contact and the research log are on the desk itself', async ({ page, request }) => {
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

  // The desk is the only version of this page: no PDF copy, no contact part to open first.
  const desk = page.locator('#top .hero-actions');
  await expect(desk.getByRole('link', { name: /이메일/ })).toHaveAttribute('href', /^mailto:/);
  await expect(desk.getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', 'https://github.com/tripleyoung');
  // The model research notes are not published: nothing leads there, the build leaves them out and the old address goes home.
  await expect(page.locator('a[href*="world-gram"]')).toHaveCount(0);
  const build = join(site, 'BUILD.bazel'); // not in the public copy
  if (existsSync(build)) expect(readFileSync(build, 'utf8')).not.toContain('"world-gram/**"');
  const { rewrites } = JSON.parse(readFileSync(join(site, 'vercel.json'), 'utf8')) as { rewrites: { source: string; destination: string }[] };
  expect(rewrites.filter(({ destination }) => destination === '/moved.html').map(({ source }) => source)).toContain('/world-gram/:path*');
  for (const link of await desk.locator('.text-link').all()) await expect(link).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator('a[download], a[href$=".pdf"]')).toHaveCount(0);
  await expect(page).toHaveTitle(/윤여원/);
});

test('the career timeline shows one era at a time', async ({ page }) => {
  await openPart(page, 'cases');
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
  for (const name of projectNames) await expect(page.locator('#projects').getByRole('heading', { name, exact: true })).toBeVisible();
  await context.close();
});

test('the front page carries the career only: no problem record and no troubleshooting notes', async ({ page, request }) => {
  // 12/18: the author keeps only what they can explain in person; the notes page is taken down with them.
  await openPart(page, 'cases');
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
  await openPart(page, 'space');
  const facts = page.locator('.bundle-facts');
  await expect(facts).toBeVisible();
  await expect(facts.locator('dt')).toHaveText(['왜 만들었나', 'Hermes 같은 에이전트와 다른 점', '어디서 도나', '누가 쓰나']);
  // 12/18: the notes are gone, and with them the count of fact sentences the page used to state.
  await expect(facts).not.toContainText('사실 문장');
  await expectNoHorizontalOverflow(page);
});

test('every file the pages ask for is in the repository, not only on this computer', () => {
  // The repository ignores *.mp4: the film's second format played here and was missing from the deployed site.
  const kept = new Set(execFileSync('git', ['ls-files', '-z'], { cwd: site, encoding: 'utf8' }).split('\0'));
  const pages = [...kept].filter(file => /^[^/]+\.(html|css|js)$/.test(file));
  expect(pages).toContain('desk.js');
  for (const page of pages) {
    for (const [asset] of readFileSync(join(site, page), 'utf8').matchAll(/(?<![\w/-])assets\/[\w./-]+\.\w+/g)) {
      if (drawn || !asset.startsWith('assets/me-face')) expect(kept, `${page} asks for it`).toContain(asset);
    }
  }
});

test('printing shows every era', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.jm-item')).toHaveCount(4);
  for (const item of await page.locator('.jm-item').all()) await expect(item).toBeVisible();
  await expect(page.locator('#cases iframe')).toHaveCount(0);
  await expect(page.locator('#modak')).toBeVisible();
  // Printing before the desk had started must not leave it empty: back on the screen it is set up as usual.
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('html')).toHaveClass(chip ? /has-desk/ : /in-space/, { timeout: 15000 });
});

test('Modak opens inside the page only when asked, and the picture comes back', async ({ page }, testInfo) => {
  // 운영 서버에 실제로 붙지 않도록 빈 문서로 대신한다. 여기서 보는 것은 포폴 쪽 동작뿐이다.
  await page.route('https://modak.ugot.uk/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>modak</title>' }));
  await openPart(page, 'modak');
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

const spaceParts = ['camp', 'modak', 'voice-ai', 'space', 'fortune', 'platform', 'cases'];

test('every window shows the desk, never a document: each line is readable and nothing touches', async ({ page }, testInfo) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const root = page.locator('html');
  const hub = page.getByRole('navigation', { name: '전체 보기' });
  const touch = testInfo.project.name !== 'desktop';
  // `true`: the whole desk has to fit without scrolling.
  const sizes: [number, number, boolean][] = touch
    ? [[390, 844, true], [430, 932, true], [412, 785, false], [393, 660, false], [360, 640, false], [320, 568, false], [844, 390, false], [768, 1024, true], [1024, 768, true]]
    : [[1440, 900, true], [1920, 1080, true], [2560, 1080, true], [1280, 600, true], [1536, 580, true], [1024, 500, true], [900, 450, true], [1920, 400, true], [1366, 768, true], [1024, 768, true], [900, 1100, true], [600, 900, true], [400, 860, true]];
  const first: Record<string, number[][]> = {};
  for (const [width, height, whole] of sizes) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const where = `${width}x${height}`;
    await expect(root, where).toHaveClass(/in-space/);
    await expect(hub.locator('.hub-node')).toHaveCount(spaceParts.length);
    const layout = await page.evaluate(() => {
      const words = [...document.querySelectorAll('.hub-name, .hub-fact, .hub-case-words > *, .hub-era-name, #intro-title, #top .hero-lead, #top .camp-strengths li, #top .hero-actions .text-link, .header nav a')].filter((el) => el.getClientRects().length);
      const rectOf = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return new DOMRect(r.x, r.y + scrollY, r.width, r.height);
      };
      const boxes = words.map((el) => ({ name: el.textContent, r: rectOf(el) }));
      // A line counts as read when its middle and both ends are painted on top, not hidden by something else.
      const unread = words
        .filter((el) => {
          el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          const r = rectOf(el);
          return [0.04, 0.5, 0.96].some((at) => {
            const top = document.elementFromPoint(r.left + r.width * at, r.top - scrollY + r.height / 2);
            return !top || !(el.contains(top) || top.contains(el)) || r.left < 0 || r.right > innerWidth;
          });
        })
        .map((el) => el.textContent);
      scrollTo({ top: 0, behavior: 'instant' });
      // No two lines of print may touch, and none may run under the display.
      boxes.push({ name: 'the display', r: document.querySelector('.hub-screen')!.getBoundingClientRect() });
      const crossing = boxes.flatMap((a, i) =>
        boxes.slice(i + 1).filter((b) => Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > (a.r.height + b.r.height) * 0.12).map((b) => `${a.name} × ${b.name}`),
      );
      const mat = document.querySelector('.hub-mat')!.getBoundingClientRect();
      const across = Number(getComputedStyle(document.documentElement).getPropertyValue('--mw'));
      const u = mat.width / across;
      return {
        unread,
        crossing,
        across,
        smallest: Math.min(...words.map((el) => parseFloat(getComputedStyle(el).fontSize))),
        scrolls: document.documentElement.scrollHeight - innerHeight,
        places: [...document.querySelectorAll('.hub [data-thing], .hub-work, .hub-case')].map((el) => {
          const r = el.getBoundingClientRect();
          return [(r.left - mat.left) / u, (r.top - mat.top) / u];
        }),
      };
    });
    expect(layout.across, `${where} is laid out for its own shape`).toBe(width > height ? 1440 : 780);
    expect(layout.unread, `${where} every line is read without pressing anything`).toEqual([]);
    expect(layout.crossing, `${where} no line touches another`).toEqual([]);
    if (whole) expect(layout.scrolls, `${where} fits one screen`).toBeLessThanOrEqual(0);
    else expect(layout.scrolls, `${where} needs at most a nudge`).toBeLessThanOrEqual(160);
    if (touch && width < height && width >= 390) expect(layout.smallest, `${where} smallest print`).toBeGreaterThanOrEqual(10.5);
    // The arrangement is one arrangement: each thing lies at the same place on its mat in every window of that shape.
    const known = (first[layout.across] ??= layout.places);
    layout.places.forEach(([x, y], i) => {
      expect(Math.abs(x - known[i][0]), `${where} thing ${i} across`).toBeLessThan(6);
      if (layout.across === 1440) expect(Math.abs(y - known[i][1]), `${where} thing ${i} down`).toBeLessThan(26);
    });
    await expectNoHorizontalOverflow(page);
  }
  // A part still opens in place and closes back in the last, odd window.
  await hub.getByRole('link', { name: 'Modak' }).click();
  await expect(root).toHaveAttribute('data-room', 'modak');
  await page.keyboard.press('Escape');
  await expect(root).not.toHaveAttribute('data-room', /.+/);
  await expect(hub.locator('.hub-node')).toHaveCount(spaceParts.length);
});

test('the character bows to a visitor and its face answers what is pointed at', async ({ page }, testInfo) => {
  test.skip(!drawn, 'the public copy has no pictures of the latest character');
  await page.goto('/');
  await expect(page.locator('#top .me canvas')).toHaveCount(1);
  // What the picture shows, held against the plain view it stands in: that view is found by the hair and the jacket,
  // which no face changes. Then the pixels of the mouth and of the eyes that differ from it are counted.
  const seen = () =>
    page.evaluate(async () => {
      const W = 260, H = 312;
      const pixels = (source: CanvasImageSource, x: number, y: number) => {
        const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(source, x, y, W, H, 0, 0, W, H);
        return ctx.getImageData(0, 0, W, H).data;
      };
      const store = window as unknown as { views?: Promise<Uint8ClampedArray[]> };
      const views = await (store.views ??= (async () => {
        const sheet = new Image();
        sheet.src = 'assets/me-face.webp';
        await sheet.decode();
        const whole = await createImageBitmap(sheet);
        return Array.from({ length: 171 }, (_, i) => pixels(whole, (i % 19) * 272 + 6, Math.floor(i / 19) * 320 + 4));
      })());
      const now = pixels(document.querySelector<HTMLCanvasElement>('#top .me canvas')!, 0, 0);
      const apart = (view: Uint8ClampedArray, [x0, x1, y0, y1]: number[], step: number, count: boolean) => {
        let sum = 0;
        for (let y = y0; y < y1; y += step)
          for (let x = x0; x < x1; x += step) {
            const at = (y * W + x) * 4;
            const d = Math.abs(now[at] - view[at]) + Math.abs(now[at + 1] - view[at + 1]) + Math.abs(now[at + 2] - view[at + 2]);
            sum += count ? +(d > 60) : d;
          }
        return sum;
      };
      const outside = views.map((view) => apart(view, [40, 220, 14, 50], 4, false) + apart(view, [20, 240, 270, 308], 4, false));
      const least = Math.min(...outside), view = views[outside.indexOf(least)];
      // A graphics chip rounds colours by a step or two, which comes to 400 at most; the slightest bow is ten times that.
      return { plain: least < 1500, mouth: apart(view, [70, 190, 150, 225], 1, true), eyes: apart(view, [70, 190, 85, 130], 1, true) };
    });
  // The views of the bow are not among the views that follow the pointer.
  await expect.poll(async () => (await seen()).plain, { message: 'it bows', timeout: 15_000, intervals: [120] }).toBe(false);
  await expect.poll(async () => (await seen()).plain, { message: 'and looks up again', timeout: 10_000 }).toBe(true);
  if (testInfo.project.name === 'desktop') {
    await expect.poll(async () => (await seen()).mouth).toBe(0);
    await page.locator('.hub-work[data-room="modak"]').hover();
    await expect.poll(async () => (await seen()).mouth, { message: 'it laughs at its favourite', intervals: [120] }).toBeGreaterThan(250);
    await expect.poll(async () => (await seen()).mouth, { message: 'and does not keep the face on' }).toBe(0);
  }
  // A blink is laid over whatever face is worn, so its picture holds the eyes and nothing below them.
  const lids = await page.evaluate(async () => {
    const sheet = new Image();
    sheet.src = 'assets/me-face-shut.webp';
    await sheet.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 144, height: 184 });
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(sheet, 9 * 144, 4 * 184, 144, 184, 0, 0, 144, 184);
    const solid = (y0: number, y1: number) => {
      const { data } = ctx.getImageData(0, y0, 144, y1 - y0);
      return data.filter((value, i) => i % 4 === 3 && value > 0).length;
    };
    return { eyes: solid(30, 64), below: solid(84, 184) };
  });
  expect(lids.eyes).toBeGreaterThan(3000);
  expect(lids.below, 'a blink does not take a laugh away').toBe(0);
  // The whole of him bows. A head that sinks between shoulders that stand still was the awkward greeting.
  const jacket = await page.evaluate(async () => {
    const sheet = new Image();
    sheet.src = 'assets/me-face-bow.webp';
    await sheet.decode();
    const grey = (n: number) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 260, height: 312 });
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(sheet, (n % 10) * 272 + 6, Math.floor(n / 10) * 320 + 4, 260, 312, 0, 0, 260, 312);
      return ctx.getImageData(0, 0, 260, 312).data;
    };
    const upright = grey(0);
    const drop = (n: number) => {
      const now = grey(n);
      let best = Infinity, at = 0;
      // Where the collar and the button have gone.
      for (let d = -12; d < 50; d += 1)
        for (let side = -6; side <= 9; side += 3) {
          let sum = 0;
          for (let y = 205; y < 262; y += 1) for (let x = 60; x < 200; x += 1) sum += Math.abs(now[((y + d) * 260 + x + side) * 4] - upright[(y * 260 + x) * 4]);
          if (sum < best) [best, at] = [sum, d];
        }
      return at;
    };
    return Math.max(...[30, 32, 34, 36, 38].map(drop));
  });
  expect(jacket, 'the jacket goes down with the head').toBeGreaterThan(20);
  // Pressing the photo asks for another bow.
  await page.locator('#top .me').click({ force: true });
  await expect.poll(async () => (await seen()).plain, { message: 'it bows again', timeout: 10_000, intervals: [120] }).toBe(false);
});

test('a graphics chip that gives out while the desk is being built leaves the still desk, not a white page', async ({ page }) => {
  await page.addInitScript(() => {
    const link = WebGL2RenderingContext.prototype.linkProgram;
    let linked = 0;
    WebGL2RenderingContext.prototype.linkProgram = function (program) {
      link.call(this, program);
      linked += 1;
      if (linked !== 4) return;
      this.getExtension('WEBGL_lose_context')!.loseContext();
      document.documentElement.dataset.gone = 'true';
    };
  });
  await page.goto('/');
  const root = page.locator('html');
  // Without a graphics chip at all there is nothing to take away, and the page is in the same state from the start.
  await expect(page.locator('#top .me canvas')).toHaveCount(1);
  await page.waitForTimeout(2500);
  await expect(root).not.toHaveClass(/has-desk/);
  await expect(page.locator('canvas.desk-gl')).toHaveCount(0);
  await expect(page.locator('#top .me')).toHaveCSS('opacity', '1');
  await expect(page.locator('.hub [data-thing="screen"], .hub-screen').first()).toBeVisible();
});

test('the four stages of the Modak character look at the pointer together', async ({ page }) => {
  test.skip(!drawn, 'the public copy has no pictures of the latest character');
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto('/');
  await expect(page.locator('#top .me canvas')).toHaveCount(1);
  expect(asked.filter((url) => /stage-(voxel|real)/.test(url)), 'their pictures wait for the part to open').toEqual([]);
  await openPart(page, 'modak');
  const strip = page.getByRole('region', { name: '직접 만든 캐릭터가 바뀌어 온 과정' });
  await expect(strip.getByRole('listitem')).toHaveText([/^복셀/, /^치비/, /^실사/, /^원화 수준 실사.*서비스 적용 전$/]);
  await strip.scrollIntoViewIfNeeded();
  const views = () => strip.locator('canvas').evaluateAll((all) => (all as HTMLCanvasElement[]).map((canvas) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum = (sum * 31 + data[i] + data[i + 3]) % 1000000007;
    return data[3] === 255 ? sum : 0;
  }));
  await expect.poll(async () => (await views()).filter(Boolean).length, { message: 'all four are drawn' }).toBe(4);
  if (test.info().project.use.hasTouch) {
    const first = await views();
    await expect.poll(async () => (await views()).every((view, i) => view !== first[i]), { message: 'on a touch screen they look around by themselves' }).toBe(true);
    return;
  }
  const { width, height } = page.viewportSize()!;
  const settled = async (x: number) => {
    await page.mouse.move(x, height / 2);
    let before = await views();
    await expect.poll(async () => { const now = await views(), same = now.join() === before.join(); before = now; return same; }, { intervals: [250] }).toBe(true);
    return before;
  };
  const left = await settled(4), right = await settled(width - 4);
  left.forEach((view, i) => expect(view, `stage ${i + 1} turns`).not.toBe(right[i]));
});

test('the character holds still for someone who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.goto('/');
  await expect(page.locator('#top .me canvas')).toHaveCount(1);
  await page.waitForTimeout(1500);
  expect(asked.filter((url) => /me-face-/.test(url)), 'none of the moving pictures is fetched').toEqual([]);
});

test('the desk shows the results themselves and a case is one click away', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const hub = page.getByRole('navigation', { name: '전체 보기' });
  await expect(page.locator('#top .me')).toBeVisible();
  expect((await page.locator('#top .me').boundingBox())!.height, 'the character is drawn').toBeGreaterThan(70);
  const slots = hub.locator('.hub-case');
  await expect(slots).toHaveText([/1차.*계약서 특약 점검기.*21 → 23건/s, /2차.*냅다.*93% 절감/s, /최종 프로젝트 · 예정.*다온 사주 개선.*사용자 평가로/s]);
  // A finished project lies there with its own product running on a phone, not only with what it works on.
  await expect(slots.nth(0).locator('[data-thing="app"]')).toBeVisible();
  await expect(slots.nth(1).locator('[data-thing="reel"]')).toBeVisible();
  await expect(hub.locator('.hub-work')).toHaveCount(5);
  await expect(hub.locator('.hub-era')).toHaveCount(4);
  // Names are at least 14px on a full-size window and 11px on a phone.
  const least = { desktop: 14, mobile: 11, 'small-mobile': 9 }[testInfo.project.name]!;
  const small = await hub.evaluate((el, least) =>
    [...el.querySelectorAll('.hub-name, .hub-case-turn, .hub-case-name, .hub-era-name')].filter((name) => parseFloat(getComputedStyle(name).fontSize) < least).map((name) => name.textContent),
    least,
  );
  expect(small).toEqual([]);
  // The ruler counts months: every career starts where its own date says.
  const starts = await hub.locator('.hub-era').evaluateAll((eras) => eras.map((era) => parseFloat(getComputedStyle(era).getPropertyValue('--from'))));
  const months = [0, 23, 30, 40]; // 2021.12, 2023.11, 2024.06, 2025.04
  const total = Number(await hub.locator('[data-thing="ruler"]').getAttribute('data-months'));
  starts.forEach((start, i) => expect(start).toBeCloseTo(months[i] / total, 3));
  // Arrow keys walk the desk; Enter opens a case in one step and Back returns to the desk.
  await page.keyboard.press('ArrowRight');
  await expect(hub.locator('a[href="#camp"]')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(slots.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/camp-lease\.html$/);
  await page.goBack();
  await hub.locator('.hub-case').nth(1).click();
  await expect(page).toHaveURL(/camp-napda\.html$/);
});

test('the desk is drawn in 3D, and a lost WebGL context leaves the still pictures in the same places', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const root = page.locator('html');
  await expect(root).toHaveClass(/in-space/);
  const stills = () => page.evaluate(() => getComputedStyle(document.querySelector('.hub-screen')!, '::before').display);
  // Every still the desk asks for exists: a computer without WebGL sees nothing else.
  const missing = await page.evaluate(async () => {
    const names = [...document.querySelectorAll<HTMLElement>('.hub [data-thing]')].map((el) => el.style.getPropertyValue('--still')).filter(Boolean).map((url) => url.slice(5, -2));
    for (const work of document.querySelectorAll<HTMLElement>('.hub-work')) names.push(`assets/desk/screen-${work.dataset.room}.webp`);
    names.push('assets/desk/app-screen.webp');
    const answers = await Promise.all(names.map(async (name) => ((await fetch(name)).ok ? '' : name)));
    return { asked: names.length, missing: answers.filter(Boolean) };
  });
  expect(missing.asked).toBeGreaterThan(8);
  expect(missing.missing).toEqual([]);
  const canDraw = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })));
  if (!canDraw) {
    await expect(page.locator('.desk-gl')).toHaveCount(0);
    expect(await stills()).toBe('block');
    return;
  }
  await expect(root).toHaveClass(/has-desk/);
  expect(await stills()).toBe('none');
  await page.locator('.desk-gl').evaluate((canvas) => (canvas as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(root).not.toHaveClass(/has-desk/);
  expect(await stills()).toBe('block');
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
});

test('the hook film runs on the phone while the desk is in view and stops while a part is open', async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      (window as unknown as { film: HTMLMediaElement }).film = this;
      return play.call(this);
    };
  });
  await page.goto('/');
  const canDraw = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })));
  test.skip(!canDraw, 'without WebGL the phone keeps its still picture');
  const film = () => page.evaluate(() => {
    const video = (window as unknown as { film?: HTMLVideoElement }).film;
    return video ? { running: !video.paused && video.currentTime > 0, muted: video.muted } : null;
  });
  await expect.poll(film).toEqual({ running: true, muted: true });
  await page.getByRole('navigation', { name: '전체 보기' }).locator('a[href="#modak"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-room', 'modak');
  await expect.poll(film).toEqual({ running: false, muted: true });
});

test('pointing at a name puts that work on the display, and a click on the display opens it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pointing without pressing needs a mouse');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const hub = page.getByRole('navigation', { name: '전체 보기' });
  await expect(hub.locator('.hub-work.is-on')).toHaveText(/Modak/);
  await hub.locator('a[href="#space"]').hover();
  await expect(hub.locator('.hub-work.is-on')).toHaveText(/UGOT Space/);
  await hub.locator('.hub-screen').click();
  await expect(page.locator('html')).toHaveAttribute('data-room', 'space');
});

test('a picture in the air never shows up anywhere but where it takes off', async ({ page }) => {
  test.skip(!chip, 'pictures fly over the 3D desk only: run with PORTFOLIO_GPU=1');
  const hub = page.getByRole('navigation', { name: '전체 보기' });
  await expect(page.locator('html')).toHaveClass(/has-desk/);
  // Where each flown picture is at the moment it enters the document: the browser may paint it right then.
  await page.evaluate(() => {
    const seen: { x: number; y: number }[] = [];
    Object.assign(window, { takeoffs: seen });
    new MutationObserver(changes => changes.forEach(change => change.addedNodes.forEach(node => {
      if (!(node instanceof HTMLImageElement) || !node.classList.contains('carrier')) return;
      const box = node.getBoundingClientRect();
      seen.push({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    }))).observe(document.body, { childList: true });
  });
  const takeoffs = () => page.evaluate(() => (window as unknown as { takeoffs: { x: number; y: number }[] }).takeoffs);
  const inside = (box: { x: number; y: number; width: number; height: number }, point: { x: number; y: number }) =>
    point.x > box.x && point.x < box.x + box.width && point.y > box.y && point.y < box.y + box.height;

  const display = (await hub.locator('.hub-screen').boundingBox())!;
  await hub.locator('a[href="#modak"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-room', 'modak');
  await expect(page.locator('.carrier')).toHaveCount(0);
  expect(await takeoffs()).toHaveLength(1);
  expect(inside(display, (await takeoffs())[0]), 'it leaves from the display').toBe(true);

  const picture = await page.locator('#modak').evaluate(sheet => {
    const box = [...sheet.querySelectorAll('img')].find(img => img.getClientRects().length)!.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  });
  await page.getByRole('navigation', { name: '공간 이동' }).getByRole('link', { name: '전체 보기' }).click();
  await expect.poll(async () => (await takeoffs()).length).toBe(2);
  expect(inside(picture, (await takeoffs())[1]), 'it leaves from the opened sheet').toBe(true);
});

test('every part is on one screen, opens in place and closes back', async ({ page }) => {
  // Still layout: the parts drift when motion is allowed, and this test is about where they are and what they open.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const root = page.locator('html');
  const hub = page.getByRole('navigation', { name: '전체 보기' });
  await expect(root).toHaveClass(/in-space/);
  await expect(hub.locator('.hub-node')).toHaveCount(spaceParts.length);
  for (const name of projectNames) await expect(hub.getByRole('link', { name })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  await expectNoHorizontalOverflow(page);
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight);
  expect(fits, 'the overview needs no scrolling').toBe(true);
  for (const node of await hub.locator('.hub-node').all()) {
    const box = (await node.boundingBox())!;
    expect(box.y, 'every part is inside the screen').toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    const reachable = await node.evaluate(el => {
      const face = el.querySelector('.hub-face')!.getBoundingClientRect();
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

test('an address opens its part, Escape closes it and Modak still opens in place', async ({ page }, testInfo) => {
  await page.route('https://modak.ugot.uk/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>modak</title>' }),
  );
  const root = page.locator('html');
  await page.goto('/#era-xr');
  await expect(root).toHaveAttribute('data-room', 'cases');
  await expect(page.locator('#era-xr')).toBeVisible();
  // An address that names a part opens it from its top (12/22: the browser measured a sheet that was still sliding in).
  await page.goto('about:blank');
  await page.goto('/#camp');
  await expect(root).toHaveAttribute('data-room', 'camp');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBeLessThanOrEqual(12);
  await page.keyboard.press('Escape');
  await expect(root).not.toHaveAttribute('data-room', /./);

  // Letters are split so each can react to the pointer; a word must still read as one word.
  await expect(page.locator('#intro-title .soft-char').first()).toBeAttached();
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('윤여원 AI 프로덕트 엔지니어');
  await openPart(page, 'camp');
  const menu = page.getByRole('navigation', { name: '주요 메뉴' });
  await menu.getByRole('link', { name: '프로젝트', exact: true }).click();
  await expect(root).toHaveAttribute('data-room', 'modak');
  await menu.getByRole('link', { name: '경력' }).click();
  await expect(root).toHaveAttribute('data-room', 'cases');

  const dock = page.getByRole('navigation', { name: '공간 이동' });
  await dock.getByRole('link').last().click();
  await expect(root).toHaveAttribute('data-room', 'camp'); // past the last part comes the first

  // With motion allowed, picking a part carries its picture onto the opened sheet.
  await page.goto('/');
  // Read in the same moment as the click: the flight lasts half a second, and a busy computer polls later than that.
  const flying = await page.getByRole('navigation', { name: '전체 보기' }).locator('a[href="#fortune"]').evaluate((link: HTMLElement) => {
    link.click();
    return document.documentElement.classList.contains('is-diving');
  });
  expect(flying).toBe(true);
  await expect(root).toHaveAttribute('data-room', 'fortune');
  await expect(root).not.toHaveClass(/is-diving/);
  await expect(page.locator('#fortune').getByRole('heading', { name: 'Q 운세', exact: true })).toBeInViewport();

  if (testInfo.project.name !== 'desktop') return; // Modak itself runs in place on computers only
  await page.goto('/#modak');
  const modak = page.locator('#modak');
  await modak.getByRole('button', { name: '여기서 바로 들어가기' }).click();
  await expect(modak.locator('.live-stage iframe')).toHaveAttribute('src', 'https://modak.ugot.uk/');
  await expectNoHorizontalOverflow(page);
  await modak.getByRole('button', { name: '사진으로 돌아가기' }).click();
  await expect(modak.locator('.live-stage iframe')).toHaveCount(0);
});

test('every letter printed on the desk answers the pointer, links included', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'letters answer a mouse');
  for (const place of ['#top .hero-lead', '#top .camp-strengths li', '.hub-fact', '.hub-case-name', '.hub-era-name']) {
    const line = page.locator(place).first();
    const box = (await line.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.4 - 20, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 4 });
    await expect.poll(() => line.locator('.soft-char.on').count(), { message: place }).toBeGreaterThan(0);
  }
});

test('a case page and the three slots are one sheet: going back never shows two texts at once', async ({ page }) => {
  await page.addInitScript(() => {
    addEventListener('pagereveal', (event) => {
      const change = (event as Event & { viewTransition?: { ready: Promise<void> } }).viewTransition;
      change?.ready.then(() => {
        const parts = document.getAnimations().map((a) => ({ of: (a.effect as KeyframeEffect).pseudoElement, start: a.effect!.getTiming().delay as number, end: a.effect!.getComputedTiming().endTime as number }));
        Object.assign(window, { sheetParts: parts.filter((p) => p.of?.endsWith('(sheet)')) });
      });
    });
  });
  await page.goto('/camp-napda.html');
  await page.locator('header a[href*="#camp"]').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-room', 'camp');
  const parts = await page.waitForFunction(() => (window as unknown as { sheetParts?: { of: string; start: number; end: number }[] }).sheetParts);
  const [old, next] = await parts.evaluate((list) => [list.find((p) => p.of.includes('-old')), list.find((p) => p.of.includes('-new'))]);
  expect(old, 'the old sheet is there').toBeTruthy();
  expect(next, 'the new sheet is there').toBeTruthy();
  expect(old!.end - next!.start, 'the old text is gone as the new one starts').toBeLessThanOrEqual(20);
});
