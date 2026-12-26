import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withBrowser } from './browser.ts';
import { sleep } from './process.ts';

const BOX = `document.querySelector('[role="checkbox"]')`;
const BOX_STATE = `(${BOX}?.getAttribute('aria-label') ?? '') + '|' + (${BOX}?.innerText ?? '')`;

export async function smoke(dist: string, shots: string): Promise<string[]> {
  const problems: string[] = [];
  mkdirSync(shots, { recursive: true });
  await withBrowser(dist, problems, async (page) => {
    const waitFor = async (expression: string, what: string): Promise<boolean> => {
      for (let tries = 0; tries < 50; tries += 1) {
        if (await page.evaluate<boolean>(`Boolean(${expression})`)) return true;
        await sleep(200);
      }
      problems.push(`Never appeared: ${what}`);
      return false;
    };
    const shoot = async (name: string) =>
      writeFileSync(join(shots, `${name}.png`), await page.shoot());

    await page.open('/', 'phone', 'light');
    if (await waitFor(BOX, 'a check on the page')) {
      await shoot('page-phone-light');
      const before = await page.evaluate<string>(BOX_STATE);
      await page.evaluate(`${BOX}.click()`);
      await sleep(500);
      const after = await page.evaluate<string>(BOX_STATE);
      if (before === after) problems.push(`Tapping a check changed nothing (${before})`);
      await page.open('/', 'phone', 'light');
      await waitFor(BOX, 'a check after a reload');
      await sleep(500);
      const reloaded = await page.evaluate<string>(BOX_STATE);
      if (reloaded !== after)
        problems.push(`A check did not survive a reload: ${after} became ${reloaded}`);
    }
    await page.open('/settings', 'phone', 'light');
    await waitFor(`document.body.innerText.includes('Export')`, 'the export row in Settings');
    await shoot('settings-phone-light');
    await page.open('/', 'tablet', 'dark');
    await waitFor(BOX, 'a check on the tablet page');
    await shoot('page-tablet-dark');
  });
  return problems;
}
