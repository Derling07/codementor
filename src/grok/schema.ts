import { redactSecrets } from '../config.js';
import type { GrokCategory, GrokFinding, GrokReviewPayload, LocalFinding, Severity } from '../types.js';

const VALID_SEVERITIES = new Set<Severity>(['error', 'warning', 'info']);
const VALID_CATEGORIES = new Set<GrokCategory>(['a11y', 'bug', 'maintainability', 'security', 'ux']);

function capString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1).trimEnd()}…`;
}

export function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced?.[1]) return fenced[1].trim();

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function deduplicateFindings(
  grokFindings: GrokFinding[],
  localFindings: LocalFinding[],
): GrokFinding[] {
  return grokFindings.filter((gf) => {
    if (gf.category !== 'a11y') return true;
    const isDup = localFindings.some((lf) => {
      if (lf.file !== gf.file) return false;
      if (gf.line === undefined) return false;
      return Math.abs(lf.line - gf.line) <= 1;
    });
    return !isDup;
  });
}

export function parseAndValidateGrokResponse(
  rawContent: string,
  allowedFiles: readonly string[],
  localFindings: LocalFinding[],
  maxFindings: number,
  secretsToRedact: Array<string | undefined> = [],
): GrokReviewPayload {
  const jsonText = extractJsonString(rawContent);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('La respuesta de Grok no es un JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('La respuesta de Grok debe ser un objeto JSON.');
  }

  const obj = parsed as Record<string, unknown>;
  const summary = redactSecrets(capString(obj.summary, 320), ...secretsToRedact);
  if (!summary) {
    throw new Error('Falta el campo obligatorio "summary" en la respuesta de Grok.');
  }

  const positiveRaw = capString(obj.positive, 200);
  const positive = positiveRaw ? redactSecrets(positiveRaw, ...secretsToRedact) : undefined;

  if (!Array.isArray(obj.findings)) {
    throw new Error('Falta el arreglo obligatorio "findings" en la respuesta de Grok.');
  }

  const allowedSet = new Set(allowedFiles);
  const validatedFindings: GrokFinding[] = [];

  for (const item of obj.findings) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;

    const severity = typeof rec.severity === 'string' ? (rec.severity.toLowerCase() as Severity) : null;
    const category = typeof rec.category === 'string' ? (rec.category.toLowerCase() as GrokCategory) : null;
    const file = typeof rec.file === 'string' ? rec.file.trim() : '';

    if (!severity || !VALID_SEVERITIES.has(severity)) continue;
    if (!category || !VALID_CATEGORIES.has(category)) continue;
    if (!file || !allowedSet.has(file)) continue;

    const title = redactSecrets(capString(rec.title, 100), ...secretsToRedact);
    const why = redactSecrets(capString(rec.why, 280), ...secretsToRedact);
    const suggestion = redactSecrets(capString(rec.suggestion, 360), ...secretsToRedact);
    if (!title || !why || !suggestion) continue;

    let line: number | undefined;
    if (typeof rec.line === 'number' && Number.isInteger(rec.line) && rec.line > 0) {
      line = rec.line;
    }

    const snippetRaw = capString(rec.codeSnippet, 450);
    const codeSnippet = snippetRaw ? redactSecrets(snippetRaw, ...secretsToRedact) : undefined;

    validatedFindings.push({
      severity,
      category,
      file,
      line,
      title,
      why,
      suggestion,
      codeSnippet,
    });
  }

  const deduped = deduplicateFindings(validatedFindings, localFindings).slice(0, maxFindings);

  return {
    summary,
    positive,
    findings: deduped,
  };
}
