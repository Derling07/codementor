export type Severity = 'error' | 'warning' | 'info';

export type GrokCategory = 'a11y' | 'bug' | 'maintainability' | 'security' | 'ux';

export type GrokStatus = 'ok' | 'skipped' | 'failed_open';

export interface ActionConfig {
  xaiApiKey: string;
  githubToken: string;
  model: string;
  xaiBaseUrl: string;
  maxFiles: number;
  maxDiffChars: number;
  maxFindings: number;
  enableA11y: boolean;
  failOpen: boolean;
  timeoutMs: number;
}

export interface PullRequestFileInput {
  filename: string;
  status?: string;
  patch?: string;
}

export interface AddedLine {
  lineNumber: number;
  content: string;
}

export interface ParsedDiffFile {
  filename: string;
  extension: string;
  patch: string;
  addedLines: AddedLine[];
}

export interface PreparedDiff {
  files: ParsedDiffFile[];
  combinedDiff: string;
  truncatedByFiles: boolean;
  truncatedByChars: boolean;
  skippedFiles: string[];
}

export interface LocalFinding {
  ruleId: string;
  severity: Severity;
  file: string;
  line: number;
  title: string;
  why: string;
  suggestion: string;
}

export interface GrokFinding {
  severity: Severity;
  category: GrokCategory;
  file: string;
  line?: number;
  title: string;
  why: string;
  suggestion: string;
  codeSnippet?: string;
}

export interface GrokReviewPayload {
  summary: string;
  positive?: string;
  findings: GrokFinding[];
}

export interface GrokClientResult {
  status: GrokStatus;
  review?: GrokReviewPayload;
  reason?: string;
}

export interface PullRequestContext {
  owner: string;
  repo: string;
  pullNumber: number;
  headSha: string;
  eventName: string;
}
