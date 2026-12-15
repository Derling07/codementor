import { readFileSync } from 'node:fs';
import * as core from '@actions/core';
import { runLocalA11yChecks } from './a11y/index.js';
import { formatReviewComment } from './comment/formatter.js';
import { fetchPullRequestFiles, upsertReviewComment } from './comment/publisher.js';
import { isBlockedEvent, loadConfig, PULL_REQUEST_TARGET_WARNING, redactSecrets } from './config.js';
import { prepareDiff } from './diff.js';
import { requestGrokReview } from './grok/client.js';
import type { ActionConfig, GrokStatus, PullRequestContext } from './types.js';

export interface RunResult {
  blocked: boolean;
  findingsCount: number;
  a11yCount: number;
  grokStatus: GrokStatus;
  commentUrl: string;
  commentBody?: string;
}

export interface RunDeps {
  config: ActionConfig;
  prContext: PullRequestContext;
  fetchImpl?: typeof fetch;
  logger?: {
    info: (msg: string) => void;
    warning: (msg: string) => void;
    setFailed: (msg: string) => void;
    setOutput: (name: string, value: string) => void;
  };
}

export function readPullRequestContext(env: NodeJS.ProcessEnv = process.env): PullRequestContext {
  const eventName = env.GITHUB_EVENT_NAME ?? '';
  const repository = env.GITHUB_REPOSITORY ?? '';
  const [owner = '', repo = ''] = repository.split('/');
  const eventPath = env.GITHUB_EVENT_PATH;

  let pullNumber = 0;
  let headSha = env.GITHUB_SHA ?? '';

  if (eventPath) {
    const raw = readFileSync(eventPath, 'utf8');
    const payload = JSON.parse(raw) as {
      pull_request?: { number?: number; head?: { sha?: string } };
      number?: number;
    };
    pullNumber = payload.pull_request?.number ?? payload.number ?? 0;
    headSha = payload.pull_request?.head?.sha ?? headSha;
  }

  return { owner, repo, pullNumber, headSha, eventName };
}

export async function runAction(deps: RunDeps): Promise<RunResult> {
  const { config, prContext, fetchImpl = fetch } = deps;
  const logger = deps.logger ?? {
    info: (msg) => core.info(msg),
    warning: (msg) => core.warning(msg),
    setFailed: (msg) => core.setFailed(msg),
    setOutput: (name, value) => core.setOutput(name, value),
  };

  if (isBlockedEvent(prContext.eventName)) {
    logger.warning(PULL_REQUEST_TARGET_WARNING);
    logger.setOutput('findings_count', '0');
    logger.setOutput('a11y_count', '0');
    logger.setOutput('grok_status', 'skipped');
    logger.setOutput('comment_url', '');
    return {
      blocked: true,
      findingsCount: 0,
      a11yCount: 0,
      grokStatus: 'skipped',
      commentUrl: '',
    };
  }

  if (!prContext.owner || !prContext.repo || !prContext.pullNumber) {
    throw new Error('No se encontró contexto de Pull Request (owner, repo y pull_request.number).');
  }

  if (!config.githubToken) {
    throw new Error('Falta github_token para leer el PR y publicar el comentario.');
  }

  const prFiles = await fetchPullRequestFiles(prContext, config.githubToken, fetchImpl);
  const prepared = prepareDiff(prFiles, config.maxFiles, config.maxDiffChars);

  const localFindings = config.enableA11y ? runLocalA11yChecks(prepared.files) : [];

  const grokResult = await requestGrokReview({
    apiKey: config.xaiApiKey,
    baseUrl: config.xaiBaseUrl,
    model: config.model,
    combinedDiff: prepared.combinedDiff,
    allowedFiles: prepared.files.map((f) => f.filename),
    localFindings,
    maxFindings: config.maxFindings,
    timeoutMs: config.timeoutMs,
    fetchImpl,
  });

  if (grokResult.status === 'failed_open' && !config.failOpen) {
    const safeReason = redactSecrets(
      grokResult.reason ?? 'falló la llamada a Grok',
      config.xaiApiKey,
      config.githubToken,
    );
    throw new Error(`La revisión con Grok falló (fail_open=false): ${safeReason}`);
  }

  const shortSha = (prContext.headSha || 'local').slice(0, 7);
  const commentBody = formatReviewComment({
    localFindings,
    grokResult,
    shortSha,
    filesAnalyzed: prepared.files.length,
    truncated: prepared.truncatedByFiles || prepared.truncatedByChars,
    model: config.model,
    hasApiKey: Boolean(config.xaiApiKey),
    secretsToRedact: [config.xaiApiKey, config.githubToken],
  });

  const published = await upsertReviewComment(prContext, config.githubToken, commentBody, fetchImpl);

  const grokFindingsCount = grokResult.status === 'ok' ? (grokResult.review?.findings.length ?? 0) : 0;
  const totalFindings = localFindings.length + grokFindingsCount;

  logger.info(
    `codementor: ${prepared.files.length} archivos, ${localFindings.length} hallazgos locales, ${grokFindingsCount} de Grok (${grokResult.status}).`,
  );
  logger.setOutput('findings_count', String(totalFindings));
  logger.setOutput('a11y_count', String(localFindings.length));
  logger.setOutput('grok_status', grokResult.status);
  logger.setOutput('comment_url', published.htmlUrl);

  return {
    blocked: false,
    findingsCount: totalFindings,
    a11yCount: localFindings.length,
    grokStatus: grokResult.status,
    commentUrl: published.htmlUrl,
    commentBody,
  };
}

async function main(): Promise<void> {
  const config = loadConfig();
  try {
    const prContext = readPullRequestContext();
    await runAction({ config, prContext });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    core.setFailed(redactSecrets(raw, config.xaiApiKey, config.githubToken));
  }
}

if (process.env.VITEST !== 'true') {
  void main();
}
