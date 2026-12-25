import { spawn } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { sleep, track } from './process.ts';

const CHROME =
  process.env.LOOP_CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

type Size = { width: number; height: number; scheme: 'light' | 'dark'; isMobile: boolean };

const PHONE: Size = { width: 402, height: 874, scheme: 'light', isMobile: true };
const TABLET_DARK: Size = { width: 834, height: 1194, scheme: 'dark', isMobile: false };

function serve(dist: string, base: string): Promise<Server> {
  const server = createServer((request, response) => {
    const path = decodeURIComponent((request.url ?? '/').split('?')[0]!);
    const inside = normalize(path.startsWith(base) ? path.slice(base.length) : path);
    const file = [inside, `${inside}.html`, join(inside, 'index.html')]
      .map((name) => join(dist, name))
      .find((name) => name.startsWith(dist) && existsSync(name) && statSync(name).isFile());
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function connectPage(port: number, problems: string[]) {
  let address = '';
  for (let tries = 0; tries < 60 && !address; tries += 1) {
    await sleep(250);
    const pages = await fetch(`http://127.0.0.1:${port}/json`)
      .then(
        (response) => response.json() as Promise<{ type: string; webSocketDebuggerUrl: string }[]>,
      )
      .catch(() => []);
    address = pages.find((page) => page.type === 'page')?.webSocketDebuggerUrl ?? '';
  }
  if (!address) throw new Error('Chrome did not open a page');
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 0;
  const waiting = new Map<number, (result: Record<string, unknown>) => void>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) waiting.get(message.id)?.(message.result ?? {});
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      problems.push(`Page error: ${details.exception?.description ?? details.text}`.slice(0, 600));
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const text = message.params.args.map((arg: { value?: unknown }) => arg.value).join(' ');
      problems.push(`Console error: ${text}`.slice(0, 600));
    }
  };
  const send = (method: string, params: object = {}) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const id = (nextId += 1);
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 15_000);
      waiting.set(id, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async <T>(expression: string): Promise<T> => {
    const { result } = await send('Runtime.evaluate', { expression, returnByValue: true });
    return (result as { value: T }).value;
  };
  return { send, evaluate, close: () => socket.close() };
}

export async function smoke(dist: string, shots: string, base = '/daily-goals'): Promise<string[]> {
  const problems: string[] = [];
  mkdirSync(shots, { recursive: true });
  const server = await serve(dist, base);
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}${base}`;
  const profile = mkdtempSync(join(tmpdir(), 'loop-chrome-'));
  const debugPort = 20_000 + Math.floor(Math.random() * 20_000);
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore', detached: true },
  );
  track(chrome);
  try {
    const page = await connectPage(debugPort, problems);
    await page.send('Runtime.enable');
    await page.send('Page.enable');

    const waitFor = async (expression: string, what: string): Promise<boolean> => {
      for (let tries = 0; tries < 50; tries += 1) {
        if (await page.evaluate<boolean>(`Boolean(${expression})`)) return true;
        await sleep(200);
      }
      problems.push(`Never appeared: ${what}`);
      return false;
    };
    const open = async (path: string, size: Size) => {
      await page.send('Emulation.setDeviceMetricsOverride', {
        width: size.width,
        height: size.height,
        deviceScaleFactor: 1,
        mobile: size.isMobile,
      });
      await page.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: size.scheme }],
      });
      await page.send('Page.navigate', { url: `${origin}${path}` });
      await sleep(400);
    };
    const shoot = async (name: string) => {
      await sleep(700);
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(shots, `${name}.png`), Buffer.from(String(data), 'base64'));
    };
    const box = `document.querySelector('[role="checkbox"]')`;
    const boxState = `(${box}?.getAttribute('aria-label') ?? '') + '|' + (${box}?.innerText ?? '')`;

    await open('/', PHONE);
    if (await waitFor(box, 'a check on the page')) {
      await shoot('page-phone-light');
      const before = await page.evaluate<string>(boxState);
      await page.evaluate(`${box}.click()`);
      await sleep(500);
      const after = await page.evaluate<string>(boxState);
      if (before === after) problems.push(`Tapping a check changed nothing (${before})`);
      await open('/', PHONE);
      await waitFor(box, 'a check after a reload');
      await sleep(500);
      const reloaded = await page.evaluate<string>(boxState);
      if (reloaded !== after)
        problems.push(`A check did not survive a reload: ${after} became ${reloaded}`);
    }
    await open('/settings', PHONE);
    await waitFor(`document.body.innerText.includes('Export')`, 'the export row in Settings');
    await shoot('settings-phone-light');
    await open('/', TABLET_DARK);
    await waitFor(box, 'a check on the tablet page');
    await shoot('page-tablet-dark');
    page.close();
  } catch (error) {
    problems.push(`The browser check broke: ${(error as Error).message}`);
  } finally {
    chrome.kill('SIGKILL');
    server.closeAllConnections();
    server.close();
    await sleep(200);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return problems;
}
