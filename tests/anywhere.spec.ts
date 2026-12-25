import { test, expect, type Page } from '@playwright/test';
import { PAGES, settle } from './helpers';

// The stage and its volume wherever a mouse is: low windows (a PC with its display scaled, a taskbar and a browser's
// bars leaves 585 to 730 px), no WebGL at all, a graphics context lost along the way.
test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop', 'computers only'); });

const current = (page: Page) => page.evaluate(() => Number(document.documentElement.dataset.slide));
const noWebGL = (page: Page) => page.addInitScript(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  // @ts-expect-error: the method is replaced for the duration of the test
  HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : get.call(this, type, ...a); };
});

for (const [width, height] of [[1280, 585], [1366, 633], [1536, 730], [1024, 600], [1000, 540]]) {
  for (const { lang, path } of PAGES) {
    test(`low window ${width} x ${height}, ${lang}: the stage, and nothing cut off`, async ({ page }) => {
      test.slow();
      await noWebGL(page);   // the layout is the same, and the test much faster
      await page.setViewportSize({ width, height });
      await page.goto(path);
      await expect(page.locator('html')).toHaveClass(/stage/);
      await page.evaluate(() => document.fonts.ready);
      const n = await page.locator('.slide').count();
      for (let k = 0; k < n; k++) {
        if (k) { await page.locator('.pager-tick').nth(k).click(); await settle(page); }
        // every text of the screen, at rest, inside the window (a story shows one achievement at a time: the others are inert)
        const out = await page.evaluate((i) => {
          const slide = document.querySelectorAll('.slide')[i], bad: string[] = [];
          document.documentElement.classList.add('is-measuring');
          const walk = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
          for (let t = walk.nextNode(); t; t = walk.nextNode()) {
            const el = t.parentElement!;
            if (!t.textContent!.trim() || el.closest('[inert], [aria-hidden="true"], .visually-hidden, .sr-only, script, style')) continue;
            const r = document.createRange(); r.selectNodeContents(t);
            const b = r.getBoundingClientRect();
            if (b.width < 2 || b.height < 2) continue;
            if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) bad.push(`${t.textContent!.trim().slice(0, 40)} [${[b.left, b.top, b.right, b.bottom].map(Math.round)}]`);
          }
          document.documentElement.classList.remove('is-measuring');
          return bad;
        }, k);
        expect(out, `screen ${k}`).toEqual([]);
      }
    });
  }
}

test('a mouse with notches: the first one leaves the home screen, a flick is one screen, the next one counts', async ({ page }) => {
  await noWebGL(page);
  await page.setViewportSize({ width: 1280, height: 585 });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/stage/);
  await page.mouse.move(600, 300);
  for (let k = 0; k < 3; k++) await page.mouse.wheel(0, 120);   // a flick: three notches at once
  await settle(page);
  expect(await current(page)).toBe(1);
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, 120);   // this screen tells a story: its second achievement
  await expect(page.locator('.slide').nth(1).getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  expect(await current(page)).toBe(1);
  await page.keyboard.press('Home'); await settle(page);
  expect(await current(page)).toBe(0);
});

test('without WebGL: phones, logos and skills keep a volume, in CSS', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await noWebGL(page);
  await page.goto('/');
  await expect(page.locator('.phones-css.is-ready')).toBeAttached({ timeout: 15_000 });
  await expect(page.locator('.mark.is-extruded')).toHaveCount(await page.locator('.mark[data-svg]').count());
  await page.keyboard.press('End'); await settle(page);
  await expect(page.locator('.footer-pill').first()).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('phones: a lost graphics context hands over to CSS, and WebGL comes back when it is restored', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('canvas.devices3d.is-ready')).toBeAttached({ timeout: 15_000 });
  await page.evaluate(() => {
    const gl = (document.querySelector('canvas.devices3d') as HTMLCanvasElement).getContext('webgl2')!;
    const ext = gl.getExtension('WEBGL_lose_context')!;
    (window as any).__restore = () => ext.restoreContext();
    ext.loseContext();
  });
  await expect(page.locator('.phones-css.is-ready')).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => (window as any).__restore());
  await expect(page.locator('canvas.devices3d.is-ready')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.phones-css.is-ready')).toHaveCount(0);
});

test('a window made low, then high again, keeps the stage and its screen', async ({ page }) => {
  await noWebGL(page);
  await page.goto('/');
  await page.locator('.pager-tick').nth(2).click(); await settle(page);
  await page.setViewportSize({ width: 1280, height: 500 });   // under the threshold: the page scrolls
  await expect(page.locator('html')).not.toHaveClass(/(^| )stage( |$)/, { timeout: 10_000 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('html')).toHaveClass(/(^| )stage( |$)/, { timeout: 10_000 });
  expect(await current(page)).toBe(2);
});
