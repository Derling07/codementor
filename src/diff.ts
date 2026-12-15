import type { AddedLine, ParsedDiffFile, PreparedDiff, PullRequestFileInput } from './types.js';

const IGNORED_BASENAMES = new Set([
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lockb',
  'cargo.lock',
  'poetry.lock',
  'composer.lock',
  'gemfile.lock',
]);

const IGNORED_DIR_PREFIXES = ['dist/', 'build/', '.next/', 'coverage/', 'node_modules/'];

const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'avif',
  'pdf', 'zip', 'tar', 'gz', 'tgz', '7z', 'rar',
  'woff', 'woff2', 'ttf', 'otf', 'eot',
  'mp4', 'mp3', 'wav', 'mov', 'webm',
  'wasm', 'exe', 'dll', 'so', 'dylib', 'bin', 'lockb',
]);

export function getFileExtension(filename: string): string {
  const base = filename.split('/').pop() ?? filename;
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

export function shouldIgnoreFile(filename: string): boolean {
  const normalized = filename.replace(/\\/g, '/').replace(/^\/+/, '');
  const lower = normalized.toLowerCase();
  const base = lower.split('/').pop() ?? lower;

  if (IGNORED_BASENAMES.has(base)) return true;
  if (IGNORED_DIR_PREFIXES.some((prefix) => lower.startsWith(prefix) || lower.includes(`/${prefix}`))) {
    return true;
  }
  if (lower.endsWith('.min.js') || lower.endsWith('.min.css') || lower.endsWith('.map')) {
    return true;
  }

  const ext = getFileExtension(lower);
  if (BINARY_EXTENSIONS.has(ext)) return true;

  return false;
}

export function extractAddedLines(patch: string): AddedLine[] {
  const lines = patch.split(/\r?\n/);
  const added: AddedLine[] = [];
  let currentNewLine = 0;

  for (const line of lines) {
    const hunkMatch = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunkMatch) {
      currentNewLine = Number.parseInt(hunkMatch[1] ?? '0', 10);
      continue;
    }

    if (line.startsWith('+++') || line.startsWith('---')) {
      continue;
    }

    if (line.startsWith('+')) {
      added.push({
        lineNumber: currentNewLine > 0 ? currentNewLine : 1,
        content: line.slice(1),
      });
      if (currentNewLine > 0) currentNewLine += 1;
      continue;
    }

    if (line.startsWith('-')) {
      continue;
    }

    if (line.startsWith(' ') && currentNewLine > 0) {
      currentNewLine += 1;
    }
  }

  return added;
}

export function parseUnifiedDiff(rawDiff: string): PullRequestFileInput[] {
  const files: PullRequestFileInput[] = [];
  const chunks = rawDiff.split(/^diff --git /m).slice(1);

  for (const chunk of chunks) {
    const lines = chunk.split(/\r?\n/);
    const header = lines[0] ?? '';
    const match = /^a\/(.+?)\s+b\/(.+)$/.exec(header);
    const filename = (match?.[2] ?? '').trim();
    if (!filename) continue;

    if (chunk.includes('Binary files ') || chunk.includes('GIT binary patch')) {
      files.push({ filename, status: 'modified' });
      continue;
    }

    const firstHunk = lines.findIndex((l) => l.startsWith('@@ '));
    const patch = firstHunk >= 0 ? lines.slice(firstHunk).join('\n').trimEnd() : '';
    const status = chunk.includes('deleted file mode')
      ? 'removed'
      : chunk.includes('new file mode')
        ? 'added'
        : 'modified';

    files.push({ filename, status, patch: patch || undefined });
  }

  return files;
}

export function prepareDiff(
  prFiles: PullRequestFileInput[],
  maxFiles: number,
  maxDiffChars: number,
): PreparedDiff {
  const parsedFiles: ParsedDiffFile[] = [];
  const skippedFiles: string[] = [];
  let truncatedByFiles = false;
  let truncatedByChars = false;

  for (const file of prFiles) {
    if (!file.filename) continue;

    if (file.status === 'removed' || shouldIgnoreFile(file.filename) || !file.patch || !file.patch.trim()) {
      skippedFiles.push(file.filename);
      continue;
    }

    if (parsedFiles.length >= maxFiles) {
      truncatedByFiles = true;
      skippedFiles.push(file.filename);
      continue;
    }

    const addedLines = extractAddedLines(file.patch);
    parsedFiles.push({
      filename: file.filename,
      extension: getFileExtension(file.filename),
      patch: file.patch,
      addedLines,
    });
  }

  const diffParts: string[] = [];
  let usedChars = 0;

  for (const file of parsedFiles) {
    const section = `### FILE: ${file.filename}\n${file.patch}\n`;
    if (usedChars + section.length <= maxDiffChars) {
      diffParts.push(section);
      usedChars += section.length;
    } else {
      const remaining = maxDiffChars - usedChars;
      if (remaining > 120) {
        diffParts.push(`${section.slice(0, remaining - 30)}\n... [diff truncado] ...\n`);
      }
      truncatedByChars = true;
      break;
    }
  }

  return {
    files: parsedFiles,
    combinedDiff: diffParts.join('\n').trim(),
    truncatedByFiles,
    truncatedByChars,
    skippedFiles,
  };
}
