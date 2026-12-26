// Date of the last change to the CV content: that of the last commit touching src/content/cv/, for the sitemap. Without Git
// history (a copy without .git), it is the build date. In CI, the repository is checked out with its full history (fetch-depth: 0).
import { execFileSync } from 'node:child_process';

let cached: Date | undefined;
export function contentUpdatedAt(): Date {
  if (cached) return cached;
  try {
    const iso = execFileSync('git', ['log', '-1', '--format=%cI', '--', 'src/content/cv'], { encoding: 'utf-8' }).trim();
    cached = iso ? new Date(iso) : new Date();
  } catch { cached = new Date(); }
  return cached;
}
