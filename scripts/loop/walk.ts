import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withBrowser, type Browser, type Scheme, type SizeName } from './browser.ts';
import { sleep } from './process.ts';
import { linesChanged } from './logic.ts';
import type { Action, Shot, Step, StepReport } from './types.ts';

type Node = {
  nodeId: string;
  parentId?: string;
  childIds?: string[];
  ignored: boolean;
  role?: { value: string };
  name?: { value: string };
  value?: { value: unknown };
  properties?: { name: string; value: { value: unknown } }[];
  backendDOMNodeId?: number;
};
type Element = { role: string; name: string; line: string; dom: number };

const QUIET = new Set(['none', 'generic', 'InlineTextBox', 'RootWebArea', 'LineBreak', 'image']);
const STATES = ['checked', 'disabled', 'expanded', 'focused', 'selected', 'pressed'];
const KEYS: Record<string, { code: string; key: string; windowsVirtualKeyCode: number }> = {
  Enter: { code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 },
  Escape: { code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 },
  Tab: { code: 'Tab', key: 'Tab', windowsVirtualKeyCode: 9 },
  Backspace: { code: 'Backspace', key: 'Backspace', windowsVirtualKeyCode: 8 },
};

function inReadingOrder(nodes: Node[]): Node[] {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const visit = (node: Node): Node[] => [
    node,
    ...(node.childIds ?? []).flatMap((id) => (byId.has(id) ? visit(byId.get(id)!) : [])),
  ];
  return nodes.length > 0 ? visit(nodes[0]!) : [];
}

async function readElements(page: Browser): Promise<Element[]> {
  const tree = (await page.send('Accessibility.getFullAXTree')) as { nodes: Node[] };
  const nodes = inReadingOrder(tree.nodes);
  const names = new Map(nodes.map((node) => [node.nodeId, node.name?.value ?? '']));
  return nodes.flatMap((node) => {
    const role = node.role?.value ?? '';
    const name = (node.name?.value ?? '').replace(/\s+/g, ' ').trim();
    if (node.ignored || QUIET.has(role) || node.backendDOMNodeId === undefined) return [];
    const isEcho = role === 'StaticText' && names.get(node.parentId ?? '')?.includes(name);
    if (isEcho || (!name && !['textbox', 'checkbox', 'button', 'switch'].includes(role))) return [];
    const states = (node.properties ?? [])
      .filter((item) => STATES.includes(item.name) && String(item.value.value) !== 'false')
      .map((item) =>
        ['true', true].includes(item.value.value as string)
          ? item.name
          : `${item.name}=${item.value.value}`,
      );
    const isUnchecked = node.properties?.some(
      (item) => item.name === 'checked' && String(item.value.value) === 'false',
    );
    const value = node.value?.value ? [`value=${JSON.stringify(node.value.value)}`] : [];
    const notes = [...(isUnchecked ? ['unchecked'] : []), ...states, ...value];
    const kind = role === 'StaticText' ? 'text' : role;
    const line = `${kind} ${JSON.stringify(name)}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`;
    return [{ role: kind, name, line, dom: node.backendDOMNodeId }];
  });
}

async function findElement(page: Browser, action: Action): Promise<Element> {
  const wanted = (action.target ?? '').trim().toLowerCase();
  let seen: Element[] = [];
  for (let tries = 0; tries < 10; tries += 1) {
    seen = (await readElements(page)).filter((item) => !action.role || item.role === action.role);
    const exact = seen.filter((item) => item.name.toLowerCase() === wanted);
    const near = seen.filter((item) => item.name.toLowerCase().includes(wanted));
    const found = (exact.length > 0 ? exact : near)[(action.nth ?? 1) - 1];
    if (found) return found;
    await sleep(200);
  }
  const role = action.role ? ` with role ${action.role}` : '';
  throw new Error(`nothing on the page is named "${action.target}"${role}`);
}

async function middleOf(page: Browser, element: Element): Promise<{ x: number; y: number }> {
  const node = { backendNodeId: element.dom };
  await page.send('DOM.scrollIntoViewIfNeeded', node);
  await sleep(100);
  const { model } = (await page.send('DOM.getBoxModel', node)) as { model: { border: number[] } };
  const [left, top, , , right, bottom] = model.border as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

async function press(page: Browser, from: { x: number; y: number }, holdMs: number, to = from) {
  const mouse = (type: string, at: { x: number; y: number }, buttons: number) =>
    page.send('Input.dispatchMouseEvent', { type, ...at, buttons, button: 'left', clickCount: 1 });
  await mouse('mouseMoved', from, 0);
  await mouse('mousePressed', from, 1);
  await sleep(holdMs);
  if (to !== from) {
    for (let move = 1; move <= 12; move += 1) {
      const part = move / 12;
      const at = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
      await mouse('mouseMoved', at, 1);
      await sleep(30);
    }
    await sleep(200);
  }
  await mouse('mouseReleased', to, 0);
}

function clockScript(shift: number): string {
  return `(() => {
    const Real = window.__RealDate ?? Date;
    window.__RealDate = Real;
    const now = () => Real.now() + ${shift};
    window.Date = new Proxy(Real, {
      construct: (target, args) => (args.length > 0 ? new target(...args) : new target(now())),
      apply: () => new Real(now()).toString(),
      get: (target, key) => (key === 'now' ? now : target[key]),
    });
  })()`;
}

const LEAVE = `(async () => {
  const show = (state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  show('hidden');
  await new Promise((resolve) => setTimeout(resolve, 400));
  show('visible');
})()`;

function createActor(page: Browser, onShot: (action: Action) => Promise<void>) {
  let view: { path: string; size: SizeName; scheme: Scheme } = {
    path: '/',
    size: 'phone',
    scheme: 'light',
  };
  let clockId: string | null = null;
  const onNextPage = async (source: string) =>
    String((await page.send('Page.addScriptToEvaluateOnNewDocument', { source })).identifier);
  const forget = (identifier: string) =>
    page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  const open = () => page.open(view.path, view.size, view.scheme);

  const acts: Record<Action['do'], (action: Action) => Promise<string | void>> = {
    async open(action) {
      view = {
        path: action.path ?? '/',
        size: action.size ?? view.size,
        scheme: action.scheme ?? view.scheme,
      };
      await open();
    },
    reload: open,
    async clock(action) {
      const shift = new Date(action.text ?? '').getTime() - Date.now();
      if (Number.isNaN(shift)) throw new Error(`"${action.text}" is not a time`);
      const source = clockScript(shift);
      if (clockId) await forget(clockId);
      clockId = await onNextPage(source);
      await page.evaluate(source);
    },
    async seed(action) {
      const saved = JSON.parse(action.text ?? '{}') as Record<string, unknown>;
      const entries = Object.entries(saved).map(([key, value]) => [
        key,
        typeof value === 'string' ? value : JSON.stringify(value),
      ]);
      const id = await onNextPage(
        `localStorage.clear(); for (const [key, value] of ${JSON.stringify(entries)}) localStorage.setItem(key, value);`,
      );
      await open();
      await forget(id);
    },
    async tap(action) {
      await press(page, await middleOf(page, await findElement(page, action)), 40);
    },
    async hold(action) {
      await press(page, await middleOf(page, await findElement(page, action)), 900);
    },
    async hover(action) {
      const at = await middleOf(page, await findElement(page, action));
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
    },
    async scale(action) {
      const scale = Number(action.text);
      if (!(scale >= 1 && scale <= 2)) throw new Error('the text scale goes from 1 to 2');
      await page.send('Page.setFontSizes', { fontSizes: { standard: Math.round(16 * scale) } });
      await open();
    },
    async drag(action) {
      const from = await middleOf(page, await findElement(page, action));
      const to = await middleOf(
        page,
        await findElement(page, { do: 'tap', target: action.to ?? '' }),
      );
      await press(page, from, 700, to);
    },
    async type(action) {
      if (action.target) await acts.tap(action);
      await page.send('Input.insertText', { text: action.text ?? '' });
    },
    async key(action) {
      const key = KEYS[action.text ?? ''];
      if (!key) throw new Error(`no key named "${action.text}"`);
      const text = action.text === 'Enter' ? { text: '\r' } : {};
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, ...text });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    },
    async leave() {
      await page.evaluate(LEAVE);
    },
    async dialog(action) {
      page.dialogs.shouldAccept = action.text !== 'dismiss';
    },
    async wait(action) {
      await sleep(Math.min(10_000, Number(action.text ?? 1000)));
    },
    async js(action) {
      return `${JSON.stringify(await page.evaluate(action.text ?? ''))}`.slice(0, 1500);
    },
    shoot: onShot,
  };
  return async (action: Action) => {
    const answer = await acts[action.do](action);
    await sleep(250);
    return answer;
  };
}

export async function walk(
  dist: string,
  folder: string,
  steps: Step[],
): Promise<{ reports: StepReport[]; shots: Shot[]; problems: string[] }> {
  const problems: string[] = [];
  const reports: StepReport[] = [];
  const shots: Shot[] = [];
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  await withBrowser(dist, problems, async (page) => {
    await page.send('Accessibility.enable');
    await page.send('DOM.enable');
    let place = '';
    const act = createActor(page, async (action) => {
      const file = join(folder, `${place}.png`);
      writeFileSync(file, await page.shoot(2));
      shots.push({ name: place, caption: action.text ?? '', file });
    });
    await act({ do: 'open', path: '/' });
    let outline: string[] = [];
    for (const [index, step] of steps.entries()) {
      const answers: string[] = [];
      let failure: string | null = null;
      const errorsBefore = problems.length;
      for (const [at, action] of step.actions.entries()) {
        place = `step-${index + 1}-${at + 1}`;
        try {
          const answer = await act(action);
          if (answer) answers.push(`${at + 1}. ${action.do} returned ${answer}`);
          for (const seen of page.dialogs.seen.splice(0)) {
            answers.push(`${at + 1}. ${action.do} ${seen}`);
          }
        } catch (error) {
          failure = `Action ${at + 1} (${action.do}) could not run: ${(error as Error).message}`;
          break;
        }
      }
      const now = (await readElements(page)).map((element) => element.line);
      reports.push({
        failure,
        answers,
        errors: problems.slice(errorsBefore),
        page: index === 0 ? now : linesChanged(outline, now),
      });
      outline = now;
    }
  });
  return { reports, shots, problems };
}
