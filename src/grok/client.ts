import { redactSecrets } from '../config.js';
import type { GrokClientResult, LocalFinding } from '../types.js';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompt.js';
import { parseAndValidateGrokResponse } from './schema.js';

export interface GrokReviewOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  combinedDiff: string;
  allowedFiles: string[];
  localFindings: LocalFinding[];
  maxFindings: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

export async function requestGrokReview(options: GrokReviewOptions): Promise<GrokClientResult> {
  const {
    apiKey,
    baseUrl,
    model,
    combinedDiff,
    allowedFiles,
    localFindings,
    maxFindings,
    timeoutMs,
    fetchImpl = fetch,
  } = options;

  if (!apiKey.trim()) {
    return {
      status: 'skipped',
      reason: 'no se configuró XAI_API_KEY en Secrets',
    };
  }

  if (!combinedDiff.trim() || allowedFiles.length === 0) {
    return {
      status: 'skipped',
      reason: 'no hubo archivos de texto analizables en el diff',
    };
  }

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const userPrompt = buildUserPrompt(combinedDiff, allowedFiles, localFindings, maxFindings);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (response.status === 429) {
      return {
        status: 'failed_open',
        reason: 'límite de peticiones de xAI alcanzado (HTTP 429)',
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        status: 'failed_open',
        reason: `credencial de xAI rechazada (HTTP ${response.status})`,
      };
    }

    if (response.status >= 500) {
      return {
        status: 'failed_open',
        reason: `error temporal del servicio de xAI (HTTP ${response.status})`,
      };
    }

    if (!response.ok) {
      return {
        status: 'failed_open',
        reason: `respuesta inesperada de xAI (HTTP ${response.status})`,
      };
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      return {
        status: 'failed_open',
        reason: 'la API de xAI no devolvió JSON válido',
      };
    }

    const content = (data as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]
      ?.message?.content;

    if (typeof content !== 'string' || !content.trim()) {
      return {
        status: 'failed_open',
        reason: 'Grok devolvió una respuesta vacía',
      };
    }

    try {
      const review = parseAndValidateGrokResponse(
        content,
        allowedFiles,
        localFindings,
        maxFindings,
        [apiKey],
      );
      return {
        status: 'ok',
        review,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'esquema JSON inválido';
      return {
        status: 'failed_open',
        reason: redactSecrets(msg, apiKey),
      };
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        status: 'failed_open',
        reason: `tiempo de espera agotado (${Math.round(timeoutMs / 1000)} s)`,
      };
    }
    const rawMsg = err instanceof Error ? err.message : 'error de red';
    return {
      status: 'failed_open',
      reason: redactSecrets(`error al conectar con xAI: ${rawMsg}`, apiKey),
    };
  } finally {
    clearTimeout(timer);
  }
}
