import { chmodSync, existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const LEFT_OUT = /^(CLAUDE|ANTHROPIC|GH_|GITHUB_|EXPO_|AWS_|SSH_|NODE_USE_SYSTEM_CA$)/;

export type ToolFolders = { cache: string; bin: string };

export function makeToolFolders(home: string): ToolFolders {
  const folders = { cache: join(home, 'cache'), bin: join(home, 'bin') };
  mkdirSync(join(folders.cache, 'expo'), { recursive: true });
  mkdirSync(folders.bin, { recursive: true });
  const watchman = join(folders.bin, 'watchman');
  writeFileSync(watchman, '#!/bin/sh\nexit 1\n');
  chmodSync(watchman, 0o755);
  return folders;
}

export function toolEnv({ cache, bin }: ToolFolders): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(([name]) => !LEFT_OUT.test(name));
  return {
    ...Object.fromEntries(inherited),
    PATH: `${bin}:${dirname(process.execPath)}:${process.env.PATH}`,
    CI: '1',
    EXPO_NO_TELEMETRY: '1',
    __UNSAFE_EXPO_HOME_DIRECTORY: join(cache, 'expo'),
    npm_config_cache: join(cache, 'npm'),
    npm_config_update_notifier: 'false',
    GH_TOKEN: 'disabled-in-the-loop',
    EXPO_TOKEN: 'disabled-in-the-loop',
    GIT_CONFIG_GLOBAL: '/dev/null',
    XDG_CONFIG_HOME: join(cache, 'config'),
    GIT_SSH_COMMAND: '/usr/bin/false',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
  };
}

const real = (list: string[]) =>
  list.filter((path) => existsSync(path)).map((path) => realpathSync(path));

const paths = (list: string[]) => list.map((path) => `(subpath ${JSON.stringify(path)})`).join(' ');

export function cageProfile(readable: string[], writable: string[]): string {
  return [
    '(version 1)',
    '(allow default)',
    `(deny file-read-data ${paths([homedir(), '/Volumes'])})`,
    `(allow file-read-data ${paths([...readable, ...writable])})`,
    `(deny file-write* ${paths([homedir(), '/Volumes', '/Applications', '/opt', '/usr/local'])})`,
    `(allow file-write* ${paths(writable)})`,
    `(deny file-write* ${writable.map((path) => `(literal ${JSON.stringify(path)})`).join(' ')})`,
    `(deny file-write* ${paths(writable.map((path) => join(path, '.claude')))})`,
    '(deny file-write* (regex #"/\\.git(/|$)"))',
    '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc"))',
  ].join('\n');
}

export function caged(command: string, readable: string[], writable: string[]): [string, string[]] {
  const isMac = process.platform === 'darwin';
  if (!isMac) return ['/bin/sh', ['-c', command]];
  const profile = cageProfile(real(readable), real(writable));
  return ['/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', command]];
}
