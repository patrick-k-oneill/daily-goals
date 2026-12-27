import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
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

const HIDE_CARET = `(() => {
  if (document.getElementById('hide-caret')) return;
  const style = document.createElement('style');
  style.id = 'hide-caret';
  style.textContent = '* { caret-color: transparent !important; }';
  document.head.append(style);
})()`;

export type Scheme = 'light' | 'dark';

export const SIZES = {
  phone: { width: 402, height: 874, isMobile: true },
  tablet: { width: 834, height: 1194, isMobile: false },
  desktop: { width: 1280, height: 860, isMobile: false },
};
export type SizeName = keyof typeof SIZES;

export type Browser = Awaited<ReturnType<typeof connectPage>> & {
  open: (path: string, size: SizeName, scheme: Scheme) => Promise<void>;
  shoot: (scale?: number) => Promise<Buffer>;
};

function pathOf(url: string): string | null {
  try {
    return decodeURIComponent(url.split('?')[0]!);
  } catch {
    return null;
  }
}

function serve(dist: string, base: string): Promise<Server> {
  const server = createServer((request, response) => {
    const path = pathOf(request.url ?? '/');
    if (path === null) {
      response.writeHead(400).end();
      return;
    }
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
  type Reply = { result?: Record<string, unknown>; error?: { message: string } };
  const waiting = new Map<number, (reply: Reply) => void>();
  const dialogs = { shouldAccept: true, seen: [] as string[] };
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) waiting.get(message.id)?.(message);
    if (message.method === 'Page.javascriptDialogOpening') {
      const accept = dialogs.shouldAccept;
      const answer = accept ? 'accepted' : 'dismissed';
      dialogs.seen.push(`${answer} the dialog ${JSON.stringify(message.params.message)}`);
      dialogs.shouldAccept = true;
      send('Page.handleJavaScriptDialog', { accept }).catch(() => {});
    }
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
      waiting.set(id, ({ result, error }) => {
        clearTimeout(timer);
        waiting.delete(id);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result ?? {});
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async <T>(expression: string): Promise<T> => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) {
      const { exception, text } = exceptionDetails as {
        text: string;
        exception?: { description?: string };
      };
      throw new Error((exception?.description ?? text).split('\n')[0]);
    }
    return (result as { value: T }).value;
  };
  return { send, evaluate, dialogs, close: () => socket.close() };
}

export async function withBrowser(
  dist: string,
  problems: string[],
  work: (browser: Browser) => Promise<void>,
  base = '/daily-goals',
): Promise<void> {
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
    const open = async (path: string, size: SizeName, scheme: Scheme) => {
      const { width, height, isMobile } = SIZES[size];
      await page.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: isMobile,
      });
      await page.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: scheme }],
      });
      await page.send('Page.navigate', { url: `${origin}${path}` });
      await sleep(400);
    };
    const shoot = async (scale = 1) => {
      await page.evaluate(HIDE_CARET);
      await sleep(700);
      const { cssVisualViewport: view } = (await page.send('Page.getLayoutMetrics')) as {
        cssVisualViewport: Record<string, number>;
      };
      const { data } = await page.send('Page.captureScreenshot', {
        format: 'png',
        clip: {
          x: view.pageX,
          y: view.pageY,
          width: view.clientWidth,
          height: view.clientHeight,
          scale,
        },
      });
      return Buffer.from(String(data), 'base64');
    };
    await work({ ...page, open, shoot });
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
}
