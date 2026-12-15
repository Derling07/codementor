import { redactSecrets } from '../config.js';
import type { GrokClientResult, LocalFinding } from '../types.js';

export const COMMENT_MARKER = '<!-- codementor:review -->';

export interface FormatCommentInput {
  localFindings: LocalFinding[];
  grokResult: GrokClientResult;
  shortSha: string;
  filesAnalyzed: number;
  truncated: boolean;
  model: string;
  hasApiKey: boolean;
  secretsToRedact?: Array<string | undefined>;
}

function formatLocation(file: string, line?: number): string {
  return line && line > 0 ? `\`${file}:${line}\`` : `\`${file}\``;
}

export function formatReviewComment(input: FormatCommentInput): string {
  const {
    localFindings,
    grokResult,
    shortSha,
    filesAnalyzed,
    truncated,
    model,
    hasApiKey,
    secretsToRedact = [],
  } = input;

  let summary: string;
  if (grokResult.status === 'ok' && grokResult.review) {
    summary = grokResult.review.summary;
  } else if (!hasApiKey) {
    summary =
      'Se ejecutaron los chequeos locales de accesibilidad. Configura `XAI_API_KEY` en Secrets para activar la mentoría con Grok.';
  } else if (filesAnalyzed === 0) {
    summary = 'No se encontraron cambios de texto analizables en este Pull Request.';
  } else {
    summary =
      'Se ejecutaron los chequeos locales de accesibilidad; la mentoría con Grok no estuvo disponible en esta corrida.';
  }

  const lines: string[] = [
    COMMENT_MARKER,
    '## CodeMentor · Revisión automática',
    '',
    `> **Resumen:** ${summary}`,
  ];

  if (grokResult.status === 'ok' && grokResult.review?.positive) {
    lines.push(`> **Punto positivo:** ${grokResult.review.positive}`);
  }

  lines.push('', '### Accesibilidad y buenas prácticas web (chequeo local)');

  if (localFindings.length === 0) {
    lines.push('Sin problemas detectados por las reglas locales de accesibilidad.');
  } else {
    for (const f of localFindings) {
      lines.push(
        `- **[${f.severity.toUpperCase()} · \`${f.ruleId}\`]** ${formatLocation(f.file, f.line)} — **${f.title}**`,
        `  - **Por qué importa:** ${f.why}`,
        `  - **Cómo arreglarlo:** ${f.suggestion}`,
      );
    }
  }

  lines.push('', '### Sugerencias de mentoría (Grok)');

  if (grokResult.status === 'ok' && grokResult.review) {
    if (grokResult.review.findings.length === 0) {
      lines.push('No encontré problemas importantes en los cambios revisados. ¡Buen trabajo!');
    } else {
      for (const f of grokResult.review.findings) {
        lines.push(
          `- **[${f.severity.toUpperCase()} · ${f.category}]** ${formatLocation(f.file, f.line)} — **${f.title}**`,
          `  - **Por qué importa:** ${f.why}`,
          `  - **Cómo arreglarlo:** ${f.suggestion}`,
        );
        if (f.codeSnippet) {
          lines.push('  ```', ...f.codeSnippet.split('\n').map((l) => `  ${l}`), '  ```');
        }
      }
    }
  } else {
    const reason = grokResult.reason || 'motivo no especificado';
    lines.push(
      `> *Nota:* La revisión con Grok no se ejecutó en esta corrida (${reason}). Se muestran los chequeos locales de accesibilidad.`,
    );
  }

  const truncatedNote = truncated ? ' · diff truncado por límite' : '';
  lines.push(
    '',
    '---',
    `<sub>Revisado por **CodeMentor** · commit \`${shortSha}\` · ${filesAnalyzed} archivos analizados${truncatedNote} · modelo \`${model}\`</sub>`,
  );

  return redactSecrets(lines.join('\n'), ...secretsToRedact);
}
