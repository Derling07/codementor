import { describe, expect, it } from 'vitest';
import { requestGrokReview } from '../src/grok/client.js';
import { parseAndValidateGrokResponse } from '../src/grok/schema.js';
import type { LocalFinding } from '../src/types.js';

const FAKE_KEY = 'xai-testSecretKey0987654321';

const localA11y: LocalFinding[] = [
  {
    ruleId: 'A11Y-01',
    severity: 'error',
    file: 'src/Hero.tsx',
    line: 18,
    title: 'Imagen sin texto alternativo (`alt`)',
    why: 'Los lectores de pantalla no pueden describir la imagen.',
    suggestion: 'Agrega alt="...".',
  },
];

describe('Grok schema validation and client fail-open', () => {
  it('validates JSON, drops hallucinated files, deduplicates local a11y, and redacts secrets', () => {
    const raw = JSON.stringify({
      summary: `Revisión completa sin mostrar ${FAKE_KEY}.`,
      positive: 'Buen uso de funciones pequeñas.',
      findings: [
        {
          severity: 'error',
          category: 'a11y',
          file: 'src/Hero.tsx',
          line: 18,
          title: 'Duplicado local',
          why: 'Ya detectado localmente.',
          suggestion: 'Usar alt.',
        },
        {
          severity: 'warning',
          category: 'bug',
          file: 'src/NoExiste.tsx',
          line: 5,
          title: 'Archivo alucinado',
          why: 'No está en el diff.',
          suggestion: 'Ignorar.',
        },
        {
          severity: 'warning',
          category: 'bug',
          file: 'src/Hero.tsx',
          line: 42,
          title: 'Validación faltante',
          why: `Evita fallos ${FAKE_KEY}`,
          suggestion: 'Valida antes de enviar.',
        },
      ],
    });

    const parsed = parseAndValidateGrokResponse(raw, ['src/Hero.tsx'], localA11y, 8, [FAKE_KEY]);
    expect(parsed.summary).not.toContain(FAKE_KEY);
    expect(parsed.findings).toHaveLength(1);
    expect(parsed.findings[0]?.title).toBe('Validación faltante');
    expect(parsed.findings[0]?.why).not.toContain(FAKE_KEY);
  });

  it('returns failed_open on 429, 500, invalid JSON, and timeout without leaking API key', async () => {
    const baseOpts = {
      apiKey: FAKE_KEY,
      baseUrl: 'https://api.x.ai/v1',
      model: 'grok-3-mini',
      combinedDiff: '### FILE: src/a.ts\n+const a = 1;',
      allowedFiles: ['src/a.ts'],
      localFindings: [],
      maxFindings: 8,
      timeoutMs: 50,
    };

    const res429 = await requestGrokReview({
      ...baseOpts,
      fetchImpl: async () => new Response('rate limited', { status: 429 }),
    });
    expect(res429.status).toBe('failed_open');
    expect(res429.reason).toContain('429');
    expect(res429.reason).not.toContain(FAKE_KEY);

    const res500 = await requestGrokReview({
      ...baseOpts,
      fetchImpl: async () => new Response('server error', { status: 500 }),
    });
    expect(res500.status).toBe('failed_open');
    expect(res500.reason).toContain('500');

    const resBadJson = await requestGrokReview({
      ...baseOpts,
      fetchImpl: async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'esto no es json' } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    expect(resBadJson.status).toBe('failed_open');

    const resTimeout = await requestGrokReview({
      ...baseOpts,
      timeoutMs: 15,
      fetchImpl: async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    });
    expect(resTimeout.status).toBe('failed_open');
    expect(resTimeout.reason).toContain('tiempo de espera');
  });

  it('skips cleanly when API key is missing', async () => {
    const res = await requestGrokReview({
      apiKey: '',
      baseUrl: 'https://api.x.ai/v1',
      model: 'grok-3-mini',
      combinedDiff: '+const a = 1;',
      allowedFiles: ['src/a.ts'],
      localFindings: [],
      maxFindings: 8,
      timeoutMs: 1000,
    });
    expect(res.status).toBe('skipped');
  });
});
