// Small helpers for the scheduled jobs that open GitHub issues through the gh CLI.
import { appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const LABELS: Record<string, { color: string; description: string }> = {
  'source-changed': { color: 'd4c5f9', description: 'A cited source changed or can no longer be reached' },
  helplines: { color: 'c2e0c6', description: 'Monthly check of helpline numbers and hours' },
  'error-report': { color: 'f9d0c4', description: 'A reader reported a wrong figure, date or link' },
};

/** Creates or updates every label the site uses. gh issue create fails when its label is missing. */
export function ensureLabels(): void {
  for (const [name, { color, description }] of Object.entries(LABELS)) {
    const r = spawnSync('gh', ['label', 'create', name, '--color', color, '--description', description, '--force'], { encoding: 'utf8' });
    if (r.status !== 0) console.error(`Could not create the label "${name}": ${(r.stderr || '').trim()}`);
  }
}

export function openIssueTitles(): Set<string> {
  const r = spawnSync('gh', ['issue', 'list', '--state', 'open', '--limit', '500', '--json', 'title', '--jq', '.[].title'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`gh issue list failed: ${(r.stderr || '').trim()}`);
  return new Set((r.stdout || '').split('\n').filter(Boolean));
}

/** Opens an issue. Returns false, with the reason printed, if gh refused it. */
export function createIssue(title: string, body: string, label: string): boolean {
  const r = spawnSync('gh', ['issue', 'create', '--title', title, '--body', body, '--label', label], { encoding: 'utf8' });
  if (r.status === 0) { console.log(`Opened: ${title} ${(r.stdout || '').trim()}`); return true; }
  console.error(`Could not open "${title}": ${(r.stderr || '').trim()}`);
  return false;
}

/** Adds Markdown to the GitHub Actions run summary, when running in Actions. */
export function summary(markdown: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, markdown + '\n');
}
