import { redactSecrets } from '../config.js';
import type { PullRequestContext, PullRequestFileInput } from '../types.js';
import { COMMENT_MARKER } from './formatter.js';

const GITHUB_API_BASE = 'https://api.github.com';

interface GitHubComment {
  id: number;
  body?: string;
  html_url?: string;
}

export interface UpsertCommentResult {
  id: number;
  htmlUrl: string;
  updated: boolean;
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'codementor',
  };
}

export async function fetchPullRequestFiles(
  ctx: Pick<PullRequestContext, 'owner' | 'repo' | 'pullNumber'>,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PullRequestFileInput[]> {
  const files: PullRequestFileInput[] = [];
  const maxPages = 3;

  for (let page = 1; page <= maxPages; page += 1) {
    const url = `${GITHUB_API_BASE}/repos/${ctx.owner}/${ctx.repo}/pulls/${ctx.pullNumber}/files?per_page=100&page=${page}`;
    const res = await fetchImpl(url, { headers: githubHeaders(token) });
    if (!res.ok) {
      throw new Error(redactSecrets(`Error al leer archivos del PR (HTTP ${res.status})`, token));
    }

    const batch = (await res.json()) as PullRequestFileInput[];
    if (!Array.isArray(batch) || batch.length === 0) break;
    files.push(...batch);
    if (batch.length < 100) break;
  }

  return files;
}

export async function upsertReviewComment(
  ctx: Pick<PullRequestContext, 'owner' | 'repo' | 'pullNumber'>,
  token: string,
  body: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UpsertCommentResult> {
  const listUrl = `${GITHUB_API_BASE}/repos/${ctx.owner}/${ctx.repo}/issues/${ctx.pullNumber}/comments?per_page=100`;
  const listRes = await fetchImpl(listUrl, { headers: githubHeaders(token) });
  if (!listRes.ok) {
    throw new Error(redactSecrets(`Error al listar comentarios del PR (HTTP ${listRes.status})`, token));
  }

  const comments = (await listRes.json()) as GitHubComment[];
  const existing = Array.isArray(comments)
    ? comments.find((c) => typeof c.body === 'string' && c.body.includes(COMMENT_MARKER))
    : undefined;

  if (existing) {
    const patchUrl = `${GITHUB_API_BASE}/repos/${ctx.owner}/${ctx.repo}/issues/comments/${existing.id}`;
    const patchRes = await fetchImpl(patchUrl, {
      method: 'PATCH',
      headers: {
        ...githubHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body }),
    });
    if (!patchRes.ok) {
      throw new Error(redactSecrets(`Error al actualizar comentario del PR (HTTP ${patchRes.status})`, token));
    }
    const updated = (await patchRes.json()) as GitHubComment;
    return {
      id: updated.id ?? existing.id,
      htmlUrl: updated.html_url ?? existing.html_url ?? '',
      updated: true,
    };
  }

  const createUrl = `${GITHUB_API_BASE}/repos/${ctx.owner}/${ctx.repo}/issues/${ctx.pullNumber}/comments`;
  const createRes = await fetchImpl(createUrl, {
    method: 'POST',
    headers: {
      ...githubHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body }),
  });
  if (!createRes.ok) {
    throw new Error(redactSecrets(`Error al publicar comentario en el PR (HTTP ${createRes.status})`, token));
  }
  const created = (await createRes.json()) as GitHubComment;
  return {
    id: created.id,
    htmlUrl: created.html_url ?? '',
    updated: false,
  };
}
