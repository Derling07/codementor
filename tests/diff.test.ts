import { describe, expect, it } from 'vitest';
import { extractAddedLines, parseUnifiedDiff, prepareDiff, shouldIgnoreFile } from '../src/diff.js';

describe('diff filtering and parsing', () => {
  it('ignores lockfiles, build outputs, minified assets, maps, and binaries', () => {
    expect(shouldIgnoreFile('package-lock.json')).toBe(true);
    expect(shouldIgnoreFile('pnpm-lock.yaml')).toBe(true);
    expect(shouldIgnoreFile('yarn.lock')).toBe(true);
    expect(shouldIgnoreFile('dist/index.cjs')).toBe(true);
    expect(shouldIgnoreFile('build/app.js')).toBe(true);
    expect(shouldIgnoreFile('.next/server/page.js')).toBe(true);
    expect(shouldIgnoreFile('coverage/lcov.info')).toBe(true);
    expect(shouldIgnoreFile('public/app.min.js')).toBe(true);
    expect(shouldIgnoreFile('public/app.min.css')).toBe(true);
    expect(shouldIgnoreFile('dist/app.js.map')).toBe(true);
    expect(shouldIgnoreFile('assets/logo.png')).toBe(true);
    expect(shouldIgnoreFile('src/components/Hero.tsx')).toBe(false);
  });

  it('extracts added lines with accurate target line numbers and skips removed lines', () => {
    const patch = [
      '@@ -10,4 +10,5 @@ export function Hero() {',
      '   return (',
      '-    <img src="/old.png" />',
      '+    <img src="/new.png" />',
      '+    <button></button>',
      '   );',
      ' }',
    ].join('\n');

    const added = extractAddedLines(patch);
    expect(added).toEqual([
      { lineNumber: 11, content: '    <img src="/new.png" />' },
      { lineNumber: 12, content: '    <button></button>' },
    ]);
  });

  it('enforces maxFiles and maxDiffChars truncation flags', () => {
    const files = Array.from({ length: 5 }, (_, i) => ({
      filename: `src/file${i}.tsx`,
      status: 'modified',
      patch: `@@ -1,1 +1,2 @@\n+const x${i} = "${'a'.repeat(120)}";`,
    }));

    const byFiles = prepareDiff(files, 2, 10_000);
    expect(byFiles.files).toHaveLength(2);
    expect(byFiles.truncatedByFiles).toBe(true);
    expect(byFiles.truncatedByChars).toBe(false);

    const byChars = prepareDiff(files, 10, 260);
    expect(byChars.truncatedByChars).toBe(true);
    expect(byChars.combinedDiff.length).toBeLessThanOrEqual(260);
  });

  it('parses unified diff format including binary entries', () => {
    const raw = [
      'diff --git a/src/App.tsx b/src/App.tsx',
      '--- a/src/App.tsx',
      '+++ b/src/App.tsx',
      '@@ -1,1 +1,2 @@',
      '+export const a = 1;',
      'diff --git a/assets/icon.png b/assets/icon.png',
      'Binary files a/assets/icon.png and b/assets/icon.png differ',
    ].join('\n');

    const parsed = parseUnifiedDiff(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.filename).toBe('src/App.tsx');
    expect(parsed[1]?.patch).toBeUndefined();
  });
});
