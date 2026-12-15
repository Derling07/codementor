import { describe, expect, it } from 'vitest';
import { runLocalA11yChecks } from '../src/a11y/index.js';
import { prepareDiff } from '../src/diff.js';

describe('deterministic local a11y rules A11Y-01..A11Y-10', () => {
  it('detects all 10 rules on added lines and ignores removed lines', () => {
    const prepared = prepareDiff(
      [
        {
          filename: 'src/index.html',
          status: 'modified',
          patch: [
            '@@ -1,2 +1,12 @@',
            '-<img src="deleted.png" />',
            '+<html>',
            '+<img src="hero.png" />',
            '+<button><svg /></button>',
            '+<input type="email" placeholder="Correo" />',
            '+<div onclick="openModal()">Abrir</div>',
            '+<a href="#">Ver más</a>',
            '+<button tabIndex={3}>Saltar</button>',
            '+<input id="q" autofocus />',
            '+<a href="https://example.com" target="_blank">Sitio</a>',
          ].join('\n'),
        },
        {
          filename: 'src/styles.css',
          status: 'modified',
          patch: ['@@ -1,1 +1,3 @@', '+button:focus {', '+  outline: none;', '+}'].join('\n'),
        },
      ],
      15,
      24_000,
    );

    const findings = runLocalA11yChecks(prepared.files);
    const ids = findings.map((f) => f.ruleId);

    expect(ids).toContain('A11Y-01');
    expect(ids).toContain('A11Y-02');
    expect(ids).toContain('A11Y-03');
    expect(ids).toContain('A11Y-04');
    expect(ids).toContain('A11Y-05');
    expect(ids).toContain('A11Y-06');
    expect(ids).toContain('A11Y-07');
    expect(ids).toContain('A11Y-08');
    expect(ids).toContain('A11Y-09');
    expect(ids).toContain('A11Y-10');
    expect(findings.every((f) => f.line > 0)).toBe(true);
  });

  it('produces zero findings on accessible markup and CSS', () => {
    const prepared = prepareDiff(
      [
        {
          filename: 'src/Page.html',
          status: 'modified',
          patch: [
            '@@ -1,1 +1,10 @@',
            '+<html lang="es">',
            '+<img src="hero.png" alt="Equipo trabajando" />',
            '+<button aria-label="Cerrar menú"><svg /></button>',
            '+<input id="correo" type="email" />',
            '+<input type="hidden" name="csrf" value="1" />',
            '+<div role="button" tabIndex={0} onClick={handle}>OK</div>',
            '+<a href="https://example.com" target="_blank" rel="noopener noreferrer">Docs</a>',
            '+<button tabIndex={0}>Enviar</button>',
          ].join('\n'),
        },
        {
          filename: 'src/focus.css',
          status: 'modified',
          patch: [
            '@@ -1,1 +1,4 @@',
            '+button:focus-visible {',
            '+  outline: none;',
            '+  box-shadow: 0 0 0 3px #2563eb;',
            '+}',
          ].join('\n'),
        },
      ],
      15,
      24_000,
    );

    const findings = runLocalA11yChecks(prepared.files);
    expect(findings).toHaveLength(0);
  });
});
