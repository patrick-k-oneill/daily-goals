import { mustRun, patiently, type KeepTrying } from './process.ts';
import type { CheckRun } from './logic.ts';
import type { Issue } from './types.ts';

const GH = process.env.LOOP_GH_BIN ?? 'gh';

const ISSUES = `query($owner:String!,$name:String!,$after:String){repository(owner:$owner,name:$name){issues(states:OPEN,first:50,after:$after,orderBy:{field:CREATED_AT,direction:ASC}){pageInfo{hasNextPage endCursor} nodes{number title body state author{login} editor{login} labels(first:20){nodes{name}} comments(last:30){nodes{body createdAt author{login} editor{login}}}}}}}`;

type Login = { login: string } | null;
type IssueNode = Omit<Issue, 'author' | 'editor' | 'labels' | 'comments'> & {
  author: Login;
  editor: Login;
  labels: { nodes: { name: string }[] };
  comments: { nodes: { body: string; createdAt: string; author: Login; editor: Login }[] };
};

export type GitHub = ReturnType<typeof connect>;

export function connect(repo: string, keepTrying: KeepTrying = patiently) {
  const [owner, name] = repo.split('/') as [string, string];

  const ask = (args: string[], input?: string) => mustRun(GH, args, { input, minutes: 2 });

  async function apiOnce<T>(method: string, path: string, body?: unknown): Promise<T> {
    const input = body === undefined ? [] : ['--input', '-'];
    const text = await ask(
      ['api', '-X', method, path, ...input],
      body === undefined ? undefined : JSON.stringify(body),
    );
    return (text ? JSON.parse(text) : null) as T;
  }

  const api = <T>(method: string, path: string, body?: unknown): Promise<T> =>
    keepTrying(() => apiOnce<T>(method, path, body));

  const at = (path: string) => `repos/${repo}/${path}`;

  return {
    async openIssues(): Promise<Issue[]> {
      const issues: Issue[] = [];
      let after: string | null = null;
      do {
        const page: string[] = after ? ['-f', `after=${after}`] : [];
        const variables = ['-f', `owner=${owner}`, '-f', `name=${name}`, ...page];
        const text = await keepTrying(() =>
          ask(['api', 'graphql', '-f', `query=${ISSUES}`, ...variables]),
        );
        const found = JSON.parse(text).data.repository.issues as {
          pageInfo: { hasNextPage: boolean; endCursor: string };
          nodes: IssueNode[];
        };
        for (const node of found.nodes) {
          issues.push({
            ...node,
            author: node.author?.login ?? '',
            editor: node.editor?.login ?? null,
            labels: node.labels.nodes.map((label) => label.name),
            comments: node.comments.nodes.map((comment) => ({
              body: comment.body,
              at: comment.createdAt,
              author: comment.author?.login ?? '',
              editor: comment.editor?.login ?? null,
            })),
          });
        }
        after = found.pageInfo.hasNextPage ? found.pageInfo.endCursor : null;
      } while (after);
      return issues;
    },

    async recentTitles(): Promise<{ title: string; author: string }[]> {
      const items = await api<{ title: string; user: Login }[]>(
        'GET',
        at('issues?state=all&per_page=100'),
      );
      return items.map((item) => ({ title: item.title, author: item.user?.login ?? '' }));
    },

    createIssue(title: string, body: string, labels: string[]): Promise<{ number: number }> {
      let isRetry = false;
      return keepTrying(async () => {
        if (isRetry) {
          const recent = await apiOnce<{ number: number; title: string; body: string }[]>(
            'GET',
            at(`issues?state=open&creator=${owner}&per_page=20`),
          );
          const made = recent.find((item) => item.title === title && item.body === body);
          if (made) return made;
        }
        isRetry = true;
        return apiOnce('POST', at('issues'), { title, body, labels });
      });
    },

    async issueBody(number: number): Promise<string> {
      return (await api<{ body: string | null }>('GET', at(`issues/${number}`))).body ?? '';
    },

    comment(number: number, body: string): Promise<{ id: number; created_at: string }> {
      return api('POST', at(`issues/${number}/comments`), { body });
    },

    editComment(id: number, body: string): Promise<unknown> {
      return api('PATCH', at(`issues/comments/${id}`), { body });
    },

    editIssue(
      number: number,
      change: { body?: string; state?: 'closed'; state_reason?: 'not_planned' },
    ): Promise<unknown> {
      return api('PATCH', at(`issues/${number}`), change);
    },

    addLabels(number: number, labels: string[]): Promise<unknown> {
      return api('POST', at(`issues/${number}/labels`), { labels });
    },

    async removeLabel(number: number, label: string): Promise<void> {
      await api('DELETE', at(`issues/${number}/labels/${label}`)).catch((error: Error) => {
        if (!/HTTP 404/.test(error.message)) throw error;
      });
    },

    async ensureLabel(label: string, color: string, description: string): Promise<void> {
      const known = await api<{ name: string }[]>('GET', at('labels?per_page=100'));
      if (known.some((item) => item.name === label)) return;
      await api('POST', at('labels'), { name: label, color, description });
    },

    async findPull(head: string, base: string): Promise<{ number: number } | null> {
      const query = `pulls?state=open&head=${owner}:${encodeURIComponent(head)}&base=${encodeURIComponent(base)}`;
      const pulls = await api<{ number: number }[]>('GET', at(query));
      return pulls[0] ?? null;
    },

    createPull(pull: {
      title: string;
      body: string;
      head: string;
      base: string;
      draft?: boolean;
    }): Promise<{ number: number }> {
      return api('POST', at('pulls'), pull);
    },

    editPull(number: number, body: string): Promise<unknown> {
      return api('PATCH', at(`pulls/${number}`), { body });
    },

    pull(number: number): Promise<{
      state: string;
      merged: boolean;
      mergeable: boolean | null;
      head: { sha: string };
    }> {
      return api('GET', at(`pulls/${number}`));
    },

    async checkRuns(sha: string): Promise<CheckRun[]> {
      const found = await api<{ check_runs: CheckRun[] }>(
        'GET',
        at(`commits/${sha}/check-runs?per_page=100`),
      );
      return found.check_runs;
    },

    async failedLogs(sha: string): Promise<string> {
      const found = await api<{ workflow_runs: { id: number; conclusion: string | null }[] }>(
        'GET',
        at(`actions/runs?head_sha=${sha}`),
      );
      const failed = found.workflow_runs.find((item) => item.conclusion === 'failure');
      if (!failed) return 'No failed run found.';
      const log = await keepTrying(() =>
        ask(['run', 'view', String(failed.id), '-R', repo, '--log-failed']),
      );
      return log.slice(-6000);
    },

    merge(number: number, sha: string, title: string): Promise<{ merged: boolean }> {
      return api('PUT', at(`pulls/${number}/merge`), {
        merge_method: 'squash',
        sha,
        commit_title: title,
      });
    },
  };
}
