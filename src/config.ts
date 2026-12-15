import * as core from '@actions/core';
import type { ActionConfig } from './types.js';

export const DEFAULT_XAI_BASE_URL = 'https://api.x.ai/v1';
export const DEFAULT_MODEL = 'grok-3-mini';
export const DEFAULT_TIMEOUT_MS = 25_000;

export const PULL_REQUEST_TARGET_WARNING =
  'Bloqueado por seguridad: codementor no se ejecuta en eventos pull_request_target para evitar exposición de XAI_API_KEY en PRs desde forks. Cambia el trigger del workflow a pull_request con permisos contents: read y pull-requests: write.';

function parsePositiveInt(raw: string, fallback: number, max: number): number {
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

function parseBool(raw: string, fallback: boolean): boolean {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

export function loadConfig(
  getInput: (name: string) => string = (name) => core.getInput(name),
  env: NodeJS.ProcessEnv = process.env,
): ActionConfig {
  const xaiApiKey = (getInput('xai_api_key') || env.XAI_API_KEY || '').trim();
  const githubToken = (getInput('github_token') || env.GITHUB_TOKEN || '').trim();
  const model = (getInput('model') || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const xaiBaseUrl = (env.XAI_BASE_URL || DEFAULT_XAI_BASE_URL).trim().replace(/\/+$/, '');
  const maxFiles = parsePositiveInt(getInput('max_files'), 15, 100);
  const maxDiffChars = parsePositiveInt(getInput('max_diff_chars'), 24_000, 120_000);
  const maxFindings = parsePositiveInt(getInput('max_findings'), 8, 25);
  const enableA11y = parseBool(getInput('enable_a11y'), true);
  const failOpen = parseBool(getInput('fail_open'), true);
  const timeoutMs = parsePositiveInt(env.CODEMENTOR_TIMEOUT_MS || '', DEFAULT_TIMEOUT_MS, 120_000);

  if (xaiApiKey) {
    core.setSecret(xaiApiKey);
  }
  if (githubToken) {
    core.setSecret(githubToken);
  }

  return {
    xaiApiKey,
    githubToken,
    model,
    xaiBaseUrl,
    maxFiles,
    maxDiffChars,
    maxFindings,
    enableA11y,
    failOpen,
    timeoutMs,
  };
}

export function isBlockedEvent(eventName: string): boolean {
  return eventName.trim() === 'pull_request_target';
}

export function redactSecrets(text: string, ...secrets: Array<string | undefined>): string {
  let clean = text;
  for (const secret of secrets) {
    const trimmed = secret?.trim();
    if (trimmed && trimmed.length >= 6) {
      clean = clean.split(trimmed).join('[REDACTED]');
    }
  }
  clean = clean.replace(/xai-[A-Za-z0-9_-]{10,}/g, '[REDACTED_XAI_KEY]');
  clean = clean.replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{10,}/g, '[REDACTED_GH_TOKEN]');
  clean = clean.replace(/\bgithub_pat_[A-Za-z0-9_]{10,}/g, '[REDACTED_GH_TOKEN]');
  clean = clean.replace(/(Bearer\s+)[A-Za-z0-9._-]{12,}/gi, '$1[REDACTED]');
  return clean;
}
