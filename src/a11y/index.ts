import type { LocalFinding, ParsedDiffFile } from '../types.js';
import { runRulesOnFile } from './rules.js';

export { A11Y_RULES, runRulesOnFile } from './rules.js';

export function runLocalA11yChecks(files: ParsedDiffFile[]): LocalFinding[] {
  const all: LocalFinding[] = [];
  for (const file of files) {
    all.push(...runRulesOnFile(file));
  }
  return all;
}
