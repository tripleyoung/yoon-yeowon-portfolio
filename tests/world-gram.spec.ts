import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const researchPath = '/world-gram/';
const noteIds = [
  'entry-origins', 'entry-stability', 'entry-generation-panel',
  'entry-architecture', 'entry-ledger', 'entry-correction',
  'entry-language', 'entry-core', 'entry-cache',
];
const causeIds = [
  'cause-evaluation', 'cause-feedback', 'cause-generation',
  'cause-horizon', 'cause-masking', 'cause-derived-state',
];
const browserErrors = new WeakMap<Page, string[]>();
const originalPdfSha = '221ae0859045fb64524e9cbd8dd19045aa3bc2a6a6d03775899126085bd44a48';

interface DesignNode {
  id: string;
  status: string;
  parents: string[];
  children: string[];
  notes: string[];
  source_ids: string[];
  why_steps: { id: string; question: string; answer: string }[];
  equations: { id: string; text: string; symbols: string; conditions: string; origin: string }[];
}

interface BenchmarkGroup {
  id: string;
  date: string;
  task: string;
  metric: string;
  metric_direction: string;
  sample: { n: number; split: string; description: string };
  conditions: string;
  limits: string;
  rows: {
    id: string;
    model: string;
    role: string;
    correct: number;
    n: number;
    score: number;
    score_percent: number;
    configuration: string;
  }[];
  artifacts: { path: string; sha256: string; source_commit: string | null; source_state: string; metrics: Record<string, number | boolean> }[];
  source_notes: { path: string; sha256: string; source_commit: string | null; lines: string }[];
  evidence_href: string;
  paired_comparisons?: Record<string, {
    minuend: string;
    subtrahend: string;
    difference: number;
    paired_descriptive_95ci: [number, number];
    verdict: string;
    both_correct: number;
    both_wrong: number;
    minuend_only_correct: number;
    subtrahend_only_correct: number;
  }>;
  paired_comparison?: { difference: number; ci95: [number, number]; only_perm4: number; only_greedy: number };
  secondary_development_panel?: { n: number; correct: Record<string, number>; accuracy: Record<string, number> };
}

interface ResearchStory {
  id: string;
  title: string;
  intro: string;
  provenance_note: string;
  source_policy: string;
  stages: {
    id: string;
    period: string;
    title: string;
    paragraphs: string[];
    turn: string;
    links: { href: string; label: string }[];
    source_records: { path: string; sha256: string; source_commit: string | null; source_state: string; lines: string }[];
    provenance: { kind: string; platform?: string; date: string; summary: string }[];
    reported_metrics?: {
      predictive_failure: {
        metric: string;
        measurement_date: string;
        wallclock_A_bpb: number;
        wallclock_B_nochunk_bpb: number;
        wallclock_B_full_bpb: number;
        equal_docs_C10_nochunk_bpb: number;
        equal_docs_A10_understepped_bpb: number;
        equal_docs_A10s_restepped_bpb: number;
      };
      ruler_correction: {
        dataset: string;
        initial_sample_n: number;
        initial_accuracy: number;
        full_n: number;
        full_G18L_accuracy: number;
        full_G18D_accuracy: number;
        full_G18S_accuracy: number;
      };
    };
  }[];
  inspirations: {
    id: string;
    title: string;
    body: string;
    limit: string;
    references: { href: string; label: string }[];
    design_href: string;
  }[];
}

interface ResearchEvidence {
  schema_version: number;
  measurement_status: string;
  scope: string;
  documents: { id: string; limits: string; sources: { path: string; sha256: string; source_commit: string | null }[] }[];
  experiments: {
    id: string;
    conditions: string;
    limits: string;
    artifacts: { path: string; sha256: string; source_commit: string | null; source_state: string; metrics: Record<string, number | boolean> }[];
  }[];
  theory_sources: { id: string; path: string; lines: string; sha256: string; source_commit: string | null; excerpt: string }[];
  theory_pdf: { href: string; sha256: string; pages: number; source_path: string; manuscript_source_id: string; status: string; later_revision: string };
  design_nodes: DesignNode[];
  research_story: ResearchStory;
  benchmark_comparisons: {
    measurement_status: string;
    frontier_status: { status: string; score: null; models: string[]; limits: string };
    groups: BenchmarkGroup[];
  };
}

async function readEvidence(request: APIRequestContext): Promise<ResearchEvidence> {
  const response = await request.get(`${researchPath}evidence.json`);
  expect(response.ok(), 'the published evidence JSON must load').toBe(true);
  expect(response.headers()['content-type']).toMatch(/application\/json/);
  return response.json();
}

async function expectPageToFit(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(dimensions.viewport, 'content must not enlarge the viewport').toBe(page.viewportSize()!.width);
  expect(dimensions.document, 'document must fit the viewport').toBeLessThanOrEqual(dimensions.viewport);
  expect(dimensions.body, 'body must fit the viewport').toBeLessThanOrEqual(dimensions.viewport);
}

function timelineLink(page: Page, id: string) {
  // The first point of a phase may also have a phase label linking to the same note.
  return page.locator(`#journal .tl a[data-item="${id}"]`).last();
}

async function expectSelectedNote(page: Page, id: string) {
  const notes = page.locator('#journal .rg-entry.jm-item');
  await expect(notes).toHaveCount(noteIds.length);
  await expect(notes.filter({ visible: true })).toHaveCount(1);
  await expect(page.locator(`#${id}`)).toBeVisible();
  const current = page.locator('#journal .tl [aria-current="true"]');
  await expect(current.first()).toBeVisible();
  const currentIds = await current.evaluateAll(elements => elements.map(element => (element as HTMLElement).dataset.item));
  expect(currentIds.length, 'the selected point and its phase label may both be current').toBeGreaterThanOrEqual(1);
  expect(currentIds.length).toBeLessThanOrEqual(2);
  expect(new Set(currentIds), 'current indicators identify only the open note').toEqual(new Set([id]));
  await expectPageToFit(page);
}

async function selectNoteWithKeyboard(page: Page, id: string) {
  const link = timelineLink(page, id);
  await expect(link).toHaveAttribute('href', `#${id}`);
  await expect(link).toHaveAccessibleName(/\S/);
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`#${id}$`));
  await expectSelectedNote(page, id);
  await expect(page.locator(`#${id} h3`)).toBeFocused();
  return page.locator(`#${id}`);
}

async function openDisclosureAncestors(page: Page, element: Locator) {
  for (const ancestor of await element.locator('xpath=ancestor::details').all()) {
    if (await ancestor.evaluate(node => (node as HTMLDetailsElement).open)) continue;
    await ancestor.locator(':scope > summary').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => ancestor.evaluate(node => (node as HTMLDetailsElement).open)).toBe(true);
  }
}

async function expectSelectedDesign(page: Page, id: string) {
  const nodes = page.locator('#design .rg-design-node.jm-item');
  await expect(nodes).toHaveCount(10);
  await expect(nodes.filter({ visible: true })).toHaveCount(1);
  await expect(page.locator(`#${id}`)).toBeVisible();
  const current = page.locator('#design .tl [aria-current="true"]');
  const currentIds = await current.evaluateAll(elements => elements.map(element => (element as HTMLElement).dataset.item));
  expect(currentIds.length).toBeGreaterThanOrEqual(1);
  expect(currentIds.length).toBeLessThanOrEqual(2);
  expect(new Set(currentIds), 'only the selected design is marked current').toEqual(new Set([id]));
  await expectPageToFit(page);
}

async function followAnchorWithKeyboard(page: Page, link: Locator) {
  const href = await link.getAttribute('href');
  expect(href, 'the relationship must expose a native fragment link').toMatch(/^#/);
  await expect(link).toHaveAccessibleName(/\S/);
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  return href!.slice(1);
}

async function expectEquationToFit(page: Page, equation: Locator) {
  await expect(equation).toBeVisible();
  const math = equation.getByRole('math');
  await expect(math).toHaveAccessibleName(/\S/);
  const overflowing = await math.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const box = element.getBoundingClientRect();
    return box.left < -1 || box.right > innerWidth + 1
      || [...range.getClientRects()].some(rect => rect.left < -1 || rect.right > innerWidth + 1);
  });
  expect(overflowing, 'every rendered formula character must remain inside the reading viewport').toBe(false);
  await expect(equation.locator('figcaption')).not.toBeEmpty();
  await expect(equation.locator('.rg-math-condition')).toBeVisible();
  await expect(equation.locator('.rg-math-condition')).not.toBeEmpty();
  await expectPageToFit(page);
}

async function expectTableReadingAccess(page: Page, table: Locator) {
  await openDisclosureAncestors(page, table);
  await table.scrollIntoViewIfNeeded();
  await expect(table).toBeVisible();
  await expect(table).toHaveAccessibleName(/\S/);
  await expect(table.locator('caption')).not.toBeEmpty();
  expect(await table.getByRole('columnheader').count()).toBeGreaterThan(0);
  expect(await table.getByRole('rowheader').count()).toBeGreaterThan(0);
  const bounds = (await table.boundingBox())!;
  const viewportWidth = page.viewportSize()!.width;
  if (bounds.x >= 0 && bounds.x + bounds.width <= viewportWidth) {
    await expectPageToFit(page);
    return;
  }

  const region = table.locator('xpath=ancestor::*[@role="region"][1]');
  await expect(region, 'a wide table has its own named keyboard scroll region').toHaveCount(1);
  await expect(region).toHaveAccessibleName(/\S/);
  await expect(region).toHaveAttribute('tabindex', '0');
  const regionBounds = (await region.boundingBox())!;
  expect(regionBounds.x).toBeGreaterThanOrEqual(0);
  expect(regionBounds.x + regionBounds.width).toBeLessThanOrEqual(viewportWidth);
  const scroll = () => region.evaluate(element => ({
    left: element.scrollLeft,
    remaining: element.scrollWidth - element.clientWidth - element.scrollLeft,
  }));
  const waitForScrollToSettle = async () => {
    // Native keyboard scrolling can animate even with prefers-reduced-motion.
    // Sending the next key during that animation may coalesce the default action.
    // Poll outside the browser so the no-JavaScript reading fallback works too.
    let previous = (await scroll()).left;
    let unchangedReads = 0;
    await expect.poll(async () => {
      const current = (await scroll()).left;
      unchangedReads = current === previous ? unchangedReads + 1 : 0;
      previous = current;
      return unchangedReads;
    }, { intervals: [50], timeout: 5000, message: 'native table scrolling settles before the next key' })
      .toBeGreaterThanOrEqual(3);
  };
  expect(await region.evaluate(element => getComputedStyle(element).overflowX)).toMatch(/^(auto|scroll)$/);
  expect(await region.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);
  await region.focus();
  await expect(region).toBeFocused();
  const initial = await scroll();
  if (initial.remaining > 1) {
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await scroll()).left, { message: 'ArrowRight scrolls the table itself' }).toBeGreaterThan(initial.left);
  } else {
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await scroll()).left, { message: 'ArrowLeft scrolls the table itself' }).toBeLessThan(initial.left);
  }
  await waitForScrollToSettle();

  const lastHeader = table.getByRole('columnheader').last();
  for (let step = 0; step < 50; step += 1) {
    const lastBounds = (await lastHeader.boundingBox())!;
    if (lastBounds.x + lastBounds.width <= regionBounds.x + regionBounds.width + 1) break;
    const before = await scroll();
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await scroll()).left).toBeGreaterThan(before.left);
    await waitForScrollToSettle();
  }
  const finalBounds = (await lastHeader.boundingBox())!;
  if (finalBounds.width <= regionBounds.width) {
    expect(finalBounds.x, 'keyboard scrolling exposes the final column').toBeGreaterThanOrEqual(regionBounds.x - 1);
  }
  expect(finalBounds.x + finalBounds.width).toBeLessThanOrEqual(regionBounds.x + regionBounds.width + 1);
  await expect(lastHeader).toBeInViewport();
  const atEnd = await scroll();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await scroll()).left, { message: 'the reader can also return to earlier columns' }).toBeLessThan(atEnd.left);
  await waitForScrollToSettle();
  expect(await page.evaluate(() => window.scrollX), 'only the table, not the page, scrolls horizontally').toBe(0);
  await expectPageToFit(page);
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const response = await page.goto(researchPath);
  expect(response?.ok(), 'the independent research route must load').toBe(true);
});

test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page), 'browser errors').toEqual([]);
});

test('research sections and metadata remain readable at every viewport', async ({ page }) => {
  await expect(page).toHaveTitle(/World[ -]?GRAM/i);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByRole('main')).toHaveCount(1);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveCount(1);
  await expect(heading).toContainText(/[가-힣]/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /width=device-width/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /\S/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/world-gram\/?$/);

  for (const id of ['question', 'journal', 'results']) {
    const section = page.locator(`#${id}`);
    await expect(section).toHaveCount(1);
    const sectionHeading = section.getByRole('heading', { level: 2 }).first();
    await sectionHeading.scrollIntoViewIfNeeded();
    await expect(sectionHeading).toBeVisible();
    await expect(sectionHeading).not.toBeEmpty();
    await expectPageToFit(page);
  }
  const sections = page.getByRole('main').locator('section[id]');
  for (const section of await sections.all()) {
    await section.scrollIntoViewIfNeeded();
    await expect(section).toBeVisible();
    await expectPageToFit(page);
  }
});

test('keyboard skip link and navigation expose destinations below the header', async ({ page }) => {
  await page.keyboard.press('Tab');
  const skipLink = page.locator('a[href="#main"]').first();
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
  await expect(page.getByRole('main')).toBeFocused();

  for (const id of ['question', 'journal', 'results']) {
    await page.getByRole('banner').locator(`a[href="#${id}"]`).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    const heading = page.locator(`#${id}`).getByRole('heading', { level: 2 }).first();
    await expect(heading).toBeInViewport();
    const headingBounds = await heading.boundingBox();
    const headerBounds = await page.getByRole('banner').boundingBox();
    expect(headingBounds!.y, `${id} heading must not be covered`).toBeGreaterThanOrEqual(headerBounds!.y + headerBounds!.height - 1);
    await expectPageToFit(page);
  }
});

test('the research map opens one note and keeps phase selection consistent', async ({ page }) => {
  await expect(page.locator('#journal.journey')).toHaveAttribute('data-initial-item', 'entry-correction');
  await expectSelectedNote(page, 'entry-correction');
  const map = page.locator('#journal .tl');
  const linkedIds = await map.locator('a[data-item]').evaluateAll(elements => elements.map(element => (element as HTMLElement).dataset.item));
  expect(new Set(linkedIds), 'the map exposes every research note').toEqual(new Set(noteIds));
  const phases = map.locator('a.tl-node');
  await expect(phases).toHaveCount(4);
  for (const phase of await phases.all()) {
    const id = await phase.getAttribute('data-item');
    expect(noteIds).toContain(id);
    await phase.click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expectSelectedNote(page, id!);
  }
});

test('every research note supports keyboard selection and nested why disclosures', async ({ page }) => {
  test.setTimeout(60000);
  for (const id of noteIds) {
    const note = await selectNoteWithKeyboard(page, id);
    const whyChain = note.locator('.why-chain');
    await expect(whyChain).toHaveCount(1);
    const whySteps = whyChain.locator(':scope > li > details');
    expect(await whySteps.count(), `${id} lets readers follow the cause chain`).toBeGreaterThanOrEqual(3);
    for (let step = 0; step < 3; step += 1) {
      await expect(whySteps.nth(step).locator(':scope > summary')).toContainText(new RegExp(`왜\\s*${step + 1}`));
    }

    const details = note.locator('details');
    expect(await details.count(), `${id} has expandable research evidence`).toBeGreaterThan(0);
    for (const detail of await details.all()) {
      await openDisclosureAncestors(page, detail);
      const summary = detail.locator(':scope > summary');
      const explanation = detail.locator(':scope > :not(summary)').first();
      await expect(summary).toHaveAccessibleName(/\S/);
      await expect(explanation).toBeAttached();
      const initiallyOpen = await detail.evaluate(element => (element as HTMLDetailsElement).open);
      await summary.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => detail.evaluate(element => (element as HTMLDetailsElement).open)).toBe(!initiallyOpen);
      if (!initiallyOpen) await expect(explanation).toBeVisible();
      else await expect(explanation).toBeHidden();
      await expectPageToFit(page);
      await page.keyboard.press('Space');
      await expect.poll(() => detail.evaluate(element => (element as HTMLDetailsElement).open)).toBe(initiallyOpen);
      await expect(summary).toBeFocused();
    }
    await expectPageToFit(page);
  }
});

test('direct note hashes and cause links reveal hidden notes before scrolling', async ({ page }) => {
  for (const id of ['entry-origins', 'entry-cache']) {
    await page.goto(`${researchPath}#${id}`);
    await expectSelectedNote(page, id);
    await expect(page.locator(`#${id} h3`)).toBeInViewport();
  }

  const incidentLink = page.locator('#causes .cm-incidents a[href^="#entry-"]').first();
  const targetId = (await incidentLink.getAttribute('href'))!.slice(1);
  expect(noteIds).toContain(targetId);
  expect(targetId, 'the cause link exercises a hidden note').not.toBe('entry-cache');
  await expect(page.locator(`#${targetId}`)).toBeHidden();
  await openDisclosureAncestors(page, incidentLink);
  await incidentLink.click();
  await expect(page).toHaveURL(new RegExp(`#${targetId}$`));
  await expectSelectedNote(page, targetId);
  await expect(page.locator(`#${targetId} h3`)).toBeInViewport();

  const nextLink = page.locator(`#${targetId} .rg-next-link a[data-item]`).first();
  const nextId = await nextLink.getAttribute('data-item');
  expect(noteIds).toContain(nextId);
  await expect(nextLink).toHaveAttribute('href', `#${nextId}`);
  await nextLink.click();
  await expect(page).toHaveURL(new RegExp(`#${nextId}$`));
  await expectSelectedNote(page, nextId!);
});

test('cause cards and research notes have reciprocal working anchor targets', async ({ page }) => {
  const causes = page.locator('#causes .cm-cause');
  expect(new Set(await causes.evaluateAll(elements => elements.map(element => element.id)))).toEqual(new Set(causeIds));
  for (const card of await causes.all()) {
    const causeId = (await card.getAttribute('id'))!;
    const status = card.locator('.cm-status');
    await expect(status).toHaveCount(1);
    await expect(status).toHaveAttribute('data-state', /^(observed|open|mixed)$/);
    await expect(status).not.toBeEmpty();
    const incidents = card.locator('.cm-incidents a[href^="#entry-"]');
    expect(await incidents.count(), `${causeId} identifies its research incidents`).toBeGreaterThan(0);
    for (const incident of await incidents.all()) {
      const noteId = (await incident.getAttribute('href'))!.slice(1);
      expect(noteIds, `${causeId} incident target exists`).toContain(noteId);
      await expect(page.locator(`#${noteId} .rg-cause-links a[href="#${causeId}"]`), `${noteId} links back to ${causeId}`).toHaveCount(1);
    }
  }
  for (const noteId of noteIds) {
    const causeLinks = page.locator(`#${noteId} .rg-cause-links a[href^="#cause-"]`);
    expect(await causeLinks.count(), `${noteId} identifies a shared cause`).toBeGreaterThan(0);
    for (const link of await causeLinks.all()) {
      const causeId = (await link.getAttribute('href'))!.slice(1);
      expect(causeIds, `${noteId} cause target exists`).toContain(causeId);
      await expect(page.locator(`#${causeId} .cm-incidents a[href="#${noteId}"]`), `${causeId} links back to ${noteId}`).toHaveCount(1);
    }
  }
});

test('the design graph matches the published evidence and exposes valid question relationships', async ({ page, request }) => {
  const evidence = await readEvidence(request);
  const nodes = evidence.design_nodes;
  expect(nodes).toHaveLength(10);
  const ids = new Set(nodes.map(node => node.id));
  expect(ids.size, 'every design has a unique address').toBe(nodes.length);
  const sources = new Set(evidence.theory_sources.map(source => source.id));
  const mapIds = await page.locator('#design .tl a[data-item]').evaluateAll(elements => elements.map(element => (element as HTMLElement).dataset.item));
  expect(new Set(mapIds), 'the map reaches every published design').toEqual(ids);
  expect(new Set(await page.locator('#design .rg-design-node').evaluateAll(elements => elements.map(element => element.id)))).toEqual(ids);

  for (const node of nodes) {
    const card = page.locator(`#${node.id}`);
    await expect(card.getByRole('heading', { level: 3, includeHidden: true })).toHaveCount(1);
    await expect(card.locator('.rg-theory-status')).toHaveText(node.status);
    const related = await card.locator('.rg-design-relations a[href^="#design-"]').evaluateAll(elements => elements.map(element => (element as HTMLAnchorElement).hash.slice(1)));
    expect(new Set(related), `${node.id} exposes its parent and child questions`).toEqual(new Set([...node.parents, ...node.children]));
    for (const parent of node.parents) {
      expect(ids).toContain(parent);
      expect(nodes.find(candidate => candidate.id === parent)!.children, 'parent and child data agree').toContain(node.id);
    }
    for (const child of node.children) {
      expect(ids).toContain(child);
      expect(nodes.find(candidate => candidate.id === child)!.parents, 'child and parent data agree').toContain(node.id);
    }
    const linkedNotes = await card.locator('.rg-design-notes a').evaluateAll(elements => elements.map(element => (element as HTMLAnchorElement).hash.slice(1)));
    expect(new Set(linkedNotes)).toEqual(new Set(node.notes));
    for (const note of linkedNotes) expect(noteIds).toContain(note);
    for (const source of node.source_ids) {
      expect(sources).toContain(source);
      await expect(card.locator(`a[href="evidence.html#theory-${source}"]`)).toHaveCount(1);
    }

    expect(node.why_steps, 'a design question has five levels of explanation').toHaveLength(5);
    const whySteps = card.locator('.why-chain > li > details');
    await expect(whySteps).toHaveCount(5);
    expect(await whySteps.evaluateAll(elements => elements.map(element => element.id))).toEqual(node.why_steps.map(step => step.id));
    for (const step of node.why_steps) {
      await expect(page.locator(`#${step.id} > summary`)).toContainText(step.question);
      await expect(page.locator(`#${step.id} .rg-why-body`)).toContainText(step.answer);
    }
    expect(node.equations.length, 'each design explains its mathematics').toBeGreaterThan(0);
    for (const equation of node.equations) {
      const figure = card.locator(`#${equation.id}`);
      await expect(figure).toHaveCount(1);
      await expect(figure.locator('xpath=ancestor::details[1]')).toHaveAttribute('id', node.why_steps[2].id);
      await expect(figure.locator('[role="math"]')).toHaveAttribute('aria-label', equation.text);
      await expect(figure.locator('figcaption')).toContainText(equation.symbols);
      await expect(figure.locator('.rg-math-condition')).toContainText(equation.conditions);
      expect(equation.origin).toMatch(/\S/);
    }
  }
  for (const noteId of noteIds) {
    const links = page.locator(`#${noteId} .rg-note-theory a`);
    expect(await links.count(), 'every research note offers a related design question').toBeGreaterThan(0);
    for (const link of await links.all()) expect(ids).toContain((await link.getAttribute('href'))!.slice(1));
  }
});

test('research and design maps retain independent selections while their links connect both directions', async ({ page }) => {
  await expectSelectedNote(page, 'entry-correction');
  await expectSelectedDesign(page, 'design-goal');
  await selectNoteWithKeyboard(page, 'entry-cache');
  await expectSelectedDesign(page, 'design-goal');

  const designId = await followAnchorWithKeyboard(page, page.locator('#entry-cache .rg-note-theory a').first());
  await expectSelectedDesign(page, designId);
  await expectSelectedNote(page, 'entry-cache');
  await expect(page.locator(`#${designId} h3`)).toBeInViewport();
  const parentId = await followAnchorWithKeyboard(page, page.locator(`#${designId} .rg-design-relations a[href^="#design-"]`).first());
  await expectSelectedDesign(page, parentId);
  await expectSelectedNote(page, 'entry-cache');
  await followAnchorWithKeyboard(page, page.locator(`#${parentId} .rg-design-relations a[href="#${designId}"]`));
  await expectSelectedDesign(page, designId);

  const noteId = await followAnchorWithKeyboard(page, page.locator(`#${designId} .rg-design-notes a`).last());
  await expectSelectedNote(page, noteId);
  await expectSelectedDesign(page, designId);
  await expect(page.locator(`#${noteId} h3`)).toBeInViewport();
});

test('every design and its five why steps support keyboard reading with formulas inside the viewport', async ({ page, request }) => {
  test.setTimeout(60000);
  const { design_nodes: nodes } = await readEvidence(request);
  for (const node of nodes) {
    await followAnchorWithKeyboard(page, page.locator(`#design .tl a[data-item="${node.id}"]`).last());
    await expectSelectedDesign(page, node.id);
    await expectSelectedNote(page, 'entry-correction');
    await expect(page.locator(`#${node.id} h3`)).toBeFocused();
    for (const step of node.why_steps) {
      const detail = page.locator(`#${step.id}`);
      await openDisclosureAncestors(page, detail);
      const summary = detail.locator(':scope > summary');
      await expect(summary).toHaveAccessibleName(/\S/);
      const initiallyOpen = await detail.evaluate(element => (element as HTMLDetailsElement).open);
      await summary.focus();
      await page.keyboard.press(initiallyOpen ? 'Space' : 'Enter');
      await expect.poll(() => detail.evaluate(element => (element as HTMLDetailsElement).open)).toBe(!initiallyOpen);
      if (initiallyOpen) {
        await page.keyboard.press('Enter');
        await expect.poll(() => detail.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
      }
      await expect(detail.locator(':scope > .rg-why-body')).toBeVisible();
      await expectPageToFit(page);
    }
    for (const equation of node.equations) {
      const figure = page.locator(`#${equation.id}`);
      await figure.scrollIntoViewIfNeeded();
      await expectEquationToFit(page, figure);
    }
  }
});

test('deep equation and why addresses reveal hidden designs and native relationship history restores destinations', async ({ page, request }) => {
  const { design_nodes: nodes } = await readEvidence(request);
  for (const id of ['eq-operators', 'eq-contraction', 'eq-cache', 'why-cache-5']) {
    const node = nodes.find(candidate => [...candidate.equations, ...candidate.why_steps].some(target => target.id === id));
    expect(node, `${id} is recorded in the evidence`).toBeDefined();
    await page.goto(`${researchPath}#${id}`);
    await expectSelectedDesign(page, node!.id);
    await expectSelectedNote(page, 'entry-correction');
    const target = page.locator(`#${id}`);
    await expect(target).toBeInViewport();
    for (const ancestor of await target.locator('xpath=ancestor-or-self::details').all()) {
      await expect.poll(() => ancestor.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
    }
    const bounds = await target.boundingBox();
    const header = await page.getByRole('banner').boundingBox();
    expect(bounds!.y, 'deep destinations must not be covered by the sticky header').toBeGreaterThanOrEqual(header!.y + header!.height - 1);
    if (id.startsWith('eq-')) await expectEquationToFit(page, target);
  }

  // Timeline actions intentionally replace history. These plain relationship links create history entries.
  await page.goto(`${researchPath}#entry-cache`);
  const designId = await followAnchorWithKeyboard(page, page.locator('#entry-cache .rg-note-theory a').first());
  await expectSelectedDesign(page, designId);
  const parentId = await followAnchorWithKeyboard(page, page.locator(`#${designId} .rg-design-relations a[href^="#design-"]`).first());
  await expectSelectedDesign(page, parentId);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`#${designId}$`));
  await expectSelectedDesign(page, designId);
  await expectSelectedNote(page, 'entry-cache');
  await expect(page.locator(`#${designId} h3`)).toBeInViewport();
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`#${parentId}$`));
  await expectSelectedDesign(page, parentId);
  await expectSelectedNote(page, 'entry-cache');
  await expect(page.locator(`#${parentId} h3`)).toBeInViewport();
});

test('the served original PDF and evidence provenance preserve conditions, limits and earlier measurements', async ({ page, request }) => {
  const evidence = await readEvidence(request);
  expect(evidence.schema_version).toBe(2);
  expect(evidence.measurement_status).toBe('summarized_saved_results_not_rerun_for_page');
  expect(evidence.scope).toMatch(/미달성/);
  expect(evidence.theory_pdf.status).toBe('historical_working_draft_not_peer_reviewed');
  expect(evidence.theory_pdf.later_revision).toMatch(/\S/);
  expect(evidence.theory_pdf.pages).toBe(12);
  expect(evidence.theory_pdf.sha256).toBe(originalPdfSha);
  const pdf = await request.get(`${researchPath}${evidence.theory_pdf.href}`);
  expect(pdf.ok(), 'the original manuscript must actually be served').toBe(true);
  expect(pdf.headers()['content-type']).toMatch(/application\/pdf/);
  const bytes = await pdf.body();
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(createHash('sha256').update(bytes).digest('hex'), 'HTTP bytes equal the identified original PDF').toBe(originalPdfSha);

  for (const document of evidence.documents) {
    expect(document.limits).toMatch(/\S/);
    for (const source of document.sources) {
      expect(source.path).toMatch(/\S/);
      expect(source.sha256).toMatch(/^[a-f0-9]{64}$/);
      if (source.source_commit !== null) expect(source.source_commit).toMatch(/^[a-f0-9]{40}$/);
    }
  }
  for (const experiment of evidence.experiments) {
    expect(experiment.conditions, `${experiment.id} publishes evaluation conditions`).toMatch(/\S/);
    expect(experiment.limits, `${experiment.id} publishes its limits`).toMatch(/\S/);
    expect(experiment.artifacts.length).toBeGreaterThan(0);
    for (const artifact of experiment.artifacts) {
      expect(artifact.path).toMatch(/\S/);
      expect(artifact.sha256).toMatch(/^[a-f0-9]{64}$/);
      if (artifact.source_state === 'tracked') expect(artifact.source_commit).toMatch(/^[a-f0-9]{40}$/);
      else {
        expect(artifact.source_state).toBe('saved_untracked_artifact');
        expect(artifact.source_commit).toBeNull();
      }
    }
  }
  const metrics = (id: string, artifact = 0) => evidence.experiments.find(experiment => experiment.id === id)!.artifacts[artifact].metrics;
  expect(metrics('generation-panel')).toMatchObject({ '$.cases': 32, '$.correct.native': 0, '$.correct.qwen': 28 });
  expect(metrics('evaluation-correction')).toMatchObject({ '$.val.n': 1000, '$.val.learned': 0.423 });
  expect(metrics('reader-selection')).toMatchObject({ '$.val.learned': 0.439 });
  expect(metrics('reader-selection', 1)).toMatchObject({ '$.val': 0.466 });
  expect(metrics('language-core')).toMatchObject({ '$.n': 1000, '$.em_all': 0.507, '$.raw_leak': 0.06, '$.verified_leak': 0 });
  expect(metrics('generation')).toMatchObject({ '$.bpb_nonvalue': 1.1673, '$.plain_bpb': 1.662 });
  expect(metrics('generation', 1)).toMatchObject({ '$.bpb_nonvalue': 1.1863, '$.plain_bpb': 1.2428 });
  expect(metrics('lang-slate')).toMatchObject({ '$.store_mb': 8, '$.held_A.deletion_exact': false, '$.held_B.deletion_exact': false });

  await page.goto(`${researchPath}evidence.html`);
  const sources = evidence.theory_sources;
  expect(new Set(sources.map(source => source.id)).size).toBe(sources.length);
  expect(sources.map(source => source.id)).toContain(evidence.theory_pdf.manuscript_source_id);
  for (const source of sources) {
    const record = page.locator(`#theory-${source.id}`);
    await expect(record).toHaveCount(1);
    await expect(record).toContainText(source.excerpt);
    const detail = record.locator('details');
    await detail.locator(':scope > summary').focus();
    await page.keyboard.press('Enter');
    await expect(detail.locator(':scope > div')).toBeVisible();
    for (const value of [source.path, source.lines, source.sha256]) await expect(detail).toContainText(value);
    expect(source.sha256).toMatch(/^[a-f0-9]{64}$/);
    if (source.source_commit !== null) {
      expect(source.source_commit).toMatch(/^[a-f0-9]{40}$/);
      await expect(detail).toContainText(source.source_commit);
    } else await expect(detail).toContainText(/미추적/);
    const linkedDesigns = await record.locator('a[href^="./#design-"]').evaluateAll(elements => elements.map(element => (element as HTMLAnchorElement).hash.slice(1)));
    expect(new Set(linkedDesigns)).toEqual(new Set(evidence.design_nodes.filter(node => node.source_ids.includes(source.id)).map(node => node.id)));
  }
  for (const experiment of evidence.experiments) {
    const record = page.locator(`#${experiment.id}`);
    await expect(record).toContainText(experiment.conditions);
    await expect(record).toContainText(experiment.limits);
  }
});

test('the research story preserves its changes of judgment and distinguishes goals from measured failures', async ({ page, request }) => {
  test.setTimeout(60000);
  const { research_story: story } = await readEvidence(request);
  expect(story.stages.map(stage => stage.id)).toEqual([
    'story-motivation', 'story-combination', 'story-one-body',
    'story-regression', 'story-backbone', 'story-primitives',
  ]);
  expect(story.inspirations.map(inspiration => inspiration.id)).toEqual([
    'inspiration-loop', 'inspiration-latent', 'inspiration-core',
  ]);
  const section = page.locator(`#${story.id}`);
  await expect(section.getByRole('heading', { level: 2 })).toHaveText(story.title);
  await expect(section).toContainText(story.intro);
  await expect(section).toContainText(story.provenance_note);
  expect(await section.locator('[id^="story-"]').evaluateAll(elements => elements.map(element => element.id))).toEqual(story.stages.map(stage => stage.id));
  for (const stage of story.stages) {
    const step = section.locator(`#${stage.id}`);
    await step.scrollIntoViewIfNeeded();
    await expect(step).toBeVisible();
    await expect(step.getByRole('heading').first()).toHaveText(stage.title);
    await expect(step).toContainText(stage.period);
    expect(stage.paragraphs.length).toBeGreaterThan(0);
    for (const paragraph of stage.paragraphs) await expect(step).toContainText(paragraph);
    await expect(step).toContainText(stage.turn);
    expect(stage.links.some(link => link.href === `evidence.html#${stage.id}`), `${stage.id} provides its contemporary evidence`).toBe(true);
    await expectPageToFit(page);
  }
  const motivation = page.locator('#story-motivation');
  for (const collaborator of ['OpenAI', 'Claude', 'Codex']) await expect(motivation).toContainText(collaborator);
  await expect(motivation).toContainText(/1B.*1조.*목표/);
  await expect(motivation).toContainText(/실제로 달성한 성능.*옮기지 않았/);
  await expect(page.locator('#story-combination')).toContainText(/함께 학습.*출력/);
  for (const concept of ['one body', 'loop', 'latent']) await expect(page.locator('#story-one-body')).toContainText(concept);
  await expect(page.locator('#story-one-body')).toContainText(/(?:동행 훈련|함께 학습)/);
  const regression = story.stages.find(stage => stage.id === 'story-regression')!.reported_metrics!;
  const prediction = regression.predictive_failure;
  expect(prediction.metric).toBe('bits_per_byte_lower_is_better');
  expect(prediction.measurement_date).toBe('2026-08-29');
  expect([prediction.wallclock_A_bpb, prediction.wallclock_B_nochunk_bpb, prediction.wallclock_B_full_bpb]).toEqual([1.0139, 1.2814, 1.4613]);
  expect(prediction.wallclock_B_nochunk_bpb).toBeGreaterThan(prediction.wallclock_A_bpb);
  expect(prediction.wallclock_B_full_bpb).toBeGreaterThan(prediction.wallclock_B_nochunk_bpb);
  expect(prediction.equal_docs_A10_understepped_bpb).toBeGreaterThan(prediction.equal_docs_C10_nochunk_bpb);
  expect(prediction.equal_docs_A10s_restepped_bpb).toBeLessThan(prediction.equal_docs_C10_nochunk_bpb);
  await expect(page.locator('#story-regression')).toContainText(/bpb.*낮을수록/);
  for (const value of [prediction.wallclock_A_bpb, prediction.wallclock_B_nochunk_bpb, prediction.wallclock_B_full_bpb]) {
    await expect(page.locator('#story-regression')).toContainText(String(value));
  }
  expect(regression.ruler_correction.dataset).toBe('HellaSwag');
  expect(regression.ruler_correction.initial_sample_n).toBe(1000);
  expect(regression.ruler_correction.initial_accuracy).toBe(0.322);
  expect(regression.ruler_correction.full_n).toBe(10042);
  for (const accuracy of [regression.ruler_correction.full_G18L_accuracy, regression.ruler_correction.full_G18D_accuracy, regression.ruler_correction.full_G18S_accuracy]) {
    expect(accuracy).toBeGreaterThan(0.25);
    expect(accuracy).toBeLessThan(0.27);
  }
  await expect(page.locator('#story-backbone')).toContainText(/원래 Qwen.*개선.*검출되지 않았/);
  await expect(page.locator('#story-primitives')).toContainText(/세 후보.*통과하지 못/);
  await expect(page.locator('#story-primitives')).toContainText(/36.*EM\/F1.*0/);
  for (const inspiration of story.inspirations) {
    const card = section.locator(`#${inspiration.id}`);
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeVisible();
    await expect(card.getByRole('heading')).toHaveText(inspiration.title);
    await expect(card).toContainText(inspiration.body);
    await expect(card).toContainText(inspiration.limit);
    for (const reference of inspiration.references) {
      const link = card.locator(`a[href="${reference.href}"]`);
      await expect(link).toHaveCount(1);
      await expect(link).toContainText(reference.label);
      await expect(link).toHaveAccessibleName(/\S/);
      const target = new URL(reference.href, page.url());
      if (target.origin !== new URL(page.url()).origin) expect(target.protocol).toBe('https:');
    }
    await expect(card.locator(`a[href="${inspiration.design_href}"]`)).toHaveAccessibleName(/\S/);
    await expectPageToFit(page);
  }
  await expect(page.locator('#inspiration-core')).toContainText(/1B.*1조.*작성자의 연구 목표/);
  await expect(page.locator('#inspiration-core')).toContainText(/승리.*입증한 것은 아닙니다/);
  const unreadableText = await section.locator('h2, h3, h4, p, a').evaluateAll(elements => elements.flatMap(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()].some(rect => rect.left < -1 || rect.right > innerWidth + 1) ? [element.textContent] : [];
  }));
  expect(unreadableText, 'story paragraphs and reference labels must remain fully readable').toEqual([]);
  for (const link of await section.getByRole('link').all()) {
    expect((await link.boundingBox())!.height, 'story links provide a 44px touch target').toBeGreaterThanOrEqual(44);
  }
});

test('story links open hidden designs with the keyboard and return from identifiable source records', async ({ page, request }) => {
  test.setTimeout(60000);
  const { research_story: story } = await readEvidence(request);
  for (const stage of story.stages) {
    for (const relationship of stage.links) {
      await page.goto(researchPath);
      const link = page.locator(`#${stage.id} a[href="${relationship.href}"]`);
      await expect(link).toHaveCount(1);
      await expect(link).toContainText(relationship.label);
      if (relationship.href.startsWith('#')) {
        const targetId = await followAnchorWithKeyboard(page, link);
        const target = page.locator(`[id="${targetId}"]`);
        await expect(target).toBeVisible();
        await expect(target.getByRole('heading').first()).toBeInViewport();
        if (targetId.startsWith('design-')) await expectSelectedDesign(page, targetId);
        await expectPageToFit(page);
        continue;
      }

      const destination = new URL(relationship.href, page.url());
      expect(destination.pathname).toBe(`${researchPath}evidence.html`);
      expect(destination.hash).toBe(`#${stage.id}`);
      await link.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(destination.href);
      const record = page.locator(`#${stage.id}`);
      await expect(record.getByRole('heading').first()).toBeInViewport();
      await expect(record).toContainText(stage.title);
      for (const paragraph of stage.paragraphs) await expect(record).toContainText(paragraph);
      expect(stage.source_records.length, `${stage.id} preserves identifiable research evidence`).toBeGreaterThan(0);
      for (const source of stage.source_records) {
        expect(source.path).toMatch(/^docs\//);
        expect(source.sha256).toMatch(/^[a-f0-9]{64}$/);
        if (source.source_state === 'tracked') expect(source.source_commit).toMatch(/^[a-f0-9]{40}$/);
        else {
          expect(source.source_state).toBe('untracked');
          expect(source.source_commit).toBeNull();
        }
        if (source.path.endsWith('.md')) expect(source.lines).toMatch(/\S/);
        await expect(record).toContainText(source.path);
        await expect(record).toContainText(source.sha256);
        if (source.source_commit !== null) await expect(record).toContainText(source.source_commit);
      }
      for (const provenance of stage.provenance) {
        expect(['author_retrospective', 'conversation']).toContain(provenance.kind);
        expect(provenance.date).toMatch(/^2026-\d{2}-\d{2}/);
        expect(provenance.summary).toMatch(/\S/);
        await expect(record).toContainText(provenance.date);
        await expect(record).toContainText(provenance.summary);
        if (provenance.kind === 'conversation') {
          expect(['Claude', 'Codex']).toContain(provenance.platform);
          await expect(record).toContainText(provenance.platform!);
        }
      }
      const disclosure = record.locator('details').first();
      await disclosure.locator(':scope > summary').focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => disclosure.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
      await expect(disclosure.locator('code').first()).toBeVisible();
      await expectPageToFit(page);
      const backLink = record.locator(`a[href="./#${stage.id}"]`);
      await backLink.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new URL(`${researchPath}#${stage.id}`, destination).href);
      await expect(page.locator(`#${stage.id}`).getByRole('heading').first()).toBeInViewport();
    }
  }
  for (const inspiration of story.inspirations) {
    await page.goto(researchPath);
    const id = await followAnchorWithKeyboard(page, page.locator(`#${inspiration.id} a[href="${inspiration.design_href}"]`));
    await expectSelectedDesign(page, id);
    await expect(page.locator(`#${id} h3`)).toBeInViewport();
  }
});

test('public research summaries expose source identity without private conversation files or credentials', async ({ request }) => {
  const responses = await Promise.all([researchPath, `${researchPath}evidence.html`, `${researchPath}evidence.json`].map(path => request.get(path)));
  const forbidden = [
    /(?:\/home\/|\/Users\/|\/root\/|[A-Z]:\\Users\\)/i,
    /(?:\.claude\/(?:projects|history)|\.codex\/(?:sessions|history)|\.jsonl(?:["'\s<]|$))/i,
    /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16})\b/,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /["'](?:access_token|refresh_token|api_key|password)["']\s*:\s*["'][^"']+["']/i,
  ];
  for (const response of responses) {
    expect(response.ok()).toBe(true);
    const body = await response.text();
    for (const pattern of forbidden) {
      expect(pattern.test(body), `${response.url()} must not publish private paths or credential material`).toBe(false);
    }
  }
  const { research_story: story } = await responses[2].json() as ResearchEvidence;
  expect(story.source_policy).toMatch(/원시 파일.*절대 경로.*공개하지/);
  const conversationRecords = story.stages.flatMap(stage => stage.provenance).filter(record => record.kind === 'conversation');
  expect(conversationRecords.length).toBeGreaterThan(0);
  expect(new Set(conversationRecords.map(record => record.platform))).toEqual(new Set(['Claude', 'Codex']));
  for (const record of conversationRecords) expect(Object.keys(record).sort()).toEqual(['date', 'kind', 'platform', 'summary']);
});

test('benchmark scores retain their recorded counts and separate evaluation protocols', async ({ page, request }) => {
  test.setTimeout(60000);
  const comparison = (await readEvidence(request)).benchmark_comparisons;
  expect(comparison.measurement_status).toBe('saved_records_only');
  const expectedCounts: Record<string, { table: string; n: number; rows: Record<string, number> }> = {
    'generation-panel': { table: 'benchmark-generation-table', n: 32, rows: { 'native-464m': 0, 'qwen-27b': 28 } },
    'race-reading': { table: 'benchmark-race-table', n: 1407, rows: { 'token-self384': 622, envelope: 739, 'native-sdpa': 897 } },
    'race-parent-control': { table: 'benchmark-race-control-table', n: 1407, rows: { 'parent-native': 895, 'workspace-off': 903, 'workspace-on': 897 } },
    'race-perm4': { table: 'benchmark-race-perm4-table', n: 1389, rows: { 'qwen-greedy': 922, 'qwen-perm4': 979 } },
  };
  expect(new Set(comparison.groups.map(group => group.id)).size).toBe(comparison.groups.length);
  expect(comparison.groups.map(group => group.id)).toEqual(expect.arrayContaining(Object.keys(expectedCounts)));
  for (const group of comparison.groups) {
    const expected = expectedCounts[group.id];
    if (expected) {
      expect(group.sample.n, `${group.id} retains its actual sample size`).toBe(expected.n);
      expect(new Set(group.rows.map(row => row.id))).toEqual(new Set(Object.keys(expected.rows)));
    }
    expect(group.metric_direction).toBe('higher_is_better');
    for (const field of [group.date, group.task, group.metric, group.sample.split, group.sample.description, group.conditions, group.limits]) {
      expect(field, `${group.id} describes its protocol and interpretation limits`).toMatch(/\S/);
    }
    const evidenceUrl = new URL(group.evidence_href, page.url());
    expect(evidenceUrl.pathname).toBe(`${researchPath}evidence.html`);
    expect(evidenceUrl.hash).toMatch(/^#benchmark-/);
    const panel = page.locator(`[id="${evidenceUrl.hash.slice(1)}"]`);
    const table = panel.getByRole('table');
    await expect(table).toHaveCount(1);
    if (expected) await expect(table).toHaveAttribute('id', expected.table);
    await expect(table.getByRole('rowheader')).toHaveCount(group.rows.length);
    if (group.id === 'generation-panel') {
      for (const condition of ['모델 크기', '학습 조건', '정밀도', '입력 템플릿', '생성 예산']) await expect(panel).toContainText(condition);
      await expect(panel).toContainText(/(?:개발|고정).*패널/);
      await expect(panel).toContainText(/독립(?: 공개)? 벤치마크.*(?:아닙니다|해석할 수 없)/);
    } else if (group.id === 'race-reading') {
      for (const condition of ['동결 가중치', 'greedy', '24토큰', 'batch 1', 'BF16', 'KV cache 미사용']) await expect(panel).toContainText(condition);
      await expect(panel).toContainText(/읽기 경로.*예산.*정밀도.*다릅니다/);
      expect(group.sample.description).toMatch(/4,934문항.*지문/);
      await expect(panel).toContainText(/공식 전체 RACE 점수.*아니/);
    }
    for (const row of group.rows) {
      expect(row.n).toBe(group.sample.n);
      if (expected) expect(row.correct).toBe(expected.rows[row.id]);
      expect(row.score, `${row.id} score is correct / n`).toBeCloseTo(row.correct / row.n, 12);
      expect(row.score_percent).toBeCloseTo(row.score * 100, 10);
      expect(row.role).toMatch(/\S/);
      expect(row.configuration).toMatch(/\S/);
      const header = table.getByRole('rowheader', { name: row.model, exact: true });
      await expect(header).toHaveCount(1);
      const renderedRow = header.locator('..');
      const rowText = await renderedRow.innerText();
      const count = rowText.match(/([\d,]+)\s*\/\s*([\d,]+)/);
      expect(count, `${row.id} displays its numerator and denominator`).not.toBeNull();
      expect(Number(count![1].replaceAll(',', ''))).toBe(row.correct);
      expect(Number(count![2].replaceAll(',', ''))).toBe(row.n);
      const percentages = rowText.match(/\d+(?:\.\d+)?\s*%/g) ?? [];
      expect(percentages, `${row.id} displays one measured percentage`).toHaveLength(1);
      expect(parseFloat(percentages[0]), `${row.id} display agrees with the unrounded saved result`).toBeCloseTo(row.score_percent, 2);
    }
    expect(group.artifacts.length).toBeGreaterThan(0);
    expect(group.source_notes.length).toBeGreaterThan(0);
    for (const source of [...group.artifacts, ...group.source_notes]) {
      expect(source.path).toMatch(/\S/);
      expect(source.sha256).toMatch(/^[a-f0-9]{64}$/);
      if (source.source_commit !== null) expect(source.source_commit).toMatch(/^[a-f0-9]{40}$/);
    }
    for (const artifact of group.artifacts) {
      expect(Object.keys(artifact.metrics).length).toBeGreaterThan(0);
      if (artifact.source_state === 'tracked') expect(artifact.source_commit).toMatch(/^[a-f0-9]{40}$/);
      else {
        expect(artifact.source_state).toBe('untracked');
        expect(artifact.source_commit).toBeNull();
      }
    }
    for (const source of group.source_notes) expect(source.lines).toMatch(/\S/);
    await page.goto(evidenceUrl.href);
    const record = page.locator(`[id="${evidenceUrl.hash.slice(1)}"]`);
    await expect(record).toContainText(group.conditions);
    await expect(record).toContainText(group.limits);
    for (const source of [...group.artifacts, ...group.source_notes]) {
      await expect(record).toContainText(source.path);
      await expect(record).toContainText(source.sha256);
    }
    await page.goto(researchPath);
  }
  const generation = comparison.groups.find(group => group.id === 'generation-panel')!;
  const race = comparison.groups.find(group => group.id === 'race-reading')!;
  expect(generation.sample.split).not.toBe(race.sample.split);
  expect(generation.task).not.toBe(race.task);
});

test('parent controls retain paired uncertainty and perm4 stays a separate untrained inference comparison', async ({ page, request }) => {
  const { groups } = (await readEvidence(request)).benchmark_comparisons;
  const control = groups.find(group => group.id === 'race-parent-control')!;
  const reading = groups.find(group => group.id === 'race-reading')!;
  const perm4 = groups.find(group => group.id === 'race-perm4')!;
  expect(control.sample).toEqual(reading.sample);
  expect(control.conditions).toMatch(/hook.*제거/);
  expect(control.conditions).toMatch(/미세학습.*남/);
  expect(control.conditions).toMatch(/앞선 실험.*재사용/);
  const paired = control.paired_comparisons!;
  expect(Object.keys(paired).sort()).toEqual(['F_attention_finetune_effect', 'T_total_conversion_effect', 'W_workspace_effect']);
  const armCounts: Record<string, number> = { parent_native: 895, workspace_off_native: 903, native_sdpa: 897 };
  for (const effect of Object.values(paired)) {
    const cells = [effect.both_correct, effect.both_wrong, effect.minuend_only_correct, effect.subtrahend_only_correct];
    expect(cells.every(value => Number.isInteger(value) && value >= 0)).toBe(true);
    expect(cells.reduce((sum, value) => sum + value, 0)).toBe(control.sample.n);
    expect(effect.both_correct + effect.minuend_only_correct).toBe(armCounts[effect.minuend]);
    expect(effect.both_correct + effect.subtrahend_only_correct).toBe(armCounts[effect.subtrahend]);
    expect(effect.difference).toBeCloseTo((effect.minuend_only_correct - effect.subtrahend_only_correct) / control.sample.n, 12);
    expect(effect.paired_descriptive_95ci).toHaveLength(2);
    expect(effect.paired_descriptive_95ci[0]).toBeLessThanOrEqual(0);
    expect(effect.paired_descriptive_95ci[1]).toBeGreaterThanOrEqual(0);
    expect(effect.verdict).toBe('NOT_DETECTED');
  }
  expect(control.limits).toMatch(/효과.*0.*증명.*아닙니다/);
  await expect(page.locator('#benchmark-race-control')).toContainText('NOT_DETECTED');
  await expect(page.locator('#benchmark-race-control')).toContainText(/원래 Qwen.*개선.*검출되지 않았/);
  await expect(page.locator('#benchmark-race-control')).toContainText(/앞선.*(?:재사용|결과)/);
  await expect(page.locator('#benchmark-race-control')).toContainText(/(?:신뢰구간|95% 구간).*0.*포함/);
  await expect(page.locator('#benchmark-race-control')).toContainText(/효과.*0.*증명.*아닙니다/);
  await expect(page.locator('#benchmark-race')).not.toContainText(/대조.*아직 실행하지/);

  expect(perm4.sample.n).toBe(1389);
  expect(perm4.sample.split).toBe('validation_confirmation');
  expect(perm4.sample.split).not.toBe(control.sample.split);
  expect(perm4.conditions).toMatch(/수정하거나 학습하지 않았/);
  expect(perm4.conditions).toMatch(/네 번.*순환.*평균/);
  expect(perm4.limits).toMatch(/4 forward.*2 forward.*예산.*다릅니다/);
  expect(perm4.limits).toMatch(/새 모델 구조.*우위.*아닙니다/);
  const effect = perm4.paired_comparison!;
  expect(effect.only_perm4).toBe(117);
  expect(effect.only_greedy).toBe(60);
  expect(effect.difference).toBeCloseTo((979 - 922) / 1389, 12);
  expect(effect.difference).toBeCloseTo((effect.only_perm4 - effect.only_greedy) / perm4.sample.n, 12);
  expect(effect.ci95[0]).toBeGreaterThan(0);
  expect(effect.ci95[0]).toBeLessThan(effect.difference);
  expect(effect.ci95[1]).toBeGreaterThan(effect.difference);
  const development = perm4.secondary_development_panel!;
  expect(development.n).toBe(1407);
  expect(development.n).not.toBe(perm4.sample.n);
  for (const [method, correct] of Object.entries(development.correct)) {
    expect(development.accuracy[method]).toBeCloseTo(correct / development.n, 12);
  }
  const perm4Panel = page.locator('#benchmark-race-perm4');
  await expect(perm4Panel).toContainText(/validation/i);
  await expect(perm4Panel).toContainText(/학습.*(?:0|않)/);
  await expect(perm4Panel).toContainText(/forward\s*(?:약\s*)?2회/);
  await expect(perm4Panel).toContainText(/forward\s*4회/);
  await expect(perm4Panel).toContainText(/새 모델 구조.*우위.*아닙니다/);
  await expectPageToFit(page);
});

test('frontier models remain explicitly unmeasured rather than being displayed as zero scores', async ({ page, request }) => {
  const { frontier_status: frontier, groups } = (await readEvidence(request)).benchmark_comparisons;
  expect(frontier.status).toBe('not_measured_same_protocol');
  expect(frontier.score).toBeNull();
  expect(new Set(frontier.models)).toEqual(new Set(['GPT', 'Claude', 'Gemini', 'Grok']));
  expect(frontier.limits).toMatch(/\S/);
  const table = page.locator('#benchmark-frontier-table');
  const panel = table.locator('xpath=ancestor::article[1]');
  await expect(panel).toContainText(/같은 문항.*템플릿.*생성 예산/);
  await expect(panel).toContainText(/확인한 저장 기록.*(?:없습니다|찾지 못했습니다)/);
  await expect(panel).toContainText(/미측정.*점수가 없는 상태/);
  await expect(table.getByRole('rowheader')).toHaveCount(frontier.models.length);
  for (const model of frontier.models) {
    const header = table.getByRole('rowheader', { name: model, exact: true });
    await expect(header).toHaveCount(1);
    const row = header.locator('..');
    await expect(row).toContainText(/미측정/);
    await expect(row).not.toContainText(/\d+(?:\.\d+)?\s*%|\d+\s*\/\s*\d+/);
  }
  const scoredModels = groups.flatMap(group => group.rows.map(row => row.model));
  for (const model of frontier.models) expect(scoredModels, `${model} has no fabricated score in the candidate tables`).not.toContain(model);
  await page.goto(`${researchPath}evidence.html#benchmark-frontier`);
  const record = page.locator('#benchmark-frontier');
  await expect(record).toBeVisible();
  await expect(record).toContainText(frontier.limits);
  await expect(record).toContainText(/미측정/);
  for (const model of frontier.models) await expect(record).toContainText(model);
  await expectPageToFit(page);
});

test('benchmark tables expose their last columns with the keyboard and link to readable protocol records', async ({ page, request }) => {
  test.setTimeout(60000);
  const comparison = (await readEvidence(request)).benchmark_comparisons;
  const navigation = page.getByRole('banner').getByRole('link', { name: '벤치마크', exact: true });
  await expect(navigation).toHaveAttribute('href', '#results');
  await followAnchorWithKeyboard(page, navigation);
  await expect(page.locator('#results h2').first()).toBeInViewport();
  for (const table of await page.locator('#results article').getByRole('table').all()) {
    const region = table.locator('xpath=ancestor::*[@role="region"][1]');
    await expect(region).toHaveCount(1);
    await expect(region).toHaveRole('region');
    await expect(region).toHaveAccessibleName(/\S/);
    await expect(region).toHaveAttribute('tabindex', '0');
    await expectTableReadingAccess(page, table);
  }
  const evidenceHrefs = [...comparison.groups.map(group => group.evidence_href), 'evidence.html#benchmark-comparison'];
  for (const href of evidenceHrefs) {
    const target = new URL(href, page.url());
    const links = page.locator('#results a[href]');
    const index = await links.evaluateAll((elements, expectedHref) => elements.findIndex(element => (element as HTMLAnchorElement).href === expectedHref), target.href);
    expect(index, `${target.hash} has a source link next to the benchmark`).toBeGreaterThanOrEqual(0);
    const link = links.nth(index);
    await expect(link).toHaveAccessibleName(/\S/);
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(target.href);
    const record = page.locator(`[id="${target.hash.slice(1)}"]`);
    await expect(record).toBeVisible();
    await expect(record.getByRole('heading').first()).toBeInViewport();
    await expectPageToFit(page);
    await page.goto(researchPath);
  }
});

test('local references resolve to their real files and anchor targets', async ({ page, request }) => {
  const current = new URL(page.url());
  const hrefs = await page.locator('a[href]').evaluateAll(elements => elements.map(element => (element as HTMLAnchorElement).href));
  const localFiles = new Map<string, URL>();
  for (const href of new Set(hrefs)) {
    const target = new URL(href);
    if (target.origin !== current.origin) continue;
    if (target.pathname === current.pathname && target.hash) {
      const anchor = decodeURIComponent(target.hash.slice(1));
      await expect(page.locator(`[id="${anchor}"]`), `${href} anchor target`).toHaveCount(1);
    } else {
      localFiles.set(target.pathname, target);
    }
  }
  expect(localFiles.size, 'research evidence must have a local source').toBeGreaterThan(0);
  let jsonSources = 0;
  let htmlSources = 0;
  for (const [path, target] of localFiles) {
    const response = await request.get(path);
    expect(response.ok(), `${path} must load`).toBe(true);
    if (path.endsWith('.json')) {
      jsonSources += 1;
      expect(response.headers()['content-type'], path).toMatch(/application\/json/);
      const source = await response.json();
      expect(source, `${path} contains source data`).toBeTruthy();
      expect(Object.keys(source).length, `${path} is not empty`).toBeGreaterThan(0);
    } else if (path.endsWith('.html')) {
      htmlSources += 1;
      expect(response.headers()['content-type'], path).toMatch(/text\/html/);
      const source = await response.text();
      expect(source, path).toMatch(/<html[\s>]/i);
      if (target.hash) expect(source, `${path} has ${target.hash}`).toContain(`id="${decodeURIComponent(target.hash.slice(1))}"`);
    }
  }
  expect(jsonSources, 'machine-readable research evidence').toBeGreaterThan(0);
  expect(htmlSources, 'readable research source').toBeGreaterThan(0);
  for (const link of await page.locator('a[target="_blank"]').all()) {
    const rel = (await link.getAttribute('rel') ?? '').split(/\s+/);
    expect(rel, 'external tabs protect the originating page').toContain('noopener');
  }
});

test('evidence download actions preserve the page and produce nonempty files', async ({ page }) => {
  const downloads = page.locator('a[download]');
  expect(await downloads.count(), 'a source download action must exist').toBeGreaterThan(0);
  for (const link of await downloads.all()) {
    await expect(link).toHaveAccessibleName(/\S/);
    const urlBefore = page.url();
    const pending = page.waitForEvent('download');
    await link.click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    const file = await download.path();
    expect(file).not.toBeNull();
    const body = await readFile(file!);
    expect(body.length).toBeGreaterThan(0);
    if (download.suggestedFilename().endsWith('.json')) {
      expect(() => JSON.parse(body.toString('utf8'))).not.toThrow();
    }
    await expect(page).toHaveURL(urlBefore);
  }
});

test('evidence tables and long source identifiers fit the reading viewport', async ({ page }) => {
  test.setTimeout(60000);
  const response = await page.goto(`${researchPath}evidence.html`);
  expect(response?.ok(), 'the readable evidence route must load').toBe(true);
  await expect(page).toHaveTitle(/World[ -]?GRAM/i);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

  const tables = page.getByRole('table');
  expect(await tables.count(), 'evidence includes readable measurement tables').toBeGreaterThan(0);
  for (const table of await tables.all()) {
    await expectTableReadingAccess(page, table);
  }

  for (const detail of await page.getByRole('main').locator('details').all()) {
    if (await detail.getAttribute('open') === null) await detail.locator(':scope > summary').click();
    await expectPageToFit(page);
  }
  const overflowingIdentifiers = await page.getByRole('main').locator('code').evaluateAll(elements => elements.flatMap(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const outside = [...range.getClientRects()].some(rect => rect.left < -1 || rect.right > window.innerWidth + 1);
    return outside ? [element.textContent] : [];
  }));
  expect(overflowingIdentifiers, 'long source paths, values and SHA identifiers must wrap').toEqual([]);
});

test('the research page and disclosures remain usable without JavaScript', async ({ browser, page, request }) => {
  test.setTimeout(60000);
  const { design_nodes: designs } = await readEvidence(request);
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: page.viewportSize()! });
  try {
    const noScriptPage = await context.newPage();
    await noScriptPage.goto(new URL(researchPath, page.url()).href);
    for (const id of ['question', 'research-story', 'design', 'journal', 'results']) {
      const heading = noScriptPage.locator(`#${id}`).getByRole('heading', { level: 2 }).first();
      await heading.scrollIntoViewIfNeeded();
      await expect(heading).toBeVisible();
    }
    await expect(noScriptPage.locator('#research-story .rg-story-step').filter({ visible: true })).toHaveCount(6);
    await expect(noScriptPage.locator('#research-story .rg-inspiration').filter({ visible: true })).toHaveCount(3);
    for (const table of await noScriptPage.locator('#results article').getByRole('table').all()) {
      await expectTableReadingAccess(noScriptPage, table);
    }
    const notes = noScriptPage.locator('#journal .rg-entry.jm-item');
    await expect(notes).toHaveCount(noteIds.length);
    await expect(notes.filter({ visible: true })).toHaveCount(noteIds.length);
    for (const id of noteIds) {
      const link = timelineLink(noScriptPage, id);
      await expect(link).toHaveAttribute('href', `#${id}`);
      await link.focus();
      await noScriptPage.keyboard.press('Enter');
      await expect(noScriptPage).toHaveURL(new RegExp(`#${id}$`));
      await expect(noScriptPage.locator(`#${id} h3`)).toBeInViewport();
      await expect(notes.filter({ visible: true })).toHaveCount(noteIds.length);
      await expectPageToFit(noScriptPage);
    }
    const designCards = noScriptPage.locator('#design .rg-design-node.jm-item');
    await expect(designCards).toHaveCount(10);
    await expect(designCards.filter({ visible: true })).toHaveCount(10);
    for (const design of designs) {
      await followAnchorWithKeyboard(noScriptPage, noScriptPage.locator(`#design .tl a[data-item="${design.id}"]`).last());
      await expect(noScriptPage.locator(`#${design.id} h3`)).toBeInViewport();
      await expect(designCards.filter({ visible: true })).toHaveCount(10);
      const mathematicalStep = noScriptPage.locator(`#${design.why_steps[2].id}`);
      await openDisclosureAncestors(noScriptPage, mathematicalStep);
      if (!(await mathematicalStep.evaluate(element => (element as HTMLDetailsElement).open))) {
        await mathematicalStep.locator(':scope > summary').focus();
        await noScriptPage.keyboard.press('Enter');
      }
      for (const equation of design.equations) await expectEquationToFit(noScriptPage, noScriptPage.locator(`#${equation.id}`));
      await expectPageToFit(noScriptPage);
    }
    const detail = noScriptPage.getByRole('main').locator('details').first();
    const summary = detail.locator(':scope > summary');
    const explanation = detail.locator(':scope > :not(summary)').first();
    if (await detail.getAttribute('open') !== null) {
      await summary.focus();
      await noScriptPage.keyboard.press('Enter');
      await expect(explanation).toBeHidden();
    }
    await summary.focus();
    await noScriptPage.keyboard.press('Enter');
    await expect(explanation).toBeVisible();
    await expectPageToFit(noScriptPage);
  } finally {
    await context.close();
  }
});
